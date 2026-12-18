// 1.0.100 の確認: 玉の速度の「ページ拡大に合わせる」、次の行までの間は上下とも覆う（単色モードでも単色のまま）。使い方: node tests/zoom-delay.mjs
import { firefox, openPage, send, setCfg } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const SPEED = 600;
const CFG = { mode: 1, ca: "#ff0000", cb: "#ff0000", wa: 5, wb: 5, speed: 0, rot: false, aa: false, ratio: 50, solid: true, orbSpeed: SPEED };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:640px}</style>${Array.from({ length: 40 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;
const browser = await firefox.launch();

// 玉の中心の x（文書の座標）と、アニメーションの長さ。アニメーションは止めて時刻 ms に合わせる。
const at = (page, ms) => page.evaluate((ms) => {
  const o = __lhmg.orbEl, orb = [...o.children].find((k) => k.style.width !== "5px" && !k.firstChild);
  o.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = ms; });
  const r = orb.getBoundingClientRect();
  return { cx: r.left + r.width / 2 + scrollX, dur: orb.getAnimations()[0].effect.getTiming().duration };
}, ms);
const speedOf = async (page) => { const a = await at(page, 100), b = await at(page, 300); return Math.abs(b.cx - a.cx) / 0.2; };

// 玉の速度と拡大（dpr）
for (const dpr of [1, 2]) for (const orbZoom of [false, true]) {
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330, dpr });
  await setCfg(page, { ...CFG, orbZoom });
  await send(page, { type: "orb", on: true });
  const v = await speedOf(page), want = orbZoom ? SPEED : SPEED / dpr;
  ok(near(v, want, want * 0.05), `dpr ${dpr}、ページ拡大に合わせる ${orbZoom ? "オン" : "オフ"}: 玉の速さ（CSS px/秒）は ${Math.round(want)}`, { v: Math.round(v) });
  await ctx.close();
}

// 覆っている高さの合計と、板の色
const cover = (page) => page.evaluate(() => {
  const stage = __lhmg.host && __lhmg.host.firstChild.firstChild.firstChild;
  return { h: __lhmg.rects.reduce((s, r) => s + r.h, 0), n: __lhmg.rects.length, bg: stage && getComputedStyle(stage).backgroundColor, cov: null };
});

// 次の行までの間: 上下とも覆い、単色モードなら単色のまま
for (const solid of [true, false]) {
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, { ...CFG, solid, sc: "#006080", orbSpeed: 1500, orbPause: 2500, mode: 0 });
  await send(page, { type: "set", coverage: "bottom" });
  const before = await cover(page);
  await send(page, { type: "orb", on: true });
  const run = await cover(page);
  const d = (await at(page, 0)).dur;
  await page.evaluate(() => __lhmg.orbEl.getAnimations({ subtree: true }).forEach((x) => x.play()));
  await page.waitForTimeout(d + 700);
  const wait = await cover(page), kids = await page.evaluate(() => __lhmg.orbEl.children.length);
  ok(kids === 0 && wait.h > run.h * 1.8 && near(run.h, before.h, 2), `単色 ${solid ? "オン" : "オフ"}: 次の行までの間は、覆う高さが約 2 倍（上下とも覆う）`, { before: before.h, run: run.h, wait: wait.h, kids });
  if (solid) ok(run.bg === "rgb(0, 96, 128)" && wait.bg === "rgb(0, 96, 128)", "単色モード: 流れているあいだも、待っているあいだも、既定の濃い水色のまま（縞に戻らない）", { run: run.bg, wait: wait.bg });
  await page.screenshot({ path: `/workspace/lhmg-1100/delay-wait-${solid ? "solid" : "stripes"}.png` });
  await page.waitForTimeout(2100);
  const after = await cover(page), kids2 = await page.evaluate(() => __lhmg.orbEl && __lhmg.orbEl.children.length);
  ok(kids2 > 0, "間が終わると、次の玉が流れている", { kids2 });
  const cov = (await send(page, { type: "get" })).coverage;
  ok(near(after.h, run.h, 2) && (cov === "top" || cov === "bottom") && (!solid || after.bg === "rgb(0, 96, 128)"), `単色 ${solid ? "オン" : "オフ"}: 間が終わると、交互の半分に戻って次の行へ`, { after: after.h, cov, bg: after.bg });
  await ctx.close();
}

// 待っている途中で玉を止めると、交互の半分に戻る
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, { ...CFG, orbSpeed: 1500, orbPause: 4000 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  const run = await cover(page), d = (await at(page, 0)).dur;
  await page.evaluate(() => __lhmg.orbEl.getAnimations({ subtree: true }).forEach((x) => x.play()));
  await page.waitForTimeout(d + 700);
  const wait = await cover(page);
  await send(page, { type: "orb", on: false });
  await page.waitForTimeout(200);
  const s = await send(page, { type: "get" });
  await send(page, { type: "set", coverage: "bottom" });
  const again = await cover(page);
  ok(wait.h > run.h * 1.8 && !s.orb && near(again.h, run.h, 2), "待っている途中で止めても、上下とも覆ったままにならない", { run: run.h, wait: wait.h, again: again.h, cov: s.coverage });
  await ctx.close();
}

await browser.close();
console.log(`\n${n - fails}/${n} ok`);
process.exit(fails ? 1 : 0);
