// 紫の玉の画面写真（アニメーションを途中で止めて撮る）。使い方: node tests/orb-shots.mjs <出力ディレクトリ>
import path from "path";
import { firefox, openPage, send, setCfg, freeze } from "./lib.mjs";
const dir = process.argv[2] || "screenshots";
const browser = await firefox.launch();
for (const [name, cfg, dpr] of [["orb-stripes", { mode: 1, wa: 6, wb: 6, speed: 0, rot: false }, 1], ["orb-solid", { mode: 1, solid: true, sc: "#222222", speed: 0, rot: false }, 1]]) {
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 1000, h: 520, dpr });
  await setCfg(page, { ...cfg, ratio: 50, orbSpeed: 150 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  await page.evaluate(() => { const o = __lhmg.orbEl, a = o.firstChild.getAnimations()[0], t = a.effect.getTiming().duration * 0.55; o.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = t; }); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(dir, name + ".png") });
  await ctx.close();
}
// ブログのようなページで、クリックで紫の玉モード（本文をクリック）。玉の大きさ 1.5 倍
{
  const { ctx, page } = await openPage(browser, { file: "blog.html", w: 1100, h: 640 });
  await setCfg(page, { mode: 1, solid: true, sc: "#222222", speed: 0, rot: false, ratio: 50, orbSpeed: 150, orbScale: 1.5 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "pick", on: true });
  await page.mouse.click(620, 300);
  await page.evaluate(() => { const o = __lhmg.orbEl, a = o.firstChild.getAnimations()[0], t = a.effect.getTiming().duration * 0.45; o.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = t; }); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(dir, "orb-blog.png") });
  await ctx.close();
}
await browser.close();
