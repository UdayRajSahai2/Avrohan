import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";

/** How one mission's line looks. Dash patterns tell the lines apart without colour. */
export interface CompareLine {
  label: string;
  colour: string;
  /** Canvas dash pattern in CSS pixels; empty for a solid line. */
  dash: number[];
}

export interface CompareChartOptions {
  /** Shared, sorted times in seconds after entry. */
  tS: number[];
  /** One array per line, aligned with tS; null where that mission has no value. */
  altitudeKm: (number | null)[][];
  lines: CompareLine[];
  /** Colours for text and grid, from the page's palette. */
  ink: string;
  grid: string;
  /** Font family for the axes, from the page's tokens. */
  fontFamily: string;
  formatTime: (tS: number) => string;
  formatAltitude: (altitudeKm: number) => string;
}

export interface CompareChart {
  resize(widthPx: number, heightPx: number): void;
  destroy(): void;
}

/** Below this height (km) the height axis is linear: 10 m. */
const ASINH_LINEAR_KM = 0.01;
const isDecade = (v: number) => v === 0 || (v > 0 && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9);
const decadesOnly = (_u: uPlot, splits: number[]) => splits.map((s) => (isDecade(s) ? s : null));

/**
 * Altitude against time for several landings, drawn by uPlot into `target`.
 * Points mark the sourced values; the lines between them are straight joins.
 */
export function createCompareChart(target: HTMLElement, o: CompareChartOptions, widthPx: number, heightPx: number): CompareChart {
  const font = `12px ${o.fontFamily}`;
  const axis = { stroke: o.ink, font, labelFont: font, grid: { stroke: o.grid, width: 1 }, ticks: { stroke: o.grid, width: 1 } };
  const plot = new uPlot(
    {
      width: widthPx,
      height: heightPx,
      scales: {
        x: { time: false },
        // Arcsinh: linear near 0, logarithmic above 10 m, so touchdown and entry share one axis
        // and the last minutes are not squashed against the ground.
        y: { distr: 4, asinh: ASINH_LINEAR_KM, range: (_u, _min, max) => [0, Math.ceil(max / 10) * 10] },
      },
      axes: [
        { ...axis, label: "Seconds after entry", values: (_u, splits) => splits.map((s) => o.formatTime(s)) },
        {
          ...axis,
          label: "Height above the ground",
          size: 60,
          // Label, grid and tick only 0 and whole powers of ten (10 m, 100 m, 1 km, ...).
          filter: decadesOnly,
          grid: { ...axis.grid, filter: decadesOnly },
          ticks: { ...axis.ticks, filter: decadesOnly },
          // After the filter, dropped splits arrive as null (the filter's own type says so).
          values: (_u, splits: (number | null)[]) => splits.map((s) => (s === null ? "" : o.formatAltitude(s))),
        },
      ],
      cursor: { points: { size: 8 } },
      legend: { live: true },
      series: [
        { label: "Time", value: (_u, v) => (v === null ? "–" : o.formatTime(v)) },
        ...o.lines.map((line) => ({
          label: line.label,
          stroke: line.colour,
          // Thin joins, bold points: the points are the sourced values.
          width: 1,
          dash: line.dash,
          // Join across the other missions' times: each line has values only at its own events.
          spanGaps: true,
          points: { show: true, size: 7, fill: line.colour, stroke: line.colour },
          value: (_u: uPlot, v: number | null) => (v === null ? "–" : o.formatAltitude(v)),
        })),
      ],
    },
    [o.tS, ...o.altitudeKm],
    target,
  );
  return {
    resize(width, height) {
      plot.setSize({ width, height });
    },
    destroy() {
      plot.destroy();
    },
  };
}
