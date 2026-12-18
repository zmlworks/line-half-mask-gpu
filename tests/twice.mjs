// 半行ずつモード（1.0.102 の「同じ行を 2 回ずつ動かす」、1.0.103 で改名）と、長い空白を飛ぶ動き（1.0.103）の確認。使い方: node tests/twice.mjs
import { firefox, openPage, send, setCfg } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:640px}</style>${Array.from({ length: 40 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;
const browser = await firefox.launch();
const { ctx, page } = await openPage(browser, { html, w: 1000, h: 400 });
// 既定の速さ 150 px/秒、既定の間 100 ms では短いので、確かめやすいように速さと間を大きくする
await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#ffffff", ratio: 50, orbKind: "fill", orbSpeed: 600, orbPause: 700, orbHalf: true, orbZoom: true });
await send(page, { type: "set", coverage: "bottom" });
await send(page, { type: "orb", on: true });

// 20 ms ごとに、玉の位置（中心 y、左端 x、進む向き）と、覆っている高さ、上下を記録する
const log = [];
const t0 = Date.now();
while (Date.now() - t0 < 14000) {
  const s = await page.evaluate(() => {
    const o = __lhmg.orbEl, orb = o && [...o.children].find((k) => !k.firstChild && k.style.width !== "5px");
    const q = orb && orb.getBoundingClientRect();
    const a = orb && orb.getAnimations()[0];
    return { cy: q ? Math.round(q.top + q.height / 2 + scrollY) : null, x: q ? Math.round(q.left) : null,
      h: __lhmg.rects.reduce((s, r) => s + r.h, 0) };
  });
  s.cov = (await send(page, { type: "get" })).coverage;
  s.t = Date.now() - t0;
  log.push(s);
  if (!(await send(page, { type: "get" })).orb && log.length > 5) break;
  await page.waitForTimeout(20);
}
// 玉が出ている区間に分ける
const segs = [];
for (const s of log) {
  const last = segs[segs.length - 1];
  if (s.cy === null) { if (last && !last.gap) segs.push({ gap: true, items: [s] }); else if (last) last.items.push(s); }
  else { if (last && !last.gap) last.items.push(s); else segs.push({ gap: false, items: [s] }); }
}
const passes = segs.filter((g) => !g.gap).map((g) => ({ cy: g.items[Math.floor(g.items.length / 2)].cy, x0: g.items[0].x, x1: g.items[g.items.length - 1].x, h: g.items[Math.floor(g.items.length / 2)].h, cov: g.items[0].cov }));
const gaps = segs.filter((g) => g.gap && g.items.length > 3).map((g) => ({ h: Math.max(...g.items.map((s) => s.h)), cov: g.items[Math.floor(g.items.length / 2)].cov, ms: g.items[g.items.length - 1].t - g.items[0].t }));
const half = passes[0] && passes[0].h;
ok(passes.length >= 4, "玉が何度も流れる", { passes: passes.length });
ok(passes.length >= 4 && passes[0].cy === passes[1].cy && passes[2].cy === passes[3].cy && passes[2].cy > passes[1].cy, "同じ隙間を 2 回ずつ流れ、2 回のあとに 1 行下の隙間へ移る", passes.slice(0, 5).map((p) => p.cy));
ok(passes.length >= 2 && Math.sign(passes[0].x1 - passes[0].x0) === Math.sign(passes[1].x1 - passes[1].x0) && passes[0].x1 < passes[0].x0, "2 回とも同じ向き（右から左）に動く", passes.slice(0, 2).map((p) => [p.x0, p.x1]));
ok(passes.length >= 2 && passes[0].cov === passes[1].cov, "2 回のあいだ、上下は入れ替わらない", passes.slice(0, 3).map((p) => p.cov));
ok(gaps.length >= 3 && gaps[0].h < half * 1.2 && gaps[2].h < half * 1.2, "1 回目と 2 回目のあいだの間は、上下とも覆わない（交互の半分のまま）", { half, gaps: gaps.slice(0, 4) });
ok(gaps.length >= 2 && gaps[1].h > half * 1.8, "2 回目のあと、次の行までの間は、これまでどおり上下とも覆う", { half, gaps: gaps.slice(0, 4) });
ok(passes.length >= 3 && passes[2].cov !== passes[1].cov, "2 回目のあと、上下を入れ替えて次の行へ", passes.slice(0, 3).map((p) => p.cov));
await ctx.close();

// 半行ずつモード: 上の行が文末の短い行なら、1 回目はその短い幅だけ。2 回目は下の長い行の幅。
{
  const short = "短い段落の終わり。";
  const long = "下の段落は長い行です。".repeat(6);
  const h2 = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:60px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0 0 0 0;width:640px}</style><p>${short}</p><p>${long}</p><p>${long}</p><p>${long}</p>`;
  const { ctx, page } = await openPage(browser, { html: h2, w: 1000, h: 500 });
  await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#ffffff", ratio: 50, orbKind: "fill", orbSpeed: 200, orbPause: 300, orbHalf: true, orbZoom: true, orbDot: true });
  await send(page, { type: "set", coverage: "bottom" });
  // 行の横幅（文書の座標）
  const lines = await page.evaluate(() => __lhmg.rects.length);
  await send(page, { type: "pick", on: true });
  // 短い行（1 行目）とその下の行のあいだの隙間を、クリックで始める
  const geo = await page.evaluate(() => {
    const ps = [...document.querySelectorAll("p")].map((p) => { const r = document.createRange(); r.selectNodeContents(p); const q = [...r.getClientRects()]; return { left: Math.min(...q.map((x) => x.left)), right: Math.max(...q.map((x) => x.right)), top: Math.min(...q.map((x) => x.top)), bottom: Math.max(...q.map((x) => x.bottom)) }; });
    return ps;
  });
  await page.mouse.click(geo[0].left + 5, geo[0].bottom + 1);
  const trace = async (ms) => { const out = []; const t0 = Date.now(); while (Date.now() - t0 < ms) { out.push(await page.evaluate(() => { const o = __lhmg.orbEl; if (!o) return null; const d = [...o.children].find((k) => k.style.width === "5px"); if (!d) return { none: true }; const q = d.getBoundingClientRect(); return { cx: q.left + q.width / 2 + scrollX, cy: q.top + q.height / 2 + scrollY }; })); await page.waitForTimeout(25); } return out; };
  const log = await trace(9000);
  const segs = [];
  for (const s of log) { if (!s) continue; const last = segs[segs.length - 1]; if (s.none) { if (last && !last.none) segs.push({ none: true, it: [] }); } else { if (!last || last.none) segs.push({ none: false, it: [s] }); else last.it.push(s); } }
  const ps = segs.filter((g) => !g.none && g.it.length > 3).map((g) => ({ cy: Math.round(g.it[0].cy), min: Math.min(...g.it.map((s) => s.cx)), max: Math.max(...g.it.map((s) => s.cx)) }));
  const g1 = geo[0], g2 = geo[1];
  const between = ps.filter((p) => p.cy > g1.top + (g1.bottom - g1.top) * 0.5 && p.cy < g2.top + (g2.bottom - g2.top) * 0.5);
  ok(between.length >= 2 && between[0].max < g1.right + 30 && between[0].max - between[0].min < (g1.right - g1.left) + 40, "半行ずつモード: 上の行が短い文末なら、1 回目はその短い幅だけ動く", { between: between.slice(0, 2), upper: [g1.left, g1.right], lower: [g2.left, g2.right] });
  ok(between.length >= 2 && between[1].max > g2.right - 30 && between[1].max - between[1].min > (g2.right - g2.left) - 40, "半行ずつモード: 2 回目は下の長い行の幅を動く", { between: between.slice(0, 2), lower: [g2.left, g2.right] });
  await page.screenshot({ path: "/workspace/lhmg-1103/half-short-upper.png" }).catch(() => {});
  await ctx.close();
}

// 長い空白を飛ぶ: 両端にだけ文字がある行。ふつうの語間の空白では飛ばない。
for (const kind of ["fill", "invert"]) {
  const hb = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:800px}.b{display:flex;justify-content:space-between}</style>
  <p class="b"><span>左端の文字</span><span>右端の文字</span></p><p class="b"><span>左端の文字</span><span>右端の文字</span></p><p class="b"><span>左端の文字</span><span>右端の文字</span></p>
  <p>word word word word word word word word word word word word word word word word word</p><p>word word word word word word word word word word word word word word word word word</p>`;
  const { ctx, page } = await openPage(browser, { html: hb, w: 1000, h: 400 });
  await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#ffffff", ratio: 50, orbKind: kind, orbSpeed: 300, orbPause: 0, orbHalf: false, orbZoom: true, orbDot: true });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  const log = []; const t0 = Date.now();
  while (Date.now() - t0 < 7000) {
    log.push(await page.evaluate(() => { const o = __lhmg.orbEl; if (!o) return null; const d = [...o.children].find((k) => k.style.width === "5px"); if (!d) return null; const q = d.getBoundingClientRect(); return { t: performance.now(), cx: q.left + q.width / 2, cy: Math.round(q.top + q.height / 2) }; }));
    if (!(await send(page, { type: "get" })).orb) break;
    await page.waitForTimeout(15);
  }
  const pts = log.filter(Boolean), jumps = [];
  for (let i = 1; i < pts.length; i++) { const dx = pts[i - 1].cx - pts[i].cx, dt = (pts[i].t - pts[i - 1].t) / 1000; if (dx > 150) jumps.push({ dx: Math.round(dx), cy: pts[i].cy, from: Math.round(pts[i - 1].cx), to: Math.round(pts[i].cx) }); }
  const top = pts.filter((p) => p.cy < 60), topJumps = jumps.filter((j) => j.cy < 60);
  ok(topJumps.length >= 1 && topJumps.every((j) => j.dx > 400), `長い空白を飛ぶ（${kind}）: 両端にだけ文字がある行では、真ん中の空白を一気に飛ぶ`, { jumps: jumps.slice(0, 4) });
  const word = pts.filter((p) => p.cy > 120), wordJumps = jumps.filter((j) => j.cy > 120);
  ok(word.length > 10 && wordJumps.length === 0, `長い空白を飛ぶ（${kind}）: ふつうの語間の空白では飛ばない`, { n: word.length, wordJumps });
  await ctx.close();
}
await browser.close();
console.log(`\n${n - fails}/${n} ok`);
process.exit(fails ? 1 : 0);
