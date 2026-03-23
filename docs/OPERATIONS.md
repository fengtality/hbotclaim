# Operations

This project is now set up to be run like a normal production web app, with a generated vesting registry shipped as a build artifact.

## Environment

Copy [`.env.example`](../.env.example) and set:

- `NEXT_PUBLIC_SITE_URL`: public base URL for metadata, sitemap, and robots
- `NEXT_PUBLIC_MAINNET_RPC_URL`: browser-safe Ethereum mainnet RPC
- `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`: optional WalletConnect project ID
- `HBOT_MAINNET_RPC_URL`: server-side RPC for registry refresh and support scripts
- `HBOT_SCAN_FROM_BLOCK`: defaults to the first known HBOT funding block, `13862482`
- `HBOT_SCAN_CHUNK_SIZE`: defaults to `200000`

## Deployment

Two deployment paths are supported:

- Node server: `npm run build` then `npm run start`
- Docker: build with the included [`Dockerfile`](../Dockerfile)

The Next build uses `output: "standalone"` in [`next.config.ts`](../next.config.ts), so the Docker image only needs the standalone server output plus static assets.

## Health Checks

The app exposes [`/api/health`](../src/app/api/health/route.ts) as a health check endpoint.

Examples:

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/health?checkRpc=1
```

The basic route reports registry metadata and deployment configuration. The optional `checkRpc=1` mode also pings the configured mainnet RPC and returns the latest block plus latency.

## Registry Refresh

Refresh the shipped vesting registry with:

```bash
npm run refresh:registry
```

The refresh script scans HBOT transfers, filters TokenVesting contracts onchain, and rewrites [`vesting-registry.json`](../src/lib/generated/vesting-registry.json).

GitHub automation:

- [`ci.yml`](../.github/workflows/ci.yml) runs lint, tests, build, and a smoke check
- [`refresh-registry.yml`](../.github/workflows/refresh-registry.yml) runs weekly and opens a PR if the registry changes

## Support CLI

Inspect a beneficiary or vesting contract without opening Etherscan's contract UI:

```bash
npm run inspect:vesting -- 0xYourAddress
npm run inspect:vesting -- 0xYourAddress --json
```

The script lives at [`inspect-vesting.mjs`](../scripts/inspect-vesting.mjs) and reads live contract state from Ethereum mainnet.

## Smoke Checks

After starting the app locally or in staging, run:

```bash
npm run smoke -- --base-url http://127.0.0.1:3000
```

The smoke checker validates `/`, `/admin`, and `/api/health`. It lives at [`smoke-check.mjs`](../scripts/smoke-check.mjs).
