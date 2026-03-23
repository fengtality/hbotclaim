# HBOT Claim Dapp Plan

North star: make HBOT vesting claims feel like a normal wallet flow while keeping every release verifiable against the live TokenVesting contracts.

- [x] Stabilize the post-MVP production pass and close the current type/runtime gaps
- [x] Finish the full-transfer-scan registry path end to end and regenerate the shipped registry
- [x] Add broader wallet support, admin visibility, and operator-facing setup guidance
- [x] Add automated tests for vesting math and registry parsing helpers
- [x] Add deployment scaffolding, including standalone output, Docker packaging, and a health endpoint
- [x] Add GitHub CI plus scheduled registry refresh automation
- [x] Add support tooling for smoke checks and live vesting inspection
- [x] Re-run registry refresh, lint, tests, build, inspect, smoke, and health verification before calling the work complete
- [x] Harden the web interface for final release with accessible labels, status announcements, keyboard-friendly forms, and consistent focus treatment
- [x] Re-verify lint, tests, build, and smoke after the release-hardening UI pass
- [x] Finalize the release artifact with release-version metadata plus standalone, container, and security verification
- [x] Audit the repository for deployment, runtime, and claim-flow readiness before final go-live
