// The game's side view: height against distance along the approach, with the landing spot
// on the ground, the vehicle, its recent trail and where its velocity points. Zooms out
// and in with the descent. Draws on a canvas it is given; plain values in, no allocation
// per frame.

export interface RadarColours {
  ink: string;
  muted: string;
  accent: string;
  danger: string;
}

export interface RadarView {
  downrangeKm: number;
  altitudeKm: number;
  horizontalSpeedMS: number;
  verticalSpeedMS: number;
  /** The spot's radius, or null when the vehicle doesn't know where the spot is. */
  spotRadiusM: number | null;
  /** Too fast for the height: the velocity arrow turns to the warning colour. */
  warning: boolean;
}

export interface Radar {
  draw(view: RadarView): void;
  /** Forgets the trail (a new try). */
  reset(): void;
}

const TRAIL = 180;
/** Smallest view, so the last metres still fill the frame. */
const MIN_SPAN_KM = 0.06;
/** Height shown, as a share of the distance shown; and the room kept above the vehicle. */
const HEIGHT_SHARE = 0.6;
const HEADROOM = 1.25;
/** The velocity arrow shows where the vehicle will be this many seconds from now. */
const ARROW_S = 4;

export function createRadar(canvas: HTMLCanvasElement, colours: RadarColours): Radar {
  const g = canvas.getContext("2d");
  const trailX = new Float32Array(TRAIL);
  const trailY = new Float32Array(TRAIL);
  let trailLength = 0;
  let trailHead = 0;
  let spanKm = 15;

  return {
    reset() {
      trailLength = 0;
      trailHead = 0;
      spanKm = 15;
    },
    draw(v) {
      if (!g) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      trailX[trailHead] = v.downrangeKm;
      trailY[trailHead] = v.altitudeKm;
      trailHead = (trailHead + 1) % TRAIL;
      trailLength = Math.min(trailLength + 1, TRAIL);

      // Square-ish frame around the spot and the vehicle; eases so it doesn't jump.
      const want = Math.max(MIN_SPAN_KM, Math.abs(v.downrangeKm) * 2.4, (v.altitudeKm * HEADROOM) / HEIGHT_SHARE);
      spanKm += (want - spanKm) * 0.08;
      const pad = 8 * dpr;
      const groundY = h - pad;
      const scale = Math.min((w - 2 * pad) / spanKm, (groundY - pad) / (spanKm * HEIGHT_SHARE));
      const x = (km: number) => w / 2 + km * scale;
      const y = (km: number) => groundY - km * scale;

      g.clearRect(0, 0, w, h);
      g.lineWidth = 1 * dpr;
      g.strokeStyle = colours.muted;
      g.beginPath();
      g.moveTo(0, groundY);
      g.lineTo(w, groundY);
      g.stroke();

      if (v.spotRadiusM !== null) {
        const r = Math.max((v.spotRadiusM / 1000) * scale, 3 * dpr);
        g.fillStyle = colours.accent;
        g.fillRect(x(0) - r, groundY - 2 * dpr, 2 * r, 4 * dpr);
      }

      g.strokeStyle = colours.muted;
      g.beginPath();
      for (let i = 0; i < trailLength; i++) {
        const k = (trailHead - trailLength + i + TRAIL) % TRAIL;
        const px = x(trailX[k] ?? 0);
        const py = y(trailY[k] ?? 0);
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();

      const vx = x(v.downrangeKm);
      const vy = y(v.altitudeKm);
      g.strokeStyle = v.warning ? colours.danger : colours.ink;
      g.lineWidth = 2 * dpr;
      g.beginPath();
      g.moveTo(vx, vy);
      g.lineTo(x(v.downrangeKm + (v.horizontalSpeedMS * ARROW_S) / 1000), y(v.altitudeKm + (v.verticalSpeedMS * ARROW_S) / 1000));
      g.stroke();
      g.fillStyle = colours.ink;
      g.beginPath();
      g.arc(vx, vy, 3.5 * dpr, 0, Math.PI * 2);
      g.fill();
    },
  };
}
