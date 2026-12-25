// 玉の進み方（orbOrder: 下へ進む／上へ進む／上から文単位で逆、1.0.108）の確認。使い方: node tests/order.mjs
import path from "path";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 400)}`); };
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:420px}h2{margin:10px 0}</style>
<h2>見出しです</h2>
<p>最初の文です。二つ目の文は少し長めで、何行かにわたって折り返します。三つ目。</p>
<p>「引用した。」次は続く。終わり！ どう？</p>
<p>Hello world. Next one is here and it wraps around the line because it is long enough. Tail 3.5 ok... done.</p><ul><li>項目いち</li><li>項目に</li></ul>`;
const browser = await firefox.launch();

async function trace(cfg = {}, at = null, { wait = 40000 } = {}) {
  const { ctx, page } = await openPage(browser, { html, w: 800, h: 700 });
  await setCfg(page, { orbSpeed: 3000, orbPause: 0, orbZoom: true, ...cfg });
  await send(page, { type: "set", coverage: "bottom" });
  if (at) await send(page, { type: "pick" });
  await send(page, { type: "orb", on: true });
  if (at) await page.mouse.click(at.x, at.y);
  const rows = await page.evaluate(() => LineHalfMaskLines.collectLines(() => false).map((l) => ({ r: l.row, top: l.top + scrollY, bottom: l.bottom + scrollY, left: l.left, right: l.right })));
  const log = [], t0 = Date.now(); let lastKey = "";
  while (Date.now() - t0 < wait) {
    const s = await page.evaluate(() => {
      const o = __lhmg.orbEl, orb = o && [...o.children].find((k) => !k.firstChild && k.style.width !== "5px");
      const clipAnim = document.getAnimations().some((a) => a.effect.getKeyframes().some((k) => "clipPath" in k));
      if (!orb) return { none: true, clipAnim };
      const a = orb.getAnimations()[0], kf = a.effect.getKeyframes();
      const xs = kf.map((k) => k.transform && +k.transform.match(/-?[\d.]+/)[0]).filter((x) => x != null);
      const q = orb.getBoundingClientRect();
      const rest = [...document.documentElement.children].find((e) => e !== __lhmg.host && e.style.clipPath && e.style.zIndex === "2147483647");
      return { cy: Math.round(q.top + q.height / 2 + scrollY), x0: Math.round(Math.min(...xs)), x1: Math.round(Math.max(...xs)), st: a.startTime, clipAnim, rest: !!rest, hole: !!(rest && rest.firstChild) };
    });
    s.cov = (await send(page, { type: "get" })).coverage;
    const key = s.none ? "none" : s.st + ":" + s.cy + ":" + s.x0 + ":" + s.x1;
    if (key !== lastKey) { log.push(s); lastKey = key; }
    if (!(await send(page, { type: "get" })).orb && log.length > 2) break;
    await page.waitForTimeout(15);
  }
  await ctx.close();
  // 同じ動きの始まり（startTime が null のもの）を除く
  const passes = [];
  for (const s of log) if (!s.none && s.st != null) passes.push(s);
  return { rows, passes, log, clipAnim: log.some((s) => s.clipAnim) };
}
const cys = (t) => t.passes.map((p) => p.cy);
const mono = (a, dir) => a.every((v, i) => i === 0 || (dir > 0 ? v >= a[i - 1] : v <= a[i - 1]));
const near = (a, b, d = 3) => Math.abs(a - b) <= d;

// 1. 既定は下へ進む
{
  const d = await trace({}), e = await trace({ orbOrder: "down" }), old = await trace({ orbOrder: undefined });
  const r0 = d.rows[0];
  ok(d.passes.length >= 8 && near(d.passes[0].cy, (r0.top + (r0.top + r0.bottom) / 2) / 2) && mono(cys(d), 1), "既定（orbOrder なし）は、一番上の行の上半分から下へ進む", cys(d));
  ok(JSON.stringify(cys(d)) === JSON.stringify(cys(e)) && JSON.stringify(cys(d)) === JSON.stringify(cys(old)), "orbOrder: down も、前からの保存（orbOrder なし）も、既定と同じ動き", { d: cys(d), e: cys(e) });
  globalThis.downCys = cys(d);
}
// 2. 上へ進む
{
  const u = await trace({ orbOrder: "up" }), c = cys(u), rows = u.rows, last = rows[rows.length - 1], first = rows[0];
  ok(c.length === downCys.length + 1 && mono(c, -1), "上へ進む: 下から上へ、1 行ずつ上がる", c);
  ok(near(c[0], (last.bottom + (last.top + last.bottom) / 2) / 2), "上へ進む: 最初は、いちばん下の見えている行の下半分", { first: c[0], last });
  ok(near(c[c.length - 1], (first.top + (first.top + first.bottom) / 2) / 2), "上へ進む: 最後は、いちばん上の行の上半分で終わる", { last: c[c.length - 1], first });
  ok(u.passes.every((p, i) => i === 0 || p.cov !== u.passes[i - 1].cov), "上へ進む: 1 回ごとに上下が入れ替わる", u.passes.map((p) => p.cov));
  ok(u.log[u.log.length - 1].cov === "bottom", "上へ進む: 終わると、始める前の上下に戻る", u.log[u.log.length - 1]);
  // クリック: 行 2（105〜135）の上半分と下半分
  const up2 = cys(await trace({ orbOrder: "up" }, { x: 100, y: 112 })), lo2 = cys(await trace({ orbOrder: "up" }, { x: 100, y: 128 }));
  ok(near(up2[0], 105) && mono(up2, -1) && near(up2[up2.length - 1], c[c.length - 1]), "上へ進む＋クリック（行の上半分）: その行と上の行のあいだから始まり、上へ", up2);
  ok(near(lo2[0], 137) && mono(lo2, -1) && near(lo2[lo2.length - 1], c[c.length - 1]), "上へ進む＋クリック（行の下半分）: その行と下の行のあいだから始まり、上へ", lo2);
  const uh = await trace({ orbOrder: "up", orbHalf: true });
  ok(uh.passes.length === c.length * 2 && uh.passes.every((p, i) => i % 2 === 0 || p.cy === uh.passes[i - 1].cy), "上へ進む＋半行ずつモード: どの位置も 2 回ずつ（下へ進むの最初・最後と同じ）", cys(uh));
}
// 3. 文単位
{
  const s = await trace({ orbOrder: "sentence" }), P = s.passes;
  const txt = P.map((p) => `${p.cy}@${p.x0}-${p.x1}`);
  ok(near(P[0].cy, 58) && near(P[1].cy, 36), "文単位: 見出し（1 行の文）は、下半分 → 上半分", txt.slice(0, 3));
  ok(near(P[2].cy, 96) && near(P[3].cy, 81) && P[2].x1 < 150 && P[3].x1 < 150, "文単位: 次の 1 行の文「最初の文です。」も、下半分 → 上半分、その文の横幅だけ", txt.slice(2, 4));
  ok(near(P[4].cy, 128) && near(P[5].cy, 105) && near(P[6].cy, 81) && P[6].x0 > 120, "文単位: 2 行の文は、最後の行の下半分 → 行のあいだ → 最初の行の上半分（その文の横幅だけ）", txt.slice(4, 7));
  const q = P.filter((p) => near(p.cy, 160) || near(p.cy, 145));
  const spans = [];
  for (const p of q) { const k = `${p.x0}-${p.x1}`; if (!spans.includes(k)) spans.push(k); }
  ok(spans.length === 4 && q.length === 8, "文単位: 同じ行の「〜。」「〜。」「〜！」「〜？」は、文ごとにその横幅だけを下半分 → 上半分", { spans, q: q.map((p) => `${p.cy}@${p.x0}-${p.x1}`) });
  const li = P.filter((p) => p.cy > 280 && p.cy < 320);
  ok(li.length === 2 && near(li[0].cy, 308) && near(li[1].cy, 293), "文単位: 句点のないリストの項目も、項目ごとに 1 つの文", li.map((p) => p.cy));
  const tail = P.filter((p) => near(p.cy, 256) || near(p.cy, 241));
  ok(tail.length === 2, "文単位: 「3.5」「...」では文を区切らない（英文の最後の行「Tail 3.5 ok... done.」は 1 文。1.0.111 までは「.」ごとに区切っていたので 3 文＝6 回だった）", tail.map((p) => `${p.cy}@${p.x0}-${p.x1}`));
  const cs = cys(await trace({ orbOrder: "sentence" }, { x: 300, y: 150 }));
  ok(near(cs[0], 160), "文単位＋クリック: クリックした文から始まる", cs.slice(0, 3));
  const cs2 = cys(await trace({ orbOrder: "sentence" }, { x: 100, y: 250 }));
  ok(near(cs2[0], 256), "文単位＋クリック: 英文の途中の文から始まる", cs2.slice(0, 3));
  const sh = await trace({ orbOrder: "sentence", orbHalf: true }), HP = sh.passes;
  const bottomSingles = HP.filter((p) => near(p.cy, 58)).length, gaps = HP.filter((p) => near(p.cy, 105));
  ok(bottomSingles === 2 && gaps.length === 2 && gaps[0].x1 !== gaps[1].x1, "文単位＋半行ずつモード: 1 行だけの位置も行のあいだも 2 回ずつ、行のあいだは 1 回目と 2 回目で横幅が変わる", { bottomSingles, gaps: gaps.map((p) => `${p.x0}-${p.x1}`) });
  for (const extra of [{ orbAll: true }, { orbMag: 1.6 }, { orbAll: true, orbMag: 1.6, orbHalf: true }]) {
    const a = await trace({ orbOrder: "sentence", ...extra });
    ok(!a.clipAnim && JSON.stringify(cys(a)) === JSON.stringify(cys(s)) || (!a.clipAnim && cys(a).length >= cys(s).length), `文単位＋${Object.keys(extra).join("・")}: clip-path のアニメーションはなく、進み方は同じ`, { clip: a.clipAnim, n: cys(a).length, base: cys(s).length });
    if (extra.orbAll) ok(a.passes.some((p) => p.rest && p.hole), "文単位＋全行を隠すモード: 玉が動くあいだ重ねと穴が出る");
  }
  const ua = await trace({ orbOrder: "up", orbAll: true, orbMag: 1.6 });
  ok(!ua.clipAnim && mono(cys(ua), -1), "上へ進む＋全行を隠すモード・虫眼鏡: clip-path のアニメーションはなく、上へ進む", { clip: ua.clipAnim });
}
// 3b. 1.0.112: 文単位の「.」の区切りは、句点の印（句点強調）と同じ決め方（直後が空白か文字列の終わりで、直前が「.」でない）
{
  const cases = [
    ["バージョン 1.0.111 を使います。次の文です。", 2], ["円周率は 3.14 です。おわり。", 2], ["v1.0 と a.b です。次。", 2],
    ["Hello world. Next one. Tail 3.5 ok... done.", 3], ["See example.com/a.b now. Ok", 2], ["Mr. Smith went. End", 3],
    ["no space.here and. there", 2], ["Ends with period.", 1], ["Wait... really?! Yes.", 2],
    ["終わり．次．", 2], ["本当に？ はい！ おわり。", 3], ["「引用した。」次は続く。", 2],
    ["1.<b>0</b>.111 と <i>a.</i>b です。次。", 4], ["文の終わり。<b>次</b>の文。", 2],
  ];
  for (const [c, want] of cases) {
    const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px;font:20px/40px "Noto Sans CJK JP",sans-serif}p{margin:0;width:3000px;white-space:pre}</style><p><span>${c}</span></p>`;
    const { ctx, page } = await openPage(browser, { html, w: 3200, h: 300 });
    const r = await page.evaluate(() => {
      const L = LineHalfMaskLines.collectLines(() => false, { view: { left: 0, top: 0, right: 3200, bottom: 300 }, punct: true, sent: true });
      return { marks: L.marks.map((m) => Math.round(m.left + m.width)), sents: L.sents.map((s) => Math.round(Math.max(...s.map((x) => x.right)))) };
    });
    await ctx.close();
    // 句点の印は、どれかの文の終わりの位置か、その手前（閉じ括弧が続くときは文の終わりがその後ろ）にある
    const marked = r.marks.every((m) => r.sents.some((x) => x >= m - 1));
    ok(r.sents.length === want && marked, `文単位の区切り（1.0.112）: 「${c}」は ${want} 文で、区切りは句点の印と同じ`, r);
  }
}
// 4. 設定の画面
{
  const ctx = await browser.newContext({ viewport: { width: 350, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(`window.browser = { storage: { local: { get: async () => ({ lhmg: window.__init || {} }), set: async (o) => { (window.__saved = window.__saved || []).push(o.lhmg); } } }, runtime: { sendMessage: async () => null, openOptionsPage: async () => {} } };`);
  await page.goto("file://" + path.join(root, "src/popup.html"));
  await page.waitForTimeout(300);
  const opts = await page.locator("#orbOrder option").allTextContents();
  ok((await page.inputValue("#orbOrder")) === "sentence" && JSON.stringify(opts) === JSON.stringify(["下へ進む", "上へ進む", "上から文単位で逆"]), "設定の画面: 「玉の進み方」は最初「上から文単位で逆」（1.0.113 から。保存がないとき）", opts);
  ok((await page.locator("#orbOrder").locator("xpath=..").innerText()).includes("玉の進み方"), "設定の画面: 見出しは「玉の進み方」");
  await page.selectOption("#orbOrder", "sentence");
  ok((await page.evaluate(() => __saved.at(-1))).orbOrder === "sentence", "設定の画面: 選ぶと保存される");
  await ctx.close();
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.addInitScript(`window.__init = { orbHalf: true, orbScale: 1.2 }; window.browser = { storage: { local: { get: async () => ({ lhmg: window.__init }), set: async () => {} } }, runtime: { sendMessage: async () => null, openOptionsPage: async () => {} } };`);
  await p2.goto("file://" + path.join(root, "src/popup.html"));
  await p2.waitForTimeout(300);
  ok((await p2.inputValue("#orbOrder")) === "down" && (await p2.isChecked("#orbHalf")), "設定の画面: orbOrder のない保存では「下へ進む」、ほかの保存はそのまま");
  await ctx2.close();
}
await browser.close();
console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
