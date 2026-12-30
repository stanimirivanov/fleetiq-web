# Dashboard requirements

## Composition

Allow several dashboards for one equipment type and a default among them. Start with reusable asset-type and component-type dashboards plus individual investigations. Later support fleet, model-specific and individual-asset views. A supplied home dashboard makes the product usable before a local author starts editing.

A panel binds a visualization to semantic inputs. A panel group combines panels and can repeat over a component role. Dashboards arrange groups and panels. A package bundles dashboard revisions and their dependencies. Prefer explicit composition to deep inheritance. Pin referenced revisions and support an independent copy. Reject cycles.

An author can add, configure, duplicate, move, resize and remove items using pointer or keyboard. Preview narrow and wide layouts. Save, reopen and revise the result. The preview and customer view must agree on layout, visual thresholds, units and missing inputs.

## Initial catalogue

| Panel | Essential behavior |
| --- | --- |
| Time series | Link the cursor and zoom, show quality and gaps, and expose exact evidence |
| Single value | Show unit, observed time, freshness and unavailable state |
| Gauge | Use a validated range and labeled display bands |
| Status | Provide text and symbols independent of color |
| Table | Preserve exact values, units and timestamps with explicit pagination |
| Alert list | Show authorized lifecycle state and open acknowledgement where permitted |
| Event timeline | Correlate known events and boundaries without inferring cause |
| Text and instructions | Render safe author content without arbitrary code |

Reviewed modules declare supported inputs, configuration, rendering, interaction, time controls and disposal. Defer dynamically installed plugins. Add equipment drawings through reviewed SVG with constrained overlays and clickable components. Later options include maps, heatmaps, distributions and scatter plots.

## Interaction

Offer live, fixed interval and point-in-time modes. Make panel overrides visible. Preserve equipment, tenant, time and investigation context on drill-down and back. A dashboard can link a motor to its component dashboard. Check destination compatibility and access independently. Cross-interval comparison follows the first release.

Distinguish a display warning from an actual alert. Operational thresholds can reference a rule revision. Rule creation and activation are explicit platform actions. Annotation is a later extension to acknowledgement. Keep business workflow initiation separate and equipment commands out of dashboard content.
