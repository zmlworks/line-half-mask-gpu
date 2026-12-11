// 負荷の計測（合否なし）。長い記事のページで、Firefox 全体（子プロセス込み）の CPU 時間を、静止・スクロール中で測る。
// 使い方: node tests/perf.mjs <場面> <幅> <高さ>   場面: idle gpu-default gpu-flow gpu-full gpu-fullscreen lite lite-fast lite-static old
// ※ このサンドボックスの Firefox は GPU を使えず、ソフトウェア描画（SwComposite）。GPU のある PC の数字ではない。
import fs from "fs";
import http from "http";
import { firefox, openPage, send, setCfg, scripts } from "./lib.mjs";

const [, , scene, W = "1920", H = "1080"] = process.argv;
const OLD = "/tmp/old081/src", LITE = "/workspace/out/line-half-mask-lite/src";
const sp = (f) => fs.readFileSync(f, "utf8");
const heavy = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>
html,body{margin:0;font:18px/1.7 "Noto Sans CJK JP",sans-serif}article{max-width:720px;margin:0 auto;padding:24px}p{margin:0 0 14px}</style></head><body><article>${Array.from({ length: 1500 }, (_, i) =>
  `<p>段落${i}。これは長い記事の一部です。行の半分マスクの負荷を測るために、同じような文を何度も繰り返します。スクロールしても位置が合うかを確かめます。<b>太字</b>と<code>code</code>も混ぜます。</p>`).join("")}</article></body></html>`;

function procs() {
  const out = new Map();
  for (const d of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const f = fs.readFileSync(`/proc/${d}/stat`, "utf8").replace(/^.*\) /, "").split(" ");
      out.set(+d, { ticks: +f[11] + +f[12], rss: +fs.readFileSync(`/proc/${d}/statm`, "utf8").split(" ")[1] * 4096, cmd: fs.readFileSync(`/proc/${d}/cmdline`, "utf8") });
    } catch (_) {}
  }
  return out;
}
const before = new Set(procs().keys());
function threads(pids) {
  const m = {};
  for (const pid of pids) {
    try {
      for (const t of fs.readdirSync(`/proc/${pid}/task`)) {
        const raw = fs.readFileSync(`/proc/${pid}/task/${t}/stat`, "utf8");
        const name = raw.slice(raw.indexOf("(") + 1, raw.lastIndexOf(")"));
        const f = raw.replace(/^.*\) /, "").split(" ");
        m[name] = (m[name] || 0) + +f[11] + +f[12];
      }
    } catch (_) {}
  }
  return m;
}
function usage() {
  let t = 0, rss = 0; const mine = [];
  for (const [pid, p] of procs()) if (!before.has(pid) && /firefox/.test(p.cmd)) { t += p.ticks; rss += p.rss; mine.push(pid); }
  return { cpu: t / 100, rss: rss / 1048576, th: threads(mine), at: Date.now() };
}
const top = (a, b) => Object.entries(b.th).map(([k, v]) => [k, (v - (a.th[k] || 0)) / 100 / ((b.at - a.at) / 1000)]).filter(([, v]) => v >= 0.01)
  .sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${k}:${v.toFixed(2)}`).join(" ");
const cores = (a, b) => +((b.cpu - a.cpu) / ((b.at - a.at) / 1000)).toFixed(3);

const server = http.createServer((q, r) => { r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); r.end(heavy); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await firefox.launch({ headless: !process.env.HEADED });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H } });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.addScriptTag({ content: `window.__js = { n: 0, ms: 0 }; for (const ev of ["scroll"]) addEventListener(ev, () => { window.__js.n++; }, true);` });
if (scene.startsWith("lite")) {
  await page.addScriptTag({ content: sp(`${LITE}/stripes.js`) + "\n" + sp(`${LITE}/content.js`) });
  await page.evaluate((st) => { const a = window.__lineHalfMaskLite; a.setFill("stripes"); if (st === 0) a.setStripes({ speed: 0 }); if (st === 60) a.setStripes({ speed: 60 }); a.start(); }, scene === "lite-static" ? 0 : scene === "lite-fast" ? 60 : -1);
} else if (scene === "old") {
  await page.addScriptTag({ content: sp(`${OLD}/enhance.js`) + "\n" + sp(`${OLD}/content.js`) });
  await page.evaluate(() => { const a = window.__lineHalfMask; a.setFill("enhance"); a.setEnhance({ speed: 3, rotate: true, rotSpeed: 5 }); a.start(); });
} else if (scene.startsWith("gpu")) {
  await page.addScriptTag({ content: "Math.random = () => 0.5;" });
  await page.addScriptTag({ content: (await import("./lib.mjs")).stub + scripts.join("\n") });
  const cfg = { "gpu-default": {}, "gpu-flow": { rot: false, speed: 60 }, "gpu-full": {}, "gpu-fullscreen": {} }[scene];
  if (process.env.PUNCT) Object.assign(cfg, { ["pa", "pb", "pc"][+process.env.PUNCT]: true });      // 句点を目立たせる試験機能（0 赤い字 / 1 赤い縦線 / 2 穴）
  await setCfg(page, cfg);
  if (scene === "gpu-fullscreen") await send(page, { type: "fullscreen", on: true });
  else await send(page, { type: "set", coverage: scene === "gpu-full" ? "full" : "bottom" });
} else if (scene !== "idle") throw new Error("scene?");
await page.waitForTimeout(3000);

const a = usage(); await page.waitForTimeout(8000); const b = usage();      // 静止（何も操作しない）
await page.mouse.move(600, 500);
await page.evaluate(() => { window.__js.n = 0; });
const c = usage();
for (let i = 0; i < 100; i++) { await page.mouse.wheel(0, 90); await page.waitForTimeout(50); }   // 5 秒のスクロール（1 秒に 1800px ほど）
const d = usage();
const res = { scene, punct: process.env.PUNCT ?? null, size: `${W}x${H}`, idleCores: cores(a, b), idleThreads: top(a, b), scrollCores: cores(c, d), scrollThreads: top(c, d), scrollEvents: await page.evaluate(() => window.__js.n), rssMB: Math.round(d.rss) };
if (scene.startsWith("gpu")) Object.assign(res, { measures: (await send(page, { type: "get" })).measures });
console.log(JSON.stringify(res));
await browser.close(); server.close();
