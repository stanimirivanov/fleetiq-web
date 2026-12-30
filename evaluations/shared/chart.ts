import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { Trace } from './model.ts';

export function plot(el: HTMLDivElement, series: Trace) {
  const data = (s: Trace): uPlot.AlignedData => [s.xs, s.ys];
  const size = () => ({ width: Math.max(1, el.clientWidth), height: 56 });
  const chart = new uPlot(
    {
      ...size(),
      scales: { x: { time: false } },
      axes: [{ show: false }, { show: false }],
      padding: [5, 0, 5, 0],
      series: [
        {},
        {
          stroke: '#16ac97',
          width: 2,
          fill: '#16ac9720',
          points: { show: false },
          spanGaps: false,
        },
      ],
      cursor: { show: false },
      legend: { show: false },
    },
    data(series),
    el,
  );
  const observer = new ResizeObserver(() => chart.setSize(size()));
  observer.observe(el);
  let previous = series;
  return {
    update(next: Trace) {
      if (next !== previous) chart.setData(data(next));
      previous = next;
    },
    destroy() {
      observer.disconnect();
      chart.destroy();
    },
  };
}
