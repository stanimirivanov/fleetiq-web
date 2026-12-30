# Isolated HTTPS qualification and rollout handoff

The opt-in test runs the production Web builds against a real platform process and disposable PostgreSQL. The identity provider, accounts, equipment and telemetry are synthetic. The test never selects a deployed installation. Web CI runs independent contract fixtures. Run this exercise when changing the session, routing, catalogue, dashboard, readings or platform pin.

## Repeat the test

Use an isolated Linux development host with a local Docker Engine on the standard Unix socket, OpenSSL, NSS `certutil`, Node 24, Corepack and the platform Rust toolchain. The test binds ephemeral loopback ports and provides a synthetic account chooser. Keep this environment private. The identity fixture has an in-memory adapter and intentionally short lifetimes.

1. Prepare a clean [platform revision](https://github.com/stanimirivanov/fleetiq-platform/commit/c031f3745d9d40e337ff213f26289d1757c670ec). Build `cargo build --locked --bin fleetiq-server` there. Set `FLEETIQ_TEST_SERVER` to the absolute path of the resulting executable.
2. In Web, run `node tools/check-contract.mjs /path/to/platform/contracts/http/dist/openapi.json`. Review the [consumer contract](browser-contract.md) if the pin differs.
3. Run `pnpm install --frozen-lockfile`, `pnpm exec playwright install --with-deps chromium --only-shell` and `pnpm verify`. Preload the exact PostgreSQL image below. The runner refuses to pull another image.
4. Run `pnpm qualify`. This builds both apps once, checks the legacy authoring API and viewer, then runs the Studio, equipment and distribution exercises in fresh installations. Each process creates a temporary CA, separate browser home and trust database, temporary issuer keys and credentials, a loopback gateway, a local platform and an empty tmpfs-backed database. It bootstraps the installer, then uses authenticated HTTP for provisioning. Chromium uses normal certificate verification. Check all four cleanup lines and the final exit code. After an abnormal host interruption, inspect remaining temporary resources for this particular run before removal.

```sh
docker pull postgres@sha256:1a0c23d53c1ad77468c8653fa6eed4f4105cfbef9e6f027bc1dfeb16949a8c29
```

The runner supplies a fresh database URL and generated settings directly to child processes. It needs no user account, existing identity provider or customer data. It reports stages and counts. Keep credentials, authorization URLs, cookies, browser traces and database contents out of results.

## M10 offline Grafana qualification

[Web #77](https://github.com/stanimirivanov/fleetiq-web/issues/77) exercises the
[Studio build at afac9ae](https://github.com/stanimirivanov/fleetiq-web/tree/afac9aeabd7dbf08c5e86130c47c9dc7fa97e5f1/apps)
with [Platform c031f37](https://github.com/stanimirivanov/fleetiq-platform/commit/c031f3745d9d40e337ff213f26289d1757c670ec)
and its matching contract. The local run used Node 24.22.3, pnpm 12.16.1,
Playwright 1.65.1 and Chromium 159.0.8154.6. The test binary had SHA-256
`ef80619f6d1ee1117c2012f6daeaa8b16ad52c29f6f0fd3198572f82513e3bf3`.
The digest identifies this build only.

### Repeat the import

Follow the setup above. The distribution journey in `pnpm qualify` now
checks two additional Studio downloads without starting Grafana. To also
check the files inside Grafana, preload both pinned images and run the
following from the Web repository root with `FLEETIQ_TEST_SERVER` set.

```sh
docker pull grafana/grafana@sha256:5733544633c2af3000acf7cb689848aaa9a87f8562d15e3f27b3f0f1341263a7
docker pull mcr.microsoft.com/playwright:v1.64.1-noble@sha256:47b510dd9230bf0b9bfc9b20102241e577ea7a99334ab4c3ca19f19770e9b8ea
pnpm qualify:grafana
```

The [runner](../../tools/qualification/grafana.mjs) repeats the HTTPS
distribution journey. It sends exactly the two downloaded JSON strings to a
separate [browser driver](../../tools/qualification/grafana-browser.mjs) on
stdin. Grafana listens on loopback in an isolated network namespace with no
published ports. The driver shares only that network and uses the local
locked Playwright modules, matching Linux headless shell and test script
mounted read-only. The driver image supplies system libraries. It has no
FleetIQ browser session. Grafana uses a fresh password and memory-backed
storage. Check for the Grafana and database cleanup lines. After an interrupted
run inspect the matching `web-grafana-<random>` pair before removing leftovers.

### Observed results and limits

- A distributor downloaded the two published releases through Studio. Each
  retained the public publisher, revision and source SHA-256. The fixture
  checked six positions in order, two panels per row, field versions, optional
  flags, labels and units. Revision 1 had 12 stats. Revision 2 had six gauges
  with range 0–100 and bands at 70 and 90, plus six voltage trends. Instructions
  stayed in FleetIQ. See the [mapping and exclusions](browser-contract.md#one-way-grafana-layout-export).
- Grafana OSS 13.4.1 accepted both Classic dashboards through
  `POST /api/dashboards/db`. Readback preserved panel types, settings, grid
  and hidden targets. Chromium displayed every title and the disconnected
  notice. It showed no numeric readings and sent zero data-source query or
  proxy requests. A separate control with empty target lists displayed
  12 random values on revision 1. Checking network traffic alone missed them.
  Each imported dashboard was deleted and a subsequent GET returned 404.
- Revoking distribution while a preview remained open returned 403 on
  download, cleared the preview and produced no file. Native approval, upload,
  customer and personal changes, assignment rollback and reopening the earlier
  investigation still worked. Revocation cannot recall files already shared.

### Rollout and outstanding work

Roll out the [additive Platform operation](https://github.com/stanimirivanov/fleetiq-platform/pull/843)
before [Studio](https://github.com/stanimirivanov/fleetiq-web/pull/78).
Roll back Studio first and remove imported copies independently. No data
migration, runtime Grafana dependency or live connection is required.

Keep [M08 installed qualification](https://github.com/stanimirivanov/fleetiq-web/milestone/9)
and [M10](https://github.com/stanimirivanov/fleetiq-web/milestone/11) open.
Manufacturer-only analysis requires the [identity decision](https://github.com/stanimirivanov/fleetiq-deploy/issues/240),
then Platform's [delegation](https://github.com/stanimirivanov/fleetiq-platform/issues/812)
and [private reader](https://github.com/stanimirivanov/fleetiq-platform/issues/813).
Deployment owns the [signed connector](https://github.com/stanimirivanov/fleetiq-deploy/issues/241)
and [installed verification](https://github.com/stanimirivanov/fleetiq-deploy/issues/242).
Live result parity, separation across tenants, delegated revocation and
connector rollback remain unverified. Customer embedding remains disabled.

## M09 layout and schematic qualification

[Web #71](https://github.com/stanimirivanov/fleetiq-web/issues/71) extends
the equipment and distribution journeys. Rebuild and run `pnpm qualify`
as above. To isolate one journey, use `node tools/qualification/run.mjs --equipment` or `node tools/qualification/run.mjs --distribution`.

| Component | Source used for the exercise |
| --- | --- |
| Platform server and migration 0083 | [3add436](https://github.com/stanimirivanov/fleetiq-platform/commit/3add4368e06e542b9543d5a7c6af43ff5d14b676) |
| Workspace layers | [3a828f1](https://github.com/stanimirivanov/fleetiq-web/commit/3a828f19d2afe2a33ecae3f4f27e3055646b28ae) |
| Studio preview and Workspace reconciliation | [efedc61](https://github.com/stanimirivanov/fleetiq-web/commit/efedc610979d0d6445837578b8d0000b96d8d478) |
| Web build including the traction schematic | [1db965f](https://github.com/stanimirivanov/fleetiq-web/commit/1db965f551f64124beb51c10958ba1eda941c4d0) |

The local debug server came from the identical tree of Platform PR 841.
Its SHA-256 was `afb8683ebe3ea4a16a80dbeab7c00dd5f1febd76e27f09bd665d82297ba389d0`.
The HTTP contract matched `777d1f4d4b94c7dd89b2fac54bb03fadd5758e48f834455aa6c0172d81eba0c5`.

### Observed results

All four `pnpm qualify` journeys passed with Chromium 159.0.8154.6.
Each run removed its temporary database and browser trust. The two
extended journeys verified the following behavior.

1. In north, open LOC-417 and pause at the half-open UTC window
   [500,1101) in epoch milliseconds. Motor 1 shows the same good, fresh
   87 degC reading as the panel. Keyboard inspection opens the two panels
   for M-417-1. Returning restores 12 panels, the time bound and focus.
   A connection failure removes the schematic until recovery.
2. In south, assignment authority alone cannot access the personal layer.
   Save a customer winding label and wide voltage panel. Grant
   `dashboards.personalize` separately to two actors. The viewer can
   override both widths. The customer's personal layer remains empty.
3. Preview revision 2 with a competing manufacturer label. The shared
   width survives. The customer administrator must choose a label before
   saving the shared layer. Reset it and restore revision 1 as revision 4. Both
   original assignment manifests and digests still match the exports.
4. Reset and restore the viewer's personal revision 1 as revision 3.
   Share the paused investigation, then roll back the assignment to
   release 1. The link still displays the original release 2 without
   either user's edits. Revoke personalization during editing. The next
   save clears the layout, a private read returns 403 and refreshing
   equipment restores shared access alone.

### Rollout and recovery

Platform owns the [migration and API](https://github.com/stanimirivanov/fleetiq-platform/blob/3add4368e06e542b9543d5a7c6af43ff5d14b676/docs/operations/saved-dashboards.md#assigned-layouts).
Allow a maintenance window for exclusive locks and scans of grants and audit
history. Apply 0083, upgrade servers, then deploy the compatible Web pair.
Upgrade all strict action readers before adding personalization grants.
To recover, disable new writes and grants and retain compatible readers
and revision history. Older action decoders need a forward fix once the
new action has entered history. See [layout recovery](browser-contract.md#upgrades-and-recovery)
for edits and assignment rollback.

The drawing supports the documented [traction roles](browser-contract.md#traction-diagram).
This exercise uses synthetic accounts and a local HTTPS installation.
[The M08 installed hold](m08.md) remains in force. Deployment owns a new
candidate, browser and capacity checks, the 24-hour run and installed
rollback evidence before release consideration.

## M07 offline package transfer

[Issue 53](https://github.com/stanimirivanov/fleetiq-web/issues/53) exercises
the [release controls](https://github.com/stanimirivanov/fleetiq-web/pull/54)
and [customer workflow](https://github.com/stanimirivanov/fleetiq-web/commit/765955c32cce1bbb8bbd29d2473a6236bb6fc8a4)
using the [platform package API](https://github.com/stanimirivanov/fleetiq-platform/commit/6f00a79c53ce24b63d8d06752d42a6c91e29b2f7).
After the build, repeat the fourth journey alone with
`node tools/qualification/run.mjs --distribution`. Use the same binary and
environment as above.

| Tenant | Synthetic identity | Responsibility |
| --- | --- | --- |
| north | installer | Provision both tenants, author, publish and export in north |
| north | reviewer | Check the saved template and public content independently |
| south | viewer | Approve a publisher fingerprint and open the assigned dashboard |
| south | customer | Inspect, install, activate and roll back on selected equipment |

The fixture creates matching local equipment IDs in both tenants. Only
north receives observations. The north reviewer and customer installer
must each get HTTP 403 for a selection in the opposite tenant. Neither
tenant needs a network connection to the other for file transfer.

1. Save a six-position template without telemetry access. Review and
   publish revision 1. Download the exact JSON file, compare the SHA-256
   with the separate source evidence and check the public field set.
2. Reject a file before approval, the approved file on ambiguous LOC-423
   and a file changed by one space. Install the original on LOC-417.
   Workspace must still report no saved dashboard until activation.
3. Save revision 2 with presentation settings, review again and transfer
   its new fingerprint. Confirm the customer still sees revision 1 after
   installation. Activate revision 2, open the 12 panels and save a
   paused investigation link. The north reading must be absent.
4. Preview both definitions and roll back to revision 1 at generation 3.
   Open the earlier link at generation 2 under a fresh session. The source
   and neighboring equipment remain unassigned.

The test uses two tenants on one disposable HTTPS service. The browser
downloads and uploads local bytes. Separate synthetic sessions simulate
the authenticated fingerprint channel. Production operators must establish
that channel independently. No deployed installation, signing keys or
physical transfer media are qualified here. For rollout and recovery see
[customer adoption](browser-contract.md#customer-adoption).

## M06 incident and handoff

[Issue 46](https://github.com/stanimirivanov/fleetiq-web/issues/46) extends the
equipment journey in `pnpm qualify`. To repeat just that journey, build with
`pnpm build` and run `node tools/qualification/run.mjs --equipment` with the
same server variable. Original evidence used [platform 7862755](https://github.com/stanimirivanov/fleetiq-platform/commit/786275580454ed45adc1f6225a1d667755ddb3d1) and the UI delivered
through [PR 49](https://github.com/stanimirivanov/fleetiq-web/pull/49) with
the knowledge-cutoff correction in this change.

- After the original equipment and load checks the installer signs in afresh.
  Studio previews and saves revision 2 across six roles. Its six signal views
  expand to 36 panels. Instructions and the current tenant alert list complete
  the catalogue. Preview has no acknowledgement action.
- A separately signed-in viewer pauses LOC-417 and narrows from [1080,1101)
  to [1090,1091) UTC milliseconds since the epoch. Motor M-417-1 has a
  92 degC uncertain observation, received 2010 ms later. The exact
  interpretation is checked over HTTPS. Delay alone cannot identify its cause.
- The [alert fixture](../../tools/qualification/incident.sql) seeds a separate
  synthetic evaluation and firing transition. The viewer acknowledges version
  1 through the platform API. Another account sees the retained receipt and
  unchanged firing phase. This exercises queue, detail and acknowledgement.
  It does not qualify rule evaluation, notification delivery or causality.
- The reviewer opens the generated link with independent grants. The first
  query is historical. Check revision, focus, interval, reading, equipment
  knowledge time across refresh and interpretation. After revocation expect
  HTTP 403, removal of readings and denial on reopening. Separately, the
  original delayed-data journey verifies that ordinary zoom can include new
  evidence. Only a shared investigation holds its cutoff across window changes.
- Use migration 0081 and compatible readers before enabling catalogue writes.
  To recover, stop those writes and keep a compatible reader for stored
  revisions. Existing acknowledgements remain in platform history. Operational
  identity, retention policy and installed routing still need qualification.

## M05 coordinated telemetry evidence

[Issue 39](https://github.com/stanimirivanov/fleetiq-web/issues/39) exercised
[the production builds at 657be23](https://github.com/stanimirivanov/fleetiq-web/tree/657be23408d6515e3a3cb0172e4199e77f935cb2/apps)
against [platform ce01e28](https://github.com/stanimirivanov/fleetiq-platform/commit/ce01e285d7d92bb35c14709090cc7aa39c62314b).
The three HTTPS journeys passed and removed their disposable databases and
browser trust stores. Repeat the connected monitor and load checks with
`node tools/qualification/run.mjs --equipment` after building both applications.

### Connected viewer

- LOC-417 resolved 12 signals in one frame. **Pause** selected a common empty
  interval. Every panel withheld current values. Selecting [500, 1101) ms
  since the Unix epoch showed 87 degC with a 900 ms receipt offset.
- The [delayed fixture](../../tools/qualification/delayed.sql) inserted 176
  earlier observations and rebuilt current state while the view was paused.
  The view held its selection. Zooming to [800, 1101) returned the newest
  170 of 177 interpretations with incomplete coverage. The next zoom to
  [950, 1101) returned all 127 matches and reported the projection restart.
  The uncertain 92 degC reading remained inspectable at 1090 ms with a
  2010 ms receipt offset. It was excluded from the maximum of 87 degC.
- The [journey](../../tools/qualification/monitor.mjs) dropped one request
  through Playwright. The viewer removed readings, recovered the paused
  millisecond automatically and resumed live at 87 degC. Revoking telemetry
  independently produced 403 and removed the monitor.
- LOC-420 switched motors at 12:00 UTC on 15 January 2026. A window crossing
  that instant showed the predecessor and the clipping boundary. The 99 degC
  sample from before installation stayed hidden.

### Local load

A Linux host with an Intel Core i7-12800H, 20 logical CPUs and 30 GiB of RAM
ran Node 24.22.3, pnpm 12.16.1, Chromium 159.0.8154.6, PostgreSQL 18.6 in a
temporary Docker filesystem and a locked development build with Rust debug
information disabled. All traffic used loopback HTTPS. In one run, opening
the live monitor took 148 ms and the two zoom actions took 217 and
159 ms from Playwright action start through visible frame status.

The [fixture](../../tools/qualification/load.sql) populated two signals on
each of 50 additional motors with one reading per signal. The [load
exercise](../../tools/qualification/load.mjs) used ten separate browser
sessions for the same synthetic viewer. Each session requested the same 100
live signals five times sequentially, then five times simultaneously. There
was no think time. Concurrency is offered client work. Each request checked
all 100 identities, values and event times. Timings include JSON validation
and any retries. Percentiles use nearest ranks. Only HTTP 429 was retried,
up to five times with exponential delays starting at 200 ms plus a per-client
and per-request offset. This test schedule is separate from the Workspace
retry policy.

| Offered requests at once | Completed | Terminal failures | 429 responses | p50 ms | p95 ms | Maximum ms | Wall ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 50 | 0 | 2 | 34 | 111 | 409 | 531 |
| 50 | 50 | 0 | 39 | 398 | 907 | 933 | 935 |

Before [platform #828](https://github.com/stanimirivanov/fleetiq-platform/pull/828),
two fresh ten-session runs each had four HTTP 500 responses in 50 reads.
PostgreSQL cancelled the live query at the two-second deadline. One slow
plan repeated both history and binding scans 28,000 times. Looking up
authorized current keys first reduced each to 100 lookups in the measured
plan. The corrected build retained the same deadlines and admission limits.

This short run does not establish sustained throughput, browser rendering
for 50 viewers, remote fleet latency or the M08 soak. Install the corrected
server before enabling monitoring. Roll back the Web bundle first. Monitoring
adds no migration or grants and leaves the existing UI route in place.

| Artifact | SHA-256 |
| --- | --- |
| Server | `5d7532964a5b9bed75ced978756d29930fcbe28c01fc850445775c5e897241dd` |
| Workspace JavaScript | `858ee352203384856f4285a9e6b23ff34e4f7bffae2df6c0e21057c1d6e61a12` |
| Studio JavaScript | `270015d0f8abdc416a0c8058120fda2f906881561435f31105db9d29c03f9f5a` |
| Published OpenAPI | `e4bdd0a5f5a74d6c945d2c385bfec3ba847a44e067706cec42beb746701d7e98` |

## M04 equipment template evidence

[Issue 33](https://github.com/stanimirivanov/fleetiq-web/issues/33) exercises [both applications at 5d11161](https://github.com/stanimirivanov/fleetiq-web/tree/5d1116167fb94adf18a8eb869422f0bb793b4c20/apps) with the [M04 platform](https://github.com/stanimirivanov/fleetiq-platform/commit/43445e23a54ff8e9e4f4e8767902414d5f79ae77), Node 24.22.3, pnpm 12.16.1, Chromium 159.0.8154.6 and PostgreSQL 18.6. The server used a locked development build with debug information disabled. Repeat just this journey after building with `node tools/qualification/run.mjs --equipment`.

The installer provisions five locomotives, thirty physical motors, position types, installations and signal bindings through authenticated HTTP. Only the local disposable database receives [synthetic history](../../tools/qualification/equipment.sql). The real server rebuilds its current projection. A specialist without telemetry access checks the real fixture, changes a label and saves and reopens revision 1. A separate viewer uses the same revision across all targets.

| Target | Observed result |
| --- | --- |
| LOC-417 | Six motors, twelve panels and a winding reading of 87. Revoking metadata access returns 403 on refresh and removes the report and readings. |
| LOC-418 | Four motors, eight panels and two explicitly absent optional positions. |
| LOC-419 | One absent optional voltage sensor. The remaining requirements are compatible. |
| LOC-420 | The old installation ends at 12:00 UTC on 15 January 2026. One millisecond earlier it is still active. At the boundary the successor is shown. Its pre-installation reading of 99 is withheld. A recorded cutoff before commissioning makes required positions absent. |
| LOC-423 | Two outgoing edges claim position one. The result is incompatible. Neither the overlap nor historical checks request current readings. |

| Artifact | Local SHA-256 |
| --- | --- |
| Workspace JavaScript | `434f7eb7377501c48f1160a2ae5d3dcba617fa6bd5e5324236234f06b6d41cf3` |
| Studio JavaScript | `507b4351228906ab332f3ead528b6df86233001a6fc5c6f9ade8496fbb0d7632` |
| Platform server | `80c14403c8adacd9069eb235c8429dd06cfafddcbdd9d3815eee39f0079a340b` |
| Published OpenAPI | `87699ff41ffb67fa0f40fc67b79241195f03ec8153c153a2e7167103f28cbd82` |

This checks one-hop roles within a single page at selected instants. Historical telemetry, operational publishing and real installation performance remain outside M04.

## M03 Studio evidence

[Issue 27](https://github.com/stanimirivanov/fleetiq-web/issues/27) exercised [both applications at 3659d65](https://github.com/stanimirivanov/fleetiq-web/tree/3659d6543cb36b2094a797d6456ff45208616185/apps) with [the M03 source tree](https://github.com/stanimirivanov/fleetiq-platform/commit/08c4464fb3c497f1837b59163f70b330cc797c75), Node 24.22.3, pnpm 12.16.1, Chromium 159.0.8154.6 and PostgreSQL 18.6. The local server used a locked development build with debug information disabled. Run `node tools/qualification/run.mjs --studio` after building to repeat just the [Studio journey](../../tools/qualification/studio.mjs).

| Artifact | Local SHA-256 |
| --- | --- |
| Viewer JavaScript | `d2f041c57b2dd9fafc1fca776d2883ac96d3d5c441642596444deebd541bd35b` |
| Studio JavaScript | `5417f0668462d00705217d02b45f5e9f660de929c8d912e81d532780fadf6d92` |
| Platform server | `855d86e40f45ffe7f96059020cdcd8b03de6d2295eca8ab135c9b42099d3b2fa` |
| Published OpenAPI | `4162a4cd9ef5c07eedcfbbbcad57d4cec0096dcf8ff311c5e90521f6d6f5e7a9` |

| Check | Observed result |
| --- | --- |
| First save | The installer followed Open Studio, selected the north locomotive, added two supported signals and compared narrow and wide previews. The first protected PUT saved two standard panels. |
| Successor | Reloading Studio recovered revision 1. The installer moved the winding panel first, renamed it, selected full width, changed the title and saved revision 2 without a rebuild. |
| Independent viewer | A fresh viewer reopened revision 2, checked the full-width first row and matched the unsaved preview for order, labels, signal versions, values, units, quality, freshness, observation times and time basis. Each request has its own evaluation instant. Both original revision bodies and the author were verified via GET. |
| Isolation | South had no saved draft. Revoking the installer’s edit grant returned 403 on revision 3 and cleared the editor. Restoring access reopened editable revision 2. |
| Compatibility | The separate schema 1 journey still passed with the M03 server and viewer. Both runs removed their temporary database and browser trust. |

This exercise covers the tenant traction draft and synthetic history described below. It does not qualify equipment templates, multi-dashboard publishing, real provider infrastructure, live ingestion or an installed release.

## M02 dashboard evidence

[Issue 20](https://github.com/stanimirivanov/fleetiq-web/issues/20) exercised the [production workspace](https://github.com/stanimirivanov/fleetiq-web/tree/bb956d86b6caf09b1d4c8275e23acf13f33638cb/apps/workspace) with [the M02 server](https://github.com/stanimirivanov/fleetiq-platform/commit/6d5df229a9a18724a2b1fab37cff18afbc43e7aa). The run used Node 24.22.3, pnpm 12.16.1, Chromium 159.0.8154.6 and PostgreSQL 18.6. The server used a locked development build with debug information disabled. Hashes identify the local artifacts.

| Artifact | SHA-256 |
| --- | --- |
| Web JavaScript | `7f73bc94a412a6185fd14948dd1aa889dcaf56d70ba760bcc91179288e87d95c` |
| Platform server | `79facfe3894e0ba5648a065c0709713a8d60ac814629815f485fa520934a3e4f` |
| Published OpenAPI | `ef1eee780c70e7962f280efb46bf20dc0c27f749a7b29919c46156f76832b05e` |

After HTTP provisioning, the runner inserts [two synthetic observations and their history](../../tools/qualification/traction.sql) into its own disposable database. It runs the server's `rebuild-current` command for the north tenant. This covers projection, authorized reads and display. Device transport, signal decoding and live updates are outside this test. Never apply the fixture to an installation.

| Check | Observed result |
| --- | --- |
| Persistence | The installer saved revisions 1 and 2 through authorized browser PUTs. A viewer in a separate browser context could still read revision 1. Opening Traction showed the second title and both panels in order. |
| Evidence | Voltage was 750 volt with good quality. Winding temperature was 83 degC with uncertain quality. Both readings were stale by design. The browser matched the actual current responses for values, units, quality, freshness, observation times, time basis and evaluation times. |
| Tenant change | The south tenant had dashboard read access and no saved definition. The north readings disappeared. Revoking south equipment access produced 403 and removed the row. |
| Permission change | Revoking north telemetry access produced 403 on refresh and cleared the readings. The viewer could reopen revision 2 with a permission message. Restoring the grant and refreshing tenants recovered both readings. |
| Session change | Natural expiry cleared the view and returned 401. A fresh viewer reopened revision 2 with matching evidence. Signing out cleared both readings and returned 401 on a session check. |
| Cleanup | The runner removed the temporary container and trust directory. |

## M01 session evidence

The exercise in [issue 12](https://github.com/stanimirivanov/fleetiq-web/issues/12) used the unchanged [Web application at 0947788](https://github.com/stanimirivanov/fleetiq-web/tree/09477887c5c62477d490ce6ec785ee2456facea4/apps/workspace), [the earlier platform revision](https://github.com/stanimirivanov/fleetiq-platform/commit/b25780e4876ac1e74351a65d2fc0253ea994bd1d) built from a clean Git archive with Cargo locked offline and dev debug information disabled, Node 24.22.3, Chromium 159.0.8154.6 and PostgreSQL 18.6. SHA-256 values identify the local artifacts. Compiler and build environment changes may change these bytes.

| Artifact | SHA-256 |
| --- | --- |
| Web JavaScript | `4da2be4ac7c806f260e5e10ffd9b1f750f19485407ad80032bb6741e7918b333` |
| Platform server | `f13ab75bb06e09b0c2bf21a3f52daf7270ef5ecf0589ca0215d67cc43848768d` |
| Published OpenAPI | `33d3944ed75d69178ada29317253ff84968f8d69d73eeb1e06ff0804f378b7b9` |

| Check | Result |
| --- | --- |
| Browser sign-in | Two synthetic identities completed the authorization code flow. The session endpoint returned 200. |
| Tenant separation | Two tenants had one distinct asset each. Switching changed the visible row. |
| Revocation | The installer removed one read grant. The next asset request returned 403, cleared the row and refreshed grants. The remaining tenant still loaded. |
| Natural expiry | The short-lived identity expired. Web removed the equipment and the real session endpoint returned 401. |
| Explicit logout | A separate fresh session signed out, showed sign-in and returned 401 on a subsequent session request. |
| Cleanup | The server stopped, the disposable container was absent and the temporary trust directory was removed. |

## Deployment owner and recovery

At [deployment c2aad64](https://github.com/stanimirivanov/fleetiq-deploy/tree/c2aad64891586fb470d7fc3ae6ccfad7ba51f352/local) the artifact lock still selects fleetiq-ui. The edge image copies its `apps/web/dist` into `/srv`. The gateway forwards the API and serves the original UI at the root. This exercise runs independently of that installation. No existing image, lock, origin, provider registration or routing was changed.

1. Web supplies separately built `apps/workspace/dist` and `apps/studio/dist` artifacts, provenance and a compatibility pin. Serve the viewer at the trial origin root and Studio under `/studio/` as specified in the [browser contract](browser-contract.md#dashboard-studio). Exclude evaluation bundles and test tooling. The platform owner maintains the compatible API, origin and browser callback rules.
2. Deployment owns optional admission and routing. Preserve the existing default root. A parallel trial can use a separate HTTPS origin with its own configured platform listener, same-origin API and registered `/api/v1/auth/callback`. The platform redirects to the root. Sharing the current listener or prefixing the entire trial requires an explicit design for origin validation, callback destination and static paths.
3. Before admission, verify both frontends on their intended origins, session and tenant isolation, independent upgrades and rollback. Remove the trial route or restore its prior immutable artifact to recover. Keep the existing route and data intact. The platform owner must apply migration 0078 for dashboard grants, 0079 for responsive layouts and 0080 for equipment templates. Roll out compatible servers and readers before admitting Studio writes. Withdraw Studio first to recover and retain readers for all three document versions. Older clients can reject the expanded grant list. Withdraw new grants before reverting clients and preserve saved revisions. Follow the [platform rollout instructions](https://github.com/stanimirivanov/fleetiq-platform/blob/43445e23a54ff8e9e4f4e8767902414d5f79ae77/docs/operations/saved-dashboards.md).

This is an isolated source qualification. Installed packaging, parallel routing, real identity infrastructure, browser coverage, sustained load, soak and rollback belong to the deployment and M08 gates. Publishing needs separate authorization.

## Release browser matrix

With locked dependencies, install the Playwright Chromium, Firefox and WebKit
engines and their Linux prerequisites on the test host. Run `pnpm matrix` on
the candidate tree and retain the output and exit status with the revision.
The production previews use intercepted synthetic responses. Each successful
case emits JSON with engine version, CSS viewport, persisted theme, setup and
interaction milliseconds. Require 54 passing cases and no errors.

- Workspace opens a 20-card dashboard, verifies all exact readings and scrolls
  to the last card at 1024×768 landscape and four desktop sizes.
- Studio edits, reorders and previews at 1366×768, 1920×1080, 2560×1440
  and 3840×2160. Tablet authoring is outside the release scope.
- Both apps exercise light and dark, keyboard switching, tab order, visible
  focus, labelled controls, document width and card overflow. Setup includes
  fixture navigation and checks. Interaction includes automation and assertions.

Use these timings to investigate regressions. Use the connected exercise for
load objectives. Review focus visibility, reading order, announcements,
contrast, magnification and keyboard-only completion with assistive technology
on installed devices before admission. Headless WebKit provides engine coverage
only. Capture the target browser and OS versions during installed review.

## Independent artifact handoff and recovery

Use a reviewed full Web commit and an empty destination name outside the
checkout. This runs the revision's own build with locked dependencies in a
temporary Git archive. Use the same Node, pnpm and host toolchain as the checks.
The verifier currently allows one HTML entry and one hashed script and
stylesheet per app. Review additional asset types explicitly.

```sh
pnpm --silent stage "$WEB_COMMIT" "$CANDIDATE"
pnpm artifact:verify "$CANDIDATE/workspace" workspace "$WORKSPACE_SHA"
pnpm artifact:verify "$CANDIDATE/studio" studio "$STUDIO_SHA"
pnpm rehearse "$PRIOR" "$OLD_WORKSPACE_SHA" "$OLD_STUDIO_SHA" \
  "$CANDIDATE" "$WORKSPACE_SHA" "$STUDIO_SHA"
```

Record the two manifest SHA-256 values from stage in a separately trusted
release record. Compare the verified source, platform and OpenAPI pins against
that record. An adjacent manifest by itself cannot establish provenance.
Only stage reviewed code. Keep each product directory immutable and serve
only its verified files at the recorded path. Rebuild the previous pair with
the same tool and its own revision. The local rehearsal expects different entry
pages and a compatible HTTP digest. OpenSSL and certutil are required.

The rehearsal checks five selections over loopback HTTPS with temporary trust,
a separate existing-site marker and a synthetic session endpoint. It checks
asset bytes, cache and framing policy, route containment and API isolation.
The connected journeys exercise the same gateway with the actual platform.
The marker and the API stub do not exercise installed login or legacy code.

Deployment owns pinned images, producer admission and the real switch.
Keep the existing origin in service. Verify the compatible platform first,
route the new origin's complete API prefix unchanged, confirm login returns to
its root and test logout and isolation. Switch Workspace then Studio, checking
the other selection and historical reads after each change. On errors restore
the previous verified selections independently, invalidate stale entry pages,
recheck both apps, old routes, history and sessions, and halt admission.
Retain prior assets for clients with older pages open. Record installed
evidence and approval separately before any publication.

## Concurrent monitoring and recovery

Use the connected prerequisites above, a dedicated host with memory for
50 Chromium contexts, and a reviewed server executable. Run `pnpm capacity`
for a short sample or `pnpm soak` for a 24-hour service exercise. Save
stdout outside the checkout, capture exit status and retain the revision,
server hash, Chromium version and lines beginning with `Capacity` or
`Telemetry load`. Do not capture cookies, browser traces or bodies.

Each of 50 browser contexts authenticates independently with the disposable
viewer account. Sign-ins ramp in batches of five. Each viewer monitors 20
cards (two populated properties repeated ten times, deduplicated to two
live targets). A separate coordinated burst issues one 100-target query per
viewer across 50 synthetic motors. Every frame is checked against the fixture.
Query timing includes bounded capacity retries. The cumulative response
counters include normal monitoring and burst traffic. The one induced offline
request has no HTTP response. Confirm that readings clear and then recover.

The proposed thresholds in milliseconds apply to these local proxies.

| Measure | Sample | Target |
| --- | --- | --- |
| First interaction | Final signed-in navigation to enabled tenant selector, including session check | 3000 |
| Loaded switch | Start live to 20 rendered readings on the same board | 1000 |
| Zoom | Ten viewers zoom into a populated UTC window and observe the expected value | 1000 |
| Update | Local projection command completion to observed change of the first displayed reading | 2000 |

Report nearest-rank p50, p95, maximum and counts over each objective.
Playwright scheduling contributes to latency. Projection duration is separate.
This does not measure customer networks, 50 different principals, single
sign-on latency, different-board switches or 100 distinct signals per rendered
dashboard. Recheck those assumptions with the installation owner.

The short mode samples for 30 seconds, then rehearses a single handoff.
The long mode samples approximately once per minute with a 25-hour deadline
including setup. Check accumulated faults, query errors, capacity responses,
maximum and summed browser JS heap and driver resident bytes over time.
Missing progress, stale polling, loss of a viewer, unexpected document load,
page error, crash or failed burst invalidates the run. Review raw memory
trends against the approved host budget and include server and database
resource observations from the installed environment.

The synthetic capacity issuer uses eight-hour ID tokens. Other journeys
retain their original expiry tests. The platform caps each session at eight
hours, so the service exercise signs in replacements before closing the prior
contexts every seven hours. It records those rotations explicitly. Temporary
certificates span two days. No browser process or platform restart is planned.
A complete run only establishes the elapsed service interval under this
staffed model. The deployment owner must separately accept the shift model,
memory trend and actual installed workload. A short run cannot clear the
24-hour gate.
