// 設定の画面の確認（storage と background への送信は代用品）。スクリーンショットも作る。使い方: node tests/popup.mjs
import path from "path";
import { firefox, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info)}`); };
const stub = `
  (() => {
    window.close = () => { window.__closed = true; }; window.__saved = []; window.__cmds = []; window.__opened = 0; let lock = false, pick = false, orb = false; let cov = "bottom", fs = false;
    window.browser = {
      storage: { local: { get: async () => ({}), set: async (o) => { __saved.push(o.lhmg); } } },
      runtime: { sendMessage: async (m) => {
        const c = m.cmd; __cmds.push(c);
        if (c.type === "set") { cov = c.coverage; if (cov !== "top" && cov !== "bottom") lock = false; }
        if (c.type === "fullscreen") fs = !fs;
        if (c.type === "lock") { lock = !lock; pick = false; }
        if (c.type === "pick") { pick = !pick; lock = false; }
        if (c.type === "orb") orb = c.on;
        return { coverage: cov, fs, lock, pick, orb, ratio: 50, measures: 1 };
      }, openOptionsPage: async () => { __opened++; } } };
  })();`;
const browser = await firefox.launch();
const ctx = await browser.newContext({ viewport: { width: 350, height: 760 }, deviceScaleFactor: 2 });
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
ok(await page.isDisabled("#caR") && await page.isDisabled("#cbB"), "白黒のあいだは縞の色（RGB）の欄が使えない");
ok(await page.locator('input[type="color"]').count() === 0, "色を選ぶ部品（input type=color）は使わない（RGB の数字で入れる）");
await page.check("#mode");
ok(await page.isEnabled("#caR") && await page.isEnabled("#cbB"), "二色にすると縞の色（RGB）の欄が使える");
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
const mode = await box("#mode");
ok((await page.getAttribute("#mode", "type")) === "checkbox" && mode.y < (await box("#help")).y && !text.includes("おまけ"), "二色モードはチェックボックスで、「おまけ機能」の文言は無い");
ok(!(await page.locator("#mode").locator("xpath=ancestor::div[1]").innerText()).match(/(白黒|二色)モード.*(白|黒)/s) && !text.includes("白と黒で") , "二色モードの説明は無い");
for (const id of ["#angle", "#dir", "#rotCw"]) ok(await page.locator(id).count() === 0, `${id}（角度・向きの設定）は無い`);

// 反転ボタンは「↔↕」（1.0.101）。ツールチップは「反転」
ok((await page.innerText("#inv")).trim() === "↔↕" && await page.locator("#inv svg").count() === 0 && await page.getAttribute("#inv", "title") === "反転", "反転ボタンの文字は「↔↕」で、ツールチップは「反転」", (await page.innerText("#inv")).trim());
ok(await page.locator("#alpha").count() === 0 && !text.includes("濃さ"), "濃さの設定は無い");

// クリック入れ替えモード
ok(await page.textContent("#lock") === "クリック入れ替えモード", "ロックのボタンがある");
await page.click("#lock");
ok((await page.evaluate(() => __cmds.at(-1))).type === "lock" && await page.evaluate(() => __closed), "押すとロックの命令が送られ、ポップアップが閉じる");
ok((await page.textContent("#status")).includes("クリックで入れ替え") && await page.textContent("#lock") === "クリック入れ替えを終える", "ロック中は状態と、ボタンの文字が変わる");
await page.evaluate(() => { __closed = false; });
await page.click("#lock");
ok(await page.textContent("#lock") === "クリック入れ替えモード" && !(await page.evaluate(() => __closed)), "もう一度押すと終了（閉じない）");

// クリックで色反転の玉モード
ok(await page.textContent("#pick") === "クリックで色反転の玉モード", "クリックで色反転の玉モードのボタンがある");
await page.click("#pick");
ok((await page.evaluate(() => __cmds.at(-1))).type === "pick" && await page.evaluate(() => __closed), "押すと命令が送られ、ポップアップが閉じる");
ok((await page.textContent("#status")).includes("クリックで色反転の玉") && await page.textContent("#pick") === "クリックで色反転の玉を終える", "モード中は状態と、ボタンの文字が変わる");
await page.evaluate(() => { __closed = false; });
await page.click("#pick");
ok(await page.textContent("#pick") === "クリックで色反転の玉モード" && !(await page.evaluate(() => __closed)), "もう一度押すと終了（閉じない）");

// 単色モード
ok(await page.isChecked("#solid") && await page.isEnabled("#scR") && (await page.inputValue("#scR")) === "0" && (await page.inputValue("#scG")) === "96" && (await page.inputValue("#scB")) === "128", "単色モードは最初はオン（1.0.106 から）で、色は濃い水色（R 0 G 96 B 128）");
await page.check("#solid");
ok(await page.isEnabled("#scR"), "単色モードをオンにすると色の欄が使える");
await page.fill("#scR", "17"); await page.dispatchEvent("#scR", "change"); await page.fill("#scG", "34"); await page.dispatchEvent("#scG", "change"); await page.fill("#scB", "51"); await page.dispatchEvent("#scB", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.solid === true && last.sc === "#112233" && !("alpha" in last), "単色モードと色が保存される（濃さは保存しない）", last);
await page.uncheck("#solid");

// 句点を目立たせる: A・B・C は別々のチェックボックスで、最初は全てオフ（1.0.113 から。1.0.102〜1.0.112 は A・B がオン）
ok(!(await page.isChecked("#pa")) && !(await page.isChecked("#pb")) && !(await page.isChecked("#pc")) && await page.locator("#punct, #pmode").count() === 0 && !(await page.locator("h2").allTextContents()).some((t) => t.includes("句点") && t.includes("試験")), "句点を目立たせる: A・B・C の 3 つのチェックボックスで、最初は全てオフ、見出しに「試験」は無い");
await page.check("#pa"); await page.check("#pc");
last = await page.evaluate(() => __saved.at(-1));
ok(last.pa === true && last.pb === false && last.pc === true, "A と C を組み合わせて保存できる", last);
await page.check("#pb");
last = await page.evaluate(() => __saved.at(-1));
ok(last.pa && last.pb && last.pc, "3 つとも オンにできる", last);
await page.uncheck("#pa"); await page.uncheck("#pb"); await page.uncheck("#pc");
const ph = await page.locator("h2").allTextContents();
ok(ph.indexOf("句点（。 .）を目立たせる") < ph.indexOf("縞の設定"), "句点の欄は縞の設定より上にある", ph);
ok(!(await page.isChecked("#eng")) && await page.isDisabled("#engRatio") && (await page.inputValue("#engRatio")) === "70", "英文の境目: 最初はオフ、70%");
await page.check("#eng");
await page.fill("#engRatio", "95"); await page.dispatchEvent("#engRatio", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(await page.isEnabled("#engRatio") && last.eng === true && last.engRatio === 85, "英文の境目をオンにして、割合は 85 までに丸める", last);
await page.fill("#engRatio", "70"); await page.dispatchEvent("#engRatio", "change"); await page.uncheck("#eng");

// 色反転の玉
ok((await page.$("#orb")) === null && (await page.inputValue("#orbSpeed")) === "150", "「色反転の玉」の左のチェックボックスはなく、速さの既定は 150 px/秒");
ok((await page.inputValue("#orbDir")) === "rtl" && (await page.inputValue("#orbPause")) === "100", "向きの既定は右から左、次の行までの間の既定は 100 ms");
await page.selectOption("#orbDir", "ltr"); await page.dispatchEvent("#orbDir", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbDir === "ltr", "向き（左から右）が保存される", last.orbDir);
await page.selectOption("#orbDir", "rtl"); await page.dispatchEvent("#orbDir", "change");
await page.fill("#orbPause", "9999"); await page.dispatchEvent("#orbPause", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbPause === 5000 && (await page.inputValue("#orbPause")) === "5000", "次の行までの間が保存され、0〜5000 ms に丸める", last.orbPause);
await page.fill("#orbPause", "0"); await page.dispatchEvent("#orbPause", "change");
await page.fill("#orbSpeed", "500"); await page.dispatchEvent("#orbSpeed", "change");

// 玉の大きさ
ok((await page.inputValue("#orbScale")) === "1.7", "玉の大きさの既定は 1.7 倍（1.0.106 から）");
await page.fill("#orbScale", "1.75"); await page.dispatchEvent("#orbScale", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbScale === 1.8 && (await page.inputValue("#orbScale")) === "1.8", "玉の大きさが保存される（0.1 刻み）", last.orbScale);
await page.fill("#orbScale", "9"); await page.dispatchEvent("#orbScale", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbScale === 3, "玉の大きさは 0.5〜3 倍に丸める", last.orbScale);
await page.fill("#orbScale", "1"); await page.dispatchEvent("#orbScale", "change");

// 玉の種類（色反転 / 色指定）と、種類ごとに出る欄
const vis = async () => (await Promise.all(["rowOverlap", "rowFill", "rowSpark"].map((k) => page.isVisible("#" + k)))).join();
ok((await page.inputValue("#orbKind")) === "fill" && (await vis()) === "false,true,true", "玉の種類の既定は色指定（1.0.102）。玉の色と重なった文字色の欄が出て、重なりの欄は隠れる", await vis());
await page.selectOption("#orbKind", "invert"); await page.dispatchEvent("#orbKind", "change");
ok((await vis()) === "true,false,false", "色反転にすると、重なりの欄だけが出て、玉の色・重なった文字色の欄は隠れる", await vis());
ok(await page.isVisible("#rowInk") && !(await page.isChecked("#orbInk")), "色反転では「文字色を指定（色反転）」が出て、最初はオフ");
await page.check("#orbInk");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbInk === true && await page.isVisible("#rowSpark") && await page.isEnabled("#orbColorR"), "「文字色を指定」をオンにすると保存され、文字色（RGB）の欄が出て使える", { ink: last.orbInk, vis: await vis() });
await page.fill("#orbColorG", "255"); await page.dispatchEvent("#orbColorG", "change"); await page.fill("#orbColorR", "0"); await page.dispatchEvent("#orbColorR", "change"); await page.fill("#orbColorB", "0"); await page.dispatchEvent("#orbColorB", "change");
ok((await page.evaluate(() => __saved.at(-1))).orbColor === "#00ff00", "色反転の文字色が #rrggbb で保存される");
await page.fill("#orbColorR", "255"); await page.dispatchEvent("#orbColorR", "change"); await page.fill("#orbColorG", "80"); await page.dispatchEvent("#orbColorG", "change");
await page.uncheck("#orbInk");
ok(!(await page.isVisible("#rowSpark")) && (await page.evaluate(() => __saved.at(-1))).orbInk === false, "「文字色を指定」をオフに戻すと、文字色の欄は隠れる");
ok((await page.inputValue("#orbOverlap")) === "half" && (await page.isChecked("#orbDot")), "重なりの既定は上下の半円。中心の点は既定でオン（1.0.113 から）");
await page.selectOption("#orbOverlap", "split"); await page.dispatchEvent("#orbOverlap", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbOverlap === "split", "重なりの扱い（2 回に分ける）が保存される", last.orbOverlap);
await page.selectOption("#orbOverlap", "half"); await page.dispatchEvent("#orbOverlap", "change");
await page.uncheck("#orbDot");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbDot === false, "中心の点を外すと保存される");
await page.check("#orbDot");
await page.selectOption("#orbKind", "fill"); await page.dispatchEvent("#orbKind", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbKind === "fill" && (await vis()) === "false,true,true", "色指定にすると、重なりの欄が隠れ、玉の色ときらめきの色の欄が出る", { kind: last.orbKind, vis: await vis() });
ok(!(await page.isVisible("#rowInk")) && await page.isEnabled("#orbColorG"), "色指定では「文字色を指定」は隠れ、きらめきの色の欄は使える");
const rgbf = async (k) => [(await page.inputValue("#" + k + "R")), (await page.inputValue("#" + k + "G")), (await page.inputValue("#" + k + "B"))].join(",");
ok((await rgbf("orbFill")) === "0,0,255" && (await page.inputValue("#orbAlpha")) === "80", "色指定の玉の色の既定は青（R 0 G 0 B 255）、不透明度 80 %");
await page.fill("#orbFillG", "300"); await page.dispatchEvent("#orbFillG", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbFill === "#00ffff" && (await page.inputValue("#orbFillG")) === "255", "玉の色の RGB は 0〜255 に丸めて #rrggbb で保存される", last.orbFill);
await page.fill("#orbFillG", "0"); await page.dispatchEvent("#orbFillG", "change"); await page.fill("#orbFillR", "0"); await page.dispatchEvent("#orbFillG", "change");
await page.fill("#orbAlpha", "1"); await page.dispatchEvent("#orbAlpha", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbAlpha === 5 && last.orbFill === "#0000ff", "不透明度は 5〜100 %に丸める", [last.orbAlpha, last.orbFill]);
await page.fill("#orbAlpha", "80"); await page.dispatchEvent("#orbAlpha", "change");

// きらめきの色
const rgb = async (k) => [(await page.inputValue("#" + k + "R")), (await page.inputValue("#" + k + "G")), (await page.inputValue("#" + k + "B"))].join(",");
ok((await rgb("orbColor")) === "255,80,0" && (await page.textContent("#sparkLabel")) === "重なった文字色（RGB）", "重なった文字色（旧きらめきの色）の既定は R 255 G 80 B 0 = #ff5000 で、見出しも「重なった文字色」", await rgb("orbColor"));
await page.fill("#orbColorB", "64"); await page.dispatchEvent("#orbColorB", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbColor === "#ff5040", "重なった文字色の B を変えると、すぐに #rrggbb で保存される", last.orbColor);
await page.fill("#orbColorR", "999"); await page.dispatchEvent("#orbColorR", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbColor === "#ff5040" && (await page.inputValue("#orbColorR")) === "255", "RGB は 0〜255 に丸める", [last.orbColor, await page.inputValue("#orbColorR")]);
await page.fill("#orbColorG", "4"); await page.dispatchEvent("#orbColorG", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbColor === "#ff0440", "1 桁の値も 2 桁の 16 進になる（G 4 → 04）", last.orbColor);
await page.fill("#orbColorR", "255"); await page.dispatchEvent("#orbColorR", "change");
await page.fill("#orbColorG", "80"); await page.dispatchEvent("#orbColorG", "change");
await page.fill("#orbColorB", "0"); await page.dispatchEvent("#orbColorB", "change");

// Gesturefy 用のコピーは別ページ
ok(await page.locator("button[data-copy]").count() === 0 && !text.includes("アドオン ID") && !text.includes("Alt+Shift"), "ポップアップにコピーボタンもショートカットの説明も無い（ヘルプへ移した）");
ok((await page.textContent("#help")).startsWith("ヘルプ"), "ヘルプへのリンクがある");
await page.evaluate(() => { __closed = false; });
await page.click("#help");
ok(await page.evaluate(() => __opened) === 1 && await page.evaluate(() => __closed), "リンクでヘルプのページを開いてポップアップを閉じる");
await page.fill("#wb", "5"); await page.dispatchEvent("#wb", "change"); await page.fill("#wa", "5"); await page.dispatchEvent("#wa", "change");
await page.waitForTimeout(1400);      // 「コピーしました」が元に戻るのを待つ
// 並び: 操作 → 玉の動く速度（レバー）→ ページ拡大に合わせる → 次の行までの間 → 単色モードと色 → マスクの割合 → 玉の設定 → 句点 → 縞の設定
const order = await page.evaluate(() => ["#pick", "#orbSpeedRange", "#orbZoom", "#orbPause", "#solid", "#scR", "#ratio", "#orbKind", "#pa", "#wa"].map((q) => {
  const e = document.querySelector(q); let y = 0; for (let n = e; n; n = n.offsetParent) y += n.offsetTop; return y;
}));
ok(order.every((y, i) => i === 0 || y > order[i - 1]), "並びは、操作、玉の動く速度、ページ拡大に合わせる、次の行までの間、単色、マスクの割合、玉の設定、句点、縞の設定の順", order);
const rg = await page.evaluate(() => { const e = document.querySelector("#orbSpeedRange"); return { type: e.type, min: e.min, max: e.max, step: e.step, w: e.getBoundingClientRect().width, v: e.value }; });
ok(rg.type === "range" && rg.min === "20" && rg.max === "5000" && rg.step === "1" && rg.v === "500" && rg.w > 60, "玉の動く速度はレバー（20〜5000、きざみ 1）", rg);
await page.evaluate(() => { const e = document.querySelector("#orbSpeedRange"); e.value = "1230"; e.dispatchEvent(new Event("input")); });
ok((await page.inputValue("#orbSpeed")) === "1230", "レバーを動かすと数字も変わる");
await page.dispatchEvent("#orbSpeedRange", "change");
last = await page.evaluate(() => __saved.at(-1));
ok(last.orbSpeed === 1230, "レバーを離すと速さが保存される", last.orbSpeed);
await page.fill("#orbSpeed", "777"); await page.dispatchEvent("#orbSpeed", "change");
ok((await page.inputValue("#orbSpeedRange")) === "777" && (await page.evaluate(() => __saved.at(-1))).orbSpeed === 777, "数字で入れるとレバーも合う");
await page.fill("#orbSpeed", "500"); await page.dispatchEvent("#orbSpeed", "change");
ok(await page.isChecked("#orbZoom"), "「玉の速度をページ拡大に合わせる」は最初はオン");
await page.uncheck("#orbZoom");
ok((await page.evaluate(() => __saved.at(-1))).orbZoom === false, "ページ拡大に合わせるをオフにすると保存される");
await page.check("#orbZoom");
ok(!(await page.isChecked("#orbHalf")) && await page.isVisible("#orbHalf") && (await page.locator("#orbHalf").locator("xpath=..").innerText()).trim() === "半行ずつモード", "「半行ずつモード」があり、最初はオフ");
await page.check("#orbHalf");
ok((await page.evaluate(() => __saved.at(-1))).orbHalf === true, "半行ずつモードが保存される");
await page.uncheck("#orbHalf");
ok((await page.isChecked("#orbAll")) && await page.isVisible("#orbAll") && (await page.locator("#orbAll").locator("xpath=..").innerText()).trim() === "全行を隠して、玉のところだけ見せる", "「全行を隠して、玉のところだけ見せる」があり、最初はオン（1.0.113 から）");
await page.uncheck("#orbAll");
ok((await page.evaluate(() => __saved.at(-1))).orbAll === false, "全行を隠すモードを外すと保存される");
await page.check("#orbAll");
ok((await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), "横にはみ出さない", await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));

await page.screenshot({ path: path.join(root, "screenshots/popup-fill.png"), fullPage: true });      // 色指定
await page.selectOption("#orbKind", "invert"); await page.dispatchEvent("#orbKind", "change");
await page.check("#orbDot");
await page.screenshot({ path: path.join(root, "screenshots/popup.png"), fullPage: true });           // 色反転（重なりの欄が出る）
await page.uncheck("#orbDot");
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
