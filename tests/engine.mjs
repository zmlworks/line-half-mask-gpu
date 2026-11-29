// 計算部分の確認（ブラウザなし）。使い方: node tests/engine.mjs
import { createRequire } from "module";
const E = createRequire(import.meta.url)("../src/engine.js");
let n = 0, fails = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log("FAIL", msg); } };

// 設定の正規化
{
  const d = E.normalize({});
  ok(d.wa === 5 && d.wb === 5 && d.mode === 0 && d.rot === true && d.on === undefined, "defaults");
  const w = E.normalize({ wa: 9999, wb: -3, speed: "x", angle: 400, ca: "red", rotSpeed: 500, dir: 7, rndFlow: "yes" });
  ok(d.alpha === 100 && d.aa === true, "alpha aa defaults");
  ok(w.wa === 200 && w.wb === 1 && w.speed === 10 && w.angle === 359 && w.ca === "#ffa000" && w.rotSpeed === 90 && w.dir === 0 && w.rndFlow === false, "clamps " + JSON.stringify(w));
}

// キーフレームを、ブラウザと同じ線形補間で評価する（同じ offset が並ぶ点では、あとのほうの値）
function parse(t) { const m = t.match(/translate\(([-\d.]+)px,([-\d.]+)px\) rotate\(([-\d.]+)deg\) translate\(([-\d.]+)px,0px\)/); return { px: +m[1], py: +m[2], a: +m[3] * Math.PI / 180, f: +m[4] }; }
function evalAt(frames, tau) {
  let i = frames.length - 1;
  while (i > 0 && frames[i].offset > tau) i--;
  if (i === frames.length - 1) return parse(frames[i].transform);
  const A = parse(frames[i].transform), B = parse(frames[i + 1].transform), o0 = frames[i].offset, o1 = frames[i + 1].offset;
  const u = o1 > o0 ? (tau - o0) / (o1 - o0) : 0;
  return { px: A.px + (B.px - A.px) * u, py: A.py + (B.py - A.py) * u, a: A.a + (B.a - A.a) * u, f: A.f + (B.f - A.f) * u };
}
const phase = (s, q) => Math.cos(s.a) * (q[0] - s.px) + Math.sin(s.a) * (q[1] - s.py) - s.f;   // 縞の位相 u(q)
const mod = (v, P) => v - P * Math.floor(v / P);
const dist = (v, P) => { const m = mod(v, P); return Math.min(m, P - m); };
const VW = 1920, VH = 1080;

const cases = {
  "一定（既定）": {},
  "反対向き・反時計回り・角度30": { dir: 1, rotCw: false, angle: 30, speed: 37 },
  "うろつき": { rndWander: true },
  "流れの変化": { rndFlow: true, speed: 3 },
  "回転の変化": { rndRot: true, rotSpeed: 60 },
  "全部・細い縞・速い": { rndFlow: true, rndRot: true, rndWander: true, wa: 1, wb: 2, speed: 60, rotSpeed: 90 },
  "回転なし・うろつき": { rndWander: true, rot: false },
};
for (const [name, over] of Object.entries(cases)) {
  const cfg = E.normalize(over), P = cfg.wa + cfg.wb;
  const seed = 12345;
  const sim = E.createSim(cfg, VW, VH, seed);
  const c = E.chunk(sim, 600);
  const dur = c.ms / 1000;
  ok(c.frames[0].offset === 0 && c.frames[c.frames.length - 1].offset === 1, name + ": 端のオフセット");
  ok(c.frames.every((f, i) => !i || f.offset >= c.frames[i - 1].offset), name + ": オフセットが増える");
  ok(c.frames.length < 9000, name + ": キーフレーム数 " + c.frames.length);
  // 位相: 板の位置と、細かく積分した基準の位相が、周期を法として一致する
  const box = E.stageBox(cfg, VW, VH);
  let worst = 0, reachBad = 0;
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  // 基準（細かく積分したもの）は時刻の昇順に進める
  const ts = Array.from({ length: 400 }, () => rnd() * dur).sort((a, b) => a - b);
  const ref2 = E.createSim(cfg, VW, VH, seed);
  for (const t of ts) {
    ref2.advance(t);
    const r = ref2.sample(), s = evalAt(c.frames, t / dur);
    for (const q of [[0, 0], [VW, VH], [VW / 2, VH / 3], [123.4, 987.6]]) {
      const ur = Math.cos(r.a) * (q[0] - r.px) + Math.sin(r.a) * (q[1] - r.py) - r.f;
      worst = Math.max(worst, dist(phase(s, q) - ur, P));
    }
    // 画面の四隅が板の中に入っている（板の局所座標 = 回転を戻して流れを引く）
    const cs = Math.cos(s.a), sn = Math.sin(s.a);
    for (const q of [[0, 0], [VW, 0], [0, VH], [VW, VH]]) {
      const dx = q[0] - s.px, dy = q[1] - s.py, lx = cs * dx + sn * dy - s.f, ly = -sn * dx + cs * dy;
      if (lx < box.left || lx > box.left + box.width || ly < box.top || ly > box.top + box.height) reachBad++;
    }
  }
  ok(worst < (name.includes("全部") ? 0.3 : 0.1), `${name}: 位相の誤差 最大 ${worst.toFixed(4)} px（${c.frames.length} キーフレーム）`);
  ok(reachBad === 0, `${name}: 板が画面を覆う（外れ ${reachBad}）`);
}

// 続きの分は、前の分の終わりの値から始まる（つなぎ目で跳ばない）
for (const over of [{}, { rndFlow: true, rndRot: true, rndWander: true }, { speed: 200, wa: 1, wb: 1 }]) {
  const cfg = E.normalize(over), sim = E.createSim(cfg, VW, VH, 3);
  let allSame = true;
  let prev = E.chunk(sim, 600);
  for (let i = 0; i < 4; i++) {
    const next = E.chunk(sim, 600);
    if (prev.frames[prev.frames.length - 1].transform !== next.frames[0].transform) allSame = false;
    prev = next;
  }
  ok(allSame, "続きの分のつなぎ目 " + JSON.stringify(over));
}

// 軸が動いても縞が引きずられない: 位相の時間変化は d'・(q-p) - v だけ（p' が入らない）
{
  const cfg = E.normalize({ rndWander: true, speed: 20, rotSpeed: 30 });
  const sim = E.createSim(cfg, VW, VH, 99);
  const q = [500, 400];
  const u = () => { const r = sim.sample(); return Math.cos(r.a) * (q[0] - r.px) + Math.sin(r.a) * (q[1] - r.py) - r.f; };
  let worst = 0, moved = 0;
  for (let t = 0.01; t < 60; t += 0.5) {
    sim.advance(t);
    const r0 = sim.sample(), u0 = u();
    sim.advance(t + 0.001);
    const r1 = sim.sample(), u1 = u();
    const am = (r0.a + r1.a) / 2, pxm = (r0.px + r1.px) / 2, pym = (r0.py + r1.py) / 2;
    const w = 30 * Math.PI / 180, dphi = (-Math.sin(am) * (q[0] - pxm) + Math.cos(am) * (q[1] - pym)) * w;
    worst = Math.max(worst, Math.abs((u1 - u0) / 0.001 - (dphi - 20)));
    moved = Math.max(moved, Math.hypot(r1.px - r0.px, r1.py - r0.py) / 0.001);
  }
  ok(moved > 3, "軸が実際に動く（最大 " + moved.toFixed(1) + " px/秒）");
  ok(worst < 0.05, "軸の移動で縞が引きずられない（差 " + worst.toFixed(4) + " px/秒）");
}

// 軸は端から 8% 内側の長方形の中
{
  const W = E.makeWaves(5);
  let okAll = true;
  for (let t = 0; t < 600; t += 0.37) { const p = W.pivot(t, VW, VH); if (p[0] < VW * 0.08 - 1e-9 || p[0] > VW * 0.92 + 1e-9 || p[1] < VH * 0.08 - 1e-9 || p[1] > VH * 0.92 + 1e-9) okAll = false; }
  ok(okAll, "軸が 8% 内側の長方形の中");
  let fl = 0, ro = 0;
  for (let t = 0; t < 2000; t += 0.5) { fl = Math.max(fl, Math.abs(W.flow(t))); ro = Math.max(ro, Math.abs(W.rot(t))); }
  ok(fl <= 20 && fl > 10 && ro <= 5 && ro > 2.5, `波の大きさ 流れ ${fl.toFixed(1)} 回転 ${ro.toFixed(2)}`);
}

// 板の大きさ
{
  const cfg = E.normalize({}), b = E.stageBox(cfg, 1920, 1080);
  ok(b.left % 10 === 0 && -b.left === b.ox && b.width === 2 * b.ox && b.height === 2 * b.oy, "板の左端は周期の整数倍");
  const w = E.stageBox(E.normalize({ rndWander: true }), 1920, 1080);
  ok(w.height > b.height, `うろつきは板が大きい（${b.width}x${b.height} → ${w.width}x${w.height}）`);
}
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
