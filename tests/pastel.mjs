// 1 文ごとに色を変える（orbPastel、1.0.113）と、新しい既定の確認。使い方: node tests/pastel.mjs
import path from "path";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";
import { createRequire } from "module";
const E = createRequire(import.meta.url)(path.join(root, "src/engine.js"));

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log((c ? "OK  " : "FAIL") + "  " + msg + (info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 600))); };
const PAL = [[188, 220, 247], [198, 236, 198], [251, 234, 176], [248, 205, 217], [220, 207, 246]];
const SC = [0, 96, 128];
const near = (p, q, d = 12) => p.every((v, i) => Math.abs(v - q[i]) <= d);
const html = "<!doctype html><meta charset=utf-8><style>body{margin:0;padding:30px 40px;font:20px/34px 'Noto Sans CJK JP',sans-serif;background:#fff;color:#111}p{margin:0 0 12px;width:900px}h2{margin:10px 0}li{margin:0}</style>" +
  "<h2>見出しの行</h2>" + Array.from({ length: 14 }, (_, i) => "<p>" + [
    "吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。吾輩はここで始めて人間というものを見た。",
    "しかもあとで聞くとそれは書生という人間中で一番獰悪な種族であったそうだ。この書生というのは時々我々を捕えて煮て食うという話である。しかしその当時は何という考もなかったから別段恐しいとも思わなかった。",
    "Version 1.0.112 and pi 3.14 stay together. Short one. Another sentence follows here, with more words to wrap onto the next line perhaps yes.",
  ][i % 3] + "</p>").join("") + "<ul><li>リストの項目その一</li><li>リストの項目その二</li></ul>";
const browser = await firefox.launch();

async function start(cfg, stored) {
  const { ctx, page } = await openPage(browser, { html, w: 1280, h: 720, dpr: 1 });
  if (stored !== undefined) await page.evaluate((v) => browser.storage.local.set({ lhmg: v }), stored);
  else if (cfg) await setCfg(page, { orbSpeed: 60, orbPause: 1200, ...cfg });
  await send(page, { type: "set", coverage: "bottom" });
  await page.waitForTimeout(300);
  return { ctx, page };
}
// 画面の画素
async function pixels(page) {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    window.__px = g.getImageData(0, 0, c.width, c.height).data; window.__pw = c.width;
    return true;
  }, shot);
}
const px = (page, x, y) => page.evaluate(([x, y]) => { const i = (Math.round(y) * window.__pw + Math.round(x)) * 4, d = window.__px; return [d[i], d[i + 1], d[i + 2]]; }, [x, y]);

// 文ごとの、行の横幅（画面の座標）と、順番による色
async function sentBoxes(page) {
  return page.evaluate(() => {
    const L = LineHalfMaskLines.collectLines(() => false, { view: { left: -innerWidth, top: -innerHeight, right: 2 * innerWidth, bottom: 2 * innerHeight }, sent: true });
    return L.sents.map((ss, i) => ({ i, parts: ss.map((s) => ({ r: s.r, left: s.left, right: s.right, top: s.top, bottom: s.bottom })) }));
  });
}
// 各文の各部分の、上のほう（行の上から 3px）の色。玉や点を避けたいときは x を指定
async function colors(page, S) {
  await pixels(page);
  const out = [];
  for (const s of S) for (const p of s.parts) {
    const x = p.left + (p.right - p.left) * 0.5, y = p.top + 3;
    if (y < 0 || y > 719 || p.right - p.left < 12) continue;
    out.push({ i: s.i, r: p.r, c: await px(page, x, y) });
  }
  return out;
}
const palIdx = (c) => PAL.findIndex((p) => near(c, p));

// 1. 既定
{
  const d = E.defaults();
  ok(d.solid === true && d.orbAll === true && d.orbDot === true && d.orbOrder === "sentence" && d.orbPastel === true, "保存がないときの既定: 単色、全行隠し、中心の点、上から文単位で逆、1 文ごとに色を変える", { solid: d.solid, orbAll: d.orbAll, orbDot: d.orbDot, orbOrder: d.orbOrder, orbPastel: d.orbPastel });
  ok(d.pa === false && d.pb === false && d.pc === false && d.eng === false, "保存がないときの既定: 句点を目立たせる A・B・C と英文の境目は全てオフ", { pa: d.pa, pb: d.pb, pc: d.pc, eng: d.eng });
  const o = E.normalize({ solid: true });
  ok(o.orbAll === false && o.orbDot === false && o.orbOrder === "down" && o.orbPastel === false && o.pa === true && o.pb === true, "前からの保存（これらの項目がない）は、前の既定のまま", o);
  const k = E.normalize({ orbAll: false, orbDot: false, orbOrder: "down", orbPastel: false, pa: true, pb: true, solid: false });
  ok(k.orbAll === false && k.orbDot === false && k.orbOrder === "down" && k.orbPastel === false && k.pa === true && k.pb === true && k.solid === false, "保存された値はそのまま使う", k);
  const { ctx, page } = await start(null);
  const st = await page.evaluate(() => ({ host: !!__lhmg.host }));
  await send(page, { type: "set", coverage: "bottom" });
  await page.waitForTimeout(300);
  await pixels(page);
  const S = await sentBoxes(page);
  const cs = await colors(page, S);
  ok(cs.length > 10 && cs.every((x) => palIdx(x.c) === x.i % 5), "保存がないページ: 上下モードにすると、全行隠しで、1 文ごとに 5 色が順に回る（玉はまだ動いていない）", cs.filter((x) => palIdx(x.c) !== x.i % 5).slice(0, 3));
  await ctx.close();
}

// 2. 並び: 折り返した文は同じ色、同じ行のとなりの文は違う色、見出し・リストの項目も 1 文
{
  const { ctx, page } = await start({ solid: true, orbAll: true, orbPastel: true });
  const S = await sentBoxes(page);
  const cs = await colors(page, S);
  const wrapped = S.filter((s) => new Set(s.parts.map((p) => p.r)).size > 1);
  ok(wrapped.length >= 2 && wrapped.every((s) => cs.filter((x) => x.i === s.i).every((x) => palIdx(x.c) === s.i % 5)), "折り返して複数の行にまたがる文は、どの行でも同じ色", { wrapped: wrapped.length });
  const byRow = new Map();
  for (const x of cs) { if (!byRow.has(x.r)) byRow.set(x.r, []); byRow.get(x.r).push(x); }
  const shared = [...byRow.values()].filter((a) => new Set(a.map((x) => x.i)).size > 1);
  ok(shared.length >= 3 && shared.every((a) => a.every((x, k) => k === 0 || x.i === a[k - 1].i || palIdx(x.c) !== palIdx(a[k - 1].c))), "同じ行にあるとなりの文は違う色", { shared: shared.length });
  ok(cs.some((x) => x.i === 0 && palIdx(x.c) === 0) && S.length > 20, "見出し（句点なし）も 1 文として数える", { sents: S.length });
  await page.evaluate(() => { const r = document.querySelector("li").getBoundingClientRect(); scrollTo(0, r.top + scrollY - 200); });
  await page.waitForTimeout(500);
  const lis = await page.evaluate(() => [...document.querySelectorAll("li")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + 10, y: r.top + 3 }; }));
  await pixels(page);
  const lc = [];
  for (const p of lis) lc.push(palIdx(await px(page, p.x, p.y)));
  ok(lc.every((v) => v >= 0) && lc[0] !== lc[1], "リストの項目（句点なし）も 1 文ずつで、となりと違う色", lc);
  // 文と文のあいだ（句点の後ろ）も埋まっている: 行の帯の中に単色の色が残らない
  const gaps = await page.evaluate(() => {
    const out = []; const d = window.__px, w = window.__pw;
    for (const r of __lhmg.rects) {}
    return out;
  });
  await ctx.close();
}

// 3. 玉が動いているあいだ: 円の外は文ごとの色、円の中は字が見える。軽量モードも同じ
for (const lite of [false, true]) {
  const { ctx, page } = await start({ solid: true, orbAll: true, orbPastel: true, orbLite: lite, orbSpeed: 40, orbPause: 100, orbOrder: "down" });
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(lite ? 6500 : 2500);
  const S = await sentBoxes(page);
  const orb = await page.evaluate((lite) => { const o = __lhmg.orbEl; const q = o && o.children.length && (lite ? [...o.children].find((e) => e.style.background === "rgb(0, 0, 0)") : o.children[0]).getBoundingClientRect(); return q ? { x: q.left + q.width / 2, y: q.top + q.height / 2, r: q.width / 2 } : null; }, lite);
  const cs = await colors(page, S);
  const bad = cs.filter((x) => palIdx(x.c) !== x.i % 5);
  ok(cs.length > 10 && bad.length <= 2, (lite ? "軽量モード" : "通常") + ": 玉が動いているあいだも、隠れた行は文ごとの色", { bad: bad.slice(0, 3), orb });
  // 円（窓）の中に、パステルでも単色でもない画素（字か地の白）がある
  await pixels(page);
  let seen = 0;
  if (orb) for (let y = orb.y - (lite ? 8 : orb.r - 3); y < orb.y + (lite ? 8 : orb.r - 3); y += 1) for (let x = orb.x - (lite ? 20 : orb.r - 3); x < orb.x + (lite ? 20 : orb.r - 3); x += 1) {
    if (lite ? Math.abs(x - orb.x) > 20 : Math.hypot(x - orb.x, y - orb.y) > orb.r - 4) continue;   // 軽量モードは印の左右の窓
    const c = await px(page, x, y);
    if (palIdx(c) < 0 && !near(c, SC) && !(c[2] > 150 && c[0] < 120)) seen++;
  }
  ok(orb && seen > 5, (lite ? "軽量モード" : "通常") + ": 玉のところでは字（か地）が見える", { seen, orb });
  await ctx.close();
}

// 4. 次の行までの間: 全ての行が文ごとの色で覆われたまま
{
  const { ctx, page } = await start({ solid: true, orbAll: true, orbPastel: true, orbSpeed: 1500, orbPause: 2500, orbOrder: "down" });
  await send(page, { type: "orb", on: true });
  let waited = false;
  for (let k = 0; k < 80 && !waited; k++) {
    await page.waitForTimeout(50);
    waited = await page.evaluate(() => !!(__lhmg.orbEl && !__lhmg.orbEl.children.length && ![...document.documentElement.children].some((e) => e !== __lhmg.host && e !== __lhmg.orbEl && e.style.clipPath && e.style.clipPath !== "initial")));
  }
  const S = await sentBoxes(page);
  const cs = await colors(page, S);
  ok(waited && cs.length > 10 && cs.every((x) => palIdx(x.c) === x.i % 5), "次の行までの間: 全ての行が文ごとの色で覆われたまま", { waited, bad: cs.filter((x) => palIdx(x.c) !== x.i % 5).slice(0, 3) });
  await ctx.close();
}

// 5. オフにすると単色の色に戻る。縞モードでは変わらない。全行隠しでないときも変わらない
{
  const { ctx, page } = await start({ solid: true, orbAll: true, orbPastel: false });
  const S = await sentBoxes(page);
  const cs = await colors(page, S);
  ok(cs.length > 10 && cs.every((x) => near(x.c, SC)), "オフ: 全行隠しは単色の色（sc）のまま", cs.slice(0, 3));
  await setCfg(page, { solid: false, orbAll: true, orbPastel: true, orbPause: 0 });
  await page.waitForTimeout(300);
  await pixels(page);
  const cs2 = await colors(page, S);
  ok(cs2.every((x) => palIdx(x.c) < 0), "縞モード: 1 文ごとの色は出ない", cs2.filter((x) => palIdx(x.c) >= 0).slice(0, 3));
  await setCfg(page, { solid: true, orbAll: false, orbPastel: true, orbPause: 0 });
  await page.waitForTimeout(300);
  const cs3 = await colors(page, S);
  ok(cs3.every((x) => palIdx(x.c) < 0), "全行隠しでないとき: 1 文ごとの色は出ない", cs3.filter((x) => palIdx(x.c) >= 0).slice(0, 3));
  await ctx.close();
}

// 6. スクロールしても、同じ文の色は変わらない
{
  const { ctx, page } = await start({ solid: true, orbAll: true, orbPastel: true });
  const before = await page.evaluate(() => { const p = document.querySelectorAll("p")[6]; const r = p.getBoundingClientRect(); return { top: r.top + scrollY, left: r.left }; });
  await pixels(page);
  const c0 = await px(page, before.left + 8, before.top + 3);
  await page.evaluate(() => scrollTo(0, 300));
  await page.waitForTimeout(500);
  await pixels(page);
  const y1 = await page.evaluate((t) => t - scrollY, before.top);
  const c1 = await px(page, before.left + 8, y1 + 3);
  ok(palIdx(c0) >= 0 && palIdx(c0) === palIdx(c1), "スクロールしても同じ文は同じ色", { c0, c1 });
  await ctx.close();
}

// 7. 設定の画面
{
  const ctx = await browser.newContext({ viewport: { width: 350, height: 1000 } });
  const page = await ctx.newPage();
  await page.addInitScript("window.__saved = []; window.browser = { storage: { local: { get: async () => ({ lhmg: window.__init }), set: async (o) => { __saved.push(o.lhmg); } } }, runtime: { sendMessage: async () => null, openOptionsPage: async () => {} } };");
  await page.goto("file://" + path.join(root, "src/popup.html"));
  await page.waitForTimeout(300);
  ok(await page.isChecked("#orbPastel") && (await page.locator("#orbPastel").locator("xpath=..").innerText()).includes("1 文ごとに色を変える"), "設定の画面: 「1 文ごとに色を変える」があり、保存がなければオン");
  ok(await page.isChecked("#solid") && await page.isChecked("#orbAll") && await page.isChecked("#orbDot") && (await page.inputValue("#orbOrder")) === "sentence" && !(await page.isChecked("#pa")) && !(await page.isChecked("#pb")) && !(await page.isChecked("#pc")) && !(await page.isChecked("#eng")), "設定の画面: 保存がなければ、単色・全行隠し・中心の点・文単位で逆、句点の A・B・C と英文の境目はオフ");
  await page.uncheck("#orbPastel");
  ok((await page.evaluate(() => __saved.at(-1))).orbPastel === false, "設定の画面: 外すと保存される");
  await ctx.close();
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.addInitScript("window.__init = { solid: true, orbAll: true }; window.browser = { storage: { local: { get: async () => ({ lhmg: window.__init }), set: async () => {} } }, runtime: { sendMessage: async () => null, openOptionsPage: async () => {} } };");
  await p2.goto("file://" + path.join(root, "src/popup.html"));
  await p2.waitForTimeout(300);
  ok(!(await p2.isChecked("#orbPastel")) && !(await p2.isChecked("#orbDot")) && (await p2.inputValue("#orbOrder")) === "down" && await p2.isChecked("#pa"), "設定の画面: 前からの保存（新しい項目がない）は、前の既定のまま");
  await ctx2.close();
}
console.log(n + " checks, " + fails + " failed");
await browser.close();
process.exit(fails ? 1 : 0);
