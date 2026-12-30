// Compare landings (M4): the three missions' sourced altitudes on one chart, plus a table
// of key moments as its text alternative. The chart code (uPlot) loads on first open.
import { formatAltitude, formatElapsed, formatSpeed } from "../timeline/format";
import { alignAltitudes, sourcedAltitudes } from "../timeline/timeline";
import { byId, cssVar, sourceLink } from "./dom";
import { LANDINGS, type LandingId, type Mission } from "./landings";
import { pause } from "./replay";

const COMPARED: LandingId[] = ["curiosity", "insight", "perseverance"];
const COMPARE_HEIGHT_PX = 260;

const dialog = byId<HTMLDialogElement>("compare");
const chartBox = byId<HTMLDivElement>("compare-chart");

/** Whether the dialog is open (it has the keys then). */
export const compareOpen = () => dialog.open;

function momentText(m: Mission, id: string): string {
  const e = m.events.find((x) => x.id === id);
  if (!e) return "not in the sources used";
  const alt = id === "touchdown" || e.altitude_km === null ? "" : `, ${formatAltitude(e.altitude_km)} up`;
  return `${formatElapsed(e.t_s)}${alt}${e.verified ? "" : " (not yet checked)"}`;
}

function fillTable() {
  const body = dialog.querySelector("tbody");
  const refs = byId<HTMLDListElement>("compare-refs");
  for (const id of COMPARED) {
    const { label, mission } = LANDINGS[id];
    const row = document.createElement("tr");
    const entrySpeed = mission.events.find((e) => e.id === "entry")?.speed_km_s ?? null;
    const cells = [label, entrySpeed === null ? "unknown" : formatSpeed(entrySpeed), momentText(mission, "chute"), momentText(mission, "touchdown")];
    cells.forEach((text, i) => {
      const cell = document.createElement(i === 0 ? "th" : "td");
      if (i === 0) cell.scope = "row";
      cell.textContent = text;
      row.append(cell);
    });
    body?.append(row);

    const term = document.createElement("dt");
    term.textContent = label;
    const height = document.createElement("dd");
    height.textContent = mission.altitude_reference;
    const sources = document.createElement("dd");
    sources.append("Sources: ");
    mission.sources.forEach((s, i) => sources.append(i === 0 ? "" : "; ", sourceLink(s)));
    refs.append(term, height, sources);
  }
}

let loading = false;
let chart: { resize(widthPx: number, heightPx: number): void } | null = null;
async function openCompare() {
  pause();
  dialog.showModal();
  if (chart || loading) return;
  loading = true;
  const failed = byId<HTMLParagraphElement>("compare-failed");
  failed.hidden = true;
  let module: typeof import("../chart/compare");
  try {
    module = await import("../chart/compare");
  } catch (err: unknown) {
    console.warn("The comparison chart failed to load; showing the table only.", err);
    failed.hidden = false;
    return;
  } finally {
    loading = false;
  }
  const aligned = alignAltitudes(COMPARED.map((id) => sourcedAltitudes(LANDINGS[id].mission.events)));
  chart = module.createCompareChart(
    chartBox,
    {
      ...aligned,
      lines: COMPARED.map((id) => ({ label: LANDINGS[id].label, colour: cssVar(`--mission-${id}`), dash: LANDINGS[id].dash })),
      ink: cssVar("--ink"),
      grid: cssVar("--chart-grid"),
      fontFamily: cssVar("--font-sans"),
      formatTime: (t) => `${Math.round(t)} s`,
      formatAltitude,
    },
    chartBox.clientWidth,
    COMPARE_HEIGHT_PX,
  );
  new ResizeObserver(() => chart?.resize(chartBox.clientWidth, COMPARE_HEIGHT_PX)).observe(chartBox);
}

export function initCompare() {
  fillTable();
  byId<HTMLButtonElement>("compare-open").addEventListener("click", () => void openCompare());
  byId<HTMLButtonElement>("compare-close").addEventListener("click", () => dialog.close());
}
