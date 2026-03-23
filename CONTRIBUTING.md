# Contributing

Contributions are welcome. This project is released under [The Unlicense](LICENSE), so anything you contribute will also enter the public domain.

## Getting Started

```bash
cp .env.example .env.local
npm install
npm run refresh:registry
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the app.

## Development Workflow

1. Create a branch from `main`
2. Make your changes
3. Run the full verification suite before opening a PR:

```bash
npm run lint
npm run test
npm run build
```

4. Open a pull request against `main`

## Code Style

- TypeScript is enforced across the codebase
- ESLint with the Next.js config handles formatting and style checks
- Run `npm run lint` to check before committing

## Testing

Tests use [Vitest](https://vitest.dev) and live alongside the source files they cover (`*.test.ts`).

```bash
npm run test           # run the full suite
```

When adding new library logic, add matching test cases in the same directory.

## Registry Updates

The vesting registry is a generated build artifact, not a runtime resource. To refresh it:

```bash
npm run refresh:registry
```

This scans HBOT transfer logs on Ethereum mainnet and rewrites `src/lib/generated/vesting-registry.json`. In CI, this happens automatically via the weekly [refresh-registry.yml](.github/workflows/refresh-registry.yml) workflow, which opens a PR if the registry changes.

## Commit Messages

Use conventional commit style:

- `feat:` for new features
- `fix:` for bug fixes
- `chore:` for tooling, dependency updates, registry refreshes
- `docs:` for documentation changes

## Reporting Issues

Open a GitHub issue with:

- A clear description of the problem or suggestion
- Steps to reproduce (if applicable)
- The environment you're running in (browser, Node version, etc.)
