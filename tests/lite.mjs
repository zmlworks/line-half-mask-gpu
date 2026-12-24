// 軽量モード（orbLite、1.0.109）の確認。使い方: node tests/lite.mjs
import path from "path";
import { firefox, openPage, send, setCfg, root, E } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 4000)}`); };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:640px}</style>${Array.from({ length: 30 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;
const browser = await firefox.launch();

// ページの中の見た目を調べる道具
const inspect = (page) => page.evaluate(() => {
  const o = __lhmg.orbEl, kids = o ? [...o.children] : [];
  const all = [...document.documentElement.querySelectorAll("*")].filter((e) => __lhmg.host !== e && !(__lhmg.host && __lhmg.host.contains(e)));
  const rest = [...document.documentElement.children].find((e) => e !== __lhmg.host && e.style.clipPath && e.style.clipPath.includes("path"));
  const blend = all.filter((e) => getComputedStyle(e).mixBlendMode === "difference").length;
  const clipAnim = document.getAnimations().some((a) => a.effect.getKeyframes().some((k) => "clipPath" in k));
  const radial = all.filter((e) => getComputedStyle(e).backgroundImage.includes("radial-gradient")).length;
  const m = kids[0];
  return { n: kids.length, blend, clipAnim, radial, text: kids.reduce((s, k) => s + k.textContent.length, 0), lens: kids.filter((k) => k.style.zIndex === "2147483648").length,
    marker: m ? { w: m.style.width, h: parseFloat(m.style.height), bg: getComputedStyle(m).backgroundColor, border: getComputedStyle(m).borderTopColor, blend: getComputedStyle(m).mixBlendMode, radius: getComputedStyle(m).borderRadius, clip: getComputedStyle(m).clipPath } : null,
    curtains: rest ? [...rest.querySelectorAll("div")].filter((d) => d.getAnimations().length).map((d) => ({ bg: getComputedStyle(d).backgroundImage, anim: d.getAnimations()[0].effect.getKeyframes().every((k) => Object.keys(k).every((p) => ["transform", "offset", "computedOffset", "easing", "composite"].includes(p))) })) : [],
    restKids: rest ? rest.querySelectorAll("div").length : 0 };
});

async function start(cfg, opt = {}) {
  const { ctx, page } = await openPage(browser, { html: opt.html || html, w: opt.w || 1000, h: opt.h || 600 });
  await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#006080", orbSpeed: 300, orbPause: 0, orbZoom: true, ...cfg });
  await page.evaluate(() => { const L = LineHalfMaskLines, orig = L.collectLines; window.__scans = 0; L.collectLines = function (...a) { window.__scans++; return orig.apply(this, a); }; });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  return { ctx, page };
}

// 1. 既定と、前からの保存
ok(E.defaults().orbLite === false && E.normalize({}).orbLite === false && E.normalize({ orbAll: true, solid: true }).orbLite === false, "既定の orbLite は false。orbLite のない前からの保存でも false");
ok(E.normalize({ orbLite: true }).orbLite === true && E.normalize({ orbLite: "yes" }).orbLite === false, "orbLite は true のときだけオン");

// 2. 設定の画面
{
  const ctx = await browser.newContext({ viewport: { width: 350, height: 760 } });
  const page = await ctx.newPage();
  await page.addInitScript(`window.__saved = []; window.browser = { storage: { local: { get: async () => ({ lhmg: JSON.parse(localStorage.getItem("stored") || "{}") }), set: async (o) => { __saved.push(o.lhmg); } } }, runtime: { sendMessage: async () => null, openOptionsPage: async () => {} } };`);
  await page.goto("file://" + path.join(root, "src/popup.html"));
  await page.waitForTimeout(200);
  ok(!(await page.isChecked("#orbLite")) && (await page.locator("#orbLite").locator("xpath=..").innerText()).trim() === "軽量モード（古い PC 向け）", "設定の画面に「軽量モード（古い PC 向け）」があり、最初はオフ");
  await page.check("#orbLite");
  ok((await page.evaluate(() => __saved.at(-1))).orbLite === true, "チェックすると orbLite: true が保存される");
  await page.evaluate(() => localStorage.setItem("stored", JSON.stringify({ orbLite: true })));
  await page.reload(); await page.waitForTimeout(200);
  ok(await page.isChecked("#orbLite"), "保存した orbLite: true を読み込んでチェックが入る");
  await page.evaluate(() => localStorage.setItem("stored", JSON.stringify({ orbAll: true })));
  await page.reload(); await page.waitForTimeout(200);
  ok(!(await page.isChecked("#orbLite")), "orbLite のない保存を読み込むとオフのまま");
  await ctx.close();
}

// 3. 軽量モードの見た目: 反転の玉・虫眼鏡・写した字がない。印は小さな不透明の縦棒
for (const kind of ["invert", "fill"]) {
  const { ctx, page } = await start({ orbLite: true, orbKind: kind, orbMag: 2, orbInk: true, orbDot: true });
  await page.waitForTimeout(500);
  const s = await inspect(page);
  ok(s.n === 1 && s.blend === 0 && s.text === 0 && s.lens === 0 && !s.clipAnim, `軽量モード（${kind}、虫眼鏡 2 倍、文字色指定、中心の点）: 玉の重ねは印 1 つだけ。反転の円・写した字・虫眼鏡・clip-path のアニメーションはない`, s);
  ok(s.marker && parseFloat(s.marker.w) <= 4 && s.marker.bg === "rgb(0, 0, 0)" && s.marker.border === "rgb(255, 255, 255)" && s.marker.blend === "normal" && s.marker.clip === "none", "印は幅 4px 以下の黒い縦棒で白い縁。mix-blend-mode も clip-path もない", s.marker);
  await ctx.close();
}
{
  const { ctx, page } = await start({ orbLite: false, orbKind: "invert", orbMag: 2 });
  await page.waitForTimeout(500);
  const s = await inspect(page);
  ok(s.blend >= 1 && s.text > 0 && s.n >= 2, "軽量モードがオフなら、これまでどおり反転の玉と虫眼鏡が出る", s);
  await ctx.close();
}

// 4. 区切った動き（約 15 コマ/秒）: アニメーションの時刻を細かく進めて、印の位置が止まっては飛ぶことを確かめる
async function motion(lite) {
  const { ctx, page } = await start({ orbLite: lite, orbSpeed: 200 });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    const m = __lhmg.orbEl.children[0], a = m.getAnimations()[0], d = a.effect.getTiming().duration;
    a.pause();
    const xs = [];
    for (let t = 0; t <= d; t += 8) { a.currentTime = t; const q = m.getBoundingClientRect(); xs.push(q.left + q.width / 2); }
    return { d, easing: a.effect.getTiming().easing, xs };
  });
  await ctx.close();
  const changes = [];
  for (let i = 1; i < r.xs.length; i++) if (Math.abs(r.xs[i] - r.xs[i - 1]) > 0.01) changes.push(i);
  const distinct = new Set(r.xs.map((x) => Math.round(x * 10))).size;
  return { ...r, changes: changes.length, distinct, moved: Math.abs(r.xs.at(-1) - r.xs[0]) };
}
{
  const a = await motion(true), b = await motion(false);
  const want = Math.round(a.d / 1000 * 15);
  ok(/^steps\(/.test(a.easing) && a.moved > 300 && a.changes >= want * 0.6 && a.changes <= want + 2, `軽量モード: 印は止まっては飛ぶ区切った動き（${(a.d / 1000).toFixed(2)} 秒で ${a.changes} 回変化、約 ${want} 回 = 15 コマ/秒）`, { easing: a.easing, changes: a.changes, distinct: a.distinct, moved: Math.round(a.moved) });
  ok(b.easing === "linear" && b.changes > want * 2.5, `軽量モードがオフなら、これまでどおり滑らかに動く（${b.changes} 回変化）`, { easing: b.easing, changes: b.changes });
}

// 5. 全行を隠すモード + 軽量モード: 左右 2 枚の四角い幕
{
  const { ctx, page } = await start({ orbLite: true, orbAll: true, orbSpeed: 200 });
  await page.waitForTimeout(700);
  const s = await inspect(page);
  ok(s.curtains.length === 2 && s.curtains.every((c) => c.bg === "none" && c.anim) && s.radial === 0 && !s.clipAnim, "全行隠し + 軽量: 重ねの中で動くのは左右 2 枚の幕だけ。transform だけで動き、radial-gradient も clip-path のアニメーションもない", s);
  // 画素: 幕の色（単色 #006080）で、流れている帯の中の窓の外と、ほかの行が覆われているか
  const geo = await page.evaluate(() => {
    const m = __lhmg.orbEl.children[0], q = m.getBoundingClientRect();
    const rest = [...document.documentElement.children].find((e) => e !== __lhmg.host && e.style.clipPath && e.style.clipPath.includes("path"));
    const cs = [...rest.querySelectorAll("div")].filter((d) => d.getAnimations().length).map((d) => d.getBoundingClientRect());
    const lines = LineHalfMaskLines.collectLines(() => false).map((l) => ({ top: l.top + scrollY, bottom: l.bottom + scrollY }));
    const rows = new Map();
    for (const l of LineHalfMaskLines.collectLines(() => false)) { if (!rows.has(l.row)) rows.set(l.row, []); rows.get(l.row).push(l); }
    const hs = [...rows.values()].map((ls) => ls.reduce((m, l) => m + l.bottom - l.top, 0) / ls.length).sort((a, b) => a - b), lh = hs[hs.length >> 1];   // 玉の大きさ D を、本体と同じ決め方で出す
    return { D: Math.round(lh * 1.35 + 4), mx: q.left + q.width / 2, top: q.top, bottom: q.bottom, cs: cs.map((c) => ({ l: c.left, r: c.right, t: c.top, b: c.bottom })), lines };
  });
  const buf = await page.screenshot();
  const px = await page.evaluate(async (b64) => { const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode(); const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d"); g.drawImage(img, 0, 0); return { w: c.width, d: [...g.getImageData(0, 0, c.width, c.height).data] }; }, buf.toString("base64"));
  const at = (x, y) => { const i = (Math.round(y) * px.w + Math.round(x)) * 4; return [px.d[i], px.d[i + 1], px.d[i + 2]]; };
  const teal = (x, y) => { const p = at(x, y); return p[0] < 20 && Math.abs(p[1] - 96) < 20 && Math.abs(p[2] - 128) < 20; };
  const [L, R] = geo.cs.sort((a, b) => a.l - b.l);
  const wl = L.r, wr = R.l;                                   // 窓の左端と右端
  const bandMid = (geo.top + geo.bottom) / 2;
  const leftCov = teal(wl - 30, bandMid), rightCov = teal(wr + 30, bandMid);
  // 窓の中: 帯の中は隠れていない（マスクの色ではない画素がある）、帯の外の同じ行の残り半分は隠れている
  const line = geo.lines.find((l) => l.bottom > geo.top && l.top < geo.bottom) || geo.lines[0];
  let openIn = 0;
  for (let x = wl + 3; x < wr - 3; x++) if (!teal(x, bandMid)) openIn++;
  const other = geo.lines.find((l) => l.top > geo.bottom + 40);
  let otherOpen = 0;
  for (let y = other.top + 2; y < other.bottom - 2; y += 2) for (let x = 60; x < 600; x += 3) if (!teal(x, y) && at(x, y)[0] > 200) otherOpen++;
  ok(leftCov && rightCov && Math.abs(wr - wl - geo.D) <= 2 && Math.abs((wl + wr) / 2 - geo.mx) < 3, "窓の左右の外側は幕で覆われ、窓の幅は玉の直径 D（±2 px）で、真ん中に印がある", { wl, wr, width: wr - wl, D: geo.D, mx: geo.mx, leftCov, rightCov });
  ok(openIn > (wr - wl) * 0.5, "窓の中の帯は隠れずに見えている", { openIn, width: wr - wl });
  ok(otherOpen === 0, "窓から離れたほかの行は、上下とも覆われている", { otherOpen });
  await page.screenshot({ path: "/workspace/lhmg-1110/lite-all-test.png" });
  await ctx.close();
}

// 6. ページを調べる回数（collectLines）
async function scans(cfg, ms = 6000) {
  const { ctx, page } = await start(cfg);
  await page.evaluate(() => { window.__scans = 0; });
  const t0 = Date.now(); let passes = 0, last = "";
  while (Date.now() - t0 < ms) {
    const k = await page.evaluate(() => { const m = __lhmg.orbEl && __lhmg.orbEl.children[0]; const a = m && m.getAnimations()[0]; return a ? String(a.startTime) + m.style.top : ""; });
    if (k && k !== last) { passes++; last = k; }
    if (!(await send(page, { type: "get" })).orb) break;
    await page.waitForTimeout(20);
  }
  const s = await page.evaluate(() => window.__scans);
  await ctx.close();
  return { scans: s, passes };
}
{
  const out = {};
  for (const [name, cfg] of [["normal", {}], ["normalAll", { orbAll: true }], ["normalMag", { orbMag: 2 }], ["lite", { orbLite: true }], ["liteAll", { orbLite: true, orbAll: true }], ["liteMag", { orbLite: true, orbMag: 2 }]]) out[name] = await scans(cfg);
  console.log("collectLines:", JSON.stringify(out));
  ok(out.lite.scans < out.normal.scans && out.liteAll.scans < out.normalAll.scans && out.liteMag.scans < out.normalMag.scans, "軽量モードでは、1 回の流れのあいだにページを調べる回数（collectLines）が少ない", out);
}

// 7. 進み方（下へ・上へ・文単位）と半行ずつモード
async function trace(cfg) {
  const { ctx, page } = await start({ orbSpeed: 3000, ...cfg }, { h: 700 });
  const log = []; let last = ""; const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const s = await page.evaluate(() => { const m = __lhmg.orbEl && __lhmg.orbEl.children[0]; if (!m) return null; const a = m.getAnimations()[0]; const q = m.getBoundingClientRect(); return a && a.startTime != null ? a.startTime + ":" + m.style.top : null; }, );
    const cy = await page.evaluate(() => { const m = __lhmg.orbEl && __lhmg.orbEl.children[0]; if (!m) return null; const q = m.getBoundingClientRect(); return Math.round(q.top + q.height / 2); });
    if (s && s !== last) { log.push(cy); last = s; }
    if (!(await send(page, { type: "get" })).orb && log.length > 2) { await page.waitForTimeout(50); break; }   // 最後の流れも記録してから終える
    await page.waitForTimeout(15);
  }
  await ctx.close();
  return log;
}
const mono = (a, dir) => a.every((v, i) => i === 0 || (dir > 0 ? v >= a[i - 1] : v <= a[i - 1]));
for (const half of [false, true]) {
  const d = await trace({ orbLite: true, orbOrder: "down", orbHalf: half }), u = await trace({ orbLite: true, orbOrder: "up", orbHalf: half }), s = await trace({ orbLite: true, orbOrder: "sentence", orbHalf: half });
  const d0 = await trace({ orbOrder: "down", orbHalf: half }), u0 = await trace({ orbOrder: "up", orbHalf: half }), s0 = await trace({ orbOrder: "sentence", orbHalf: half });
  ok(d.length >= 6 && mono(d, 1) && d.length === d0.length, `軽量モード・下へ進む${half ? "・半行ずつ" : ""}: 上から下へ、これまでと同じ回数だけ流れる`, { d, d0 });
  ok(u.length >= 6 && mono(u, -1) && u.length === u0.length, `軽量モード・上へ進む${half ? "・半行ずつ" : ""}: 下から上へ、これまでと同じ回数だけ流れる`, { u, u0 });
  ok(s.length >= 6 && Math.abs(s.length - s0.length) <= 1 && s.slice(0, Math.min(s.length, s0.length)).every((v, i) => Math.abs(v - s0[i]) <= 1), `軽量モード・上から文単位で逆${half ? "・半行ずつ" : ""}: これまでと同じ位置を同じ順に流れる`, { s, s0 });
  if (half) ok(d.length > (await trace({ orbLite: true, orbOrder: "down" })).length * 1.5, "軽量モードでも半行ずつモードは 2 回ずつ流れる", { half: d.length });
}

// 8. 長い空白を飛ぶ
{
  const hb = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:800px}.b{display:flex;justify-content:space-between}</style>
  <p class="b"><span>左端の文字</span><span>右端の文字</span></p><p class="b"><span>左端の文字</span><span>右端の文字</span></p><p class="b"><span>左端の文字</span><span>右端の文字</span></p>`;
  const { ctx, page } = await start({ orbLite: true, orbSpeed: 300 }, { html: hb, h: 400 });
  const log = []; const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    log.push(await page.evaluate(() => { const m = __lhmg.orbEl && __lhmg.orbEl.children[0]; if (!m) return null; const q = m.getBoundingClientRect(); return { t: performance.now(), cx: q.left + q.width / 2, cy: Math.round(q.top) }; }));
    if (!(await send(page, { type: "get" })).orb) break;
    await page.waitForTimeout(10);
  }
  const pts = log.filter(Boolean), jumps = [];
  for (let i = 1; i < pts.length; i++) { const dx = pts[i - 1].cx - pts[i].cx; if (dx > 150 && pts[i].cy === pts[i - 1].cy) jumps.push({ dx: Math.round(dx), dt: Math.round(pts[i].t - pts[i - 1].t) }); }
  ok(jumps.length >= 1 && jumps.every((j) => j.dx > 400), "軽量モードでも、長い空白は一気に飛ぶ", jumps.slice(0, 4));
  await ctx.close();
}

await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
