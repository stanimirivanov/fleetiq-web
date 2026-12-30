# Browser contract

Types and guards in [contract.ts](../../apps/workspace/contract.ts) are hand-derived from the [published platform contract](https://github.com/stanimirivanov/fleetiq-platform/blob/08c4464fb3c497f1837b59163f70b330cc797c75/contracts/http/dist/openapi.json). Run `node tools/check-contract.mjs /path/to/openapi.json` against that revision. The check fails on any changed bytes. Review changes, adapt guards and browser tests and update the pin together. Normal Web builds and tests require no checkout of other projects.

Serve the Web root and the FleetIQ API on the same HTTPS origin. Forward the complete `/api/v1/` prefix without rewriting it. A top-level login navigation goes to the platform's fixed login path. Its registered callback returns to the origin root. The platform owns session cookies and identity mapping. A session read validates the actor and absolute expiry. A 401 offers sign-in. Malformed results, denied access and service errors clear the workspace. Client time enforces the display deadline. Server checks remain authoritative.

Explicit logout sends a same-origin POST with the required CSRF marker. Only 204 confirms logout. Other responses leave data hidden and provide a retry. The app drops state before page restoration, rechecks restored pages, ignores superseded requests and signals confirmed sign-out to other open tabs. It stores only the display preference in local storage.

## Tenant and equipment reads

Request at most 25 tenants or assets at a time with the platform's exclusive `after` cursor. A choice is explicit. Only the exact `metadata.read` grant enables equipment reads. Every response is still subject to the platform's current authorization. Reject the entire page on a tenant mismatch. A 403 discards equipment and refreshes the tenant page without automatically retrying the denied request. A 401 ends the local session.

Back and forward navigation use opaque keys mapped to selections in memory for the active identity. Navigation refreshes the grants and re-reads the selected page. No tenant, asset or actor appears in the address. Reload, expiry, logout and restored documents require fresh selection. The catalogue is read-only.

## Saved traction dashboard

After selecting a tenant, use **Traction** on a row in Equipment. The entry requires explicit `metadata.read` and `dashboards.read`. The workspace loads the latest saved `traction` draft for that tenant. Use [the platform authoring API](https://github.com/stanimirivanov/fleetiq-platform/blob/08c4464fb3c497f1837b59163f70b330cc797c75/docs/operations/saved-dashboards.md) for the initial save and subsequent revisions. Creation and editing do not imply read access.

Read both document versions. Version 1 has implicit standard panels. Version 2 requires a width on every panel. Standard panels share a responsive grid. A wide panel occupies its own row. Never fill gaps by changing the saved order. At narrow widths either size takes a single column. The viewer and Studio preview share the panel rendering and scoped snapshot loader. A malformed document stops before telemetry reads.

With `telemetry.read`, Web requests one current snapshot per distinct property and version on the selected asset. At most four requests run at once. The saved order is retained. The time shown is UTC. Quality and freshness describe each independent snapshot. Pending work refers to the tenant projection. Missing, invalid, uncertain and unsupported readings remain distinct. A mismatched scope, malformed response or multiple current items cannot supply a value. Refresh reopens the latest draft and reloads all readings.

Switching tenant or equipment, ending the session and returning to the equipment list dispose the view. Denied reads clear the result and recheck tenant grants. The viewer is read-only. Each snapshot has its own timestamp. Streaming and activation are separate milestones.

Apply platform migration 0079 and deploy compatible readers before enabling version 2 writes. Update clients that enumerate grants before assigning the dashboard permissions. A separate HTTPS qualification covers cross-session reads. Keep the existing UI route independently selectable.
