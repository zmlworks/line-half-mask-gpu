// ヘルプのページ（help.html。ショートカットと、Gesturefy 用のコピー）の確認。画面写真も撮る。使い方: node tests/help.mjs
import path from "path";
import { firefox, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info)}`); };
const browser = await firefox.launch();
const ctx = await browser.newContext({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.addInitScript(`window.__clip = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { __clip.push(t); } }, configurable: true });`);
await page.goto("file://" + path.join(root, "src/help.html"));
const text = await page.innerText("body");
ok(await page.title() === "行の半分マスク GPU: ヘルプ" && /Alt\+Shift\+W[\s\S]*Alt\+Shift\+Q[\s\S]*Alt\+Shift\+Z/.test(text) && text.includes("拡張機能のショートカットを管理"), "ヘルプにショートカットの説明がある");
const btns = page.locator("button[data-copy]");
ok(await btns.count() === 6, "コピーボタンは 6 つ（アドオン ID と 5 つのメッセージ）");
for (let i = 0; i < 6; i++) await btns.nth(i).click();
const clip = await page.evaluate(() => __clip);
const want = ["line.half.mask.gpu@kofu.com", '{"cmd":"half"}', '{"cmd":"swap"}', '{"cmd":"full"}', '{"cmd":"lock"}', '{"cmd":"orbclick"}'];
ok(JSON.stringify(clip) === JSON.stringify(want), "各ボタンで正しい文字列がクリップボードに入る", clip);
ok(clip.slice(1).every((t) => JSON.parse(t).cmd), "5 つのメッセージは JSON として読める");
ok((await btns.first().textContent()) === "コピーしました", "押すと「コピーしました」と出る");
await page.waitForTimeout(1400);
ok((await btns.first().textContent()) === "コピー", "しばらくすると元に戻る");
await page.screenshot({ path: path.join(root, "screenshots/help.png") });
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
