# Product vision

A locomotive manufacturer should be able to deliver a better monitoring view to a railway operator without a new application release. Today a developer must change the layout in application code. A saved investigation can reproduce a selection of signals, but it does not define a reusable monitoring application.

## First product outcome

A specialist designs a traction dashboard once, validates it against different equipment configurations and publishes a revision. Operators see the applicable dashboard for their equipment. A revised dashboard goes through customer adoption without changes to the Web image.

Build an equipment-aware fleet management product. Locomotives are the first domain. Keep the vocabulary open to other equipment through versioned metadata. General-purpose application scripting is outside this scope.

## Product boundary

FleetIQ owns equipment identity, tenant isolation, operational decisions, exact evidence, definitions and publishing. Essential functions must work in an installation without Grafana. The primary browser experience includes a workspace for monitoring and a separate authoring experience called Dashboard Studio. The same renderer serves preview and viewing.

The new application can eventually replace existing workflows one at a time. The existing UI remains available. Retiring it requires a separate decision. This programme authorizes no release publication, deployment to a customer or change to a live installation.

## Evidence standard

Synthetic locomotives test whether the design can work. They cannot establish operator demand, staff time saved or financial return. Track the proportion of dashboard changes that an authorized author can complete without developer assistance, failed upgrades and investigation completion. Establish field baselines only with real participants and explicit permission.
