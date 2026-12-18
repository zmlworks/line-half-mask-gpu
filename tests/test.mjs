// 動きの確認（Playwright の Firefox）。縞を単色の赤にして、画面写真の画素と、独立に求めた行の位置を照合する。
// 使い方: node tests/test.mjs   画面写真は screenshots/ に出る。
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const SOLID = { mode: 1, ca: "#ff0000", cb: "#ff0000", wa: 5, wb: 5, speed: 0, rot: false, aa: false, rndFlow: false, rndRot: false, rndWander: false, ratio: 50 };
const shots = path.join(root, "screenshots"), tmp = path.join(root, "tests", "out");
fs.mkdirSync(shots, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });

const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps. 句読点、括弧（かっこ）、「かぎ括弧」も入れます。";
const longHtml = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}
p{margin:0 0 16px;width:640px}</style><a id=link href="#x" style="position:absolute;left:760px;top:100px" onclick="window.__clicks=(window.__clicks||0)+1">リンク</a>
${Array.from({ length: 70 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;

// 独立の答え: 本文の文字の各行（Range の四角）を DOM の順に通しで数え、行の半分の四角にする。ビューポートの外は含めない。
const oracle = (page, coverage, ratio) => page.evaluate(([cov, ratio]) => {
  const rects = [], r = document.createRange();
  for (const el of document.querySelectorAll("h1,p,li,a")) for (const t of el.childNodes) {
    if (t.nodeType !== 3 || !t.nodeValue.trim()) continue;
    r.selectNodeContents(t);
    for (const q of r.getClientRects()) rects.push({ top: q.top, bottom: q.bottom, left: q.left, right: q.right });
  }
  const f = ratio / 100, out = [];
  rects.forEach((q, i) => {
    const h = q.bottom - q.top, bottomHalf = cov === "full" ? null : (i % 2 === 0) === (cov === "bottom");
    const top = bottomHalf === true ? q.top + h * (1 - f) : q.top, bot = bottomHalf === false ? q.top + h * f : q.bottom;
    const t = Math.max(0, top), b = Math.min(innerHeight, bot);
    if (b > t && q.right > 0 && q.left < innerWidth) out.push([q.left, t, q.right - q.left, b - t]);
  });
  return out;
}, [coverage, ratio]);

async function align(page, label, coverage, ratio, dpr = 1) {
  await page.waitForTimeout(400);
  const rects = await oracle(page, coverage, ratio);
  const png = path.join(tmp, "cur.png"), js = path.join(tmp, "cur.json");
  await page.screenshot({ path: png });
  fs.writeFileSync(js, JSON.stringify({ rects, dpr }));
  const r = JSON.parse(execFileSync("python3", [path.join(root, "tests/check.py"), png, js]));
  ok(r.missing === 0 && r.extra === 0 && rects.length > 3, `行の窓が画素で合う: ${label}`, { rects: rects.length, ...r });
  return r;
}
const shot = (page, name) => page.screenshot({ path: path.join(shots, name + ".png") });

const browser = await firefox.launch();

// ---- 1. 行の窓の位置（日本語・英語まじりのサンプル。上下・全行・割合）----
{
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 1000, h: 800 });
  await setCfg(page, SOLID);
  for (const [cov, ratio] of [["bottom", 50], ["top", 50], ["full", 50], ["bottom", 70], ["top", 90]]) {
    await setCfg(page, { ...SOLID, ratio });
    await send(page, { type: "set", coverage: cov });
    await align(page, `sample ${cov} ${ratio}%`, cov, ratio);
    if (ratio === 50) await shot(page, `lines-${cov}`);
  }
  await setCfg(page, SOLID);
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "swap" });
  const st = await send(page, { type: "get" });
  ok(st.coverage === "top", "入れ替えで上半分から交互になる", st);
  await align(page, "swap のあと", "top", 50);
  await send(page, { type: "toggle" });
  ok(await page.evaluate(() => !document.querySelector("div") || !__lhmg.host), "toggle でオフ: 重ねが消える");
  await send(page, { type: "toggle" });
  ok((await send(page, { type: "get" })).coverage === "top" && await page.evaluate(() => !!__lhmg.host), "toggle で直前の状態に戻る");
  await ctx.close();
}

// ---- 2. 高 DPI (2x) ----
{
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 800, h: 700, dpr: 2 });
  await setCfg(page, SOLID);
  await send(page, { type: "set", coverage: "bottom" });
  await align(page, "dpr 2", "bottom", 50, 2);
  await ctx.close();
}

// ---- 3. 長いページ: スクロールについてくる（測り直しなしで合う）、画面の外の行は窓にしない ----
{
  const { ctx, page } = await openPage(browser, { html: longHtml, w: 1000, h: 700 });
  await setCfg(page, SOLID);
  await send(page, { type: "set", coverage: "bottom" });
  await align(page, "長いページ 先頭", "bottom", 50);
  const total = await page.evaluate(() => document.querySelectorAll("p").length * 0 + __lhmg.rects.length);
  const rectsAll = await page.evaluate(() => { const r = document.createRange(); let c = 0; for (const p of document.querySelectorAll("p")) { r.selectNodeContents(p.firstChild); c += r.getClientRects().length; } return c; });
  ok(total < rectsAll / 3, "画面の上下 1 画面ぶんの行だけが窓になる", { windows: total, allLines: rectsAll });
  const m0 = (await send(page, { type: "get" })).measures;
  await page.evaluate(() => scrollTo(0, 120));
  await align(page, "スクロール 120（測り直しなし）", "bottom", 50);
  const m1 = (await send(page, { type: "get" })).measures;
  ok(m1 === m0, "近い範囲のスクロールでは測り直さない（窓が合成の側でついてくる）", { m0, m1 });
  await page.evaluate(() => scrollTo(0, 777));
  await align(page, "スクロール 777（端に近づいて測り直し）", "bottom", 50);
  const m2 = (await send(page, { type: "get" })).measures;
  ok(m2 > m1, "測った範囲の端に近づいたら測り直す", { m1, m2 });
  await page.evaluate(() => scrollTo(0, 2500));
  await align(page, "スクロール 2500", "bottom", 50);
  await shot(page, "scrolled-2500");
  await page.mouse.move(500, 300);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(150); }
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => scrollY) > 2500 + 1000, "ホイールでもスクロールする", await page.evaluate(() => scrollY));
  await align(page, "ホイールのあと", "bottom", 50);
  // 縞の板のアニメーションは、窓を測り直しても作り直されない
  const ids = await page.evaluate(() => { const a = __lhmg.animations[0]; window.__a0 = a; __lhmg.measure(); return window.__a0 === __lhmg.animations[0] && a.playState; });
  ok(ids === "running", "測り直しても縞の板のアニメーションは同じまま動く", ids);
  // ページの変化: 段落を足す
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.evaluate(() => { const p = document.createElement("p"); p.textContent = "追加した段落。".repeat(40); document.body.prepend(p); });
  await align(page, "段落を足したあと（自動で測り直す）", "bottom", 50);
  // 画面の大きさ
  await page.setViewportSize({ width: 800, height: 600 });
  await page.waitForTimeout(600);
  await align(page, "ウィンドウの大きさを変えたあと", "bottom", 50);
  await ctx.close();
}

// ---- 4. 通常のマスクではページを操作できる ----
{
  const { ctx, page } = await openPage(browser, { html: longHtml, w: 1000, h: 700 });
  await setCfg(page, SOLID);
  await send(page, { type: "set", coverage: "full" });
  await page.waitForTimeout(400);
  const hit = await page.evaluate(() => { const e = document.elementFromPoint(100, 40); return e && e.tagName; });
  ok(hit === "P", "縞の下の要素にポインターが届く（pointer-events:none）", hit);
  await page.mouse.click(770, 108);
  ok((await page.evaluate(() => window.__clicks || 0)) === 1, "縞の上でもリンクを押せる");
  await page.mouse.move(60, 45); await page.mouse.down(); await page.mouse.move(400, 45, { steps: 5 }); await page.mouse.up();
  ok((await page.evaluate(() => getSelection().toString())).length > 5, "縞の上でも文字を選べる");
  const info = await page.evaluate(() => { const h = __lhmg.host; return { pe: getComputedStyle(h).pointerEvents, wpe: getComputedStyle(h.firstChild.firstChild).pointerEvents, wt: getComputedStyle(h.firstChild.firstChild.firstChild).willChange, anim: __lhmg.animations[0].playState }; });
  const z = await page.evaluate(() => [getComputedStyle(__lhmg.host).zIndex, getComputedStyle(__lhmg.host.firstChild.firstChild).zIndex, getComputedStyle(__lhmg.host).position]);
  ok(z[0] === "2147483647" && z[1] === "2147483647" && z[2] === "absolute", "重ねは最前面（z-index が all:initial に負けない）", z);
  ok(info.pe === "none" && info.wpe === "none" && info.wt === "transform" && info.anim === "running", "重ねは pointer-events:none、板は will-change:transform、アニメーション中", info);
  await ctx.close();
}

// ---- 5. 全画面 ----
{
  const { ctx, page } = await openPage(browser, { html: longHtml, w: 1000, h: 700 });
  await setCfg(page, SOLID);
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "fullscreen", on: true });
  await page.waitForTimeout(400);
  const png = path.join(tmp, "fs.png");
  await page.screenshot({ path: png });
  fs.writeFileSync(path.join(tmp, "fs.json"), JSON.stringify({ rects: [[0, 0, 1000, 700]] }));
  const r = JSON.parse(execFileSync("python3", [path.join(root, "tests/check.py"), png, path.join(tmp, "fs.json")]));
  ok(r.missing === 0 && r.red === 700000, "全画面: 画面のすべてが縞で覆われる", r);
  await shot(page, "fullscreen");
  const hits = await page.evaluate(() => [[5, 5], [500, 350], [995, 695], [770, 108]].map(([x, y]) => document.elementFromPoint(x, y).parentNode.parentNode.parentNode === __lhmg.host));
  ok(hits.every(Boolean), "全画面: どこでも縞の板がポインターを受ける（ページには届かない）", hits);
  await page.mouse.move(500, 350);
  await page.mouse.wheel(0, 600); await page.keyboard.press("Space"); await page.keyboard.press("PageDown"); await page.keyboard.press("End");
  await page.waitForTimeout(400);
  ok((await page.evaluate(() => scrollY)) === 0, "全画面: ホイールとキーでページが動かない");
  await page.mouse.click(770, 108);
  ok(!(await page.evaluate(() => window.__clicks || 0)), "全画面: 下のリンクは押されない（クリックは終了に使われる）");
  const st = await send(page, { type: "get" });
  ok(st.fs === false && st.coverage === "bottom", "ワンクリックで全画面が終わる（マスクは元のまま）", st);
  await align(page, "全画面を終えたあと、元のマスクに戻る", "bottom", 50);
  await page.mouse.click(770, 108);
  ok((await page.evaluate(() => window.__clicks || 0)) === 1, "終わったあとはリンクを押せる");
  // マスクがオフのまま全画面 → 終了で重ねが消える
  await send(page, { type: "set", coverage: "off" });
  await send(page, { type: "fullscreen", on: true });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => !!__lhmg.host), "オフのままでも全画面は出せる");
  await page.mouse.click(300, 300);
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => !__lhmg.host && !__lhmg.state().fs), "全画面を終えると重ねが消える");
  // Esc / 右クリック
  await send(page, { type: "fullscreen", on: true });
  await page.keyboard.press("Escape");
  ok(!(await send(page, { type: "get" })).fs, "Esc でも終わる");
  await send(page, { type: "fullscreen", on: true });
  await page.mouse.click(300, 300, { button: "right" });
  ok(!(await send(page, { type: "get" })).fs, "右クリックでも終わる");
  // 全画面のまま設定を変えても全画面が続く（板が作り直されてもクリックを受ける）
  await send(page, { type: "fullscreen", on: true });
  await setCfg(page, { ...SOLID, wa: 9 });
  await page.waitForTimeout(300);
  await page.mouse.click(300, 300);
  ok(!(await send(page, { type: "get" })).fs, "設定を変えたあとも、ワンクリックで終わる");
  await ctx.close();
}

// ---- 6. 内側スクロール（html は固定で、中の領域だけスクロールする画面）----
{
  const html = `<!doctype html><meta charset=utf-8><style>html,body{margin:0;height:100%;overflow:hidden;font:20px/32px "Noto Sans CJK JP",sans-serif}#t{height:100%;overflow:auto;padding:10px 30px}p{margin:0 0 16px;width:600px}</style>
<div id=t>${Array.from({ length: 80 }, (_, i) => `<p>${i}. ${para}</p>`).join("")}</div>`;
  const { ctx, page } = await openPage(browser, { html, w: 900, h: 600 });
  await setCfg(page, SOLID);
  await send(page, { type: "set", coverage: "bottom" });
  await align(page, "内側スクロール 先頭", "bottom", 50);
  await page.evaluate(() => { document.getElementById("t").scrollTop = 1234; });
  await align(page, "内側スクロール 1234", "bottom", 50);
  await ctx.close();
}

// ---- 7. 行の分け方が「行の半分マスク ライト」と同じ（レイアウトの変わったページ）----
const LITE = process.env.LITE_SRC || "/workspace/out/line-half-mask-lite/src";      // 行の半分マスク ライトの src/（なければこの項目は飛ばす）
if (fs.existsSync(LITE)) {
  const liteJs = fs.readFileSync(path.join(LITE, "stripes.js"), "utf8") + "\n" + fs.readFileSync(path.join(LITE, "content.js"), "utf8");
  const liteStub = `const api = { storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } }, runtime: { sendMessage: () => Promise.resolve(), onMessage: { addListener() {} } } }; window.browser = api; window.chrome = api;`;
  for (const file of ["sample.html", "layout.html"]) {
    const a = await openPage(browser, { file, w: 1000, h: 800 });
    await setCfg(a.page, SOLID);
    await send(a.page, { type: "set", coverage: "bottom" });
    await a.page.waitForTimeout(300);
    const ours = await a.page.evaluate(() => __lhmg.rects.map((r) => [r.x, r.y, r.w, r.h]));
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const b = await ctx.newPage();
    await b.goto("file://" + path.join(root, "tests", file));
    await b.addScriptTag({ content: liteStub + liteJs });
    await b.waitForFunction(() => window.__lineHalfMaskLite);
    await b.evaluate(() => { const l = window.__lineHalfMaskLite; l.setStripes({ speed: 0 }); l.start(); });
    const lite = await b.evaluate(() => window.__lineHalfMaskLite.stripeInfo().rects.map((r) => [r.left, r.top, r.width, r.height]));
    const key = (r) => r.map((v) => Math.round(v * 2) / 2);
    const inView = ours.filter((r) => r[1] < 800 && r[1] + r[3] > 0);
    const sort = (x) => x.map(key).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
    const A = sort(inView), B = sort(lite);
    let worst = 0;
    for (let i = 0; i < Math.min(A.length, B.length); i++) for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs(A[i][k] - B[i][k]));
    ok(A.length === B.length && A.length > 3 && worst <= 1.01, `行の分け方がライトと同じ: ${file}`, { ours: A.length, lite: B.length, worstPx: worst });
    await ctx.close(); await a.ctx.close();
  }
}

// ---- 8. 縞は画面に固定（スクロールしても、同じ画面位置の縞の色は変わらない）----
{
  const { ctx, page } = await openPage(browser, { html: longHtml, w: 1000, h: 700 });
  await setCfg(page, { ...SOLID, ca: "#ff0000", cb: "#0000ff", wa: 7, wb: 7 });
  await send(page, { type: "set", coverage: "full" });
  await page.waitForTimeout(400);
  const a = path.join(tmp, "fix-a.png"), b = path.join(tmp, "fix-b.png");
  await page.screenshot({ path: a });
  await page.evaluate(() => scrollTo(0, 64));      // 本文は 2 行ぶん動く。文字の行の窓は動くが、縞の位置は画面に固定
  await page.waitForTimeout(400);
  await page.screenshot({ path: b });
  const r = JSON.parse(execFileSync("python3", ["-c", `
import numpy as np, json
from PIL import Image
A=np.asarray(Image.open("${a}").convert("RGB")).astype(int); B=np.asarray(Image.open("${b}").convert("RGB")).astype(int)
cov=lambda X:((X[:,:,0]>200)&(X[:,:,2]<60))|((X[:,:,2]>200)&(X[:,:,0]<60))
both=cov(A)&cov(B)
print(json.dumps({"both":int(both.sum()),"same":int((np.abs(A-B).sum(2)[both]<30).sum())}))`]));
  ok(r.both > 20000 && r.same / r.both > 0.99, "縞の位置は画面に固定（スクロールで縞が本文と一緒に動かない）", r);
  await shot(page, "twocolor");
  await ctx.close();
}

// ---- 9. ズームの割り戻し・ランダムな角度と向き・角度の制限 ----
const deg = (r) => r * 180 / Math.PI;
const plateAngle = (page) => page.evaluate(() => {
  const m = new DOMMatrix(getComputedStyle(__lhmg.animations[0].effect.target).transform);
  return Math.atan2(m.b, m.a) * 180 / Math.PI;
});
// 画面写真の各行を横にたどって、赤と青の切り替わりを数える → 縞の横方向の周期。法線方向の周期 = 横方向の周期 × cos(角度)。
const periodOf = (png, angle) => JSON.parse(execFileSync("python3", ["-c", `
import numpy as np, json, math
from PIL import Image
X=np.asarray(Image.open("${png}").convert("RGB")).astype(int)
red=(X[:,:,0]>150)&(X[:,:,2]<100); blue=(X[:,:,2]>150)&(X[:,:,0]<100)
W=X.shape[1]; tr=[]
for y in range(0,X.shape[0],9):
    s=[1 if red[y,x] else 0 for x in range(W) if red[y,x] or blue[y,x]]
    tr.append(sum(1 for i in range(1,len(s)) if s[i]!=s[i-1]) / max(1,len(s)) )
t=float(np.mean(tr))
print(json.dumps({"normalPeriod": 2/t*math.cos(math.radians(${angle})) if t>0 else 0}))`]));
{
  const TWO = { ...SOLID, ca: "#ff0000", cb: "#0000ff", wa: 5, wb: 5 };
  const got = {};
  for (const dpr of [1, 2, 3]) {
    const { ctx, page } = await openPage(browser, { file: "sample.html", w: 900 / dpr, h: 600 / dpr, dpr });
    await setCfg(page, TWO);
    await send(page, { type: "fullscreen", on: true });
    await page.waitForTimeout(500);
    const png = path.join(tmp, `period-${dpr}.png`), a = await plateAngle(page);
    await page.screenshot({ path: png });
    got[dpr] = periodOf(png, a).normalPeriod;
    ok(Math.abs(got[dpr] - 10) < 0.6, `ズーム ${dpr * 100}%（DPR ${dpr}）でも縞の周期は ${dpr === 1 ? "" : "画面の画素で "}10 画素（測定 ${got[dpr].toFixed(2)}、角度 ${a.toFixed(1)}°）`);
    if (dpr === 2) await shot(page, "zoom-200");
    await ctx.close();
  }
  // ズームを変えたとき（DPR が変わって resize が来る）に、縞が作り直されて CSS px の幅が変わる
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 800, h: 600 });
  await setCfg(page, TWO);
  await send(page, { type: "set", coverage: "full" });
  const bg = () => page.evaluate(() => __lhmg.host.firstChild.firstChild.firstChild.style.background);
  ok(/10px/.test(await bg()) && !/2\.5px/.test(await bg()), "DPR 1: 縞の周期は 10 CSS px", await bg());
  const ang0 = await plateAngle(page);
  await page.evaluate(() => { Object.defineProperty(window, "devicePixelRatio", { get: () => 2, configurable: true }); dispatchEvent(new Event("resize")); });
  await page.waitForTimeout(600);
  ok(/2\.5px/.test(await bg()) && !/10px/.test(await bg()), "ズーム 200% になったら、縞の周期は 5 CSS px に作り直される", await bg());
  ok(Math.abs((await plateAngle(page)) - ang0) < 1e-6, "ズームで作り直しても角度は変わらない", [ang0, await plateAngle(page)]);
  await page.evaluate(() => { Object.defineProperty(window, "devicePixelRatio", { get: () => 0.5, configurable: true }); dispatchEvent(new Event("resize")); });
  await page.waitForTimeout(600);
  ok(/20px/.test(await bg()), "ズーム 50% では 20 CSS px", await bg());
  await ctx.close();
}
{
  // 始めるたびにランダム: 角度は ±57° の内側（水平から 33° 以上）、向きも変わる。オフ→オンで引き直す
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 800, h: 600 });
  await setCfg(page, { ...SOLID, speed: 0, rot: false });
  const angs = [];
  for (const u of [0.01, 0.2, 0.4, 0.6, 0.8, 0.99, 0.1, 0.9, 0.3, 0.5, 0.7, 0.05, 0.15, 0.25, 0.35, 0.45]) {
    await send(page, { type: "set", coverage: "off" });
    await page.evaluate((u) => { Math.random = () => u; }, u);
    await send(page, { type: "set", coverage: "full" });
    angs.push(await plateAngle(page));
  }
  ok(angs.every((a) => Math.abs(a) <= 57.0001), "始めるたびの角度は縦から ±57° の内側（水平から 33° 以上）", angs.map((a) => +a.toFixed(1)));
  ok(new Set(angs.map((a) => a.toFixed(1))).size >= 12 && Math.max(...angs) - Math.min(...angs) > 80, "始めるたびに角度が変わり、範囲いっぱいに散る");
  // 同じ起動のあいだは、設定を変えて作り直しても同じ角度
  const a1 = await plateAngle(page);
  await setCfg(page, { ...SOLID, speed: 0, rot: false, wa: 9 });
  await page.waitForTimeout(400);
  ok(Math.abs((await plateAngle(page)) - a1) < 1e-6, "設定を変えて作り直しても角度はそのまま", [a1, await plateAngle(page)]);
  await ctx.close();
}
{
  // 最速で回しても、うろつきを入れても、画面の上で縞は水平に近づかない（実際の合成されたアニメーションの角度を見る）
  const { ctx, page } = await openPage(browser, { file: "sample.html", w: 800, h: 600 });
  await setCfg(page, { ...SOLID, speed: 10, rot: true, rotSpeed: 90, rndRot: true, rndWander: true });
  await send(page, { type: "set", coverage: "full" });
  let mx = 0, up = 0, down = 0, prev = await plateAngle(page);
  for (let i = 0; i < 80; i++) {
    await page.waitForTimeout(100);
    const a = await plateAngle(page);
    mx = Math.max(mx, Math.abs(a)); if (a > prev + 1e-6) up++; else if (a < prev - 1e-6) down++; prev = a;
  }
  ok(mx <= 57.01, `8 秒間、最速で回しても角度は ±57° の内側（最大 ${mx.toFixed(2)}°）`);
  ok(mx > 40 && up > 5 && down > 5, `端で折り返して往復している（増 ${up} / 減 ${down}、最大 ${mx.toFixed(1)}°）`);
  await ctx.close();
}

await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
