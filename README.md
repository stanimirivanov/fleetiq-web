# FleetIQ Web

A new workspace for operators who investigate equipment and manufacturer specialists who design reusable monitoring dashboards. The existing FleetIQ UI keeps its own build, deployment and release policy.

Start with the [product vision](docs/product/vision.md), the [traction incident](docs/product/personas-and-workflows.md) and the [milestone exit tests](docs/product/release-scope.md). The roadmap describes intended behavior. An open milestone does not certify an installed capability.

## Product specification

- [Dashboards and panels](docs/product/dashboard-requirements.md)
- [Telemetry, time and evidence](docs/product/telemetry-semantics.md)
- [Authoring, publishing and tenant boundaries](docs/product/authoring-and-distribution.md)

## Engineering

- [System context](docs/architecture/system-context.md)
- [Repository ownership and handoff](docs/architecture/repository-boundaries.md)
- [Architecture decisions](docs/architecture/decisions/README.md)
- [Technology evaluation protocol](docs/architecture/evaluation.md)
- [Contributing and verifying changes](CONTRIBUTING.md)

Check the specification with `node --test tools/docs.test.mjs` on Node 24.
