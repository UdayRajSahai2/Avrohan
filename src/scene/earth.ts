import * as THREE from "three";

// Earth in the Martian sky: a pale blue point at its true place, and a ring with its name
// for the Earth view. The point is drawn far larger than Earth would look (stylised).

const LABEL_PX = 256;
const DOT_PX = 64;
/** Sizes as a fraction of the view's height. */
const LABEL_FRACTION = 0.24;
const DOT_FRACTION = 0.014;

function sprite(sizePx: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = sizePx;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false, toneMapped: false }));
}

export interface EarthMark {
  group: THREE.Group;
  /** `daylight`: 0 in black space, 1 in a bright sky, which hides the point but not the label. */
  update(labelled: boolean, daylight: number, fovDeg: number): void;
}

export function createEarthMark(inkColour: string, fontFamily: string): EarthMark {
  const dot = sprite(DOT_PX, (ctx) => {
    const c = DOT_PX / 2;
    const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
    glow.addColorStop(0, "#ffffff");
    glow.addColorStop(0.3, "#b9dcff");
    glow.addColorStop(0.55, "rgb(120 180 255 / 0.35)");
    glow.addColorStop(1, "rgb(120 180 255 / 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, DOT_PX, DOT_PX);
  });
  const label = sprite(LABEL_PX, (ctx) => {
    const c = LABEL_PX / 2;
    ctx.strokeStyle = ctx.fillStyle = inkColour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, c, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `600 22px ${fontFamily}`;
    ctx.textAlign = "center";
    // A soft dark edge, so the name reads against a bright sky too.
    ctx.shadowColor = "rgb(0 0 0 / 0.8)";
    ctx.shadowBlur = 6;
    ctx.fillText("Earth", c, c + 54);
  });
  const group = new THREE.Group();
  group.add(dot, label);
  return {
    group,
    update(labelled, daylight, fovDeg) {
      // With sizeAttenuation off, screen size scales with 1 / tan(fov / 2): undo the zoom.
      const perHeight = 2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
      dot.scale.setScalar(DOT_FRACTION * perHeight);
      label.scale.setScalar(LABEL_FRACTION * perHeight);
      dot.material.opacity = 1 - daylight;
      label.visible = labelled;
    },
  };
}
