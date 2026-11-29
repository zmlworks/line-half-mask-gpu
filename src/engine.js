// 縞の計算。画面に依存しない部分だけ（popup.js、content.js、テストが共有する）。
// 縞は「縞に垂直な向き」を x とする局所座標の一枚の板で、板は transform（軸への平行移動・回転・流れの平行移動）だけで動く。
// 流れの量 f は、縞の周期 P で折り返す。軸が動いたぶんは、f に -d・dp を足して打ち消す（StripeWander と同じ）。
(() => {
  if (globalThis.StripeWanderEngine) return;

  const D = {
    mode: 0, ca: "#ffa000", cb: "#00288c", wa: 5, wb: 5,
    speed: 10, angle: 0, dir: 0, aa: true, alpha: 100, rot: true, rotSpeed: 5, rotCw: true,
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
      speed: clamp(num(c.speed, D.speed), 0, 200), angle: clamp(Math.round(num(c.angle, D.angle)), 0, 359),
      dir: c.dir === 1 ? 1 : 0, aa: bool(c.aa, D.aa), alpha: clamp(Math.round(num(c.alpha, D.alpha)), 5, 100), rot: bool(c.rot, D.rot), rotSpeed: clamp(num(c.rotSpeed, D.rotSpeed), 0, 90),
      rotCw: bool(c.rotCw, D.rotCw),
      rndFlow: bool(c.rndFlow, D.rndFlow), rndRot: bool(c.rndRot, D.rndRot), rndWander: bool(c.rndWander, D.rndWander),
    };
  }

  // ---- ゆっくりランダム（StripeWander と同じ形の波。各 3 つの正弦波の和を tanh で整える）----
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
  const AMP = [0.50, 0.32, 0.18];
  const shape = (u) => (u <= -1 ? -1 : u >= 1 ? 1 : Math.tanh(2.5 * u) / Math.tanh(2.5));
  function makeWave(r, per) {
    const ph = per.map(() => r() * 2 * Math.PI);
    return (t) => clamp(AMP.reduce((s, a, i) => s + a * Math.sin(2 * Math.PI * t / per[i] + ph[i]), 0), -1, 1);
  }
  function makeWaves(seed) {
    const r = rng(seed);
    const flow = makeWave(r, [37, 53, 79]), rot = makeWave(r, [43, 67, 97]);
    const px = makeWave(r, [41, 63, 89]), py = makeWave(r, [47, 71, 97]);
    return {
      flow: (t) => 20 * shape(flow(t)),                   // px/秒
      rot: (t) => 5 * shape(rot(t)),                      // 度/秒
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

  // 時間を進めながら、角度 a（CSS の回転。時計回りが正）、軸 (px, py)、折り返す前の流れの量 f を持つ。
  function createSim(cfg, vw, vh, seed) {
    const P = cfg.wa + cfg.wb, W = makeWaves(seed), wander = cfg.rndWander && cfg.rot;
    const s = { t: 0, a: -cfg.angle * Math.PI / 180, f: 0 };
    const pivot = (t) => (wander ? W.pivot(t, vw, vh) : [vw / 2, vh / 2]);
    const omega = (t) => (cfg.rot ? (cfg.rotCw ? 1 : -1) * (cfg.rotSpeed + (cfg.rndRot ? W.rot(t) : 0)) * Math.PI / 180 : 0);
    const speed = (t) => (cfg.dir ? -1 : 1) * (cfg.speed + (cfg.rndFlow ? W.flow(t) : 0));
    return {
      P, wander, vw, vh, cfg,
      sample() { const p = pivot(s.t); return { t: s.t, a: s.a, px: p[0], py: p[1], f: s.f }; },
      advance(t1) {
        const n = Math.max(1, Math.ceil((t1 - s.t) / 0.02)), h = (t1 - s.t) / n;
        for (let i = 0; i < n; i++) {
          const tm = s.t + h / 2, am = s.a + omega(tm) * h / 2;
          const p0 = pivot(s.t), p1 = pivot(s.t + h);
          s.f += speed(tm) * h - (Math.cos(am) * (p1[0] - p0[0]) + Math.sin(am) * (p1[1] - p0[1]));
          s.a += omega(tm) * h;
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
    const varying = cfg.rndFlow || cfg.rndRot || wander;
    const maxv = Math.abs(cfg.speed) + (cfg.rndFlow ? 20 : 0) + (wander ? 40 : 0) + 1;
    const sec = clamp(Math.min(seconds, 1500 * P / maxv), 10, varying ? 120 : seconds);
    const step = varying ? 0.1 : sec, n = Math.round(sec / step);          // 変化があるときは 0.1 秒ごとの直線で近似する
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
    const a = cfg.mode ? cfg.ca : "#ffffff", b = cfg.mode ? cfg.cb : "#000000", wa = cfg.wa, P = wa + cfg.wb;
    if (!cfg.aa) return `repeating-linear-gradient(90deg,${a} 0,${a} ${wa}px,${b} ${wa}px,${b} ${P}px)`;
    return `repeating-linear-gradient(90deg,${a} 0.5px,${a} ${wa - 0.5}px,${b} ${wa + 0.5}px,${b} ${P - 0.5}px,${a} ${P + 0.5}px)`;
  };

  // 板の大きさ（局所座標の原点が軸）。左端を周期の整数倍にして、絵の位相が板の大きさに左右されないようにする。
  function stageBox(cfg, vw, vh) {
    const P = cfg.wa + cfg.wb, R = reach(vw, vh, cfg.rndWander && cfg.rot), K = Math.ceil(R / P) + 1;
    return { left: -K * P, top: -R, width: 2 * K * P, height: 2 * R, ox: K * P, oy: R };
  }

  const E = { defaults: () => Object.assign({}, D), normalize, createSim, chunk, css, stageBox, makeWaves, reach, fx };
  globalThis.StripeWanderEngine = E;
  if (typeof module !== "undefined") module.exports = E;
})();
