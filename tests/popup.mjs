// 設定の画面の確認（storage と background への送信は代用品）。スクリーンショットも作る。使い方: node tests/popup.mjs
import path from "path";
import { firefox, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info)}`); };
const stub = `
  (() => {
    window.close = () => { window.__closed = true; }; window.__saved = []; window.__cmds = []; let cov = "bottom", fs = false;
    window.browser = {
      storage: { local: { get: async () => ({}), set: async (o) => { __saved.push(o.lhmg); } } },
      runtime: { sendMessage: async (m) => {
        const c = m.cmd; __cmds.push(c);
        if (c.type === "set") cov = c.coverage; if (c.type === "fullscreen") fs = !fs;
        return { coverage: cov, fs, ratio: 50, measures: 1 };
      } } };
  })();`;
const browser = await firefox.launch();
const ctx = await browser.newContext({ viewport: { width: 310, height: 760 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.addInitScript(stub);
await page.goto("file://" + path.join(root, "src/popup.html"));
await page.waitForTimeout(300);
ok((await page.textContent("#status")).includes("下半分から交互"), "最初に、いまのタブの状態が出る", await page.textContent("#status"));
ok(await page.getAttribute("button[data-cov=bottom]", "aria-checked") === "true", "十字の「下半分」が選ばれている");
await page.click("button[data-cov=top]");
ok((await page.evaluate(() => __cmds.at(-1))).coverage === "top" && (await page.textContent("#status")).includes("上半分から交互"), "「上半分」を押すと送られて表示が変わる");
await page.click("button[data-cov=off]");
await page.keyboard.press("ArrowRight");
ok((await page.evaluate(() => __cmds.at(-1))).coverage === "full", "矢印キー（右）で「オン」になる");
await page.keyboard.press("ArrowUp");
ok((await page.evaluate(() => __cmds.at(-1))).coverage === "top", "矢印キー（上）で「上半分」になる");
ok(await page.isDisabled("#ca"), "白黒のあいだは色の欄が使えない");
await page.check("input[name=mode][value='1']");
ok(await page.isEnabled("#ca"), "二色にすると色の欄が使える");
await page.fill("#ratio", "75"); await page.dispatchEvent("#ratio", "change");
await page.fill("#wa", "12"); await page.dispatchEvent("#wa", "change");
await page.fill("#wb", "9999"); await page.dispatchEvent("#wb", "change");
await page.selectOption("#rotCw", "0");
await page.check("#rndWander");
let last = await page.evaluate(() => __saved.at(-1));
ok(last.mode === 1 && last.ratio === 75 && last.wa === 12 && last.wb === 200 && last.rotCw === false && last.rndWander === true, "変えた値が正しい範囲で保存される", last);
await page.fill("#ratio", "5"); await page.dispatchEvent("#ratio", "change");
ok((await page.inputValue("#ratio")) === "50", "マスクの割合は 50 から 90 に丸める");
await page.uncheck("#rot");
ok(await page.isDisabled("#rotSpeed"), "回転をオフにすると速さの欄が使えない");
await page.check("#rot"); await page.uncheck("#rndWander");
await page.click("#full");
ok((await page.evaluate(() => __cmds.at(-1))).type === "fullscreen" && await page.evaluate(() => __closed), "「全画面で縞を出す」で全画面の命令が送られ、ポップアップが閉じる");
await page.screenshot({ path: path.join(root, "screenshots/popup.png"), fullPage: true });
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
