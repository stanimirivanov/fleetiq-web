# FleetIQ Web

A new workspace for operators who investigate equipment and manufacturer specialists who design reusable monitoring dashboards. The existing FleetIQ UI keeps its own build, deployment and release policy.

Start with the [product vision](docs/product/vision.md), the [traction incident](docs/product/personas-and-workflows.md) and the [milestone exit tests](docs/product/release-scope.md). The roadmap describes intended behavior. An open milestone does not certify an installed capability.

## Product specification

- [Dashboards and panels](docs/product/dashboard-requirements.md)
- [Telemetry, time and evidence](docs/product/telemetry-semantics.md)
- [Authoring, publishing and tenant boundaries](docs/product/authoring-and-distribution.md)

## Engineering

- [System context](docs/architecture/system-context.md)
- [Isolated HTTPS qualification and deployment handoff](docs/architecture/qualification.md)
- [Repository ownership and handoff](docs/architecture/repository-boundaries.md)
- [Architecture decisions](docs/architecture/decisions/README.md)
- [Technology evaluation protocol](docs/architecture/evaluation.md)
- [Contributing and verifying changes](CONTRIBUTING.md)

Check the specification with `node --test tools/docs.test.mjs` on Node 24.

## Run the workspace

Use Node 24, Corepack and the pinned pnpm. Run `pnpm install --frozen-lockfile` and `pnpm dev`. For the production artifact run `pnpm build`, then `pnpm preview`. Only `apps/workspace/dist` belongs in Web delivery. The build rejects evaluation and scenario imports and scans emitted files.

For a full local check install Chromium via `pnpm exec playwright install --with-deps chromium --only-shell` and run `pnpm verify`. This runs documentation, lint, type, unit, both comparison journeys, the production build and workspace browser checks. Run `pnpm measure` separately to repeat the [technology decision](docs/architecture/decisions/0002-framework.md).

With a [connected platform](docs/architecture/browser-contract.md), an anonymous session offers sign-in. A standalone preview requires a platform to complete authentication. Use Tab and Enter to change theme and reload to verify the preference. The browser suite exercises all five target sizes. Use the evaluation previews for synthetic traction data. Production routing and rollout remain with deployment.

## Open a saved dashboard

Follow the [traction setup and access requirements](docs/architecture/browser-contract.md#saved-traction-dashboard). Sign in, choose the tenant and open **Traction** beside an asset. The dashboard displays the latest saved revision and the platform’s current property snapshots. Use **Refresh dashboard** to update both.
