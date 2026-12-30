# Telemetry, time and evidence

## Resolve before reading

A template selects a root type, component role or repeating set, property definition and compatible version, kind and unit. Resolve these within the viewer's tenant and time context. A matching name alone cannot authorize or identify a property. A bounded graph can omit edges or contain cycles. Missing, ambiguous and truncated selections must be explicit. Never guess a component by list position.

A locomotive view follows the position. A component view follows the physical asset wherever authorized. At an installation boundary T, the old relationship ends at T and its successor begins at T. Signal bindings have their own validity. Use event time for attribution and preserve recorded knowledge cutoffs. Expose ambiguous overlaps, missing links and summary buckets spanning a handover. Never attribute old readings to the motor installed today.

## Display and query

- Use UTC instants and half-open windows. Localize presentation and show the zone. Store exact identity, decimal text, unit and time basis separately from plotted coordinates. Preserve equal-time interpretations and corrections.
- Live shows the latest committed eligible readings. Coalesced updates cannot prove complete history. Pausing fixes a common window. A historical gauge uses the relevant historical value with its own timestamp, never a current substitute.
- Separate quality, age at the evaluation instant, receipt offset, processing state and transport status. Receipt offset equals receipt time minus event time. It can be negative. An arrival delay alone cannot identify its cause.
- Label stale values with age, mark uncertain quality, withhold invalid values, and distinguish unsupported sensors, pending work, interruption, denied scope and incomplete pages. Do not equate absence with zero or a fault. Mark a missed sample only with an applicable sampling expectation and adequate coverage. Signal-specific freshness policies need explicit versions.
- Choose resolution by interval, display width and available coverage. Preserve extrema and excluded counts. Offer a path to authorized raw evidence where retained. Never interpolate an unknown interval silently. Use compatible, versioned calculations for reusable derived signals. Keep purely visual transformations local.

## Investigation links

A dynamic link preserves selection, order, time bounds, equipment and review context. Reauthorize every read. Corrections can change a later result. Do not place credentials or values in URLs. Clear prior identity-bound data on denial or scope change and discard late completions. An eventual frozen evidence package would also pin original interpretations and dashboard revision. It still requires current access.

See the platform's [history semantics](https://github.com/stanimirivanov/fleetiq-platform/blob/main/docs/operations/property-history.md) and [metadata revisions](https://github.com/stanimirivanov/fleetiq-platform/blob/main/docs/operations/metadata-revisions.md).
