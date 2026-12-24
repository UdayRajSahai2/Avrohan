// Game sound, made in the browser with the Web Audio API: no audio files. Engine rumble
// and wind are filtered noise whose loudness follows the game; cues are short tones.
// Sound only adds to what the screen already says: every cue has a visible counterpart.
// https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API

export type Cue = "stage" | "fix" | "warn" | "land" | "crash" | "star";

export interface GameSound {
  /** Starts audio; call it from a key press or tap (browsers block audio before one). */
  unlock(): void;
  setMuted(muted: boolean): void;
  /** 0 to 1: engine thrust. Cheap to call every frame: it only moves a gain. */
  engine(level: number): void;
  /** 0 to 1: rushing air around the vehicle. */
  wind(level: number): void;
  cue(kind: Cue): void;
}

/** Overall loudness and each layer's at full (chosen by ear). */
const MASTER = 0.5;
const ENGINE_MAX = 0.55;
const WIND_MAX = 0.25;
/** How quickly a loop follows its level, in seconds. */
const FOLLOW_S = 0.08;

interface Tone {
  hz: number;
  /** Seconds after the cue starts. */
  atS: number;
  durS: number;
  type: OscillatorType;
}

const CUES: Record<Cue, Tone[]> = {
  stage: [{ hz: 160, atS: 0, durS: 0.18, type: "square" }],
  fix: [
    { hz: 880, atS: 0, durS: 0.09, type: "sine" },
    { hz: 1320, atS: 0.1, durS: 0.12, type: "sine" },
  ],
  warn: [{ hz: 660, atS: 0, durS: 0.12, type: "square" }],
  land: [
    { hz: 523, atS: 0, durS: 0.15, type: "triangle" },
    { hz: 659, atS: 0.15, durS: 0.15, type: "triangle" },
    { hz: 784, atS: 0.3, durS: 0.3, type: "triangle" },
  ],
  crash: [{ hz: 70, atS: 0, durS: 0.7, type: "sawtooth" }],
  star: [{ hz: 1175, atS: 0, durS: 0.16, type: "sine" }],
};

export function createSound(): GameSound {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let engineGain: GainNode | null = null;
  let windGain: GainNode | null = null;
  let muted = false;

  function noiseLoop(audio: AudioContext, filter: BiquadFilterNode, out: GainNode) {
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(filter).connect(out);
    source.start();
  }

  function start(): AudioContext {
    const audio = new AudioContext();
    master = audio.createGain();
    master.gain.value = muted ? 0 : MASTER;
    master.connect(audio.destination);
    engineGain = audio.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(master);
    windGain = audio.createGain();
    windGain.gain.value = 0;
    windGain.connect(master);
    noiseLoop(audio, new BiquadFilterNode(audio, { type: "lowpass", frequency: 160 }), engineGain);
    noiseLoop(audio, new BiquadFilterNode(audio, { type: "bandpass", frequency: 700, Q: 0.6 }), windGain);
    return audio;
  }

  // Only real changes are scheduled, so calling these every frame adds no audio events.
  const last = new Map<GainNode, number>();
  const follow = (gain: GainNode | null, value: number) => {
    if (!ctx || !gain || Math.abs((last.get(gain) ?? Number.NaN) - value) < 0.005) return;
    last.set(gain, value);
    gain.gain.setTargetAtTime(value, ctx.currentTime, FOLLOW_S);
  };

  return {
    unlock() {
      ctx ??= start();
      if (ctx.state === "suspended") void ctx.resume();
    },
    setMuted(next) {
      muted = next;
      follow(master, muted ? 0 : MASTER);
    },
    engine(level) {
      follow(engineGain, Math.max(0, Math.min(1, level)) * ENGINE_MAX);
    },
    wind(level) {
      follow(windGain, Math.max(0, Math.min(1, level)) * WIND_MAX);
    },
    cue(kind) {
      if (!ctx || !master || muted) return;
      const now = ctx.currentTime;
      for (const tone of CUES[kind]) {
        const osc = new OscillatorNode(ctx, { type: tone.type, frequency: tone.hz });
        const env = new GainNode(ctx, { gain: 0 });
        const t0 = now + tone.atS;
        env.gain.setValueAtTime(0, t0);
        env.gain.linearRampToValueAtTime(0.3, t0 + 0.01);
        env.gain.exponentialRampToValueAtTime(0.001, t0 + tone.durS);
        osc.connect(env).connect(master);
        osc.start(t0);
        osc.stop(t0 + tone.durS + 0.05);
      }
    },
  };
}
