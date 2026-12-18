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
  ok(d.aa === true && d.solid === true && d.sc === "#006080" && d.orbZoom === true && d.orbInk === false && d.orbHalf === false, "aa と単色モードの既定（1.0.106 からオン、濃い水色 #006080）、玉の速度はページ拡大に合わせる、色反転の文字色も指定せず、半行ずつモードもオフ");
  ok(d.pa === true && d.pb === true && d.pc === false && d.eng === false && d.engRatio === 70, "句点を目立たせるは、既定で A・B がオン、C はオフ。英文の境目は既定でオフ（70%）");
  ok(d.orbKind === "fill" && E.normalize({ orbKind: "invert" }).orbKind === "invert" && E.normalize({ orbKind: "x" }).orbKind === "fill", "玉の種類は、既定が色指定で、invert（色反転）以外は色指定");
  ok(d.orbOverlap === "half" && E.normalize({ orbOverlap: "split" }).orbOverlap === "split" && E.normalize({ orbOverlap: 3 }).orbOverlap === "half" && d.orbDot === false && E.normalize({ orbDot: true }).orbDot === true, "重なりの扱いは既定が上下の半円（half）、中心の点は既定でオフ");
  ok(d.orbFill === "#0000ff" && E.normalize({ orbFill: "red" }).orbFill === "#0000ff" && E.normalize({ orbFill: "#00FF10" }).orbFill === "#00ff10" && d.orbAlpha === 80 && E.normalize({ orbAlpha: 0 }).orbAlpha === 5 && E.normalize({ orbAlpha: 999 }).orbAlpha === 100, "色指定の玉の色は既定が青 #0000ff、不透明度は 80 %で 5〜100 に丸める");
  ok(d.orbColor === "#ff5000" && E.normalize({ orbColor: "#FF4000" }).orbColor === "#ff4000" && E.normalize({ orbColor: "red" }).orbColor === "#ff5000", "重なった文字色は、既定 #ff5000。#rrggbb 以外は既定に戻す");
  ok(d.orbScale === 1.7 && E.normalize({ orbScale: 1.26 }).orbScale === 1.3 && E.normalize({ orbScale: 9 }).orbScale === 3 && E.normalize({ orbScale: 0.1 }).orbScale === 0.5 && E.normalize({ orbScale: "x" }).orbScale === 1.7, "玉の大きさの倍率は、既定 1.7 で、0.5〜3 に 0.1 刻みで丸める");
  ok(d.orbSpeed === 150 && E.normalize({ orbSpeed: 99999 }).orbSpeed === 5000 && E.normalize({ orbSpeed: 1 }).orbSpeed === 20 && E.normalize({ orbSpeed: "x" }).orbSpeed === 150, "玉の速さは、既定 150 px/秒で、20〜5000 に丸める");
  ok(E.normalize({ engRatio: 99 }).engRatio === 85 && E.normalize({ engRatio: 10 }).engRatio === 50 && E.normalize({ engRatio: "x" }).engRatio === 70 && E.normalize({ pa: "yes" }).pa === true && d.orbPause === 100, "英文の境目は 50〜85 に丸める。次の行までの間の既定は 100 ms");
  ok(!("alpha" in d) && !("alpha" in E.normalize({ alpha: 5 })), "濃さの設定はない");
  ok(E.normalize({ solid: true, sc: "#12ab34" }).solid === true && E.normalize({ sc: "red" }).sc === "#006080", "単色モードの色は 16 進だけ、だめなら濃い水色");
  ok(w.wa === 200 && w.wb === 1 && w.speed === 10 && w.ca === "#ffa000" && w.rotSpeed === 90 && w.rndFlow === false, "clamps " + JSON.stringify(w));
  ok(!("angle" in w) && !("dir" in w) && !("rotCw" in w), "角度・向きの設定はない（始めるたびにランダム）");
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
  "速い流れ": { speed: 37 },
  "ズーム 200%（k = 0.5）": { k: 0.5, wa: 4, wb: 6 },
  "ズーム 50%（k = 2）": { k: 2, wa: 3, wb: 2, rndFlow: true },
  "うろつき": { rndWander: true },
  "流れの変化": { rndFlow: true, speed: 3 },
  "回転の変化": { rndRot: true, rotSpeed: 60 },
  "全部・細い縞・速い": { rndFlow: true, rndRot: true, rndWander: true, wa: 1, wb: 2, speed: 60, rotSpeed: 90 },
  "回転なし・うろつき": { rndWander: true, rot: false },
};
for (const [name, over] of Object.entries(cases)) {
  const { k = 1, ...o } = over, cfg = E.scale(E.normalize(o), k), P = cfg.wa + cfg.wb;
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
  ok(worst < (name.includes("全部") || name.includes("回転") ? 0.3 : 0.1), `${name}: 位相の誤差 最大 ${worst.toFixed(4)} px（${c.frames.length} キーフレーム）`);
  ok(reachBad === 0, `${name}: 板が画面を覆う（外れ ${reachBad}）`);
}

// 続きの分は、前の分の終わりの値から始まる（つなぎ目で跳ばない）
for (const over of [{}, { rndFlow: true, rndRot: true, rndWander: true }, { speed: 200, wa: 1, wb: 1 }]) {
  const cfg = E.scale(E.normalize(over), 1), sim = E.createSim(cfg, VW, VH, 3);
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
  const cfg = E.scale(E.normalize({ rndWander: true, speed: 20, rotSpeed: 30 }), 1);
  const sim = E.createSim(cfg, VW, VH, 99), st = E.start(99);
  const q = [500, 400];
  const u = () => { const r = sim.sample(); return Math.cos(r.a) * (q[0] - r.px) + Math.sin(r.a) * (q[1] - r.py) - r.f; };
  let worst = 0, moved = 0;
  for (let t = 0.01; t < 60; t += 0.5) {
    sim.advance(t);
    const r0 = sim.sample(), u0 = u();
    sim.advance(t + 0.001);
    const r1 = sim.sample(), u1 = u();
    const am = (r0.a + r1.a) / 2, pxm = (r0.px + r1.px) / 2, pym = (r0.py + r1.py) / 2;
    const w = (r1.a - r0.a) / 0.001, dphi = (-Math.sin(am) * (q[0] - pxm) + Math.cos(am) * (q[1] - pym)) * w;
    worst = Math.max(worst, Math.abs((u1 - u0) / 0.001 - (dphi - st.flow * 20)));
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
  ok(fl <= 1 && fl > 0.5 && ro <= 1 && ro > 0.5, `波は -1〜1（流れ ${fl.toFixed(2)} 回転 ${ro.toFixed(2)}）`);
}

// 板の大きさ
{
  const cfg = E.scale(E.normalize({}), 1), b = E.stageBox(cfg, 1920, 1080);
  ok(b.left % 10 === 0 && -b.left === b.ox && b.width === 2 * b.ox && b.height === 2 * b.oy, "板の左端は周期の整数倍");
  const w = E.stageBox(E.scale(E.normalize({ rndWander: true }), 1), 1920, 1080);
  ok(w.height > b.height, `うろつきは板が大きい（${b.width}x${b.height} → ${w.width}x${w.height}）`);
}
// ズームの割り戻し: 幅・速さ・流れの変化は CSS px に直る（デバイス画素では同じ大きさ）
{
  const z = E.scale(E.normalize({ wa: 5, wb: 5, speed: 20 }), 0.5);
  ok(z.wa === 2.5 && z.wb === 2.5 && z.speed === 10 && z.k === 0.5, "scale: 幅と速さが k 倍になる " + JSON.stringify([z.wa, z.wb, z.speed]));
  ok(/2\.5px/.test(E.css({ ...z, aa: false })) && /5px/.test(E.css({ ...z, aa: false })), "css: 周期が CSS px に直る");
  ok(/0\.25px/.test(E.css(z)), "アンチエイリアスの坂も 1 デバイス画素（k = 0.5 で 0.5 CSS px）: " + E.css(z));
  const b1 = E.stageBox(E.scale(E.normalize({}), 1), 800, 600), b2 = E.stageBox(E.scale(E.normalize({}), 0.5), 800, 600);
  ok(b2.left % 5 === 0 && -b2.left === b2.ox, "板の左端は縮めた周期の整数倍");
  const fsum = (k) => { const sim = E.createSim(E.scale(E.normalize({ rndFlow: true, speed: 20 }), k), VW, VH, 5); sim.advance(300); return Math.abs(sim.sample().f); };
  ok(Math.abs(fsum(0.5) / fsum(1) - 0.5) < 0.01, "ランダムな流れも k 倍（ズームで画面上の速さが変わらない）");
}

// ゆっくりランダム: 設定値 S が「ふだんの大きさ」。値は -1.5S〜1.5S で左右対称、0 付近には少なく、0 を通るときは速く、なめらか
{
  ok(E.swing(0) === 0 && Math.abs(E.swing(1) - 1.5) < 1e-6 && Math.abs(E.swing(-1) + 1.5) < 1e-6 && E.swing(5) === E.swing(1), "swing: 0 → 0、±1 → ±1.5、範囲の外は ±1.5");
  let odd = true, mono = true;
  for (let w = -1; w <= 1; w += 0.01) { if (Math.abs(E.swing(w) + E.swing(-w)) > 1e-12) odd = false; if (E.swing(w + 0.01) < E.swing(w) - 1e-12) mono = false; }
  ok(odd && mono, "swing は奇関数で、増える一方（左右対称）");
  for (const [key, S] of [["flow", 10], ["rot", 5]]) {
    let n = 0, near = 0, mid = 0, hi = 0, mx = 0, sum = 0, jump = 0, cross = 0, prev = null, pv = null;
    for (let seed = 1; seed <= 40; seed++) {
      const W = E.makeWaves(seed * 7919);
      pv = null;
      for (let t = 0; t < 20000; t += 0.5) {
        const v = S * E.swing(W[key](t)), a = Math.abs(v);
        n++; sum += v; mx = Math.max(mx, a);
        if (a < 0.3 * S) near++;
        if (a >= 0.8 * S) hi++;
        if (pv !== null) { jump = Math.max(jump, Math.abs(v - pv) / S); if (Math.sign(v) !== Math.sign(pv)) cross++; }
        pv = v;
      }
    }
    const hours = n * 0.5 / 3600;
    ok(mx <= 1.5 * S + 1e-9 && mx > 1.45 * S, `${key}: 範囲は ±1.5S（最大 ${(mx / S).toFixed(3)}S）`);
    ok(Math.abs(sum / n) < 0.05 * S, `${key}: 左右対称（平均 ${(sum / n / S).toFixed(3)}S）`);
    ok(near / n < 0.08, `${key}: 0 付近（±0.3S 以内）にいる時間は ${(near / n * 100).toFixed(1)}%`);
    ok(hi / n > 0.7, `${key}: 大半（${(hi / n * 100).toFixed(0)}%）は 0.8S〜1.5S`);
    ok(jump < 0.7, `${key}: 0 を通るときでも、0.5 秒あたりの変化は最大 ${jump.toFixed(2)}S（速いが連続）`);
    ok(cross / hours < 300, `${key}: 0 を通る回数は 1 時間に ${(cross / hours).toFixed(0)} 回（約 ${(3600 / (cross / hours)).toFixed(0)} 秒に 1 回）`);
  }
  // S = 0 のままなら動かない。ランダムでも 0
  const z = E.createSim(E.scale(E.normalize({ speed: 0, rot: true, rotSpeed: 0, rndFlow: true, rndRot: true }), 1), VW, VH, 3);
  z.advance(200);
  const q = z.sample();
  ok(q.f === 0 && q.a === E.start(3).a, "設定が 0 なら、ランダムでも流れも回転も 0 のまま");
}

// 角度の制限: 縞が水平から 33° 以内に来ない（縦からの傾き |a| ≤ 57°）。端で滑らかに折り返す（a = 57°・sin ψ）
{
  const A = 57;
  const deg = (r) => r * 180 / Math.PI;
  ok(Math.abs(deg(E.AMAX) - A) < 1e-9, "AMAX は 57°（水平から 33°）");
  // 始めるたびのランダム: 角度は範囲いっぱいに散り、流れ・回転の向きは両方出る
  let lo = 99, hi = -99, f = new Set(), r = new Set();
  for (let seed = 1; seed <= 400; seed++) { const st = E.start(seed * 7919); lo = Math.min(lo, deg(st.a)); hi = Math.max(hi, deg(st.a)); f.add(st.flow); r.add(st.rot); }
  ok(lo >= -A && hi <= A && lo < -45 && hi > 45, `最初の角度は ±57° の中で散らばる（${lo.toFixed(1)}〜${hi.toFixed(1)}）`);
  ok(f.size === 2 && r.size === 2, "流れの向きと回転の向きが両方出る");
  const a0 = E.start(5), a1 = E.start(5);
  ok(a0.a === a1.a && a0.flow === a1.flow, "同じ種なら同じ（作り直しで変わらない）");
  // 回転しても、うろつきや回転の変化があっても、角度は範囲の中。端で滑らかに折り返す
  for (const [name, o] of Object.entries({ "既定": {}, "最速": { rotSpeed: 90 }, "回転の変化": { rndRot: true, rotSpeed: 90 }, "全部": { rndFlow: true, rndRot: true, rndWander: true, rotSpeed: 90 }, "ゆっくり": { rotSpeed: 0.5 }, "回転なし": { rot: false } })) {
    let mx = 0, turns = 0, prev = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const cfg = E.scale(E.normalize(o), 1), sim = E.createSim(cfg, VW, VH, seed * 104729);
      for (let t = 0; t < 600; t += 0.02) {
        sim.advance(t);
        const a = deg(sim.sample().a);
        mx = Math.max(mx, Math.abs(a));
        const d = Math.sign(a - prev); if (d && prev !== 0 && d !== turns && turns) { /* 向きが変わった */ } prev = a;
      }
    }
    ok(mx <= A + 1e-6, `${name}: 600 秒のあいだ最大 ${mx.toFixed(2)}° ≤ 57°`);
    if (name === "最速" || name === "全部") ok(mx > 56, `${name}: 端まで届いて折り返している（${mx.toFixed(2)}°）`);
    if (name === "回転なし") { const sim = E.createSim(E.scale(E.normalize(o), 1), VW, VH, 9); sim.advance(100); ok(sim.sample().a === E.start(9).a, "回転なしは最初の角度のまま"); }
  }
  // 折り返しで向きが変わる（最速: 114° を往復）。角度の列が単調でなくなる
  {
    const sim = E.createSim(E.scale(E.normalize({ rotSpeed: 90 }), 1), VW, VH, 3);
    let ups = 0, downs = 0, prev = sim.sample().a;
    for (let t = 0.02; t < 20; t += 0.02) { sim.advance(t); const a = sim.sample().a; if (a > prev) ups++; else if (a < prev) downs++; prev = a; }
    ok(ups > 100 && downs > 100, `向きが反転する（増 ${ups} / 減 ${downs}）`);
  }
  // キーフレーム（ブラウザの線形補間）でも、板の角度は範囲の中（端の点どうしの補間は範囲の中）
  for (const o of [{ rotSpeed: 90 }, { rndRot: true, rotSpeed: 90, rndWander: true }, {}]) {
    const sim = E.createSim(E.scale(E.normalize(o), 1), VW, VH, 11);
    let mx = 0;
    for (let i = 0; i < 4; i++) for (const fr of E.chunk(sim, 600).frames) mx = Math.max(mx, Math.abs(deg(parse(fr.transform).a)));
    ok(mx <= A + 0.01, `キーフレームの角度 最大 ${mx.toFixed(3)}° ${JSON.stringify(o)}`);
  }
}
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
