/* Copied from sim/src/rng.mjs (plant-sim) so the sims build without the rest of the repo. Keep in step by hand. */
/*
 * rng.mjs — the engine's seeded random numbers.
 *
 * Every random draw in the simulator comes from here, so a run is reproducible from
 * (plant type, size, seed, start time). Streams are FORKED by label (machine code + purpose), so
 * adding a signal to one machine does not shift the random sequence of every other machine.
 *
 *   sfc32  — the generator (fast, 128-bit state, passes PractRand to large sizes)
 *   cyrb128 — string → 4×32-bit seed
 *   gauss  — Box–Muller with the spare cached
 *   pink   — Paul Kellet's "economy" 1/f filter over the stream's white noise, normalized to σ = 1
 */

export function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0, k; i < str.length; i++) {
    k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= (h2 ^ h3 ^ h4); h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/* Kellet economy pink filter coefficients and the analytic variance used to normalize it. */
const PA = [0.99765, 0.963, 0.57];
const PC = [0.0990460, 0.2965164, 1.0526913];
const PW = 0.1848;
const PINK_SD = (() => {
  let v = PW * PW;
  for (let i = 0; i < 3; i++) {
    v += 2 * PC[i] * PW;
    for (let j = 0; j < 3; j++) { v += PC[i] * PC[j] / (1 - PA[i] * PA[j]); }
  }
  return Math.sqrt(v);
})();

export class Rng {
  constructor(seed, label = '') {
    const [a, b, c, d] = cyrb128(String(seed) + '|' + label);
    this.a = a; this.b = b; this.c = c; this.d = d;
    this.seed = String(seed);
    this.label = label;
    this._spare = NaN;
    for (let i = 0; i < 12; i++) { this.next(); }
    /* bound closures for expr.mjs compile() (rand/gauss as context functions) */
    this.rand = () => this.next();
    this.gauss = (mu = 0, sd = 1) => mu + sd * this.normal();
  }
  /* uniform [0, 1) */
  next() {
    let a = this.a, b = this.b, c = this.c, d = this.d;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    this.a = a; this.b = b; this.c = c; this.d = d;
    return (t >>> 0) / 4294967296;
  }
  /* standard normal */
  normal() {
    if (this._spare === this._spare) { const s = this._spare; this._spare = NaN; return s; }
    let u = 0;
    while (u === 0) { u = this.next(); }
    const v = this.next();
    const r = Math.sqrt(-2 * Math.log(u));
    this._spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  }
  uniform(min, max) { return min + (max - min) * this.next(); }
  /* {min,max} range object (profile shape) or a number */
  range(r, dflt = 0) {
    if (r === undefined || r === null) { return dflt; }
    if (typeof r === 'number') { return r; }
    return r.min + (r.max - r.min) * this.next();
  }
  int(min, max) { return Math.floor(min + (max - min + 1) * this.next()); }
  intRange(r, dflt = 0) {
    if (r === undefined || r === null) { return dflt; }
    if (typeof r === 'number') { return Math.round(r); }
    return this.int(Math.round(r.min), Math.round(r.max));
  }
  chance(p) { return p > 0 && this.next() < p; }
  /* exponential waiting time with the given mean */
  exp(mean) { return -Math.log(1 - this.next()) * mean; }
  pick(list) { return list[Math.floor(this.next() * list.length)]; }
  weighted(list, w = x => (x.weight ?? 1)) {
    let total = 0;
    for (const x of list) { total += Math.max(0, w(x)); }
    if (total <= 0) { return this.pick(list); }
    let r = this.next() * total;
    for (const x of list) { r -= Math.max(0, w(x)); if (r < 0) { return x; } }
    return list[list.length - 1];
  }
  fork(label) { return new Rng(this.seed, this.label + '/' + label); }
}

/* Pink (1/f) noise source with unit standard deviation. State is three floats; no allocation per draw. */
export class Pink {
  constructor(rng) { this.rng = rng; this.b0 = 0; this.b1 = 0; this.b2 = 0; for (let i = 0; i < 400; i++) { this.next(); } }
  next() {
    const w = this.rng.normal();
    this.b0 = PA[0] * this.b0 + w * PC[0];
    this.b1 = PA[1] * this.b1 + w * PC[1];
    this.b2 = PA[2] * this.b2 + w * PC[2];
    return (this.b0 + this.b1 + this.b2 + w * PW) / PINK_SD;
  }
}
