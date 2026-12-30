# Repository ownership and rollout

| Owner | Contract and handoff |
| --- | --- |
| fleetiq-web | Owns workspace, Studio, browser behavior, internal design tokens, evaluation and independently versioned artifacts |
| [fleetiq-platform](https://github.com/stanimirivanov/fleetiq-platform) | Owns HTTP and domain semantics, tenant checks, persistence, revision validation, grouped reads and component resolution |
| [fleetiq-deploy](https://github.com/stanimirivanov/fleetiq-deploy) | Owns routing, image admission, installation, compatibility, independent rollback and release evidence |
| [fleetiq-simulator](https://github.com/stanimirivanov/fleetiq-simulator) | Owns connected ingestion scenarios and protocol qualification |
| [fleetiq-ui](https://github.com/stanimirivanov/fleetiq-ui) | Keeps existing source, contracts, builds and installed paths unchanged |

1. Keep browser fixtures reproducible and independent of connected data. A local simulator is optional for M00. Any reused implementation needs origin, revision, review and behavioral tests. Use the platform's published contract directly.
2. For new APIs, first land backward-compatible platform support and publish its contract. Link the producer and consumer tickets. Verify both tenant isolation and exact authorized output.
3. Build the Web client against a pinned revision. Native operation must work without the existing UI, its dependencies or its build budgets. Do not import its runtime packages.
4. Give deployment tested source and immutable image identities. Installation requires reviewed producer admission and independently verified compatible artifacts. Verify isolated HTTPS sign-in, switching and logout before parallel routing. Test rollback to the old selection without dropping historical reads.
5. The deployment owner qualifies the real installation. A development preview cannot satisfy that gate. Never publish or activate a customer release as part of a source PR.

No application code has been copied from the original UI at project inception.
