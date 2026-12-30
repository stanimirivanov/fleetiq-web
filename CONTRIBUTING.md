# Contributing to FleetIQ Web

Use Node 24 and pnpm 12.16.1. Start on the verified current main branch and use an issue-specific feature or fix branch. Keep PRs small, reference the issue and milestone, and state actual evidence, risks and rollback. Do not include real tenant data, private configuration, credentials or browser traces.

TypeScript must be strict. Validate external data at the boundary. Keep exact values and evidence identity separate from presentation. Prefer small packages only when consumers actually share behavior. Do not link the existing UI. Check authorization at the platform and clear data belonging to stale browser contexts.

## Checks

Run `node --test tools/docs.test.mjs` to verify local references and the published milestone map. Test public outcomes. A deterministic fixture proves repeatability. Browser checks cover interactions. Only an isolated, authenticated platform proves real session and tenant behavior. Keep failures visible and disclose missing verification.

Read the [release criteria](docs/product/release-scope.md) and [ownership boundaries](docs/architecture/repository-boundaries.md). CI requires passing checks on the final commit. Publishing and installation remain separate authorizations.
