// 見た目の画面写真（赤の単色ではなく、本物の縞）。使い方: node tests/shots.mjs
import path from "path";
import { firefox, openPage, send, setCfg, freeze, root } from "./lib.mjs";
const out = (n) => path.join(root, "screenshots", n + ".png");
const browser = await firefox.launch();
const scenes = [
  ["mask-bw", { mode: 0, wa: 4, wb: 4, speed: 10, rot: true, rotSpeed: 5, angle: 0 }, "bottom", 3, 0],
  ["mask-twocolor", { mode: 1, wa: 6, wb: 6, angle: 45, rot: true, rotSpeed: 6, rndWander: true, rndFlow: true }, "top", 7, 0],
  ["mask-full-rows-scrolled", { mode: 1, ca: "#ffa000", cb: "#00288c", wa: 5, wb: 5, rot: true }, "full", 12, 160],
];
for (const [name, cfg, cov, t, scroll] of scenes) {
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 1000, h: 700 });
  await setCfg(page, { ...cfg, ratio: 50 });
  await send(page, { type: "set", coverage: cov });
  if (scroll) await page.evaluate((y) => scrollTo(0, y), scroll);
  await freeze(page, t);
  await page.screenshot({ path: out(name) });
  await ctx.close();
}
{
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 1000, h: 700 });
  await setCfg(page, { mode: 1, wa: 6, wb: 6, angle: 20, rot: true, rotSpeed: 8, ratio: 50 });
  await send(page, { type: "fullscreen", on: true });
  await freeze(page, 5);
  await page.screenshot({ path: out("fullscreen-stripes") });
  await ctx.close();
}
await browser.close();
