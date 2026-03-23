# Architecture

This document describes the high-level architecture of the HBOT Claim Console.

## Overview

```
┌─────────────────────────────────────────────────┐
│  Browser (Next.js client-side)                  │
│                                                 │
│  ┌──────────────┐  ┌─────────────────────────┐  │
│  │  ClaimApp    │  │  VestingCard (per entry) │  │
│  │  (discovery, │  │  (snapshot display,      │  │
│  │   search,    │──│   claim button,          │  │
│  │   claim UX)  │  │   preflight status)      │  │
│  └──────┬───────┘  └─────────────────────────┘  │
│         │                                       │
│  ┌──────┴───────┐  ┌───────────┐                │
│  │  wagmi +     │  │  Registry │ (generated     │
│  │  viem        │  │  JSON     │  build artifact)│
│  │  (wallet,    │  └───────────┘                │
│  │   multicall, │                               │
│  │   tx submit) │                               │
│  └──────┬───────┘                               │
└─────────┼───────────────────────────────────────┘
          │
          ▼
  Ethereum Mainnet
  ┌───────────────────────────────────────┐
  │  HBOT Token (ERC-20)                  │
  │  0xE5097D9baeAFB89f9bcB78C9290d545dB5 │
  │                                       │
  │  TokenVesting_v4_0 contracts          │
  │  (one per beneficiary grant)          │
  └───────────────────────────────────────┘
```

## Directory Layout

```
hbotclaim/
├── src/
│   ├── app/                  # Next.js App Router pages
│   │   ├── page.tsx          # Main claim console (renders ClaimApp)
│   │   ├── admin/page.tsx    # Operator dashboard
│   │   ├── api/health/       # Health check endpoint
│   │   ├── robots.ts         # SEO
│   │   └── sitemap.ts        # SEO
│   ├── components/
│   │   ├── app-providers.tsx  # wagmi + react-query wrapper
│   │   ├── claim-app.tsx      # Core client component (~900 lines)
│   │   └── vesting-card.tsx   # Individual vesting contract card
│   └── lib/
│       ├── claiming.ts        # Vesting math + formatters
│       ├── contracts.ts       # ABI constants (HBOT, TokenVesting)
│       ├── registry.ts        # Registry normalization + exports
│       ├── site.ts            # Site config helpers
│       ├── wagmi.ts           # wagmi config (chains, connectors)
│       └── generated/
│           └── vesting-registry.json  # Build artifact
├── scripts/
│   ├── generate-vesting-registry.mjs  # Mainnet scanner
│   ├── inspect-vesting.mjs            # CLI support tool
│   └── smoke-check.mjs               # Deployment verifier
├── docs/
│   ├── ARCHITECTURE.md        # This file
│   └── OPERATIONS.md          # Deployment & ops guide
├── .github/workflows/
│   ├── ci.yml                 # CI pipeline (lint → test → build → smoke)
│   ├── refresh-registry.yml   # Weekly registry refresh → PR
│   └── fly-deploy.yml         # Auto-deploy to Fly.io on push to main
├── Dockerfile                 # Multi-stage Alpine container
├── fly.toml                   # Fly.io service config
└── package.json
```

## Key Design Decisions

### 1. Registry as a Build Artifact

The vesting registry (`vesting-registry.json`) is generated offline by scanning HBOT `Transfer` event logs on Ethereum mainnet. It is **not** fetched at runtime. This means:

- The app works without any server-side RPC at request time
- Deployments are deterministic — the registry you test is the registry users see
- Serverless/edge environments work correctly (no filesystem writes needed)

The `generate-vesting-registry.mjs` script produces this file. In CI, the weekly `refresh-registry.yml` workflow regenerates it and opens a PR if anything changed.

### 2. Client-Side Vesting Math

The `computeSnapshot()` function in `claiming.ts` reproduces the Solidity vesting formula client-side:

```
if (now < cliff)        → vested = 0
if (now >= end)         → vested = totalAllocation
else                    → vested = totalAllocation × (now - start) / duration
claimable               = vested - released
```

This lets the UI show claimable balances instantly without an extra contract call, while still reading the authoritative values (`released`, `contractBalance`, `start`, `cliff`, `duration`) from the chain via multicall.

### 3. Preflight Simulation

Before opening the wallet for a claim, the app runs `simulateContract()` and `estimateContractGas()` through viem. This catches revert conditions (wrong caller, nothing claimable, etc.) before the user pays gas. The preflight result is displayed per-card.

### 4. Narrow Claim Path

The only write transaction the app ever sends is:

```
release(0xE5097D9baeAFB89f9bcB78C9290d545dB5f9e9CB)
```

called on the beneficiary's `TokenVesting_v4_0` contract. There are no approve flows, no delegation, and no multi-step transactions.

### 5. WalletConnect is Optional

The wagmi config conditionally includes the WalletConnect connector only if `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set. When omitted, injected wallets (MetaMask, etc.) still work fine.

## Data Flow

1. **Page load**: The app imports the static registry JSON and renders stat cards showing contract count, beneficiary count, and last refresh date.

2. **Wallet connection** (optional): When a wallet connects, the app filters the registry for entries matching the connected address and fires a multicall to read live vesting state for each matched contract.

3. **Search** (no wallet needed): Users can paste any address to search the registry by beneficiary or vesting contract address. Results are resolved against the chain via the same multicall pattern.

4. **Preflight**: For connected wallets where `claimable > 0` and the wallet matches the beneficiary, the app simulates the `release()` call and estimates gas. The result is shown per-card.

5. **Claim**: When the user clicks "Claim", the app runs the simulation again, then submits via `writeContractAsync`. Transaction confirmation is tracked by `useWaitForTransactionReceipt`, and success triggers a refetch of all vesting reads.

## Testing Strategy

Unit tests cover the library layer:

| Module | Test file | Coverage |
|---|---|---|
| `claiming.ts` | `claiming.test.ts` | Vesting math, formatting, edge cases |
| `contracts.ts` | `contracts.test.ts` | ABI shape validation |
| `registry-generator.mjs` | `registry-generator.test.ts` | Scanner logic |
| `site.ts` | `site.test.ts` | Config helpers |

Integration verification is handled by the CI pipeline: lint → test → build → start server → smoke check.
