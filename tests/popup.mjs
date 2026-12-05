// 設定の画面の確認（storage と background への送信は代用品）。スクリーンショットも作る。使い方: node tests/popup.mjs
import path from "path";
import { firefox, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info)}`); };
const stub = `
  (() => {
    window.close = () => { window.__closed = true; }; window.__saved = []; window.__cmds = []; window.__clip = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { __clip.push(t); } }, configurable: true }); let cov = "bottom", fs = false;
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
await page.check("#mode");
ok(await page.isEnabled("#ca"), "二色にすると色の欄が使える");
await page.fill("#ratio", "75"); await page.dispatchEvent("#ratio", "change");
await page.fill("#wa", "12"); await page.dispatchEvent("#wa", "change");
await page.fill("#wb", "9999"); await page.dispatchEvent("#wb", "change");
await page.check("#rndWander");
let last = await page.evaluate(() => __saved.at(-1));
ok(last.mode === 1 && last.ratio === 75 && last.wa === 12 && last.wb === 200 && last.rndWander === true, "変えた値が正しい範囲で保存される", last);
await page.fill("#ratio", "5"); await page.dispatchEvent("#ratio", "change");
ok((await page.inputValue("#ratio")) === "50", "マスクの割合は 50 から 90 に丸める");
await page.uncheck("#rot");
ok(await page.isDisabled("#rotSpeed"), "回転をオフにすると速さの欄が使えない");
await page.check("#rot"); await page.uncheck("#rndWander");
await page.click("#full");
ok((await page.evaluate(() => __cmds.at(-1))).type === "fullscreen" && await page.evaluate(() => __closed), "「全画面モード」で全画面の命令が送られ、ポップアップが閉じる");

// 中央の反転ボタン: オン↔オフ、上半分↔下半分
const inv = async (from) => {
  await page.click(`button[data-cov=${from}]`);
  await page.click("#inv");
  return (await page.evaluate(() => __cmds.at(-1))).coverage;
};
ok(await inv("full") === "off" && await inv("off") === "full", "反転: オン↔オフ");
ok(await inv("top") === "bottom" && await inv("bottom") === "top", "反転: 上半分↔下半分");
await page.click("#inv"); await page.click("#inv");
ok((await page.evaluate(() => __cmds.at(-1))).coverage === "top" && (await page.textContent("#status")).includes("上半分から交互"), "押すたびに切り替わり、2 回で元に戻る");
const box = async (sel) => page.locator(sel).boundingBox();
const [bi, bl, br, bu, bd] = [await box("#inv"), await box("button[data-cov=off]"), await box("button[data-cov=full]"), await box("button[data-cov=top]"), await box("button[data-cov=bottom]")];
ok(bi.x > bl.x && bi.x < br.x && Math.abs(bi.y - bl.y) < 2 && bi.y > bu.y && bi.y < bd.y, "反転ボタンは十字の真ん中にある");

// 文言と配置
const text = await page.innerText("body");
ok(!text.includes("矢印キーでも選べます") && !text.includes("1 行ごとに交互"), "十字の下の説明は無い");
ok(await page.textContent("#full") === "全画面モード" && (await page.locator("#full + .note").textContent()).trim() === "どこかをクリックで終了", "「全画面モード」と、その下は「どこかをクリックで終了」だけ");
ok(!text.includes("全画面で縞を出す"), "古い名前は残っていない");
const wa = await box("#wa"), wb = await box("#wb");
ok(Math.abs(wa.y - wb.y) < 2 && wb.x > wa.x + wa.width && /^白 px 黒 px$/.test((await page.locator("h2:has-text('縞の設定') + .row").innerText()).replace(/\s+/g, " ")), "幅は「白 [ ]px 黒 [ ]px」の 1 行", [wa.y, wb.y]);
const bonus = await page.locator("h2:has-text('おまけ機能')").boundingBox(), mode = await box("#mode");
ok(mode.y > bonus.y && mode.y < (await box("h3:has-text('Gesturefy')")).y && (await page.getAttribute("#mode", "type")) === "checkbox", "二色モードは「おまけ機能」のチェックボックス");
ok(!(await page.locator("#mode").locator("xpath=ancestor::div[1]").innerText()).match(/(白黒|二色)モード.*(白|黒)/s) && !text.includes("白と黒で") , "二色モードの説明は無い");
for (const id of ["#angle", "#dir", "#rotCw"]) ok(await page.locator(id).count() === 0, `${id}（角度・向きの設定）は無い`);

// Gesturefy 用のコマンドのコピー
const copies = ["line.half.mask.gpu@kofu.com", '{"cmd":"half"}', '{"cmd":"swap"}', '{"cmd":"full"}'];
const btns = page.locator("button[data-copy]");
ok(await btns.count() === 4, "コピーボタンは 4 つ（アドオン ID と 3 つのメッセージ）");
for (let i = 0; i < 4; i++) await btns.nth(i).click();
const clip = await page.evaluate(() => __clip);
ok(JSON.stringify(clip) === JSON.stringify(copies), "各ボタンで正しい文字列がクリップボードに入る", clip);
ok(clip.slice(1).every((t) => JSON.parse(t).cmd), "3 つのメッセージは JSON として読める");
await page.fill("#wb", "5"); await page.dispatchEvent("#wb", "change"); await page.fill("#wa", "5"); await page.dispatchEvent("#wa", "change");
await page.waitForTimeout(1400);      // 「コピーしました」が元に戻るのを待つ
await page.screenshot({ path: path.join(root, "screenshots/popup.png"), fullPage: true });
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
