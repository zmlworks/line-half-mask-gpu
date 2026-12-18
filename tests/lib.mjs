// テスト共通: Playwright の Firefox、拡張の API の代わり（storage と runtime.onMessage）、ページの読み込み。
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const E = require(path.join(root, "src/engine.js"));
let pw;
for (const c of [process.env.PLAYWRIGHT_MODULE, "playwright", "/workspace/ff-tools/node_modules/playwright/index.js"].filter(Boolean)) {
  try { pw = require(c); break; } catch (_) {}
}
export const firefox = pw.firefox;
const read = (f) => fs.readFileSync(path.join(root, "src", f), "utf8");
export const scripts = ["engine.js", "lines.js", "content.js"].map(read);

export const stub = `
  (() => {
    const L = [], M = []; let data = {};
    window.__send = (m) => M.map((f) => f(m));
    window.browser = {
      runtime: { onMessage: { addListener: (f) => M.push(f) }, sendMessage: async (m) => { window.__sent = (window.__sent || []).concat([m]); return m.type === "cmd" ? Promise.all(__send(m.cmd)) : null; } },
      storage: {
        local: { get: async (k) => ({ [k]: data[k] }), set: async (o) => { for (const k in o) { const old = data[k]; data[k] = o[k]; L.forEach((f) => f({ [k]: { oldValue: old, newValue: o[k] } }, "local")); } } },
        onChanged: { addListener: (f) => L.push(f) } } };
  })();`;

export const sample = (name) => path.join(root, "tests", name);
// ページを開いて、拡張の content script を入れる（background の代わりに stub で）。
export async function openPage(browser, { file = "sample.html", html, w = 1280, h = 720, dpr = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  if (html) await page.setContent(html);
  else await page.goto("file://" + sample(file));
  await page.addScriptTag({ content: "Math.random = () => 0.5;" });
  await page.addScriptTag({ content: stub + scripts.join("\n") });
  return { ctx, page };
}
export const send = (page, m) => page.evaluate((x) => Promise.all(__send(x)).then((r) => r[0]), m);
export const setCfg = (page, c) => page.evaluate((x) => browser.storage.local.set({ lhmg: x }), { pa: false, pb: false, orbPause: 0, solid: false, orbScale: 1, ...c });   // 1.0.102 から句点の A・B は既定でオン、次の行までの間は既定 100 ms。試験は、指定がなければどちらも前の既定（オフ、0 ms）にする。1.0.106 から単色モードは既定でオン、玉の大きさは既定 1.7 倍。試験は、指定がなければ前の既定（縞、1 倍）にする
export async function freeze(page, t) {
  await page.evaluate((ms) => { const a = __lhmg.animations[0]; a.pause(); a.currentTime = ms; }, t * 1000);
  await page.waitForTimeout(300);
}
