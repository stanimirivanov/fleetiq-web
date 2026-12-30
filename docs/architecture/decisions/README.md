# Decision register

Record the decision, alternatives, evidence, consequences and reversal path with each new decision. Preserve accepted history when superseding a record.

## 0001. Independent Web application

Accepted. Build a new application with its own engineering policy. Author dashboards visually and through equivalent APIs. Keep FleetIQ definitions independent of chart and layout libraries. Reuse platform semantics and selectively adapt tested behavior. A fork would carry unnecessary dependencies. Shared runtime packages would couple releases. Parallel routing stays with deployment.

A new repository adds separate CI, integration checks and packaging. Existing installations are the recovery path. See the [evaluation](../evaluation.md) and [0002. Framework selection](0002-framework.md).
