// クリック入れ替えモード（ロック）と、単色モードの確認（Playwright の Firefox）。使い方: node tests/lock.mjs
import path from "path";
import fs from "fs";
import { execFileSync } from "child_process";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const SOLID = { mode: 1, ca: "#ff0000", cb: "#ff0000", wa: 5, wb: 5, speed: 0, rot: false, aa: false, ratio: 50 };
const tmp = path.join(root, "tests", "out");
fs.mkdirSync(tmp, { recursive: true });
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0 0 16px;width:640px}</style>
<a id=link href="#x" style="position:absolute;left:760px;top:100px" onclick="window.__clicks=(window.__clicks||0)+1">リンク</a>
<input id=box style="position:absolute;left:760px;top:200px">
${Array.from({ length: 60 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}
<script>document.addEventListener("click", () => { window.__docClicks = (window.__docClicks || 0) + 1; });</script>`;
const st = (page) => send(page, { type: "get" });

const browser = await firefox.launch();
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 700 });
  await setCfg(page, SOLID);
  ok(!(await st(page)).lock, "最初はロックしていない");
  let s = await send(page, { type: "lock" });
  ok(s.lock === true && s.coverage === "bottom" && !s.fs, "オフからロックを始めると上下モード（下半分）になる", s);
  const top = await page.evaluate(() => { const e = document.elementFromPoint(770, 108); return e.parentNode === document.documentElement && e.style.position; });
  ok(top === "fixed", "画面のどこでも、ふさぐ板がポインターを受ける（下のリンクには届かない）", top);
  await page.mouse.click(770, 108);
  ok(!(await page.evaluate(() => window.__clicks || 0)) && !(await page.evaluate(() => window.__docClicks || 0)), "下のリンクは押されず、ページの click にも届かない");
  await page.waitForTimeout(100);
  s = await st(page);
  ok(s.coverage === "top" && s.lock, "クリックで上下が入れ替わる（下半分 → 上半分）", s);
  const sent = await page.evaluate(() => __sent);
  ok(sent.length === 1 && sent[0].type === "cmd" && sent[0].cmd.type === "swap", "入れ替えは background 経由（全フレームへ）の swap で送る", sent);
  await page.mouse.click(300, 300);
  await page.waitForTimeout(100);
  ok((await st(page)).coverage === "bottom", "もう一度クリックで下半分に戻る");
  await page.mouse.click(770, 208);
  ok(!(await page.evaluate(() => document.activeElement.id === "box")), "入力欄にもフォーカスが入らない");
  await page.mouse.click(300, 300, { button: "right" });
  await page.mouse.dblclick(300, 300);
  await page.waitForTimeout(100);
  ok(!(await page.evaluate(() => window.__clicks || 0)), "右クリックやダブルクリックもページに届かない");
  await page.mouse.move(500, 300);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(500);
  ok((await page.evaluate(() => scrollY)) > 300, "ホイールのスクロールは通る", await page.evaluate(() => scrollY));
  // 窓はスクロールについてくる（ロック中も通常の上下モード）
  await send(page, { type: "get" });
  ok(await page.evaluate(() => __lhmg.rects.length) > 3, "ロック中も上下モードの窓が出ている");
  const before = (await st(page)).coverage;
  s = await send(page, { type: "swap" });
  ok(s.lock && s.coverage === (before === "top" ? "bottom" : "top"), "ショートカットや Gesturefy の swap でも入れ替わり、ロックは続く", s);
  await page.keyboard.press("Escape");
  s = await st(page);
  ok(!s.lock && s.coverage === "off" && !(await page.evaluate(() => !!__lhmg.host)), "Esc でロックが終わり、マスクもオフになる", s);
  const sent2 = await page.evaluate(() => __sent.at(-1));
  ok(sent2.cmd.type === "lock" && sent2.cmd.on === false, "Esc は background 経由（全フレームへ）で送る", sent2);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.mouse.click(770, 108);
  ok((await page.evaluate(() => window.__clicks || 0)) === 1, "終わったあとはリンクを押せる");
  ok(await page.evaluate(() => ![...document.documentElement.children].some((e) => e.style.position === "fixed" && e.style.cursor === "pointer")), "ふさぐ板は消える");

  // 開始/終了のトグルと、他のモードとの関係
  await send(page, { type: "set", coverage: "top" });
  s = await send(page, { type: "lock" });
  ok(s.lock && s.coverage === "top", "上下モード（上半分）のままロックを始める", s);
  s = await send(page, { type: "lock" });
  ok(!s.lock && s.coverage === "off" && !(await page.evaluate(() => !!__lhmg.host)), "lock をもう一度送ると終了し、マスクもオフになる", s);
  await send(page, { type: "lock" });
  s = await send(page, { type: "full" });
  ok(!s.lock && s.coverage === "full", "全行に切り替えるとロックは終わる", s);
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "lock" });
  s = await send(page, { type: "half" });
  ok(!s.lock && s.coverage === "off", "半面モードを終えるとロックも終わる", s);
  await send(page, { type: "set", coverage: "full" });
  s = await send(page, { type: "lock" });
  ok(s.lock && s.coverage === "bottom", "全行からロックを始めると上下モード（直前の半面）になる", s);
  await send(page, { type: "fullscreen", on: true });
  s = await st(page);
  ok(s.fs && !s.lock, "全画面モードを始めるとロックは終わる", s);
  await send(page, { type: "fullscreen", on: false });
  await send(page, { type: "lock", on: true });
  await send(page, { type: "fullscreen", on: true });
  s = await send(page, { type: "lock", on: true });
  ok(s.lock && !s.fs, "ロックを始めると全画面は終わる", s);
  await send(page, { type: "lock", on: false });
  await send(page, { type: "set", coverage: "off" });
  ok(!(await page.evaluate(() => !!__lhmg.host)), "全部終えると重ねが消える");
  await ctx.close();
}

// ---- 単色モード: 上下モードだけ単色。全行と全画面は縞 ----
{
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 800, h: 600 });
  const cfg = { ...SOLID, ca: "#0000ff", cb: "#00ff00", solid: true, sc: "#ff0000" };
  await setCfg(page, cfg);
  const red = async (name) => {
    await page.waitForTimeout(400);
    const png = path.join(tmp, name + ".png"), js = path.join(tmp, name + ".json");
    await page.screenshot({ path: png });
    fs.writeFileSync(js, JSON.stringify({ rects: [] }));
    return JSON.parse(execFileSync("python3", [path.join(root, "tests/check.py"), png, js])).red;
  };
  await send(page, { type: "set", coverage: "bottom" });
  const half = await red("solid-half");
  ok(half > 20000, "上下モードは単色（赤）で窓が埋まる", half);
  await send(page, { type: "set", coverage: "full" });
  ok((await red("solid-full")) === 0, "全行は単色にならず縞（青と緑）");
  await send(page, { type: "set", coverage: "top" });
  ok((await red("solid-top")) > 20000, "上下モードに戻ると単色");
  await send(page, { type: "fullscreen", on: true });
  ok((await red("solid-fs")) === 0, "全画面は単色にならず縞");
  await send(page, { type: "fullscreen", on: false });
  ok((await red("solid-back")) > 20000, "全画面を終えると単色に戻る");
  await setCfg(page, { ...cfg, solid: false });
  ok((await red("solid-off")) === 0, "単色モードをオフにすると縞");
  await ctx.close();
}
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
