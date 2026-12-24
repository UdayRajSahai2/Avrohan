// The game's instruments: the gauges and the height-against-distance radar.
import { createRadar } from "../../chart/radar";
import { type DescentState } from "../../flight/descent";
import { formatAltitude } from "../../timeline/format";
import { byId, cssVar, setText } from "../dom";

const gauge = {
  height: byId<HTMLElement>("g-height"),
  fall: byId<HTMLElement>("g-fall"),
  drift: byId<HTMLElement>("g-drift"),
  spot: byId<HTMLElement>("g-spot"),
  fuel: byId<HTMLMeterElement>("g-fuel"),
  fuelText: byId<HTMLElement>("g-fuel-text"),
  time: byId<HTMLElement>("g-time"),
};

export const radar = createRadar(byId<HTMLCanvasElement>("game-radar"), {
  ink: cssVar("--ink"),
  muted: cssVar("--muted"),
  accent: cssVar("--accent"),
  danger: cssVar("--danger"),
});

const speed = (ms: number) => `${ms >= 100 ? ms.toFixed(0) : ms.toFixed(1)} m/s`;

interface GaugeValues {
  heightKm: number;
  state: DescentState;
  spot: string;
  /** Share of the fuel left, or null where there is no fuel to show (the prologue). */
  fuelShare: number | null;
  tooFast: boolean;
  drifting: boolean;
  clock: string;
}

export function updateGauges(v: GaugeValues) {
  const s = v.state;
  setText(gauge.height, formatAltitude(Math.max(v.heightKm, 0)));
  setText(gauge.fall, speed(-s.verticalSpeedMS));
  gauge.fall.classList.toggle("danger", v.tooFast);
  gauge.drift.classList.toggle("danger", v.drifting);
  setText(gauge.drift, `${speed(Math.abs(s.horizontalSpeedMS))} ${s.horizontalSpeedMS >= 0 ? "→" : "←"}`);
  setText(gauge.spot, v.spot);
  const share = v.fuelShare ?? 1;
  if (gauge.fuel.value !== share) gauge.fuel.value = share;
  setText(gauge.fuelText, `${Math.round(share * 100)} %`);
  const fuelRow = gauge.fuel.closest("div");
  if (fuelRow && fuelRow.hidden !== (v.fuelShare === null)) fuelRow.hidden = v.fuelShare === null;
  setText(gauge.time, v.clock);
}
