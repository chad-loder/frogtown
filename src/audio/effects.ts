import { Random } from "../art/random.ts";
import { BITES, THUD } from "../core/timing.ts";

/** Sound effects computed as raw samples. Wet sounds are recordings instead: computed ones sound like static. */

const TAU = Math.PI * 2;

/** Fills `seconds` of sound from a function of time, and fades both ends so nothing clicks. */
function render(rate: number, seconds: number, sample: (t: number) => number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(rate * seconds));
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const fade = Math.min(1, t / 0.002, (seconds - t) / 0.01);
    out[i] = Math.tanh(sample(t)) * fade * 0.9;
  }
  return out;
}

/** A tone whose pitch changes over time: it has to add up its phase instead of computing it from the time. */
function tone(rate: number, pitch: (t: number) => number): (t: number) => number {
  let phase = 0;
  return (t) => Math.sin((phase += (TAU * pitch(t)) / rate));
}

/** White noise with the top taken off: a lower `cutoff` sounds duller. */
function noise(rate: number, cutoff: (t: number) => number): (t: number) => number {
  let level = 0;
  let state = 1;
  return (t) => {
    state = Math.imul(state, 48271) % 0x7fffffff;
    return (level += (state / 0x7fffffff - level) * (1 - Math.exp((-TAU * cutoff(t)) / rate)));
  };
}

type Sample = (t: number) => number;
type Make = (rate: number) => Float32Array<ArrayBuffer>;

/** Loud at once at `start`, then dying away. */
const hit = (t: number, start: number, speed: number): number => (t < start ? 0 : Math.exp((start - t) * speed));
/** Swells up to `middle` and away again. */
const pass = (t: number, middle: number, width: number): number => Math.exp(-(((t - middle) / width) ** 2));
/** How much higher something sounds while it comes closer, and lower once it is past. */
const doppler = (t: number, middle: number, strength: number): number => 1 - strength * Math.tanh((t - middle) * 9);

/** Several notes at once, with a brassy edge. */
function horn(rate: number, notes: readonly number[], bend: (t: number) => number): Sample {
  const voices = notes.map((note) => tone(rate, (t) => note * bend(t)));
  return (t) => voices.reduce((sum, voice) => sum + Math.tanh(voice(t) * 2.5), 0) / notes.length;
}

const CAR_HORN = [415, 523];
const TRAIN_HORN = [311, 370, 415, 494, 622];

/** A springy little "bwip". */
const hop: Make = (rate) => {
  const body = tone(rate, (t) => 260 + 520 * (t / 0.1) ** 0.7);
  const tap = noise(rate, () => 2500);
  return render(rate, 0.11, (t) => body(t) * Math.exp(-t * 26) * 0.75 + tap(t) * Math.exp(-t * 400) * 0.6);
};

// How a landing sounds tells what the frog landed on.

const landDry: Make = (rate) => {
  const slap = noise(rate, () => 1400);
  const body = tone(rate, () => 150);
  return render(rate, 0.07, (t) => slap(t) * hit(t, 0, 70) * 1.6 + body(t) * hit(t, 0, 60) * 0.5);
};

/** Couch springs, or a hollow trunk. */
const landSoft: Make = (rate) => {
  const body = tone(rate, (t) => 110 + 60 * hit(t, 0, 30));
  const spring = tone(rate, (t) => 300 + 50 * Math.sin(t * 130));
  return render(rate, 0.2, (t) => body(t) * hit(t, 0, 22) + spring(t) * hit(t, 0, 18) * 0.25);
};

const landRail: Make = (rate) => {
  const rings = [1180, 1870, 2930].map((pitch) => tone(rate, () => pitch));
  return render(rate, 0.3, (t) => rings.reduce((sum, ring, i) => sum + ring(t) * hit(t, 0, 14 + i * 8), 0) * 0.35);
};

// Close calls.

/** Two taps on the horn, from behind. */
const honk: Make = (rate) => {
  const beep = horn(rate, CAR_HORN, () => 1);
  return render(rate, 0.42, (t) => beep(t) * (t % 0.2 < 0.13 && t < 0.4 ? 0.7 : 0));
};

const carPassing: Make = (rate) => {
  const beep = horn(rate, CAR_HORN, (t) => doppler(t, 0.35, 0.13));
  const whoosh = noise(rate, (t) => 400 + 2600 * pass(t, 0.35, 0.15));
  return render(rate, 0.95, (t) => beep(t) * pass(t, 0.33, 0.27) * 0.8 + whoosh(t) * pass(t, 0.37, 0.16) * 1.6);
};

const trainPassing: Make = (rate) => {
  const blast = horn(rate, TRAIN_HORN, (t) => doppler(t, 0.7, 0.1));
  const rumble = noise(rate, () => 320);
  return render(rate, 1.7, (t) => {
    const clack = 0.5 + 0.5 * Math.max(0, Math.sin(t * 42)) ** 6;
    return blast(t) * pass(t, 0.6, 0.5) * 0.85 + rumble(t) * clack * pass(t, 0.8, 0.45) * 3;
  });
};

/** Teeth meeting teeth: a hard, hollow knock. */
function clack(rate: number, start: number): Sample {
  const bones = [430, 980, 1730, 2650].map((pitch) => tone(rate, () => pitch));
  const thud = tone(rate, (t) => 70 + 110 * hit(t, start, 50));
  return (t) => {
    const knock = bones.reduce((sum, bone, i) => sum + bone(t) * hit(t, start, 55 + i * 35), 0);
    return knock * 0.75 + thud(t) * hit(t, start, 26) * 1.5;
  };
}

/** Something breaking between teeth: a burst of separate little cracks, not a hiss. */
function crunch(start: number, seconds: number, seed: number): Sample {
  const random = new Random(seed);
  const cracks = Array.from({ length: 26 }, () => ({
    at: start + random.next() ** 1.6 * seconds,
    pitch: random.between(500, 2800),
    loud: random.between(0.25, 1),
  }));
  return (t) => {
    let sum = 0;
    for (const { at, pitch, loud } of cracks) {
      const since = t - at;
      if (since >= 0 && since < 0.02) sum += Math.sin(TAU * pitch * since) * Math.exp(since * -320) * loud;
    }
    return sum * 1.5;
  };
}

/** Jaws slamming shut on nothing, and once more for good measure. */
const gatorMiss: Make = (rate) => {
  const [big, small] = [clack(rate, 0.02), clack(rate, 0.2)];
  return render(rate, 0.42, (t) => big(t) * 1.2 + small(t) * 0.55);
};

/** Far off, twice: get off the tracks. */
const trainComing: Make = (rate) => {
  const blast = horn(rate, TRAIN_HORN, () => 1);
  const air = noise(rate, () => 900);
  return render(rate, 1.3, (t) => (blast(t) * 0.5 + air(t) * 0.4) * (pass(t, 0.2, 0.15) + pass(t, 0.82, 0.32)));
};

// Deaths.

const carDeath: Make = (rate) => {
  const scream = [1130, 1490, 2210].map((pitch, i) => tone(rate, (t) => pitch * (1 - t * 0.25) + 45 * Math.sin(t * (160 + i * 37))));
  const rubber = noise(rate, () => 4200);
  const thump = tone(rate, (t) => 50 + 130 * hit(t, 0.03, 28));
  return render(rate, 0.95, (t) => {
    const skid = Math.min(1, t * 22) * (t < 0.45 ? 1 : hit(t, 0.45, 9));
    const screech = scream.reduce((sum, voice) => sum + voice(t), 0) * 0.2 + rubber(t) * 0.5;
    return screech * skid * 0.8 + thump(t) * hit(t, 0.03, 12) * 1.6;
  });
};

/** Chomp, chomp, chomp, gulp. */
const gatorDeath: Make = (rate) => {
  const bites = BITES.map((start, i) => {
    const [teeth, bones] = [clack(rate, start), crunch(start, 0.13, i + 1)];
    return (t: number) => teeth(t) * 0.95 + bones(t);
  });
  const gulp = tone(rate, (t) => 300 - 420 * Math.max(0, t - 0.84));
  const burp = tone(rate, (t) => 105 - 40 * Math.max(0, t - 1));
  return render(rate, 1.3, (t) => {
    const belch = Math.tanh(burp(t) * 3) * (0.5 + 0.5 * Math.sin(TAU * 27 * t)) * pass(t, 1.12, 0.1);
    return bites.reduce((sum, bite) => sum + bite(t), 0) + gulp(t) * pass(t, 0.88, 0.05) + belch * 0.55;
  });
};

/** A slide whistle into the depths, and a very small thud. */
const fall: Make = (rate) => {
  const whistle = tone(rate, (t) => (1250 * Math.exp(-t * 1.7) + 90) * (1 + 0.025 * Math.sin(t * 42)));
  const thud = tone(rate, (t) => 60 + 60 * hit(t, THUD, 30));
  return render(rate, 1.45, (t) => {
    const far = Math.exp(-t * 1.5) * (t < 1.1 ? 1 : 0) * Math.min(1, t * 30) * Math.min(1, Math.max(0, (1.1 - t) * 20));
    return whistle(t) * far * 0.7 + thud(t) * hit(t, THUD, 16) * 0.5;
  });
};

const trainDeath: Make = (rate) => {
  const blast = horn(rate, TRAIN_HORN, (t) => doppler(t, 0.5, 0.08));
  const rumble = noise(rate, () => 300);
  const boom = tone(rate, (t) => 38 + 120 * hit(t, 0.06, 18));
  return render(rate, 1.5, (t) => {
    const wheels = 0.4 + 0.6 * Math.max(0, Math.sin(t * 40)) ** 4;
    const smoosh = boom(t) * hit(t, 0.06, 7) * 1.8;
    return blast(t) * pass(t, 0.35, 0.4) * 0.6 + rumble(t) * wheels * pass(t, 0.5, 0.45) * 2.6 + smoosh;
  });
};

/** One bright note of a streak. The game plays it higher with every hop. */
const ping: Make = (rate) => {
  const [low, high] = [tone(rate, () => 523), tone(rate, () => 1046)];
  return render(rate, 0.3, (t) => (low(t) * 0.7 + high(t) * 0.4) * Math.exp(-t * 14));
};

/** Four rising notes, like a coin machine paying out. */
const badge: Make = (rate) => {
  const notes = [523, 659, 784, 1046].map((pitch, i) => ({ voice: horn(rate, [pitch, pitch * 2.003], () => 1), start: i * 0.085 }));
  return render(rate, 0.95, (t) => notes.reduce((sum, { voice, start }, i) => sum + voice(t) * hit(t, start, i === 3 ? 4.5 : 13), 0) * 0.5);
};

/** Teletype and brass: something terrible has happened, and here is a song about it. */
const newsJingle: Make = (rate) => {
  const stabs = ([[0, [196, 294, 392]], [0.22, [196, 294, 392]], [0.44, [233, 349, 466]], [0.88, [262, 392, 523]], [1.32, [294, 440, 587, 880]]] as const).map(
    ([start, notes]) => ({ start, voice: horn(rate, notes, () => 1), drum: tone(rate, (t) => 55 + 90 * hit(t, start, 25)) }),
  );
  const key = noise(rate, () => 5200);
  return render(rate, 3, (t) => {
    const brass = stabs.reduce((sum, { start, voice, drum }, i) => {
      const last = i === stabs.length - 1;
      return sum + voice(t) * hit(t, start, last ? 2 : 8) * 0.55 + drum(t) * hit(t, start, 12) * 0.7;
    }, 0);
    return brass + key(t) * hit(t % 0.083, 0, 130) * 0.5 * Math.min(1, (3 - t) * 2);
  });
};

// On the street.

/** Friends call: now! Two croaks, the second one higher. */
const croak: Make = (rate) => {
  const throat = horn(rate, [165, 168], (t) => (t < 0.2 ? 1 : 1.5) * (1 + 0.15 * Math.sin(t * 20)));
  const rattle = (t: number): number => 0.35 + 0.65 * Math.max(0, Math.sin(TAU * 38 * t));
  return render(rate, 0.5, (t) => throat(t) * rattle(t) * (pass(t, 0.08, 0.05) + pass(t, 0.3, 0.08)));
};

/** Boots, as a riot line opens. */
const shuffle: Make = (rate) => {
  const boots = noise(rate, () => 700);
  const ground = tone(rate, () => 70);
  return render(rate, 0.6, (t) => (boots(t) * 2.2 + ground(t) * 0.6) * hit(t % 0.15, 0, 34) * Math.min(1, (0.6 - t) * 4));
};

/** The bloc links up: three stomps and a shout of many throats. */
const rally: Make = (rate) => {
  const stomp = tone(rate, (t) => 62 + 50 * hit(t % 0.14, 0, 40));
  const shout = horn(rate, [220, 277, 330, 334], (t) => 1 + 0.06 * Math.sin(t * 31));
  return render(rate, 0.9, (t) => (t < 0.42 ? stomp(t) * hit(t % 0.14, 0, 22) * 1.2 : 0) + shout(t) * pass(t, 0.6, 0.13) * 0.45);
};

/** A pea whistle: the line is about to open. */
const whistle: Make = (rate) => {
  const pea = tone(rate, (t) => 2350 + 130 * Math.sin(TAU * 34 * t));
  return render(rate, 0.6, (t) => pea(t) * (0.6 + 0.4 * Math.sin(TAU * 34 * t)) * (pass(t, 0.1, 0.06) + pass(t, 0.37, 0.14)) * 0.6);
};

/** A launcher: hollow and short. */
const launch: Make = (rate) => {
  const tube = tone(rate, (t) => 95 + 260 * hit(t, 0, 40));
  const puff = noise(rate, () => 900);
  return render(rate, 0.25, (t) => tube(t) * hit(t, 0, 18) * 1.1 + puff(t) * hit(t, 0, 24) * 1.4);
};

const thud: Make = (rate) => {
  const body = tone(rate, (t) => 60 + 90 * hit(t, 0, 35));
  const hiss = noise(rate, () => 3200);
  return render(rate, 0.5, (t) => body(t) * hit(t, 0, 20) + hiss(t) * hit(t, 0.02, 8) * 0.35);
};

/**
 * Two blips of a patrol car's siren: woop-woop. Each shoots up, settles on its top note and stops dead, and the street
 * answers. `length` is the seconds of one blip and `every` those from one to the next: 0.215 and 0.29 on a real car.
 */
export const woop = (length: number, every: number): Make => (rate) => {
  // However short it is, it gets to the top note.
  const rise = length * 0.29;
  const blips = (late: number): Sample => {
    let phase = 0;
    return (time) => {
      const t = time - late;
      const at = t % every;
      if (t < 0 || t > every * 2 || at > length + 0.015) return 0;
      const up = 1310 - 720 * Math.exp(-at / rise);
      const sag = at > length - 0.02 ? 1 - (at - length + 0.02) * 3 : 1;
      phase += (TAU * up * sag) / rate;
      const loud = (0.45 + 0.55 * Math.min(1, at / (length * 0.45))) * Math.min(1, at / 0.005) * Math.min(1, (length + 0.015 - at) / 0.02);
      return (Math.sin(phase) + 0.06 * Math.sin(phase * 2) + 0.09 * Math.sin(phase * 3)) * loud;
    };
  };
  const siren = blips(0);
  // Walls on both sides of the street, each echo fainter than the one before.
  const echoes = [0.043, 0.071, 0.113, 0.167, 0.229].map((late, i) => ({ sound: blips(late), share: 0.12 * 0.6 ** i }));
  return render(rate, every * 2 + 0.25, (t) => siren(t) * 0.95 + echoes.reduce((sum, { sound, share }) => sum + sound(t) * share, 0));
};

/** Choppier than life, at the same pitch. */
const whoop = woop(0.13, 0.2);

/** Two short yelps of a siren, right behind. */
const siren: Make = (rate) => {
  const wail = horn(rate, [640], (t) => 1 + 0.7 * ((t * 4) % 1));
  return render(rate, 0.75, (t) => wail(t) * Math.min(1, (0.75 - t) * 6) * 0.6);
};

/** A zip tie. */
const arrested: Make = (rate) => {
  const teeth = noise(rate, () => 5000);
  const drop = tone(rate, (t) => 330 - 190 * t);
  return render(rate, 0.9, (t) => {
    const zip = t < 0.3 ? hit(t % 0.016, 0, 260) * (0.5 + t * 2) : 0;
    return teeth(t) * zip * 2.2 + Math.tanh(drop(t) * 2) * pass(t, 0.6, 0.16) * 0.35;
  });
};

/** A cartoon knock on the head. */
const bonk: Make = (rate) => {
  const [wood, ring] = [tone(rate, (t) => 420 + 260 * hit(t, 0, 60)), tone(rate, (t) => 1150 + 60 * Math.sin(t * 40))];
  return render(rate, 0.9, (t) => wood(t) * hit(t, 0, 22) * 1.2 + ring(t) * hit(t, 0.06, 5) * 0.3);
};

export const EFFECTS = {
  croak, honk, shuffle, rally, whoop, whistle, launch, thud, siren, arrested, bonk,
  ping, badge, newsJingle,
  hop, landDry, landSoft, landRail,
  carPassing, trainPassing, gatorMiss, trainComing,
  carDeath, gatorDeath, trainDeath, fall,
};
export type Effect = keyof typeof EFFECTS;

export type Computed = [Effect, Float32Array<ArrayBuffer>][];

/** Yields after each sound, so whoever does this on the page itself can let it breathe. */
export function* computeEffects(rate: number): Generator<void, Computed> {
  const computed: Computed = [];
  for (const name of Object.keys(EFFECTS) as Effect[]) {
    computed.push([name, EFFECTS[name](rate)]);
    yield;
  }
  return computed;
}
