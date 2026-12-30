# FleetIQ Web

A new workspace for operators who investigate equipment and manufacturer specialists who design reusable monitoring dashboards. The existing FleetIQ UI keeps its own build, deployment and release policy.

Start with the [product vision](docs/product/vision.md), the [traction incident](docs/product/personas-and-workflows.md) and the [milestone exit tests](docs/product/release-scope.md). The roadmap describes intended behavior. An open milestone does not certify an installed capability.

## Product specification

- [Dashboards and panels](docs/product/dashboard-requirements.md)
- [Telemetry, time and evidence](docs/product/telemetry-semantics.md)
- [Authoring, publishing and tenant boundaries](docs/product/authoring-and-distribution.md)

## Engineering

[M09 layout and schematic qualification](docs/architecture/qualification.md#m09-layout-and-schematic-qualification)
covers customer overrides, per-user widths, reconciliation and motor navigation.
See [equipment layouts](docs/architecture/browser-contract.md#equipment-layouts)
for the grants and upgrade workflow.

[M08 remains on hold for installed qualification](docs/architecture/m08.md).
Use `pnpm matrix` for the release browser matrix and `pnpm capacity` for
a short connected exercise. The [qualification guide](docs/architecture/qualification.md)
covers the 24-hour mode and the separate deployment handoff.

- [System context](docs/architecture/system-context.md)
- [Isolated HTTPS qualification and deployment handoff](docs/architecture/qualification.md)
- [Repository ownership and handoff](docs/architecture/repository-boundaries.md)
- [Architecture decisions](docs/architecture/decisions/README.md)
- [Technology evaluation protocol](docs/architecture/evaluation.md)
- [Contributing and verifying changes](CONTRIBUTING.md)

Check the specification with `node --test tools/docs.test.mjs` on Node 24.

## Run the workspace

Use Node 24, Corepack and the pinned pnpm. Run `pnpm install --frozen-lockfile` and `pnpm dev`. For the production artifact run `pnpm build`, then `pnpm preview`. The viewer lives in `apps/workspace/dist`. The separately built Studio lives in `apps/studio/dist`. Serve both as described in the [browser contract](docs/architecture/browser-contract.md#dashboard-studio). The build rejects evaluation and scenario imports and scans emitted files.

For a full local check install Chromium via `pnpm exec playwright install --with-deps chromium --only-shell` and run `pnpm verify`. This runs documentation, lint, type, unit, both comparison journeys, both production builds and their browser checks. Run `pnpm measure` separately to repeat the [technology decision](docs/architecture/decisions/0002-framework.md).

With a [connected platform](docs/architecture/browser-contract.md), an anonymous session offers sign-in. A standalone preview requires a platform to complete authentication. Use Tab and Enter to change theme and reload to verify the preference. The release matrix exercises all five target sizes. Use the evaluation previews for synthetic traction data. Production routing and rollout remain with deployment.

## Open a saved dashboard

Follow the [traction setup and access requirements](docs/architecture/browser-contract.md#saved-traction-dashboard). Sign in, choose the tenant and open **Traction** beside an asset. The dashboard displays the latest saved revision and the platform’s current property snapshots. Use **Refresh dashboard** to update both.

## Design a dashboard

Choose a tenant, follow **Open Studio** and select the tenant again. Choose **Design** beside the equipment to use for preview. Add signals, rename panels and set their width. Drag a panel by its number or use the arrow buttons to reorder it. Check the preview and save the revision. Return to the workspace and reopen **Traction** to see the saved draft.

For a reusable layout, choose **Use motor template** on an empty draft or **Repeat over components** on an existing layout. [Configure the position types and signal requirements](docs/architecture/browser-contract.md#studio-equipment-authoring). Preview the synthetic targets before checking selected equipment. Use **Check another time** to inspect installations at a specific UTC instant and recorded cutoff. Run `pnpm qualify` as described in the [connected qualification guide](docs/architecture/qualification.md#m04-equipment-template-evidence).

The traction draft is shared across the tenant. Choose a different preview asset by returning to equipment. Save before switching tenants, refreshing tenant grants or signing out. Unsaved changes exist only in the open editor.

## Export a Grafana layout

On a published equipment revision, open **Review and publish** in Studio. With distribution access, choose **Preview Grafana layout**, review the omissions and choose **Download Grafana JSON**. The layout carries no readings or data connection. Use FleetIQ for operational monitoring. See the [supported panel types](docs/architecture/browser-contract.md#one-way-grafana-layout-export) and [isolated import test](docs/architecture/qualification.md#m10-offline-grafana-qualification).
