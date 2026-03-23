# HBOT Claim Console

A purpose-built dapp that lets [Hummingbot](https://hummingbot.org) HBOT vesting beneficiaries discover their vesting contracts and claim unlocked tokens — without navigating Etherscan's contract UI.

## Why This Exists

Hummingbot distributed HBOT governance tokens through `TokenVesting_v4_0` smart contracts on Ethereum mainnet. Each beneficiary has one or more vesting contracts that unlock tokens linearly over time. To claim, a beneficiary must call `release(HBOT_ADDRESS)` on each contract.

The problem: finding your contracts and calling `release()` requires either knowing the exact contract addresses and using Etherscan, or asking someone to look them up for you. That's terrible UX for non-technical token holders.

**This app solves that** by:

- Automatically discovering all known vesting contracts from an onchain scan of HBOT transfer history
- Matching connected wallets to their vesting contracts instantly
- Showing claimable balances, vesting progress, and schedule details in a clean interface
- Simulating the claim transaction before opening the wallet (preflight check)
- Letting beneficiaries claim with one click

No wallet connection is needed to search — support staff can look up any address read-only.

## Quick Start

```bash
cp .env.example .env.local
npm install
npm run refresh:registry
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

WalletConnect is optional. If `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is not set, the app still works with injected wallets like MetaMask.

## How It Works

### Registry Discovery

The app ships a pre-generated registry of all known HBOT vesting contracts. This registry is built by [`scripts/generate-vesting-registry.mjs`](scripts/generate-vesting-registry.mjs), which:

1. Scans all HBOT `Transfer` event logs on Ethereum mainnet (starting from block `13862482`, the first known HBOT funding block)
2. Treats each unique transfer recipient as a potential `TokenVesting` contract
3. Calls `beneficiary()` on each candidate to verify it implements the vesting interface
4. Records `beneficiary`, `start`, `cliff`, `duration`, and current HBOT balance for each confirmed contract

The resulting JSON file is committed as a build artifact at [`src/lib/generated/vesting-registry.json`](src/lib/generated/vesting-registry.json).

### Client-Side Vesting Math

The app reproduces the Solidity vesting formula in [`src/lib/claiming.ts`](src/lib/claiming.ts):

```
if now < cliff        → vested = 0
if now >= end         → vested = totalAllocation
otherwise             → vested = totalAllocation × (now - start) / duration

claimable             = vested - released
```

This lets the UI display claimable balances instantly. The authoritative inputs (`released`, `contractBalance`, `start`, `cliff`, `duration`) are still read from the chain via [multicall](https://viem.sh/docs/contract/multicall).

### Claim Flow

1. **Connect wallet** → the app filters the registry for matching beneficiary addresses
2. **Live read** → multicall fetches current vesting state for all matched contracts
3. **Preflight** → for each contract where `claimable > 0`, the app simulates `release()` and estimates gas
4. **Claim** → user clicks "Claim", the app submits `release(HBOT_ADDRESS)`, and tracks confirmation
5. **Refresh** → on confirmation, all reads are refetched to show updated balances

The only write transaction the app ever sends is `release(0xE5097D9baeAFB89f9bcB78C9290d545dB5f9e9CB)` on the beneficiary's vesting contract.

### Search Without Connecting

Users can paste any Ethereum address to search the registry by beneficiary or vesting contract address. No wallet connection is required. This is designed for support workflows where someone needs to inspect a vesting setup before asking the beneficiary to sign anything.

## Contract Assumptions

| Parameter | Value |
|---|---|
| HBOT token | [`0xE5097D9baeAFB89f9bcB78C9290d545dB5f9e9CB`](https://etherscan.io/token/0xE5097D9baeAFB89f9bcB78C9290d545dB5f9e9CB) |
| Vesting interface | `beneficiary`, `start`, `cliff`, `duration`, `released`, `revoked`, `release` |
| Network | Ethereum mainnet |

The delegation flow from the original Hummingbot Notion guide is intentionally excluded — that guide marked delegation as deprecated after March 1, 2023.

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | No | Public base URL (defaults to `http://localhost:3000`) |
| `NEXT_PUBLIC_MAINNET_RPC_URL` | No | Browser-safe Ethereum RPC (defaults to PublicNode) |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | No | Enables QR + mobile wallet support |
| `HBOT_MAINNET_RPC_URL` | No | Server-side RPC for registry refresh scripts |
| `HBOT_SCAN_FROM_BLOCK` | No | Starting block for transfer scan (defaults to `13862482`) |
| `HBOT_SCAN_CHUNK_SIZE` | No | Log query chunk size (defaults to `200000`) |

## Deployment

### Node Server

```bash
npm run build
npm run start
```

### Docker

```bash
docker build \
  --build-arg NEXT_PUBLIC_SITE_URL=https://your-domain.com \
  --build-arg NEXT_PUBLIC_MAINNET_RPC_URL=https://your-rpc.com \
  -t hbotclaim .
docker run -p 3000:3000 hbotclaim
```

### Fly.io

The included [`fly.toml`](fly.toml) configures deployment to Fly.io. Push to `main` triggers auto-deploy via the [`fly-deploy.yml`](.github/workflows/fly-deploy.yml) workflow (requires `FLY_API_TOKEN` secret).

## CI / CD

| Workflow | Trigger | What it does |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | Push to `main` or PR | Lint → test → build → start server → smoke check |
| [`refresh-registry.yml`](.github/workflows/refresh-registry.yml) | Weekly (Monday 14:00 UTC) or manual | Regenerate registry, verify build, open PR if changed |
| [`fly-deploy.yml`](.github/workflows/fly-deploy.yml) | Push to `main` | Deploy to Fly.io |

## Admin View

An operator dashboard lives at `/admin`. It shows:

- Discovery method and registry metadata
- Environment configuration status (RPC, WalletConnect, scan window)
- Recently discovered vesting contracts with funding block links
- The safe registry refresh runbook

## Support Tooling

Inspect a beneficiary or vesting contract from the terminal:

```bash
npm run inspect:vesting -- 0xYourAddress
npm run inspect:vesting -- 0xYourAddress --json
```

Smoke-check a running deployment:

```bash
npm run smoke -- --base-url http://127.0.0.1:3000
```

Health check endpoint:

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/health?checkRpc=1
```

## Verification

Run the full verification suite:

```bash
npm run refresh:registry
npm run lint
npm run test
npm run build
```

## Tech Stack

- [Next.js 16](https://nextjs.org) with App Router
- [React 19](https://react.dev)
- [wagmi 3](https://wagmi.sh) + [viem 2](https://viem.sh) for Ethereum interactions
- [TanStack Query](https://tanstack.com/query) for async state
- [Tailwind CSS 4](https://tailwindcss.com) for styling
- [Vitest](https://vitest.dev) for testing
- [Lucide](https://lucide.dev) for icons

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — system design, data flow, and key decisions
- [Operations](docs/OPERATIONS.md) — deployment, registry refresh, health checks, and support CLI
- [Contributing](CONTRIBUTING.md) — how to set up, develop, test, and submit changes

## License

[The Unlicense](LICENSE) — this software is released into the public domain. Do whatever you want with it.
