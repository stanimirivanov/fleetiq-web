# System context

FleetIQ Web is an independent browser client. Operators open a workspace, authors load Studio as a separate build and both use the same rendering semantics. Use one repository and extract common packages only for proven shared responsibilities.

```text
Workspace and Studio
  → authorized browser contract over the same HTTPS origin
    → FleetIQ platform
      → definitions, role resolution and permission checks
      → coordinated current, history, alerts and evidence reads
      → authoritative PostgreSQL records and retained history
```

The target is a native application with optional renderer integrations. Define dashboards as portable, versioned data with a published schema. Express intent, input requirements, layout, navigation and interactions. Isolate renderer-specific extensions. A library's private object format cannot own the dashboard. Keep raw SQL, secrets, arbitrary code and server-issued credentials out of definitions.

Coordinate and deduplicate requests by authorized equipment scope and time. Preserve independent timestamps, coverage and identities. Group live subscriptions before scaling. The existing [single-property stream](https://github.com/stanimirivanov/fleetiq-platform/blob/main/docs/operations/property-live-updates.md) has process limits. One subscription per signal cannot meet the entire proposed workload on one process. Measure demand before adding storage.

## Identity and coexistence

Use the [browser contract](https://github.com/stanimirivanov/fleetiq-platform/blob/main/docs/operations/browser-identity.md). The server owns OIDC, sessions and grants. Serve the app and API behind the same HTTPS origin. Start M01 at the root of an isolated installation. Login returns to the fixed root. Parallel deployment later requires explicit routing, return handling, artifact admission and independent rollback. Do not silently change the original UI's landing path.

An optional manufacturer-only Grafana workspace needs its own approved login, delegated actor binding, private reader and signed connector. See [the identity decision](https://github.com/stanimirivanov/fleetiq-deploy/issues/240). Neither read-only embedding nor dashboard export grants data access. Production Grafana and customer embedding are out of scope for the first release.
