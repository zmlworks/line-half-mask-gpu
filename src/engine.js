// 縞の計算。画面に依存しない部分だけ（popup.js、content.js、テストが共有する）。
// 縞は「縞に垂直な向き」を x とする局所座標の一枚の板で、板は transform（軸への平行移動・回転・流れの平行移動）だけで動く。
// 流れの量 f は、縞の周期 P で折り返す。軸が動いたぶんは、f に -d・dp を足して打ち消す（StripeWander と同じ）。
// 板の角度は、縞が縦（a = 0）から ±57° の範囲に限る（縞が水平から 33° より近づかない）。a = 57°・sin ψ とし、ψ を一定の速さで進める。
// 端で向きが滑らかに折り返し、真ん中でちょうど「回転の速さ」になる。
// 幅・速さの px は「デバイス画素」。ページのズームを割り戻すため、CSS の px には scale(cfg, 1/devicePixelRatio) で直して使う。
(() => {
  if (globalThis.StripeWanderEngine) return;

  const D = {
    mode: 0, ca: "#ffa000", cb: "#00288c", wa: 5, wb: 5,
    speed: 10, aa: true, rot: true, rotSpeed: 5, solid: true, sc: "#006080", pa: false, pb: false, pc: false, eng: false, engRatio: 70, orbSpeed: 150, orbScale: 1.7, orbColor: "#ff5000", orbDir: "rtl", orbPause: 100, orbKind: "fill", orbFill: "#0000ff", orbAlpha: 80, orbOverlap: "half", orbDot: true, orbZoom: true, orbInk: false, orbHalf: false, orbAll: true, orbPastel: true, orbMag: 1, orbOrder: "sentence", orbLite: false,
    rndFlow: false, rndRot: false, rndWander: false,
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
  const bool = (v, d) => (typeof v === "boolean" ? v : d);

  // 保存された値を、範囲内の正しい型にそろえる。
  function normalize(c) {
    c = c || {};
    return {
      mode: c.mode === 1 ? 1 : 0, ca: color(c.ca, D.ca), cb: color(c.cb, D.cb),
      wa: clamp(Math.round(num(c.wa, D.wa)), 1, 200), wb: clamp(Math.round(num(c.wb, D.wb)), 1, 200),
      speed: clamp(num(c.speed, D.speed), 0, 200),
      aa: bool(c.aa, D.aa), rot: bool(c.rot, D.rot), rotSpeed: clamp(num(c.rotSpeed, D.rotSpeed), 0, 90),
      solid: bool(c.solid, D.solid), sc: color(c.sc, D.sc),
      pa: bool(c.pa, true), pb: bool(c.pb, true), pc: bool(c.pc, D.pc),
      eng: bool(c.eng, D.eng), engRatio: clamp(Math.round(num(c.engRatio, D.engRatio)), 50, 85),
      orbSpeed: clamp(Math.round(num(c.orbSpeed, D.orbSpeed)), 20, 5000), orbScale: clamp(Math.round(num(c.orbScale, D.orbScale) * 10) / 10, 0.5, 3), orbColor: color(c.orbColor, D.orbColor), orbDir: c.orbDir === "ltr" ? "ltr" : "rtl", orbPause: clamp(Math.round(num(c.orbPause, D.orbPause)), 0, 5000),
      orbKind: c.orbKind === "invert" ? "invert" : "fill", orbFill: color(c.orbFill, D.orbFill), orbAlpha: clamp(Math.round(num(c.orbAlpha, D.orbAlpha)), 5, 100),
      orbOverlap: c.orbOverlap === "split" ? "split" : "half", orbDot: bool(c.orbDot, false), orbInk: bool(c.orbInk, D.orbInk), orbHalf: bool(c.orbHalf, D.orbHalf), orbAll: bool(c.orbAll, false), orbPastel: bool(c.orbPastel, false), orbOrder: c.orbOrder === "up" || c.orbOrder === "down" ? c.orbOrder : c.orbOrder === "sentence" ? "sentence" : "down", orbLite: bool(c.orbLite, D.orbLite), orbZoom: bool(c.orbZoom, D.orbZoom), orbMag: clamp(Math.round(num(c.orbMag, D.orbMag) * 10) / 10, 1, 2.5),
      rndFlow: bool(c.rndFlow, D.rndFlow), rndRot: bool(c.rndRot, D.rndRot), rndWander: bool(c.rndWander, D.rndWander),
    };
  }

  // ---- ゆっくりランダム（StripeWander と同じ形の波。各 3 つの正弦波の和。swing で設定値の倍率にする）----
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const AMAX = 57 * Math.PI / 180;                       // 縦からの最大の傾き（水平からは 33° 以上）
  const AMP = [0.50, 0.32, 0.18];
  // ゆっくりランダム: 波 w（-1〜1）を、設定値 S に対する倍率（-1.5〜1.5）にする。tanh で 0 付近を素早く通り抜け、ふだんは ±1 付近（S 付近）にいる。
  // 0 を通るときの速さは S・SW・w' で、なめらか（値も傾きも連続）。S = 0 なら 0 のまま。
  const SW = 8, SA = 0.75, SG = 1.4;
  const swing = (w) => { w = clamp(w * SG, -1, 1); return Math.tanh(SW * w) * (SA + (1.5 - SA) * Math.abs(w)); };
  function makeWave(r, per) {
    const ph = per.map(() => r() * 2 * Math.PI);
    return (t) => clamp(AMP.reduce((s, a, i) => s + a * Math.sin(2 * Math.PI * t / per[i] + ph[i]), 0), -1, 1);
  }
  function makeWaves(seed) {
    const r = rng(seed);
    const flow = makeWave(r, [37, 53, 79]), rot = makeWave(r, [43, 67, 97]);
    const px = makeWave(r, [41, 63, 89]), py = makeWave(r, [47, 71, 97]);
    return {
      flow, rot,                                          // -1〜1
      pivot(t, w, h) {                                    // 画面の端から 8% 内側の長方形の中
        const mx = Math.max(w * 0.08, 8), my = Math.max(h * 0.08, 8);
        return [mx + Math.max(0, w - 2 * mx) * (0.5 + 0.5 * px(t)), my + Math.max(0, h - 2 * my) * (0.5 + 0.5 * py(t))];
      },
    };
  }

  // 軸が動ける長方形の四隅と画面の四隅の、いちばん遠い距離（これが板の半分の大きさ）。
  function reach(vw, vh, wander) {
    const mx = wander ? Math.max(vw * 0.08, 8) : vw / 2, my = wander ? Math.max(vh * 0.08, 8) : vh / 2;
    let m = 0;
    for (const x of [mx, vw - mx]) for (const y of [my, vh - my])
      for (const cx of [0, vw]) for (const cy of [0, vh]) m = Math.max(m, Math.hypot(cx - x, cy - y));
    return Math.ceil(m);
  }

  // 始めるたびに決める: 最初の角度（±57°）、流れの向き、回転の向き。
  function start(seed) {
    const r = rng((seed ^ 0x5bd1e995) >>> 0);
    return { a: (r() * 2 - 1) * AMAX, flow: r() < 0.5 ? -1 : 1, rot: r() < 0.5 ? -1 : 1 };
  }

  // 時間を進めながら、角度 a（CSS の回転。時計回りが正）、軸 (px, py)、折り返す前の流れの量 f を持つ。cfg は scale 済み。
  function createSim(cfg, vw, vh, seed) {
    const P = cfg.wa + cfg.wb, W = makeWaves(seed), wander = cfg.rndWander && cfg.rot, st = start(seed);
    const s = { t: 0, psi: Math.asin(st.a / AMAX), f: 0 }, ang = (psi) => AMAX * Math.sin(psi);
    const pivot = (t) => (wander ? W.pivot(t, vw, vh) : [vw / 2, vh / 2]);
    const omega = (t) => (cfg.rot ? st.rot * cfg.rotSpeed * (cfg.rndRot ? swing(W.rot(t)) : 1) * Math.PI / 180 / AMAX : 0);    // ψ の速さ
    const speed = (t) => st.flow * cfg.speed * (cfg.rndFlow ? swing(W.flow(t)) : 1);
    return {
      P, wander, vw, vh, cfg,
      sample() { const p = pivot(s.t); return { t: s.t, a: ang(s.psi), px: p[0], py: p[1], f: s.f }; },
      advance(t1) {
        const n = Math.max(1, Math.ceil((t1 - s.t) / 0.02)), h = (t1 - s.t) / n;
        for (let i = 0; i < n; i++) {
          const tm = s.t + h / 2, am = ang(s.psi + omega(tm) * h / 2);
          const p0 = pivot(s.t), p1 = pivot(s.t + h);
          s.f += speed(tm) * h - (Math.cos(am) * (p1[0] - p0[0]) + Math.sin(am) * (p1[1] - p0[1]));
          s.psi += omega(tm) * h;
          s.t += h;
        }
      },
    };
  }

  const fx = (f, P) => f - P * Math.floor(f / P);
  const tf = (px, py, a, f) => `translate(${px.toFixed(3)}px,${py.toFixed(3)}px) rotate(${(a * 180 / Math.PI).toFixed(4)}deg) translate(${f.toFixed(3)}px,0px)`;

  // 次の seconds 秒ぶんのキーフレーム。f は折り返しで周期 P ぶん戻るが、戻る前後は同じ絵なので、同じ時刻の二つのキーフレームで跳ばす。
  // 全部が一定の速さのときは、直線なので両端だけでよい。
  function chunk(sim, seconds) {
    const { P, cfg, wander } = sim;
    const varying = cfg.rndFlow || cfg.rndRot || wander || cfg.rot;       // 回転は sin の曲線なので、直線で近似できる細かさに区切る
    const maxv = Math.abs(cfg.speed) * (cfg.rndFlow ? 1.5 : 1) + (wander ? 40 : 0) + 1;
    const wmax = cfg.rot ? cfg.rotSpeed * (cfg.rndRot ? 1.5 : 1) * Math.PI / 180 : 0;
    const step = varying ? clamp(0.04 / Math.max(wmax, 1e-3), 0.01, 0.1) : seconds;      // 直線の近似の誤差が画面の端で 0.25 px 以下になる間隔（最大 0.1 秒）
    const sec = clamp(Math.min(seconds, 1500 * P / maxv), 10, varying ? Math.min(120, 4000 * step) : seconds), n = Math.round(sec / step);
    const pts = [sim.sample()];
    for (let k = 1; k <= n; k++) { sim.advance(pts[0].t + k * step); pts.push(sim.sample()); }
    const t0 = pts[0].t, frames = [];
    const at = (t) => (t - t0) / sec;
    pts.forEach((q, i) => {
      if (i) {                                            // 前の点とのあいだで f が周期を越えるところ
        const p = pts[i - 1], up = q.f > p.f, lo = Math.min(p.f, q.f), hi = Math.max(p.f, q.f);
        const ms = [];
        for (let m = Math.floor(lo / P) + 1; m * P <= hi; m++) ms.push(m);
        if (!up) ms.reverse();
        for (const m of ms) {
          const u = (m * P - p.f) / (q.f - p.f), L = (k) => p[k] + (q[k] - p[k]) * u, o = at(p.t + (q.t - p.t) * u);
          frames.push({ offset: o, transform: tf(L("px"), L("py"), L("a"), up ? P : 0) });
          frames.push({ offset: o, transform: tf(L("px"), L("py"), L("a"), up ? 0 : P) });
        }
      }
      frames.push({ offset: i === n ? 1 : at(q.t), transform: tf(q.px, q.py, q.a, fx(q.f, P)) });
    });
    frames[0].offset = 0;
    for (let i = 1; i < frames.length; i++) frames[i].offset = clamp(frames[i].offset, frames[i - 1].offset, 1);   // 丸めで逆戻りしないように
    return { ms: sec * 1000, frames };
  }

  // 縞の背景。補間ありは、境目を 1 ピクセルの幅の坂にする（回転した縁がなめらかになる。StripeWander の双線形補間と同じ形）。
  const css = (cfg) => {
    const a = cfg.mode ? cfg.ca : "#ffffff", b = cfg.mode ? cfg.cb : "#000000", wa = cfg.wa, P = wa + cfg.wb, h = 0.5 * cfg.k, n = (v) => +v.toFixed(4);
    if (!cfg.aa) return `repeating-linear-gradient(90deg,${a} 0,${a} ${n(wa)}px,${b} ${n(wa)}px,${b} ${n(P)}px)`;
    return `repeating-linear-gradient(90deg,${a} ${n(h)}px,${a} ${n(wa - h)}px,${b} ${n(wa + h)}px,${b} ${n(P - h)}px,${a} ${n(P + h)}px)`;
  };

  // デバイス画素の幅・速さを、CSS px（k = 1 / devicePixelRatio 倍）に直す。ズームしても縞の画面上の大きさが変わらない。
  const scale = (cfg, k) => Object.assign({}, cfg, { wa: cfg.wa * k, wb: cfg.wb * k, speed: cfg.speed * k, k });

  // 板の大きさ（局所座標の原点が軸）。左端を周期の整数倍にして、絵の位相が板の大きさに左右されないようにする。
  function stageBox(cfg, vw, vh) {
    const P = cfg.wa + cfg.wb, R = reach(vw, vh, cfg.rndWander && cfg.rot), K = Math.ceil(R / P) + 1;
    return { left: -K * P, top: -R, width: 2 * K * P, height: 2 * R, ox: K * P, oy: R };
  }

  const E = { defaults: () => Object.assign({}, D), normalize, scale, start, swing, AMAX, createSim, chunk, css, stageBox, makeWaves, reach, fx };
  globalThis.StripeWanderEngine = E;
  if (typeof module !== "undefined") module.exports = E;
})();
