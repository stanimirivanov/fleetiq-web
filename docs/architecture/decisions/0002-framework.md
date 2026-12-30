# 0002. Select SolidJS for the independent workspace

Accepted for the first implementation. Both candidates passed the [predeclared gates](../evaluation.md). Keep the platform contract and document format independent of Solid. The existing FleetIQ frontend imposes no runtime, router, design system or release dependency.

## Reproduce

Use the [pinned setup](../../../CONTRIBUTING.md) and `pnpm exec playwright install --with-deps chromium --only-shell`. Run `pnpm check`, `pnpm compare` and `pnpm measure`. To inspect after building, use `pnpm exec vite preview evaluations/solid` or replace solid with react. The evaluations are development artifacts only.

Both builds use CSS Grid, native drag and drop, keyboard move buttons, per-panel title editing, an in-memory JSON layout round trip, a shared range control with synchronized markers, light and dark styling and uPlot lifecycle adapters. Chromium tested switching, denial, correction, missing values and 20 or 18 responsive panels with five readouts each. Each panel charts temperature. Exact interpretations stay in the readout, while the chart uses the latest approximate value and gaps. [uPlot requires unique ordered x coordinates](https://github.com/leeoniya/uPlot/blob/master/docs/README.md). Passing this exercise leaves time-aware attribution and server authorization for the product implementation.

## Measurements

Linux x64, i7-12800H, Node 24.22.3, Chromium 159.0.8154.6 headless, 1366×768, production builds over loopback. Solid 1.9.18 and React 19.3.1 are the pinned comparison versions. Warm up each with five steps. Use a fresh browser context per run and alternate first position across six pairs. Step the 60-second window forward 60 times at maximum pace, rebuilding 100 signals for each window. Check 20 synchronized panels and 100 readouts after two animation frames per step. Measure navigation to checked rendering and two frames, then sampled step times and JS heap after forced garbage collection. See [the trace runner](../../../tools/measure.mjs).

| Measure | Solid | React |
| --- | ---: | ---: |
| JavaScript bytes, raw / gzip | 70,800 / 29,983 | 277,283 / 92,271 |
| Ready ms, six runs | 75, 60, 58, 69, 77, 69 | 81, 80, 94, 106, 91, 90 |
| Step p50 ms, every run | 33.3 | 33.3 |
| Step p95 ms, range | 33.5–34.7 | 33.5–34.2 |
| Initial heap KiB, range | 2,895–2,896 | 3,443–3,449 |
| Final heap KiB, range | 3,295–3,296 | 6,340–6,341 |

Frame scheduling dominates this trace. Heap includes retained framework state and excludes graphics memory. Two points cannot establish a leak or bound long-term growth. Machine load, network, accessibility with assistive technology, installed operation, sustained load and other browsers remain qualification work.

## Weighted judgment

| Criterion | Weight | Solid / 5 | React / 5 | Basis |
| --- | ---: | ---: | ---: | --- |
| Editing | 20 | 4 | 4 | Same editing path. Free resize still open. |
| Live rendering | 15 | 5 | 5 | All 60 steps complete at comparable cadence. |
| Visualization ecosystem | 15 | 4 | 5 | Both integrate uPlot. React also has direct composition options below. |
| Maintenance | 15 | 5 | 4 | Solid owns chart creation and cleanup in one mount scope. React needs ref and effect coordination. |
| Productivity | 10 | 4 | 4 | Similar component size and type checking. No independent developer study. |
| Memory | 10 | 4 | 3 | Less retained heap in Solid. Short duration limits confidence. |
| Accessibility | 5 | 4 | 4 | Native controls, textual equivalents and keyboard movement. Manual audit pending. |
| Initial load | 5 | 5 | 4 | Both fast locally, Solid transfers less JS. |
| Dependency risk | 5 | 3 | 4 | Solid uses a framework-specific compiler and JSX lint configuration. |
| **Weighted total** | **100** | **86** | **84** | Sum of grade × weight / 5. |

Scores encode engineering judgment. A two-point difference is close. Prefer Solid's smaller runtime and simpler chart lifetime. Reopen if representative editing or sustained telemetry fails, or a required integration changes the tradeoff. Retain the alternative and rerun the same gates before switching.

## Alternatives

[GridStack](https://gridstackjs.com/) provides resize, serialization and framework integrations. Native ordering is sufficient here. Evaluate collisions and resizes for Studio before adding a second owner of layout state. Keep the saved format independent of the library.

[Perses](https://github.com/perses/perses) offers a dashboard model and React UI. Its composition model could help authors, but a mapping must preserve equipment roles, interpretation identity, tenant checks and package revisions. No mapping or runtime integration was demonstrated. Revisit as a separate interoperability study if those requirements can be proven. Grafana interoperability remains optional in M10.
