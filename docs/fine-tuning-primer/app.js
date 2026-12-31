"use strict";
{
const $ = (id) => document.getElementById(id), { D, K, CONCEPTS, SELECTORS } = Toy;
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const pct = (x) => Math.round(100 * x), mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const still = matchMedia("(prefers-reduced-motion:reduce)").matches;

/* A row of choices. options: [[value, label], ...] */
function seg(id, options, value, onChange) {
  const el = $(id);
  el.innerHTML = options.map(([, l], i) => `<button type="button" data-i="${i}">${l}</button>`).join("");
  const paint = () => [...el.children].forEach((b, i) => b.setAttribute("aria-pressed", options[i][0] === value));
  el.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; value = options[b.dataset.i][0]; paint(); onChange(value); };
  paint(); return { get value() { return value; } };
}

/* ---------- Prompt first: measured scores, first 108 questions ---------- */
{
  const S = { "0.8": { base: 27, tuned: 81 }, "2": { base: 31, tuned: 82 }, "4": { base: 57, tuned: 90 } };
  const st = { size: "0.8", card: false, tuned: false };
  const draw = () => {
    const v = !st.card ? 0 : S[st.size][st.tuned ? "tuned" : "base"], n = st.size + "B";
    $("pScore").textContent = v + "%"; $("pBar").style.width = v + "%";
    $("pSay").textContent = !st.card && !st.tuned ? `The plain ${n} scores zero. It treats the question as chat and replies in English.`
      : !st.card ? `Still zero. It was trained with the card in front of every question, so without the card it goes back to chatting.`
      : !st.tuned ? (st.size === "4" ? `The card alone gets the ${n} past half. An untrained 27B scored close to 90% with it, so a big enough model may not need training.` : `The card alone gets the ${n} to ${v}%, with no training at all.`)
      : `About 800 examples took the ${n} from ${S[st.size].base}% to ${v}%. The smaller the model, the more it gained.`;
  };
  const set = (k) => (v) => { st[k] = v; draw(); };
  seg("size", [["0.8", "0.8 billion"], ["2", "2 billion"], ["4", "4 billion"]], st.size, set("size"));
  seg("card", [[false, "No"], [true, "Yes"]], st.card, set("card"));
  seg("tuned", [[false, "No"], [true, "Yes"]], st.tuned, set("tuned"));
  draw();
}

/* ---------- One row, token by token ---------- */
{
  const N = [1435, 29, 7], total = 1471, cv = $("tok");
  const draw = () => {
    const cap = +$("cap").value, cut = Math.max(0, total - cap), w = cv.clientWidth, cols = Math.floor(w / 8), step = w / cols, rows = Math.ceil(total / cols), r = devicePixelRatio || 1;
    cv.style.height = rows * step + "px"; cv.width = w * r; cv.height = rows * step * r;
    const c = cv.getContext("2d"); c.scale(r, r);
    const col = [css("--blue"), css("--teal"), css("--gold")];
    for (let i = 0; i < total; i++) {
      c.fillStyle = col[i < N[0] ? 0 : i < N[0] + N[1] ? 1 : 2]; const X = (i % cols) * step + 1, Y = Math.floor(i / cols) * step + 1;
      if (i < cut) { c.strokeStyle = css("--faint"); c.lineWidth = 0.75; c.strokeRect(X + 0.5, Y + 0.5, step - 3, step - 3); } else c.fillRect(X, Y, step - 2, step - 2);
    }
    $("capOut").textContent = cap.toLocaleString("en-US") + " tokens";
    $("capSay").textContent = cut ? `The first ${cut.toLocaleString("en-US")} tokens are gone, so the model learns from ${pct(1 - cut / N[0])}% of its instructions. Training would run without complaint.` : "Everything fits. Only the seven gold tokens at the end are graded.";
  };
  $("cap").oninput = draw; new ResizeObserver(draw).observe(cv.parentElement);
  const redraw = new MutationObserver(draw); redraw.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", draw); draw();
}

/* ---------- Dots on a line ---------- */
function strip(el, sets, lo = 0, hi = 100, ticks = [0, 25, 50, 75, 100], avg = null) {
  const x = (v) => (100 * (v - lo)) / (hi - lo);
  let h = "";
  for (const { vals, cls } of sets) { const seen = {}; for (const v of vals) { const k = Math.round(x(v) / 4), n = (seen[k] = (seen[k] || 0) + 1) - 1; h += `<i class="${cls || ""}" style="left:${x(v)}%;bottom:${3 + (n % 5) * 8}px"></i>`; } }
  if (avg != null) h += `<b class="${x(avg) > 50 ? "left" : ""}" style="left:${x(avg)}%">${Math.round(avg)}</b>`;
  h += ticks.map((t) => `<span style="left:${x(t)}%">${t}</span>`).join("");
  el.innerHTML = h;
}

/* ---------- Check the rows: six real proposals ---------- */
{
  const R = [
    { q: "functions that call memcpy", w: ["which routines copy raw bytes between buffers", "find every definition containing a memcpy invocation"], a: ".fn:has(.call#memcpy)", m: "13 of the 272 functions", d: "<code>.fn:has(.call#strlen)</code> finds a different 26", t: "Nothing with this answer", ok: true, y: "Every part of the answer does some work. Drop the filter and you get 272 functions instead of 13. The three wordings barely share a word." },
    { q: "loops that make a function call", w: ["which loop bodies invoke a function", "find loops containing a call expression"], a: ".loop:has(.call)", m: "46 of the 46 loops", d: "<code>.loop:has(.jump)</code> finds a different 8", t: "Nothing with this answer", ok: false, y: "Every loop in this code calls something, so plain <code>.loop</code> would score just as well. The row can’t teach the filter." },
    { q: "conditionals nested inside a loop", w: ["where does a repeated block also check something", "find if checks living inside iteration"], a: ".loop .if", m: "47 of the 94 conditionals", d: "<code>.if .loop</code> finds a different 2", t: "“conditionals inside loops”, answer <code>.loop .if</code>", ok: false, y: "It’s a good row, and it belongs to the test. Training on it would hand the model that answer. This was one of the two most common reasons a row was turned away." },
    { q: "imports mentioning swing", w: ["which import statements bring in swing classes", "find declarations that reference the swing toolkit"], a: '.import[name*="swing"]', m: "4 of the 33 imports", d: '<code>.import[name*="util"]</code> finds a different 19', t: "Nothing with this answer", ok: true, y: "The filter matters, the near miss is really different, and nothing overlaps with the test." },
    { q: "comma operator expressions", w: ["expressions chained together with the sequencing comma", "where does the code use a comma to combine two expressions?"], a: "comma_expression", m: "29 matches", d: "<code>cast_expression</code> finds a different 175", t: "Nothing with this answer", ok: false, y: "The answer is fine. The wordings all lean on “comma” and “expressions”, so the model could learn those two words and miss the idea. It needed fresher wordings." },
    { q: "classes that define at least one method", w: ["which types have a function body inside them", "find classes containing an implemented method"], a: ".class:has(function_definition)", m: "6 of the 19 classes", d: "<code>.class:has(.call)</code> finds the same 6", t: "Nothing with this answer", ok: false, y: "A wrong answer finds the same six classes, so the check can’t tell right from wrong here. The row was accepted later with a better near miss." },
  ];
  let i = 0, right = 0; const el = $("gateCard");
  const tally = () => { $("tally").textContent = i || right ? `${right} of ${i} called right` : ""; };
  const ask = () => {
    if (i >= R.length) {
      el.innerHTML = `<h3>${right} of 6</h3><p>${right === 6 ? "You read every one the way the checker did." : right >= 4 ? "The line that says what the answer finds is the one that catches useless filters." : "These are hard to see by eye, which is why the project used a program."} For every row, ask what a lazy model could get away with.</p><button type="button" class="plain">Go through them again</button>`;
      el.querySelector("button").onclick = () => { i = right = 0; tally(); ask(); }; return;
    }
    const r = R[i];
    el.innerHTML = `<p class="small num">Row ${i + 1} of 6</p><h3>“${r.q}”</h3><dl><dt>Also asked as</dt><dd>${r.w.map((x) => `“${x}”`).join("<br>")}</dd><dt>Answer</dt><dd><code>${esc(r.a)}</code></dd><dt>Finds</dt><dd>${r.m}</dd><dt>Near miss</dt><dd>${r.d}</dd><dt>In the test</dt><dd>${r.t}</dd></dl><div class="row"><button type="button" class="plain" data-k="1">Let it in</button><button type="button" class="plain" data-k="0">Send it back</button></div>`;
    el.querySelector(".row").onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return; const good = (b.dataset.k === "1") === r.ok; if (good) right++; i++;
      el.querySelector(".row").outerHTML = `<div class="verdict" role="status"><strong>${good ? "Right." : "The checker disagreed."} ${r.ok ? "It went in." : "It was sent back."}</strong><p>${r.y}</p><button type="button" class="go">${i < 6 ? "Next row" : "See how you did"}</button></div>`;
      const n = el.querySelector(".go"); n.onclick = () => { ask(); el.querySelector("button")?.focus({ preventScroll: true }); }; n.focus({ preventScroll: true }); tally();
    };
  };
  ask(); tally();
}

/* ---------- Multiply by hand ---------- */
{
  const B = [[2, 0], [1, 1], [0, 2], [-1, 1]], A = [[1, 0, 2, -1], [0, 1, -1, 1]], el = $("hand"); let r = 1, sel = [0, 2];
  const val = (i, j) => { let s = 0; for (let k = 0; k < r; k++) s += B[i][k] * A[k][j]; return s; };
  const tint = (v) => `color-mix(in oklab, ${v < 0 ? "var(--rust)" : "var(--blue)"} ${Math.min(80, Math.abs(v) * 13)}%, var(--panel2))`;
  const neg = (v) => String(v).replace("-", "−");
  const draw = () => {
    el.style.gridTemplateColumns = `repeat(${r + 4}, auto)`;
    let h = "";
    for (let k = 0; k < r; k++) h += (r === 1 ? `<span class="lab">A →<br>B ↓</span>` : k === 0 ? `<span></span><span>A1</span>` : `<span class="lab">B1 ↓</span><span class="lab">A2<br>B2 ↓</span>`) + A[k].map((v, j) => `<button type="button" class="ab" data-a="${k},${j}" aria-label="A row ${k + 1} column ${j + 1}: ${v}">${neg(v)}</button>`).join("");
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < r; k++) h += `<button type="button" class="ab" data-b="${i},${k}" aria-label="B row ${i + 1} column ${k + 1}: ${B[i][k]}">${neg(B[i][k])}</button>`;
      for (let j = 0; j < 4; j++) { const v = val(i, j); h += `<button type="button" class="w" data-w="${i},${j}" aria-pressed="${sel[0] === i && sel[1] === j}" aria-label="Result row ${i + 1} column ${j + 1}: ${v}" style="background:${tint(v)}">${neg(v)}</button>`; }
    }
    el.innerHTML = h;
    const [i, j] = sel, p = (v) => (v < 0 ? `(${neg(v)})` : v);
    $("handSay").textContent = `Row ${i + 1}, column ${j + 1}: ` + Array.from({ length: r }, (_, k) => `${p(B[i][k])} × ${p(A[k][j])}`).join(" + ") + ` = ${neg(val(i, j))}. You are holding ${8 * r} numbers.`;
  };
  el.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return; const next = (v) => (v >= 3 ? -2 : v + 1); let key;
    if (b.dataset.a) { const [k, j] = b.dataset.a.split(","); A[k][j] = next(A[k][j]); key = `[data-a="${b.dataset.a}"]`; }
    else if (b.dataset.b) { const [i, k] = b.dataset.b.split(","); B[i][k] = next(B[i][k]); key = `[data-b="${b.dataset.b}"]`; }
    else { sel = b.dataset.w.split(",").map(Number); key = `[data-w="${b.dataset.w}"]`; }
    draw(); el.querySelector(key).focus({ preventScroll: true });
  };
  seg("handRank", [[1, "1"], [2, "2"]], 1, (v) => { r = v; draw(); }); draw();
}

/* ---------- Count ---------- */
{
  let d = 1024, r = 16; const f = (n) => n.toLocaleString("en-US");
  const draw = () => {
    const full = d * d, low = 2 * d * r, s = 290, g = 10, side = s / (1 + r / d), w = Math.max(1, side * r / d);
    $("area").setAttribute("viewBox", "0 0 320 320");
    $("area").innerHTML = `<rect x="${10 + w + g}" y="${10 + w + g}" width="${side}" height="${side}" fill="var(--blue)"/><rect x="10" y="${10 + w + g}" width="${w}" height="${side}" fill="var(--gold)"/><rect x="${10 + w + g}" y="10" width="${side}" height="${w}" fill="var(--gold)"/>`;
    const p = 100 * low / full;
    $("countSay").innerHTML = `Full grid: <b class="num">${f(full)}</b> numbers.<br>B and A together: <b class="num gold">${f(low)}</b>, ${low < full ? `or ${p < 0.1 ? p.toFixed(2) : p < 10 ? p.toFixed(1) : Math.round(p)}% of the grid.` : low === full ? "exactly as many. There’s no saving left." : "which is more than the grid itself."}`;
  };
  seg("width", [[64, "64"], [256, "256"], [1024, "1,024"], [4096, "4,096"]], d, (v) => { d = v; draw(); });
  seg("rank", [[1, "1"], [8, "8"], [16, "16"], [64, "64"]], r, (v) => { r = v; draw(); }); draw();
}

/* ---------- Merge check ---------- */
{
  const el = $("merge"); let pick = null, shown = false;
  const draw = () => {
    const f = (k, n, a) => `<button type="button" class="file" data-f="${k}" aria-pressed="${pick === k}"><b>${n}</b>${shown ? `<br>Trained layers moved by up to <b class="num">${a}</b>` : "<br>Loads, runs and answers questions"}</button>`;
    el.innerHTML = f("a", "Merged model 1", "0.00000003") + f("b", "Merged model 2", "0.0365") +
      (shown ? `<p role="status">${pick === "a" ? "You just published the base model." : pick === "b" ? "You picked the real one, on a coin flip." : ""} In model 1 the layer names didn’t match, so all 372 adapter pieces were skipped. The only sign was a warning. A movement of 0.00000003 is only rounding.</p><p>Now a script compares the weights and refuses to continue if the trained layers haven’t moved.</p>`
        : `<div class="row"><button type="button" class="go" ${pick ? "" : "disabled"}>${pick ? "Compare both with the base" : "Pick one first"}</button></div>`);
    el.querySelectorAll(".file").forEach((b) => (b.onclick = () => { if (shown) return; pick = b.dataset.f; draw(); el.querySelector(`[data-f="${pick}"]`).focus({ preventScroll: true }); }));
    const g = el.querySelector(".go"); if (g) g.onclick = () => { shown = true; draw(); };
  };
  draw();
}

/* ---------- Seeds: exact scores out of 320, runs/s1-{base,pairs}-s18..s23-holdout ---------- */
{
  const A = [253, 245, 240, 228, 218, 216], B = [257, 235, 217, 238, 231, 242], p = (n) => (100 * n) / 320;
  let a = [], b = [], oldA = [], oldB = [], wins = [0, 0, 0], all = false;
  const T = [60, 70, 80, 90];
  const paint = (avg) => { strip($("aStrip"), [{ vals: oldA.map(p), cls: "old" }, { vals: a.map(p) }], 60, 90, T, avg ? mean(A.map(p)) : null); strip($("bStrip"), [{ vals: oldB.map(p), cls: "old" }, { vals: b.map(p), cls: "b" }], 60, 90, T, avg ? mean(B.map(p)) : null); };
  $("draw").onclick = () => {
    if (all) { all = false; wins = [0, 0, 0]; a = []; b = []; }
    oldA = [...new Set([...oldA, ...a])]; oldB = [...new Set([...oldB, ...b])];
    const x = A[Math.floor(Math.random() * 6)], y = B[Math.floor(Math.random() * 6)], d = p(y) - p(x);
    a = [x]; b = [y]; wins[Math.abs(d) < 1 ? 2 : d > 0 ? 1 : 0]++; paint();
    $("drawSay").textContent = (Math.abs(d) < 1 ? "These two came out level." : `Recipe ${d > 0 ? "B" : "A"} looks ${Math.round(Math.abs(d))} point${Math.round(Math.abs(d)) === 1 ? "" : "s"} better.`) + ` So far A has won ${wins[0]}, B has won ${wins[1]}` + (wins[2] ? ` and ${wins[2]} ${wins[2] === 1 ? "was" : "were"} level.` : ".");
  };
  $("reveal").onclick = () => {
    all = true; oldA = []; oldB = []; a = A; b = B; paint(true);
    let big = 0; for (const x of A) for (const y of B) if (Math.abs(p(x) - p(y)) >= 3) big++;
    $("drawSay").textContent = `The averages are ${mean(A.map(p)).toFixed(1)}% and ${mean(B.map(p)).toFixed(1)}%, too close to call. Yet ${big} of the 36 ways to pair one run of each differ by 3 points or more. The extra examples did help somewhere else: on a test of the features they covered, every run of B scored at least 79% and no run of A passed 15%.`;
  };
  paint(); $("drawSay").textContent = "";
}

/* ---------- Prep sheet ---------- */
{
  const C = ["I tried a written prompt first and noted its score", "Someone who hasn’t seen the training rows wrote the test", "The test was finished before the first training run", "I listed what the model must handle and counted rows for each", "Each kind of request appears in several different wordings", "Some rows show when to decline", "No test question, or close copy of one, appears in the training rows", "Labels were checked by a program or by a second person", "I printed one full row as the model sees it, after the length cut", "I’ll use the model with the same prompt it was trained on", "I have at least three seeds and know how far they spread", "After merging, I checked that the weights moved and scored it again", "I read twenty wrong answers myself"];
  const KEY = "fine-tune-prep"; let s = { job: "", on: [] };
  const take = (o) => { if (o && Array.isArray(o.on)) s = { job: String(o.job || ""), on: o.on.filter((i) => Number.isInteger(i) && i < C.length) }; };
  try { take(JSON.parse(localStorage.getItem(KEY))); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  const draw = () => { $("job").value = s.job; $("checks").innerHTML = C.map((t, i) => `<li><label><input type="checkbox" id="chk${i}" ${s.on.includes(i) ? "checked" : ""}><span>${t}</span></label></li>`).join(""); };
  $("job").oninput = (e) => { s.job = e.target.value; save(); };
  $("checks").onchange = (e) => { const i = +e.target.id.slice(3); s.on = s.on.filter((x) => x !== i); if (e.target.checked) s.on.push(i); save(); };
  $("copy").onclick = () => {
    const text = "Fine-tune prep sheet\nJob: " + (s.job.trim() || "(not written yet)") + "\n\n" + C.map((t, i) => (s.on.includes(i) ? "[x] " : "[ ] ") + t).join("\n");
    const no = () => { $("copySay").textContent = "Copying isn’t allowed here. Select the list and copy it by hand."; };
    if (!navigator.clipboard) return no();
    navigator.clipboard.writeText(text).then(() => { $("copySay").textContent = "Copied."; }, no);
  };
  const boot = (d) => { take(d?.prep); draw(); };
  self.claude?.hot?.snapshot?.(() => ({ prep: s }));
  draw(); self.claude?.hot?.ready ? self.claude.hot.ready(boot) : boot(self.claude?.hot?.data);
}

/* ---------- Everything that needs the toy model ---------- */
try {
  const raw = self.BASE;
  const base = {}; for (const k in raw) base[k] = Float64Array.from(raw[k]);
  const best = { rows: 384, wording: "varied", coverage: "all", wrong: 0 }, tests = Toy.makeTests(best);
  const add = (W, d, s = 1) => W.map((v, i) => v + s * d[i]);

  /* Hero */
  const hero = Toy.tuner(base, Toy.makeRows(best, 4), { seed: 4, rank: 4 }).advance(1e9), dl = [hero.delta(1), hero.delta(2)];
  const asks = [["calls to parse", 0], ["show me the routines about render", 1], ["who wrote the branches in query", 6], ["any errors with stream please", 5]];
  let ask = 0;
  const net = () => {
    const k = $("dial").value / 100, W = hero.weights(k), sc = Toy.scratch(), text = asks[ask][0], ids = Toy.tokens(text);
    Toy.backward(base, W[0], W[1], { ids, y: 0 }, sc, { W1: new Float64Array(D * D), W2: new Float64Array(D * D) });
    const svg = $("net"), w = svg.clientWidth, h = svg.clientHeight, X = [8, w * 0.27, w * 0.52, w * 0.52 + Math.max(40, w * 0.14)], y = (i) => 12 + (i * (h - 24)) / 15;
    const edges = (a, M, x0, x1, n, color, o) => {
      const E = []; for (let i = 0; i < M.length / D; i++) for (let j = 0; j < D; j++) E.push([Math.abs(M[i * D + j] * a[j]), i, j]);
      E.sort((p, q) => q[0] - p[0]); const mx = E[0][0] || 1, top = o.max || mx;
      return E.slice(0, n).map(([v, i, j]) => `<path d="M${x0} ${y(j)}L${x1} ${y(i)}" stroke="${color}" stroke-width="${(0.6 + 1.8 * Math.min(1.4, v / top)).toFixed(2)}" opacity="${(Math.min(1, v / top) * o.op).toFixed(2)}"/>`).join("");
    };
    const biggest = (a, M) => { let m = 0; for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) m = Math.max(m, Math.abs(M[i * D + j] * a[j])); return m; };
    let s = edges(sc.e, base.W1, X[0], X[1], 70, "var(--blue)", { op: 0.6 }) + edges(sc.h, base.W2, X[1], X[2], 70, "var(--blue)", { op: 0.6 }) + edges(sc.g, base.U, X[2], X[3], 60, "var(--blue)", { op: 0.4 });
    if (k > 0) s += edges(sc.e, dl[0].map((v) => v * k), X[0], X[1], 45, "var(--gold)", { op: 0.95, max: biggest(sc.e, base.W1) }) + edges(sc.h, dl[1].map((v) => v * k), X[1], X[2], 45, "var(--gold)", { op: 0.95, max: biggest(sc.h, base.W2) });
    [[sc.e, X[0], 3], [sc.h, X[1], 1], [sc.g, X[2], 1]].forEach(([a, x, m]) => a.forEach((v, i) => { s += `<circle cx="${x}" cy="${y(i)}" r="${(2 + 3.5 * Math.min(1, Math.abs(v) * m)).toFixed(1)}" fill="var(--ink)"/>`; }));
    const top = Toy.answer(base, W, text)[0], room = w - X[3] - 82;
    for (let o = 0; o < 2 * K; o++) {
      const p = sc.p[o], name = o < K ? CONCEPTS[o] : SELECTORS[o - K], c = o < K ? "var(--blue)" : "var(--gold)", on = name === top.token;
      s += `<circle cx="${X[3]}" cy="${y(o)}" r="3" fill="${c}"/><text x="${X[3] + 8}" y="${y(o) + 4.5}" ${on ? 'font-weight="600"' : 'fill-opacity=".75"'}>${name}</text><rect x="${X[3] + 80}" y="${y(o) - 6}" width="${Math.max(0, room * p).toFixed(1)}" height="12" rx="2" fill="${c}"/>`;
    }
    svg.innerHTML = s;
    $("dialOut").textContent = $("dial").value + "%"; $("dial").setAttribute("aria-valuetext", $("dial").value + "% of the trained strength");
    const good = top.selector && top.token === SELECTORS[asks[ask][1]], all = Toy.score(base, W, tests.fresh);
    $("netSay").textContent = (top.selector ? (good ? `It answers ${top.token}, which is right.` : `It answers ${top.token}, which is wrong.`) : `It answers in English: “${top.token}”.`) + ` Over ${tests.fresh.length} test requests, this setting gets ${pct(all)}% right.` + (k > 1.5 ? " Pushed this far past its training, the adapter starts to break things." : "");
  };
  $("asks").innerHTML = asks.map(([t], i) => `<button type="button" data-i="${i}" aria-pressed="${!i}">${t}</button>`).join("");
  $("asks").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; ask = +b.dataset.i; [...$("asks").children].forEach((x, i) => x.setAttribute("aria-pressed", i === ask)); net(); };
  $("dial").value = 100; $("dial").oninput = net; new ResizeObserver(net).observe($("net"));

  /* Data bench */
  const o = { rows: 384, wording: "one", coverage: "half", wrong: 0 }; let last = null, busy = false;
  const samples = () => {
    const seen = new Set(), S = Toy.makeRows(o, 1).filter((r) => !seen.has(r.k + (r.y - K === r.k)) && seen.add(r.k + (r.y - K === r.k))).sort((a, b) => (a.y - K === a.k) - (b.y - K === b.k)).slice(0, 5);
    $("samples").innerHTML = S.map((r) => `<li class="${r.y - K === r.k ? "" : "bad"}"><span>${esc(r.text)}</span><code>${SELECTORS[r.y - K]}</code></li>`).join("");
  };
  const desc = () => [o.coverage === "half" ? "4 of 8 kinds" : "all 8 kinds", o.wording === "one" ? "one way of asking" : "many ways of asking", o.rows + " rows", o.wrong ? (o.wrong === 0.2 ? "1 in 5" : "2 in 5") + " wrong" : "none wrong"].join(", ");
  const paint = (own, fresh, done) => {
    for (const id of ["ownStrip", "freshStrip"]) $(id).classList.remove("stale");
    $("ringSay").textContent = last ? `Rings are the training before: ${last.desc}.` : "";
    strip($("ownStrip"), [...(last ? [{ vals: last.own, cls: "old" }] : []), { vals: own }], 0, 100, undefined, done ? mean(own) : null);
    strip($("freshStrip"), [...(last ? [{ vals: last.fresh, cls: "old" }] : []), { vals: fresh }], 0, 100, undefined, done ? mean(fresh) : null);
  };
  const say = (own, fresh) => {
    const a = Math.round(mean(own)), b = Math.round(mean(fresh));
    let t = `Your own test says ${a}. Someone else’s says ${b}. `;
    if (b >= 75) t += "You made it. Now undo one choice at a time and see which mattered most.";
    else if (o.coverage === "half") t += a >= 85 ? "Your test looks fine because it leaves out the same four kinds of code that your rows do." : "Half of the kinds of code are missing from your rows, so about half of the second test is out of reach.";
    else if (o.wording === "one") t += "It learned how you phrase things. Someone who phrases them differently loses it.";
    else if (o.wrong > 0) t += "Wrong answers pull both scores down, and nothing in the training tells you which rows they were.";
    else t += "The variety is there. With so few rows, each wording is hardly repeated.";
    $("benchSay").textContent = t;
  };
  let cur = null;
  const train = (instant) => {
    if (busy) return; busy = true; $("train").disabled = true; if (cur) last = cur;
    const T = Toy.makeTests(o), own = [], fresh = []; let s = 1;
    const one = () => {
      const t = Toy.tuner(base, Toy.makeRows(o, s), { seed: s, rank: 4 }).advance(1e9), W = t.weights();
      own.push(100 * Toy.score(base, W, T.own)); fresh.push(100 * Toy.score(base, W, T.fresh));
      if (!instant) { paint(own, fresh); $("train").textContent = `Training, ${s} of 5`; }
      if (++s <= 5) instant ? one() : setTimeout(one, still ? 0 : 160);
      else { cur = { own, fresh, desc: desc() }; paint(own, fresh, true); say(own, fresh); busy = false; $("train").disabled = false; $("train").textContent = "Train it five times"; }
    };
    one();
  };
  const set = (k) => (v) => { o[k] = v; samples(); for (const id of ["ownStrip", "freshStrip"]) $(id).classList.add("stale"); $("benchSay").textContent = "You changed the data. Train again to see what it does."; };
  seg("coverage", [["half", "4 of 8"], ["all", "All 8"]], o.coverage, set("coverage"));
  seg("wording", [["one", "One each"], ["varied", "Many"]], o.wording, set("wording"));
  seg("rows", [[24, "24"], [96, "96"], [384, "384"]], o.rows, set("rows"));
  seg("wrong", [[0, "None"], [0.2, "1 in 5"], [0.4, "2 in 5"]], o.wrong, set("wrong"));
  $("train").onclick = () => train(); samples(); train(true);

  /* Why small is enough: full fine-tune, split into patterns */
  const full = Toy.tuner(base, Toy.makeRows(best, 1), { seed: 1, mode: "full" }).advance(1e9);
  const ch = [full.delta(1), full.delta(2)], sv = ch.map((c) => Toy.svd(c));
  const heat = (id, M, mx) => { $(id).setAttribute("viewBox", "0 0 16 16"); $(id).innerHTML = Array.from(M, (v, i) => `<rect x="${i % D}" y="${Math.floor(i / D)}" width="1.02" height="1.02" fill="color-mix(in oklab, ${v < 0 ? "var(--rust)" : "var(--blue)"} ${Math.round(100 * Math.min(1, Math.abs(v) / mx))}%, var(--panel2))"/>`).join(""); };
  const big = Math.max(...ch[1].map(Math.abs)) * 0.8; heat("mapFull", ch[1], big);
  const total = Toy.score(base, [add(base.W1, ch[0]), add(base.W2, ch[1])], tests.own);
  const slim = {};                                // adapters trained with only r patterns, average of three runs
  const slimScore = (r) => (slim[r] ??= mean([1, 2, 3].map((s) => Toy.score(base, Toy.tuner(base, Toy.makeRows(best, s), { seed: s, rank: r }).advance(1e9).weights(), tests.own))));
  let wait;
  const keepDraw = () => {
    const r = +$("keep").value, k = sv.map((p) => Toy.keep(p, r)); heat("mapKeep", k[1], big);
    const s = Toy.score(base, [add(base.W1, k[0]), add(base.W2, k[1])], tests.own);
    $("keepOut").textContent = `${r} of 16`;
    $("sv").innerHTML = sv[1].map((p, i) => `<i class="${i < r ? "on" : ""}" style="height:${(100 * p.s / sv[1][0].s).toFixed(1)}%"></i>`).join("");
    $("keepSay").textContent = `With ${r === 0 ? "none" : r === 16 ? "all 16" : r} kept, the toy scores ${pct(s)}% on its own test. ` + (r === 0 ? "That’s the base model, still answering in English." : r >= 16 ? "This is the whole change." : s >= total - 0.03 ? `That’s as good as the whole change, which scores ${pct(total)}%. The other ${16 - r} hardly mattered.` : s > 0.6 ? "Most of the skill is already there." : "It needs a few more.");
    $("slimSay").textContent = "";
    clearTimeout(wait); if (r && r <= 8) wait = setTimeout(() => { $("slimSay").textContent = `An adapter that only ever had ${r} pattern${r === 1 ? "" : "s"} per layer scores ${pct(slimScore(r))}%.`; }, 120);
  };
  $("keep").oninput = keepDraw; keepDraw();

  /* Starting values */
  let runs = null;
  const lossDraw = (v) => {
    runs = runs || Object.fromEntries(["zeroB", "bothZero"].map((init) => { const t = Toy.tuner(base, Toy.makeRows(best, 1), { seed: 1, rank: 4, init }).advance(1e9), L = t.losses, S = [Toy.lossOf(base, [base.W1, base.W2], Toy.makeRows(best, 1))]; for (let i = 0; i < L.length; i += 10) S.push(mean(L.slice(i, i + 10))); return [init, { S, end: Toy.score(base, t.weights(), tests.own) }]; }));
    const svg = $("loss"), w = svg.clientWidth, h = svg.clientHeight, mx = 14, x = (i) => 30 + (i * (w - 40)) / 30, y = (l) => 10 + (h - 40) * (1 - Math.min(l, mx) / mx);
    const line = (S) => "M" + S.map((l, i) => `${x(i).toFixed(1)} ${y(l).toFixed(1)}`).join("L");
    svg.innerHTML = [0, 5, 10].map((t) => `<path d="M30 ${y(t)}H${w - 10}" stroke="var(--line2)"/><text x="4" y="${y(t) + 4}">${t}</text>`).join("") + `<text x="30" y="${h - 6}">start</text><text x="${w - 10}" y="${h - 6}" text-anchor="end">step 300</text>` +
      ["zeroB", "bothZero"].map((k) => `<path d="${line(runs[k].S)}" fill="none" stroke="${k === v ? "var(--gold)" : "var(--faint)"}" stroke-width="${k === v ? 3 : 1.5}"/>`).join("");
    $("initSay").textContent = v === "zeroB" ? `It starts as the base model and learns quickly. After 300 steps it gets ${pct(runs.zeroB.end)}% on its own test.` : `Nothing moves. After 300 steps it still gets ${pct(runs.bothZero.end)}%, and no error is raised. The bumps are only different rows coming round.`;
  };
  let init = "zeroB"; seg("init", [["zeroB", "Only B is zero"], ["bothZero", "Both are zero"]], init, (v) => lossDraw((init = v)));
  new ResizeObserver(() => lossDraw(init)).observe($("loss"));
} catch (e) { console.error(e); $("netSay").textContent = "The toy model didn’t load. Reload the page to try again."; $("train").disabled = true; }
}
