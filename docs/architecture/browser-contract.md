# Browser contract

Types and guards in [contract.ts](../../apps/workspace/contract.ts) are hand-derived from the [published platform contract](https://github.com/stanimirivanov/fleetiq-platform/blob/c031f3745d9d40e337ff213f26289d1757c670ec/contracts/http/dist/openapi.json). Run `node tools/check-contract.mjs /path/to/openapi.json` against that revision. The check fails on any changed bytes. Review changes, adapt guards and browser tests and update the pin together. Normal Web builds and tests require no checkout of other projects.

Serve the Web root and the FleetIQ API on the same HTTPS origin. Forward the complete `/api/v1/` prefix without rewriting it. A top-level login navigation goes to the platform's fixed login path. Its registered callback returns to the origin root. The platform owns session cookies and identity mapping. A session read validates the actor and absolute expiry. A 401 offers sign-in. Malformed results, denied access and service errors clear the workspace. Client time enforces the display deadline. Server checks remain authoritative.

Explicit logout sends a same-origin POST with the required CSRF marker. Only 204 confirms logout. Other responses leave data hidden and provide a retry. The app drops state before page restoration, rechecks restored pages, ignores superseded requests and signals confirmed sign-out to other open tabs. It stores only the display preference in local storage.

## Tenant and equipment reads

Request at most 25 tenants or assets at a time with the platform's exclusive `after` cursor. A choice is explicit. Only the exact `metadata.read` grant enables equipment reads. Every response is still subject to the platform's current authorization. Reject the entire page on a tenant mismatch. A 403 discards equipment and refreshes the tenant page without automatically retrying the denied request. A 401 ends the local session.

Back and forward navigation use opaque keys mapped to selections in memory for the active identity. Navigation refreshes the grants and re-reads the selected page. No tenant, asset or actor appears in the address. Reload, expiry, logout and restored documents require fresh selection. The catalogue is read-only.

## Saved traction dashboard

After selecting a tenant, use **Traction** on a row in Equipment. The entry requires explicit `metadata.read` and `dashboards.read`. The workspace loads the latest saved `traction` draft for that tenant. Use [the platform authoring API](https://github.com/stanimirivanov/fleetiq-platform/blob/43445e23a54ff8e9e4f4e8767902414d5f79ae77/docs/operations/saved-dashboards.md) for the initial save and subsequent revisions. Creation and editing do not imply read access.

Read all three document versions. Version 1 has implicit standard panels. Version 2 requires a width on every panel. Standard panels share a responsive grid. A wide panel occupies its own row. Never fill gaps by changing the saved order. At narrow widths either size takes a single column. The viewer and Studio preview share the panel rendering and scoped snapshot loader. A malformed document stops before telemetry reads.

For versions 1 and 2, with `telemetry.read`, Web requests one current snapshot per distinct property and version on the selected asset. At most four requests run at once. The saved order is retained. The time shown is UTC. Quality and freshness describe each independent snapshot. Pending work refers to the tenant projection. Missing, invalid, uncertain and unsupported readings remain distinct. A mismatched scope, malformed response or multiple current items cannot supply a value. Refresh reopens the latest draft and reloads all readings.

Switching tenant or equipment, ending the session and returning to the equipment list dispose the view. Denied reads clear the result and recheck tenant grants. The viewer is read-only. Each snapshot has its own timestamp. Streaming and activation are separate milestones.

Apply platform migration 0079 and deploy compatible readers before enabling version 2 writes. Update clients that enumerate grants before assigning the dashboard permissions. A separate HTTPS qualification covers cross-session reads. Keep the existing UI route independently selectable.

## Dashboard Studio

Build both artifacts with `pnpm build`. Route the workspace at `/` and Studio at `/studio/` with its compiled assets under `/studio/assets/`. The apps share the same authorized HTTPS origin, catalogue, session controls and panel renderer. The workspace bundle excludes the editor. Each app makes a fresh session check and requires explicit tenant and equipment selection. Sign-in still returns to the workspace. Development uses `pnpm dev:studio` for the separate Studio entry.

Opening Studio from the workspace requires `metadata.read` and `dashboards.read` for the selected tenant. The equipment type supplies exact supported signal references. Filter by identifier. The browser requests descriptive names and units for up to eight visible references at a time with four concurrent requests. If details are unavailable, it retains the exact identifier. A 403 clears the view. A preview of real observations also requires `telemetry.read`. Without it the preview shows placeholders. Each preview opens a new snapshot.

A missing traction draft can be created with `dashboards.create`. Existing drafts require `dashboards.edit` to change. Validate the title, panel labels, exact signal versions, width and order before saving. Keep 1–20 panels within 32 KiB. Legacy widths become explicit only on a changed save. Existing references outside the preview asset's type stay visible as unsupported. Saving changes the latest tenant draft. The editor does not publish or activate anything.

Use a same-origin JSON PUT with the CSRF marker for the next exact revision. Accept only a matching receipt. An uncertain result locks the draft for an identical retry or explicit reload. A conflict preserves the local draft until the author discards it. Changing tenant, refreshing tenant access, session loss and denied requests dispose the editor. An interrupted save may still have reached the server. Reopen the dashboard to confirm. Keep drafts and readings out of browser storage and URLs.

Deploy the compatible viewer before permitting Studio writes. Withdraw Studio routing and restore the last compatible viewer to recover. Preserve the platform revision stream. Routing, installed authentication and release admission belong to deployment.

## Equipment templates

Schema 3 repeats one panel group for up to eight ordered outgoing relationship types. Configure each position as a distinct versioned type. The selected asset must match the root type. The target must have the expected component type. A position with multiple candidates, a cycle, a reused target or a version mismatch blocks compatibility. Missing optional positions and sensors stay visible. The viewer checks the component’s supported properties, exact property definitions, value kinds, canonical units and active bindings. An empty unit means unitless. The limit is twenty panels and eighty expanded cells.

**Check another time** uses UTC instants for both physical time and recorded knowledge. Each inspection reads one bounded page of at most 100 relationships or bindings per snapshot. A continuation, scope mismatch or unsafe time leaves the result unverified. Installation intervals include their start and exclude their end. To identify a replacement, also look one millisecond before each distinct start at the same recorded cutoff. Show a predecessor only on a unique, adjacent match. This is a one-hop view. Multiple reads do not share a database transaction.

Historical checks show metadata only. At current time, request telemetry only after a compatible result and with independent access. Withhold values outside the installation or binding interval, beyond either cutoff, with a different binding revision or with an incompatible kind or source unit. No unit conversion is implied. A denial clears the view. Compatibility is a preview result for this target and time. Publication requires independent validation.

Apply migration 0080 and upgrade all readers before allowing schema 3 writes. Preserve immutable drafts and restore compatible readers on recovery.


## Studio equipment authoring

On an empty layout choose **Use motor template** to start with four required positions, two optional positions, winding temperature and optional voltage. **Repeat over components** preserves an existing layout’s labels, order and widths and starts from the selected root type. For other properties choose a kind and enter the canonical unit, leaving it blank for a unitless signal. Verify all IDs and versions against the intended equipment model. Position order controls group order. **Return to asset layout** removes equipment requirements after confirmation. Only an explicit save creates another revision.

**Preview** runs the current draft against five fixed synthetic configurations. No customer telemetry is read for these checks. Entering Studio still requires the existing tenant, catalogue and dashboard access. The replacement example switches at 12:00 UTC on 15 January 2026. **Check** followed by the equipment name uses the selected real asset and rechecks its metadata access before reporting a result. Telemetry still requires an independent grant. Reopening preview starts fresh. A blocked configuration can be saved as an editable draft. No publication or activation operation is available.

## Coordinated monitoring

For a saved version 1 or 2 dashboard choose **Start live**. The Workspace
deduplicates the exact signals and sends a protected same-origin POST to
`/api/v1/tenants/{tenant_id}/telemetry/query`. One frame supplies every
panel. A new live read starts one second after the last completes. A change
in projection generation replaces the frame. The clock comes from the
server. Live observations are snapshots and can miss intermediate changes.

**Pause** fixes the last 15 minutes ending just after the evaluation instant.
Both UTC inputs apply to every panel. The upper bound is exclusive and the
evaluation instant is the last millisecond inside the selection. **Zoom in**
halves the span at that end. Select a numeric interval or inspect one exact
millisecond to narrow all panels together. An empty window never falls back
to a current reading. **Resume live** leaves the fixed range. **Exit monitor**
returns to independent snapshots. Studio stays on its existing preview.

Columns are bounded by display width, milliseconds, 64 columns and each
signal's share of 2048 interpretations. Only good numeric observations with
matching units and kind contribute to extrema. Read exclusion counts alongside
empty and incomplete intervals. The newest eight retained matches expose
exact values, source identity, event basis, quality and binding revision.
Age uses the selected instant. Receipt offset can be negative. The displayed
freshness rule uses the same 30 second threshold as the original snapshot.

Changing selection cancels pending work. Hidden pages suspend reads, clear
evidence and revalidate on return. Connection failures and 429 back off from
two to thirty seconds. Reduce the interval or signal count if the server's
1 MiB limit persists. Manual refresh and reconnect read the same selection.
A paused view does not poll. It rechecks access on the next read, and session
expiry still clears the screen. A denial drops the selection. No telemetry or
time controls persist across sessions or appear in the URL.

### Monitoring a version 3 template

**Start live** also supports equipment templates. The original compatibility
inspection and Studio preview remain independent. Before each grouped read
the viewer rechecks metadata and resolves every active position and binding.
Live uses the Web clock at refresh start for effective time and recorded
knowledge. A historical selection uses the last included millisecond and
pins the metadata cutoff at selection time across retries. The platform
reports its separate frame evaluation clock. Delayed evidence can change a
reread. The recorded cutoff governs metadata, not a frozen telemetry archive.

Incomplete, overlapping or incompatible metadata blocks the whole query.
Optional absences stay visible. A denied read clears the selection. Only a
temporary failure triggers automatic backoff. Exact duplicate targets share
one series. Each eligible target carries the verified binding revision and
intersection of installation and binding intervals. The server filters before
aggregation. Web withholds mismatched readings, labels clipped columns and
shows the predecessor only when adjacency is established. Select an earlier
interval to inspect the preceding motor. No column merges two installations.

## Dashboard catalogue

The browser accepts schema 4 only over a closed responsive or portable layout. Each ordered presentation follows its binding through edits and role expansion. Studio and Workspace use the same coordinated reader. Unconfigured layouts retain the existing snapshot path. Instructions are text. The alert switch selects a separate authorized list.

Live shows a committed sample. Pause for a shared UTC range and move the time slider to inspect each chart's bucket. Zoom centers on the cursor when set. Blank columns contain no good samples. Numeric coordinates approximate the display only. Gauge classifications compare exact input against whole-unit display boundaries. The latest value stays labeled separately from the cursor. The table and timeline page through the newest eight exact changes returned per signal. Narrow the window for more. A busy millisecond can exceed that limit. Never infer an absence of other interpretations.

Roll out platform migration 0081 and compatible readers before saving catalogue revisions. Leave the compatible reader in service if authoring is disabled.

## Alert and interpretation review

A dashboard can include the tenant queue. It spans all equipment, starts with pending and firing phases and pages by opaque cursor. Use Refresh to start over. The queue is current at read time even on a historical chart. It requires alerts.read independently of telemetry. Studio is read-only. Workspace also requires alerts.acknowledge for an explicit PUT against the reviewed open lifecycle version. A conflict or uncertain result requires a fresh read. Acknowledgement annotates a transition and does not change the phase, notify equipment or silence delivery.

Review interpretation re-reads the exact authorized identity. Matching signal, binding, time, quality, interpretation and lineage are required. The server may withhold archived or missing evidence. Return to the same readings without changing the interval. A denied scope clears the dashboard. No private payload or causal inference is added.

## Shared investigations

Pause the monitor and optionally move the review cursor or focus one panel. Share investigation generates a link only when requested. A versioned URL fragment contains the tenant and asset IDs, exact traction dashboard revision (including panel order), half-open UTC window, equipment knowledge cutoff, optional cursor and optional panel index, role and physical asset. Anyone with the link can read these identifiers. No actor, credentials, interpretation payloads or measured values are included. Keep the link within the intended audience. Browser history and clipboard tools may retain copies.

Open it in a signed-in Workspace. If sign-in is needed, reopen the link after the fixed login callback. Workspace consumes the fragment without durable storage. The new session must discover the exact tenant and current grants (bounded to 20 pages of 100). Then it requests the exact asset, immutable dashboard revision and fresh telemetry. A missing focus never selects another position silently. The layout order and time stay pinned, while display width can change the bucket count. Metadata uses the shared knowledge cutoff until live mode resumes. Evidence is dynamic and subject to retention, corrections and current access. Alerts are always the current authorized queue. A link neither acknowledges an alert nor grants access. Exit clears the shared view.

## Reviewed distribution

Web consumes [platform #832](https://github.com/stanimirivanov/fleetiq-platform/pull/832). Upgrade action readers before granting the five new dashboard actions. Studio posts closed commands to the traction dashboard's `packages` resource using the existing authenticated reader and browser mutation guard. An unchanged saved equipment template with a required signal is eligible for independent review. The approver checks the public text and dependencies. Keep private details out of names, instructions and IDs. The change note and actor evidence stay local.

Publication binds the reviewed digest. Distribution requires a separate grant. The browser verifies the public manifest, publisher, revision and SHA-256 over exact UTF-8 bytes before download. Communicate the publisher and fingerprint over a separately authenticated channel. This transfer depends on that channel and the reviewers. It does not provide key-based signatures. Closing the review, changing the draft or leaving the equipment discards pending results.

### Customer adoption

Open **Customer packages** in Studio on the exact customer equipment. A local reviewer registers the verified publisher and digest. A different installer chooses the unchanged UTF-8 JSON file (1–60000 bytes). The client verifies the shape and hashes the exact bytes. Platform verifies approval and local compatibility again at installation and assignment. Installation leaves the viewer unchanged.

Assigners can compare the current and proposed requirements, explicitly activate, preview rollback to a previously selected compatible file or retire. The recent list shows up to 20 installations and 20 events. A stale change requires refresh and review. Equipment assignments apply to the authorized tenant reader group. Other equipment, draft edits and telemetry rights remain independent.

Open or refresh Workspace to read the current selection. Only a successful generation-zero response allows a draft lookup. A retired selection, denial or unavailable service never falls back to a draft. In-progress views keep their selected revision until reopened or refreshed. Version 1 investigation fragments keep the exact local draft. Version 2 appends the positive equipment assignment generation and requires a fresh exact match on both generation and revision. Neither link grants access or freezes observation history.

Install the merged server and upgrade viewers before activation. Stop changes and retire or roll back affected assignments to recover. Retain readers for historical selections. A legacy viewer would ignore assignments.

The Display controls in both apps affect current reading cards for this page only.
Recognized Celsius and Fahrenheit values (`degC`, `°C`, `degF`, `°F`) may
show an approximate two-decimal conversion alongside exact source evidence.
Text, withheld values and unsupported conversions stay in source form. Local
time includes the browser zone and offset alongside UTC. History, thresholds,
alerts, query bounds and investigation identities are independent of display
choices. Reload restores source units and UTC.

## Equipment layouts

Install Platform migration 0083 and the compatible server before this Web
pair. Upgrade all closed action readers before granting
`dashboards.personalize`. Readers of an assignment require dashboard and
metadata read. A missing or malformed layout response stops display. A denial
refreshes grants. Tenant, equipment and session changes discard drafts.

For each active assignment Workspace loads the customer layer. A caller with
assignment authority can set panel labels and widths. Separately authorized
users can set their own widths, which take precedence over the shared values.
Save one layer at a time. Saving refreshes the dashboard. Blank labels and
inherited widths track the underlying layer. Reset appends an empty revision.
The original installed manifest, signal definitions, telemetry rights and
investigation links remain unchanged. Shared investigations read the pinned
manufacturer assignment independently of the sender's presentation.
To recover, disable writes and retain the compatible Platform and history.

### Upgrades and recovery

Studio previews shared edits against the proposed package before an assignment
switch or rollback. The preview is advisory. Workspace compares each saved
field with its original manufacturer value and the current value on load.
Only a unique property ID and version with the same kind, unit, publisher and
equipment types can carry across releases. Panel order can change. Incoming
values win provisionally on conflict. Review shared conflicts in Customer
layout and private ones in My layout. Keep the saved field or accept the
incoming field. Edits without a safe match can only be dropped. Cancel
discards the preview. No history changes until save or reset.

Preview an earlier revision by number to reconcile it against today's active
assignment. Save appends a revision against the latest known layer revision,
assignment generation and digest. Assignment rollback is a separate Studio
operation. For an independent design, use Copy assigned layout to draft in
Studio after resolving shared conflicts. This copies the template and shared
fields into the editor without personal settings or an automatic save. Saving
uses ordinary draft rights and changes the tenant's local traction draft for
unassigned equipment. The installed package stays intact.

### Traction diagram

The coordinated monitor recognizes the built-in version 1 locomotive and
motor types with all four or six version 1 positions from `motor.1` in order.
Other templates retain the panel grid. The schematic is a fixed source asset.
Labels and package data supply text only. Position numbers describe roles,
not a measured axle location. The equipment resolver verifies the installation
at the monitor's effective and recorded cutoffs. The diagram makes no requests.

Each position summarizes the first eligible panel in template order. It uses
the latest verified reading in source units, or the newest in the paused
range, independently of the review cursor. Quality, freshness, projection
delay and missing or withheld data stay visible. A disabled position has no
verified binding. Select a motor to inspect all its panels. Back to diagram
restores the grid and keyboard focus. A selection change, binding replacement
or interruption clears the drill-down. This local filter leaves saved panel
focus, shared links and query bounds unchanged.

## One-way Grafana layout export

Install [Platform #843](https://github.com/stanimirivanov/fleetiq-platform/pull/843)
before upgrading Studio. An authorized publisher's distributor can open
**Review and publish** on an unchanged, published equipment revision,
choose **Preview Grafana layout**, review the list and choose
**Download Grafana JSON**. Both steps request `export_pinned` for the
revision and digest. Current dashboard read and distribution grants are
required. Each response must match the publisher, revision, exact file
SHA-256 and portable schema. A conflict requires refreshing evidence.
Closing the release or editing the draft cancels pending work.

The separate file is a [Grafana Classic dashboard](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/view-dashboard-json-model/)
for offline review. It contains the public title, publisher, revision,
source digest, role and signal requirements, labels, units and presentation.
The digest identifies the source package. It does not sign the converted
file. Review public content before transfer. Use **Export package** for
FleetIQ installations, approvals, assignments and rollback.

| FleetIQ | Grafana layout |
| --- | --- |
| Single value, trend, table | Stat, time series, table |
| Gauge | Numeric range and absolute warning and critical bands |
| Status, event timeline | Explicit text placeholder |
| Position order, standard or wide width | New row per role, 12 or 24 grid columns |
| Alerts, instructions, schematics, quality, evidence, navigation, personal and customer changes | Remain in FleetIQ |

Roles describe template positions, including optional ones. Export never
resolves physical equipment. Only plain labels, identifiers and units from
the supported character set can be converted. Markup, variable expressions
and unsupported punctuation block conversion. The original package is
unaffected. Every layout starts with a visible disconnected notice. Signal
panels have one hidden empty target because Grafana 13.4.1 can fill a missing
target with random sample values. Keep the target disabled. There are no
data queries, FleetIQ addresses, tokens, asset bindings or links. Never
use this layout for operational decisions.

The browser never contacts Grafana. No customer embedding, hosted login,
reader or signed connector is enabled. Reverting Studio removes the
download action. Delete imported copies separately. Revoking a permission
prevents another download and cannot recall an offline file. See the
[separate identity prerequisite](https://github.com/stanimirivanov/fleetiq-deploy/issues/240).
