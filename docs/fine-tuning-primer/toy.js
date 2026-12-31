/* A very small language model, a trainer and a LoRA adapter, in plain JavaScript.
   Runs in the page and in Node (tools/). Nothing here is faked: every score the
   page shows for the "toy model" comes from these functions.

   words -> average of word vectors (frozen)
         -> tanh(W1 e + b1) -> tanh(W2 h + b2)    the two layers we fine-tune
         -> U h                                   (frozen) one score per answer token */
(function (root) {
  "use strict";
  const D = 16;                                   // width of the model
  const CONCEPTS = ["call", "function", "class", "loop", "import", "try", "if", "variable"];
  const SELECTORS = [".call", ".fn", ".class", ".loop", ".import", ".try", ".if", ".var"];
  const K = CONCEPTS.length;

  // ours = words the training author uses; theirs = words somebody else uses
  const OURS = [["calls"], ["functions"], ["classes"], ["loops"], ["imports"], ["handlers"], ["conditionals"], ["variables"]];
  const MORE = [["call", "invoke"], ["function", "defined"], ["class", "types"], ["loop", "iterate"], ["import", "dependencies"], ["try", "exceptions"], ["if", "checks"], ["variable", "assigned"]];
  const THEIRS = [["invocations", "invoked", "calling"], ["routines", "methods", "subroutine"], ["structs", "objects", "type"], ["iterates", "repeats", "iteration"], ["includes", "requires", "packages"], ["catches", "guarded", "errors"], ["branches", "conditions", "decision"], ["values", "assignments", "constants"]];

  // How requests are phrased. With one phrasing each construct always comes in the same frame.
  const FIXED = ["W to N", "the W named N", "all W like N", "W in N", "W from N", "W around N", "W on N", "W called N"];
  const VARIED = ["where are the W in N", "W N", "find the W for N", "show me W about N", "list W in N", "which W use N"];
  const FRESH = ["take me to the W for N", "what W does N have", "are there W near N", "N W", "who wrote the W in N", "any W with N please"];
  const NAMES_TRAIN = ["open", "main", "parse", "read", "load", "render", "user", "config", "token", "cache"];
  const NAMES_TEST = ["write", "server", "query", "path", "stream", "report", "index", "queue"];

  const vocab = new Map();
  const add = (w) => { if (!vocab.has(w)) vocab.set(w, vocab.size); };
  for (const g of [OURS, MORE, THEIRS]) g.forEach((ws) => ws.forEach(add));
  for (const f of [...FIXED, ...VARIED, ...FRESH]) f.split(" ").forEach((w) => { if (w !== "W" && w !== "N") add(w); });
  [...NAMES_TRAIN, ...NAMES_TEST].forEach(add);
  const V = vocab.size;

  function rng(seed) {
    let a = (seed * 2654435761) >>> 0;
    const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    u.normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
    u.pick = (xs) => xs[Math.floor(u() * xs.length)];
    u.shuffle = (xs) => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };
    return u;
  }

  const tokens = (text) => text.toLowerCase().split(/[^a-z]+/).filter((w) => vocab.has(w)).map((w) => vocab.get(w));
  const phrase = (frame, w, n) => frame.replace("W", w).replace("N", n);

  /* Training rows, the way the reader chose to prepare them. */
  function makeRows(o, seed) {
    const r = rng(seed), rows = [], known = o.coverage === "half" ? 4 : K;
    for (let i = 0; i < o.rows; i++) {
      const k = i % known;
      const text = o.wording === "one"
        ? phrase(FIXED[k], OURS[k][0], r.pick(NAMES_TRAIN))
        : phrase(r.pick([...FIXED, ...VARIED]), r.pick([...OURS[k], ...MORE[k]]), r.pick(NAMES_TRAIN));
      let label = k;
      if (r() < o.wrong) label = (k + 1 + Math.floor(r() * (known - 1))) % known;
      rows.push({ text, ids: tokens(text), y: K + label, k });
    }
    return r.shuffle(rows);
  }
  /* Three tests. "own": the same author and wording. "fresh": someone else's words.
     Each covers all eight constructs, so a gap in the training data shows up. */
  function makeTests(o) {
    const own = [], fresh = [];
    for (let k = 0; k < K; k++) {
      for (const n of NAMES_TEST) {
        const covered = o.coverage !== "half" || k < 4;
        if (covered) {
          const r = rng(1000 + k * 31 + n.length);
          const t = o.wording === "one" ? phrase(FIXED[k], OURS[k][0], n)
            : phrase(r.pick([...FIXED, ...VARIED]), r.pick([...OURS[k], ...MORE[k]]), n);
          own.push({ text: t, ids: tokens(t), y: K + k, k });
        }
      }
      FRESH.forEach((f, i) => THEIRS[k].forEach((w, j) => {
        const t = phrase(f, w, NAMES_TEST[(i * 3 + j + k) % NAMES_TEST.length]);
        fresh.push({ text: t, ids: tokens(t), y: K + k, k });
      }));
    }
    return { own, fresh };
  }

  const zeros = (n) => new Float64Array(n);
  const mat = (r, n, s) => Float64Array.from({ length: n }, () => r.normal() * s);
  const mul = (B, A, d, r, n) => {                // (d x r)(r x n)
    const out = zeros(d * n);
    for (let i = 0; i < d; i++) for (let k = 0; k < r; k++) { const b = B[i * r + k]; if (b) for (let j = 0; j < n; j++) out[i * n + j] += b * A[k * n + j]; }
    return out;
  };

  function forward(m, W1, W2, ids, s) {
    const { E, U, b1, b2 } = m, O = 2 * K;
    s.e.fill(0);
    for (const t of ids) for (let j = 0; j < D; j++) s.e[j] += E[t * D + j];
    const c = 1 / Math.max(1, ids.length); for (let j = 0; j < D; j++) s.e[j] *= c;
    for (let i = 0; i < D; i++) { let a = b1[i]; for (let j = 0; j < D; j++) a += W1[i * D + j] * s.e[j]; s.h[i] = Math.tanh(a); }
    for (let i = 0; i < D; i++) { let a = b2[i]; for (let j = 0; j < D; j++) a += W2[i * D + j] * s.h[j]; s.g[i] = Math.tanh(a); }
    let mx = -Infinity;
    for (let o = 0; o < O; o++) { let a = 0; for (let j = 0; j < D; j++) a += U[o * D + j] * s.g[j]; s.p[o] = a; if (a > mx) mx = a; }
    let z = 0; for (let o = 0; o < O; o++) { s.p[o] = Math.exp(s.p[o] - mx); z += s.p[o]; }
    for (let o = 0; o < O; o++) s.p[o] /= z;
    return s.p;
  }
  const scratch = () => ({ e: zeros(D), h: zeros(D), g: zeros(D), p: zeros(2 * K), dg: zeros(D), dh: zeros(D), de: zeros(D) });

  /* Gradient of the loss with respect to W1 and W2 for one row (plus E, U, b for pretraining). */
  function backward(m, W1, W2, row, s, G) {
    const p = forward(m, W1, W2, row.ids, s), O = 2 * K, { U } = m;
    s.dg.fill(0);
    for (let o = 0; o < O; o++) { const d = p[o] - (o === row.y ? 1 : 0); for (let j = 0; j < D; j++) { s.dg[j] += d * U[o * D + j]; if (G.U) G.U[o * D + j] += d * s.g[j]; } }
    for (let i = 0; i < D; i++) s.dg[i] *= 1 - s.g[i] * s.g[i];
    s.dh.fill(0);
    for (let i = 0; i < D; i++) { const d = s.dg[i]; if (G.b2) G.b2[i] += d; for (let j = 0; j < D; j++) { G.W2[i * D + j] += d * s.h[j]; s.dh[j] += d * W2[i * D + j]; } }
    for (let i = 0; i < D; i++) s.dh[i] *= 1 - s.h[i] * s.h[i];
    s.de.fill(0);
    for (let i = 0; i < D; i++) { const d = s.dh[i]; if (G.b1) G.b1[i] += d; for (let j = 0; j < D; j++) { G.W1[i * D + j] += d * s.e[j]; s.de[j] += d * W1[i * D + j]; } }
    if (G.E) { const c = 1 / Math.max(1, row.ids.length); for (const t of row.ids) for (let j = 0; j < D; j++) G.E[t * D + j] += c * s.de[j]; }
    return -Math.log(Math.max(1e-12, p[row.y]));
  }

  function adam(P, lr) {
    const M = {}, S = {}; let t = 0;
    for (const k in P) { M[k] = zeros(P[k].length); S[k] = zeros(P[k].length); }
    return (G, n, scale = 1) => {
      t++; const c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t;
      for (const k in P) for (let i = 0; i < P[k].length; i++) {
        const g = G[k][i] / n; M[k][i] = 0.9 * M[k][i] + 0.1 * g; S[k][i] = 0.999 * S[k][i] + 0.001 * g * g;
        P[k][i] -= lr * scale * (M[k][i] / c1) / (Math.sqrt(S[k][i] / c2) + 1e-8);
      }
    };
  }

  /* The base model: learns English. Answers with an English word, never a selector. */
  function pretrain(seed = 7, steps = 800, u = 0.8) {
    const r = rng(seed);
    const m = { E: mat(r, V * D, 0.5), W1: mat(r, D * D, 0.35), W2: mat(r, D * D, 0.35), U: mat(r, 2 * K * D, u), b1: zeros(D), b2: zeros(D) };
    const step = adam(m, 0.01), G = {}, s = scratch(); for (const k in m) G[k] = zeros(m[k].length);
    const frames = [...FIXED, ...VARIED, ...FRESH], names = [...NAMES_TRAIN, ...NAMES_TEST];
    let loss = 0;
    for (let i = 0; i < steps; i++) {
      for (const k in G) G[k].fill(0); loss = 0;
      for (let b = 0; b < 16; b++) {
        const k = Math.floor(r() * K), w = r.pick([...OURS[k], ...MORE[k], ...THEIRS[k]]);
        loss += backward(m, m.W1, m.W2, { ids: tokens(phrase(r.pick(frames), w, r.pick(names))), y: k }, s, G) / 16;
      }
      G.U.fill(0, K * D);                         // the selector tokens exist, but nothing ever teaches them
      step(G, 16, 0.5 * (1 + Math.cos(Math.PI * i / steps)));
    }
    return m;
  }

  /* Fine-tune. mode "lora": W stays frozen, only B (d x r) and A (r x d) learn. mode "full": W itself learns. */
  function tuner(m, rows, o = {}) {
    const { rank = 4, seed = 1, steps = 300, lr = 0.02, mode = "lora", init = "zeroB", scaling = 2, batch = 8 } = o;
    const r = rng(seed + 500), P = {}, G = {}, s = scratch(), base = [m.W1, m.W2];
    const gW = { W1: zeros(D * D), W2: zeros(D * D) };
    if (mode === "full") { P.W1 = m.W1.slice(); P.W2 = m.W2.slice(); }
    else for (const l of [1, 2]) {
      P["A" + l] = init === "bothZero" ? zeros(rank * D) : mat(r, rank * D, 1 / Math.sqrt(D));
      P["B" + l] = init === "bothRandom" ? mat(r, D * rank, 1 / Math.sqrt(D)) : zeros(D * rank);
    }
    for (const k in P) G[k] = zeros(P[k].length);
    const step = adam(P, lr), total = steps, order = rows.slice();
    let n = 0, at = 0; r.shuffle(order);
    const self = {
      total, P, rank, scaling, losses: [],
      get done() { return n >= total; }, get step() { return n; },
      delta(l) { if (mode === "full") return P["W" + l].map((v, i) => v - base[l - 1][i]); const d = mul(P["B" + l], P["A" + l], D, rank, D); return d.map((v) => v * scaling); },
      weights(strength = 1) { return [1, 2].map((l) => { const d = self.delta(l); return base[l - 1].map((v, i) => v + strength * d[i]); }); },
      advance(k = 1) {
        for (; k > 0 && n < total; k--) {
          const [W1, W2] = self.weights(); gW.W1.fill(0); gW.W2.fill(0);
          let loss = 0, c = 0;
          for (; c < batch && at < order.length; c++, at++) loss += backward(m, W1, W2, order[at], s, gW);
          if (at >= order.length) { at = 0; r.shuffle(order); }
          if (mode === "full") { G.W1.set(gW.W1); G.W2.set(gW.W2); }
          else for (const l of [1, 2]) {              // chain rule: dB = dW Aᵀ, dA = Bᵀ dW
            const g = gW["W" + l], A = P["A" + l], B = P["B" + l], gA = G["A" + l], gB = G["B" + l]; gA.fill(0); gB.fill(0);
            for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) { const v = g[i * D + j] * scaling; for (let q = 0; q < rank; q++) { gB[i * rank + q] += v * A[q * D + j]; gA[q * D + j] += v * B[i * rank + q]; } }
          }
          step(G, c, 0.5 * (1 + Math.cos(Math.PI * n / total)));
          self.losses.push(loss / c); n++;
        }
        return self;
      },
    };
    return self;
  }

  function score(m, W, test) {
    const s = scratch(); let ok = 0;
    for (const q of test) { const p = forward(m, W[0], W[1], q.ids, s); let b = 0; for (let o = 1; o < 2 * K; o++) if (p[o] > p[b]) b = o; if (b === q.y) ok++; }
    return ok / test.length;
  }
  function answer(m, W, text) {
    const ids = tokens(text), p = Array.from(forward(m, W[0], W[1], ids, scratch()));
    return p.map((v, i) => ({ token: i < K ? CONCEPTS[i] : SELECTORS[i - K], selector: i >= K, p: v })).sort((a, b) => b.p - a.p);
  }

  /* Average loss over a set of rows, with no training. */
  function lossOf(m, W, rows) { const s = scratch(); return rows.reduce((t, q) => t - Math.log(Math.max(1e-12, forward(m, W[0], W[1], q.ids, s)[q.y])), 0) / rows.length; }

  /* Singular values by one-sided Jacobi: M = Σ sᵢ uᵢ vᵢᵀ, biggest first. */
  function svd(M, n = D) {
    const A = M.slice(), Vt = zeros(n * n); for (let i = 0; i < n; i++) Vt[i * n + i] = 1;
    for (let sweep = 0; sweep < 60; sweep++) {
      let off = 0;
      for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
        let a = 0, b = 0, c = 0;
        for (let i = 0; i < n; i++) { const x = A[i * n + p], y = A[i * n + q]; a += x * x; b += y * y; c += x * y; }
        if (Math.abs(c) < 1e-15 * Math.sqrt(a * b) || c === 0) continue;
        off = Math.max(off, Math.abs(c) / Math.sqrt(a * b));
        const z = (b - a) / (2 * c), t = Math.sign(z || 1) / (Math.abs(z) + Math.sqrt(1 + z * z)), cs = 1 / Math.sqrt(1 + t * t), sn = cs * t;
        for (let i = 0; i < n; i++) {
          const x = A[i * n + p], y = A[i * n + q]; A[i * n + p] = cs * x - sn * y; A[i * n + q] = sn * x + cs * y;
          const u = Vt[i * n + p], w = Vt[i * n + q]; Vt[i * n + p] = cs * u - sn * w; Vt[i * n + q] = sn * u + cs * w;
        }
      }
      if (off < 1e-12) break;
    }
    const parts = [];
    for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < n; i++) s += A[i * n + j] ** 2; s = Math.sqrt(s); parts.push({ s, u: Float64Array.from({ length: n }, (_, i) => s ? A[i * n + j] / s : 0), v: Float64Array.from({ length: n }, (_, i) => Vt[i * n + j]) }); }
    return parts.sort((a, b) => b.s - a.s);
  }
  const keep = (parts, r, n = D) => { const M = zeros(n * n); for (const { s, u, v } of parts.slice(0, r)) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i * n + j] += s * u[i] * v[j]; return M; };

  const api = { D, K, V, CONCEPTS, SELECTORS, NAMES_TEST, vocab, rng, tokens, makeRows, makeTests, pretrain, tuner, score, answer, svd, keep, mul, lossOf, backward, scratch };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Toy = api;
})(typeof self !== "undefined" ? self : this);
