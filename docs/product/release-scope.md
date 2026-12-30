# Delivery and acceptance

Only the first two milestones have implementation tickets at inception. Refine later work against the measured decision and the platform contracts. A milestone needs a runnable demonstration, passing tests and evidence linked to a revision. The first production release spans M00 through M08.

## M00 - Technology selection and engineering foundation

Establish independent engineering conventions and reproducible synthetic locomotive scenarios. Compare SolidJS and React, record the decision and deliver a runnable workspace shell with passing CI.

Run the shared browser evaluation and build the selected production shell without evaluation code.

## M01 - Authenticated independent FleetIQ workspace

Connect the new application to FleetIQ with a real browser session, tenant selection and a read-only equipment catalogue. Leave the existing UI operational.

Requires M00. Demonstrate sign-in, two tenants, denied access, expiry and logout in an isolated HTTPS installation with synthetic identities.

## M02 - First persisted dashboard

Deliver an authorized, versioned dashboard API in the platform and render the first saved traction dashboard in Web.

Requires M01. Reload the stored definition in another authorized session and verify its readings against the connected platform.

## M03 - Visual Dashboard Studio

Provide visual layout editing, configuration, preview, save and reopen with the same renderer as the viewer.

Requires M02. An author creates, rearranges and revises a dashboard without changing code or deploying the application.

## M04 - Equipment-aware templates

Resolve versioned signal requirements, repeated components and equipment roles at the chosen time. Validate compatibility before publication.

Requires M03. Apply one template to four and six motors. Expose ambiguous roles, replacement boundaries and missing optional sensors.

## M05 - Coordinated telemetry delivery

Coordinate bounded live and historical queries, downsampling, time controls and per-resource access in the platform.

Requires M04. Verify synchronized pause, zoom and recovery under delayed observations, incomplete data, revocation and load.

## M06 - Visualization catalogue and investigations

Ship eight initial panel types, evidence navigation, alert viewing and acknowledgement, and authorized dynamic investigation links.

Requires M05. An operator traces a synthetic incident and a second authorized person reopens the exact selection. Prove denial and inaccessible evidence handling.

## M07 - Publishing and distribution

Validate, review, publish, export, import, activate and roll back portable manufacturer packages without credentials or customer data.

Requires M06. Demonstrate reviewed adoption across two isolated tenants and offline import, incompatibility rejection and rollback.

## M08 - Production qualification

Qualify the first release with deployment, including independent artifacts, parallel routing, security, accessibility, browser coverage, load, soak and recovery.

Requires M07. Retain revision-bound evidence of all approved release targets, installed handoff and rollback. Release publication needs separate authorization.

## M09 - Customer customization and equipment schematics

Layer customer changes and individual preferences over manufacturer revisions. Add reviewed SVG equipment diagrams with telemetry bindings.

Requires M08. Upgrade a customized layout, resolve a conflict, restore a revision and navigate a bound component from the diagram.

## M10 - Optional Grafana interoperability

Evaluate supported one-way dashboard export and self-hosted, manufacturer-only analysis. Require the approved identity, delegated access and signed connector before integration.

Requires M08. Verify parity, tenant separation, revocation and rollback through the installed connector. Native operation remains independent. See https://github.com/stanimirivanov/fleetiq-deploy/issues/240.

## Qualification targets

These are proposed objectives for representative desktop hardware and a declared load profile. Record hardware, network, dataset, sampling and observed distributions. Qualify 20 visible panels, 100 live signals and 50 concurrent viewers per initial installation. Aim for first interaction within three seconds, loaded switching and historical zoom within one second each and visible updates within two seconds of platform availability. Exercise 24 hours of monitoring without a restart or unbounded memory growth. A short browser exercise cannot certify these targets.

Cover Chromium, Firefox and WebKit. Review 1366×768, 1920×1080, 2560×1440, 3840×2160 and tablet landscape 1024×768. Support desktop authoring, tablet viewing, light and dark themes, keyboard use, accessible labels, high-density layouts and configurable units and time zones. Phone and specialized touch terminals come later.

## Non-goals for the first release

No mandatory Grafana, new telemetry store, equipment commands, unrestricted scripts, arbitrary plugins, full commissioning parity or retirement of the previous UI. Defer advanced expression editing, frozen snapshots, detailed schematics, rich maps and personal layout overrides.
