// 「同じ行を 2 回ずつ動かす」（1.0.102）の確認。使い方: node tests/twice.mjs
import { firefox, openPage, send, setCfg } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:640px}</style>${Array.from({ length: 40 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;
const browser = await firefox.launch();
const { ctx, page } = await openPage(browser, { html, w: 1000, h: 400 });
// 既定の速さ 150 px/秒、既定の間 100 ms では短いので、確かめやすいように速さと間を大きくする
await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#ffffff", ratio: 50, orbKind: "fill", orbSpeed: 600, orbPause: 700, orbTwice: true, orbZoom: true });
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
await browser.close();
console.log(`\n${n - fails}/${n} ok`);
process.exit(fails ? 1 : 0);
