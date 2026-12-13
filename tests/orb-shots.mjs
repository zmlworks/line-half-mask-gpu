// 玉の画面写真（アニメーションを途中で止めて撮る）。使い方: node tests/orb-shots.mjs <出力ディレクトリ>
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
// ブログのようなページで、クリックで玉モード（本文をクリック）。玉の大きさ 1.5 倍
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
// 色反転の玉（中心の点つき）、色指定の玉（中心の点つき）、行の間が広いページで 2 つの玉が重なる場合（上下の半円 / 切り分けなしの対照 / 2 回に分ける）
{
  const wide = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:24px/150px "Noto Sans CJK JP",sans-serif;background:#fff;color:#222}p{margin:0;width:640px}</style>${Array.from({ length: 5 }, (_, i) => `<p>${i}. 日本語の長い段落です。English words too.</p>`).join("")}`;
  const freeze = (page) => page.evaluate(() => { const o = __lhmg.orbEl; o.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = x.effect.getTiming().duration * 0.4; }); });
  for (const [name, cfg] of [["orb-invert-dot", { orbKind: "invert", orbDot: true }], ["orb-fill-dot", { orbKind: "fill", orbDot: true }]]) {
    const { ctx, page } = await openPage(browser, { file: "sample.html", w: 1000, h: 520 });
    await setCfg(page, { mode: 1, solid: true, sc: "#222222", speed: 0, rot: false, ratio: 50, orbSpeed: 150, orbScale: 2, ...cfg });
    await send(page, { type: "set", coverage: "bottom" });
    await send(page, { type: "orb", on: true });
    await freeze(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, name + ".png") });
    await ctx.close();
  }
  for (const [name, overlap, drop] of [["orb-overlap-half", "half", false], ["orb-overlap-double", "half", true], ["orb-overlap-split", "split", false]]) {
    const { ctx, page } = await openPage(browser, { html: wide, w: 800, h: 520 });
    await setCfg(page, { mode: 1, solid: true, sc: "#222222", speed: 0, rot: false, ratio: 50, orbSpeed: overlap === "split" ? 500 : 200, orbScale: 2, orbOverlap: overlap, orbDot: true });
    await send(page, { type: "set", coverage: "bottom" });
    await send(page, { type: "orb", on: true });
    const ys = [];
    // 広い隙間の玉（half は 2 つ同時、split は 2 回目の途中の 1 つ）まで待つ
    for (let i = 0; i < 300; i++) {
      const two = await page.evaluate(() => { const q = __lhmg.orbEl.firstChild && __lhmg.orbEl.firstChild.getBoundingClientRect(); return !!q && q.height > q.width * 1.05; });
      if (overlap === "half" && two) break;
      if (overlap === "split") { const y = Math.round(await page.evaluate(() => __lhmg.orbEl.firstChild ? __lhmg.orbEl.firstChild.getBoundingClientRect().top : -1)); if (y >= 0 && !ys.includes(y)) ys.push(y); if (ys.length === 3) break; }
      await page.waitForTimeout(30);
    }
    await freeze(page);
    // 対照: 同じ 2 つの円を別々の要素にして重ねる（重なりが二重に反転して白に戻る）
    if (drop) await page.evaluate(() => {
      const o = __lhmg.orbEl, k = o.firstChild, q = k.getBoundingClientRect(), D = q.width;
      k.style.setProperty("clip-path", "none", "important"); k.style.setProperty("background", "transparent", "important"); k.style.setProperty("mix-blend-mode", "normal", "important");
      for (const top of [q.top, q.bottom - D]) {
        const c = document.createElement("div");
        c.style.cssText = `all:initial;position:fixed;left:${q.left}px;top:${top}px;width:${D}px;height:${D}px;border-radius:50%;background:#fff;mix-blend-mode:difference;z-index:2147483646`;
        o.appendChild(c);
      }
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, name + ".png") });
    await ctx.close();
  }
}
await browser.close();
