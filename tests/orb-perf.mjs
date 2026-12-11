// 紫の玉の負荷の計測（合否なし）。上下モードだけの場合と、玉が走っている場合で、rAF の間隔と Firefox 全体の CPU 時間を比べる。
// 使い方: node tests/orb-perf.mjs [幅] [高さ] [dpr]    ※ このサンドボックスの Firefox はソフトウェア描画。GPU のある PC の数字ではない。
import fs from "fs";
import { firefox, openPage, send, setCfg } from "./lib.mjs";

const [, , W = "1280", H = "720", DPR = "1.5"] = process.argv;
const html = `<!doctype html><meta charset=utf-8><style>html,body{margin:0;font:18px/1.7 "Noto Sans CJK JP",sans-serif}article{max-width:720px;margin:0 auto;padding:24px}p{margin:0 0 14px}</style><article>${Array.from({ length: 300 }, (_, i) =>
  `<p>段落${i}。これは長い記事の一部です。行の半分マスクの負荷を測るために、同じような文を何度も繰り返します。紫の玉がこの上を流れます。<b>太字</b>と<code>code</code>も混ぜます。</p>`).join("")}</article>`;
const ticks = () => {
  let t = 0;
  for (const d of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const cmd = fs.readFileSync(`/proc/${d}/cmdline`, "utf8");
      if (!cmd.includes("firefox")) continue;
      const f = fs.readFileSync(`/proc/${d}/stat`, "utf8").replace(/^.*\) /, "").split(" ");
      t += +f[11] + +f[12];
    } catch (_) {}
  }
  return t;
};
const browser = await firefox.launch();
const { ctx, page } = await openPage(browser, { html, w: +W, h: +H, dpr: +DPR });
await setCfg(page, { mode: 1, speed: 0, rot: false, solid: true, ratio: 50, orbSpeed: 300 });
const frames = (ms) => page.evaluate((d) => new Promise((res) => { const a = []; let p = performance.now(); const end = p + d;
  (function f(t) { a.push(t - p); p = t; if (t < end) requestAnimationFrame(f); else { a.shift(); a.sort((x, y) => x - y); res({ n: a.length, median: a[a.length >> 1], p95: a[Math.floor(a.length * 0.95)], max: a.at(-1) }); } })(performance.now()); }), ms);
const run = async (label) => {
  const t0 = ticks(), w0 = Date.now(), fr = await frames(4000), cpu = (ticks() - t0) / 100, wall = (Date.now() - w0) / 1000;
  return { label, cpu_s_per_s: +(cpu / wall).toFixed(3), frames: fr };
};
await send(page, { type: "set", coverage: "bottom" });
await page.waitForTimeout(500);
const out = [await run("上下モードだけ")];
const t = await page.evaluate(() => { const t0 = performance.now(); __lhmg.measure(); return performance.now() - t0; });
const js = await page.evaluate(() => { const t0 = performance.now(); const r = __send({ type: "orb", on: true }); return performance.now() - t0; });
await page.waitForTimeout(300);
out.push(await run("玉が走っている"));
const kids = await page.evaluate(() => __lhmg.orbEl ? __lhmg.orbEl.children.length : 0);
console.log(JSON.stringify({ viewport: `${W}x${H}@${DPR}`, measure_ms: +t.toFixed(1), orb_start_ms: +js.toFixed(1), sparkles_in_pass: kids - 1, runs: out }, null, 1));
await browser.close();
