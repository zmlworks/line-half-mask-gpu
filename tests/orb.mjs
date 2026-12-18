// 玉（隙間を右から左へ流れ、玉の下の字は色が反転し、1 回ごとに上下を交替する）の確認（Playwright の Firefox）。使い方: node tests/orb.mjs
import path from "path";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const SPEED = 1500;
const CFG = { mode: 1, ca: "#ff0000", cb: "#ff0000", wa: 5, wb: 5, speed: 0, rot: false, aa: false, ratio: 50, solid: true, orbSpeed: SPEED, orbKind: "fill" };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0;width:640px}</style>${Array.from({ length: 40 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;
const st = (page) => send(page, { type: "get" });
// 玉と色反転の写しを、アニメーションを止めて見る（t は玉のアニメーションの時刻 ms）。
const probe = (page, t) => page.evaluate((ms) => {
  const o = __lhmg.orbEl;
  if (!o) return null;
  const kids = [...o.children], ink = kids.find((k) => k.firstChild), orbs = kids.filter((k) => k !== ink && k.style.width !== "5px"), orb = orbs[0], a = orb.getAnimations()[0], ia = ink && ink.getAnimations()[0];
  o.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = ms; });
  const r = orb.getBoundingClientRect(), cs = getComputedStyle(orb);
  return { cx: r.left + r.width / 2 + scrollX, cy: r.top + r.height / 2 + scrollY, d: r.width, dur: a.effect.getTiming().duration, kids: kids.length,
    orbs: orbs.map((e) => { const q = e.getBoundingClientRect(); return { cx: q.left + q.width / 2 + scrollX, cy: q.top + q.height / 2 + scrollY, d: q.width }; }),
    z: orb.style.zIndex, bg: cs.backgroundColor, img: cs.backgroundImage, radius: cs.borderRadius,
    ink: ink && { color: ink.firstChild.firstChild && getComputedStyle(ink.firstChild.firstChild).color, clip: getComputedStyle(ink).clipPath, box: ((q) => [q.left + scrollX, q.top + scrollY, q.width])(ink.getBoundingClientRect()), radius: getComputedStyle(ink).borderRadius, overflow: getComputedStyle(ink).overflow, anims: ink.getAnimations({ subtree: true }).flatMap((x) => x.effect.getKeyframes().flatMap((f) => Object.keys(f))).filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k)), z: ink.style.zIndex, anim: !!ia,
      n: ink.firstChild.children.length, body: document.body.textContent.replace(/\s/g, "").length,
      ys: [...ink.firstChild.children].map((e) => { const q = e.getBoundingClientRect(); return q.top + q.height / 2 + scrollY; }) } };
}, t);
const arcs = (clip) => [...clip.matchAll(/M\s*([-\d.]+)[, ]+([-\d.]+)/g)].map((m) => ({ left: +m[1], top: +m[2] }));
// 見える隙間: 隠す窓（rects）の隣り合うもののあいだ。
const gaps = (page) => page.evaluate(() => {
  const r = [...__lhmg.rects].sort((p, q) => p.y - q.y), g = [];
  for (let i = 0; i + 1 < r.length; i++) if (r[i + 1].y - (r[i].y + r[i].h) > 2) g.push({ top: r[i].y + r[i].h, bottom: r[i + 1].y, cy: (r[i].y + r[i].h + r[i + 1].y) / 2 });
  return g;
});

// 画面写真の画素を読む（ページの canvas に描き直して取り出す）。pts: [[x, y], ...]
const pixels = (page, buf, pts) => page.evaluate(async ([b64, pts]) => {
  const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const x = c.getContext("2d"); x.drawImage(img, 0, 0);
  return pts.map(([px, py]) => [...x.getImageData(Math.round(px), Math.round(py), 1, 1).data].slice(0, 3));
}, [buf.toString("base64"), pts]);
const browser = await firefox.launch();
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, CFG);
  let s = await st(page);
  ok(s.orb === false && s.coverage === "off", "最初は玉は走っていない", s);
  s = await send(page, { type: "orb", on: true });
  ok(s.orb === true && (s.coverage === "top" || s.coverage === "bottom"), "オフから始めると上下モードになり、玉が走る", s);
  const start = s.coverage;
  const p = await probe(page, 0);
  const g = (await gaps(page)).filter((x) => x.cy > 0)[0];
  ok(p && p.z === "2147483646", "玉はマスクの窓（2147483647）の 1 つ下", p && p.z);
  const bf = await page.evaluate(() => ({ blend: getComputedStyle(__lhmg.orbEl.firstChild).mixBlendMode }));
  ok(p.bg === "rgba(0, 0, 255, 0.8)" && bf.blend === "normal" && p.radius === "50%", "色指定の玉は、既定では均質な半透明の青い円（不透明度 80 %）", { bg: p.bg, ...bf });
  const top0 = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector("p")); const q = r.getClientRects()[0]; return { top: q.top, h: q.height }; });
  ok(near(p.cy, top0.top + top0.h * 0.25, 2), "最初の玉は、画面の一番上の行の上半分の中心を通る", { orb: p.cy, line: top0 });
  ok(!near(p.cy, g.cy, 2) && p.cy < g.cy, "最初の玉は、行と行のあいだの最初の見える隙間より上", { orb: p.cy, gap: g.cy });
  ok(near(p.d, top0.h * 1.35 + 4, 1) && p.d > top0.h, "最初の玉も、ふつうの大きさ（行の高さから決まる。小さくならない）", { d: p.d, h: top0.h });
  const p1 = await probe(page, 100), p2 = await probe(page, 250), pe = await probe(page, p.dur);
  ok(near((p1.cx - p2.cx) / 0.15, SPEED, SPEED * 0.1) && near(p1.cy, p.cy, 0.5), "右から左へ、設定の速さ（px/秒）で水平に動く", { v: (p1.cx - p2.cx) / 0.15 });
  ok(pe.cx < p.cx && near((p.cx - pe.cx) / (p.dur / 1000), SPEED, SPEED * 0.05), "1 回の長さは、右端から左端までの距離 ÷ 速さ", { dur: p.dur, from: p.cx, to: pe.cx });
  const gw = await page.evaluate(() => [...document.querySelectorAll("p")][0].getBoundingClientRect());
  ok(near(p.cx, gw.right + 0, 40 + 20), "始点は文の右端", { x: p.cx, right: gw.right });
  ok(p.kids === 2 && p.ink && p.ink.color === "rgb(255, 80, 0)" && p.ink.z === "2147483646" && p.ink.anim, "きらめきの字の層が 1 つ、既定の色（#ff5000）で、マスクの窓の 1 つ下にあり、合成側のアニメーションで動く", p.ink && { ...p.ink, ys: undefined });
  ok(p.ink && p.ink.n > 20 && p.ink.n < p.ink.body / 5 && p.ink.ys.every((y) => near(y, p.cy, p.d / 2 + 40)), "きらめきの字は、玉の通る帯の中の字だけ（ページ全体の写しではない）", p.ink && { n: p.ink.n, body: p.ink.body });
  const m = p.ink && ((p.ink && p.ink.clip === 'none' && p.ink.radius === '50%' && p.ink.overflow === 'hidden') ? [{ left: p.ink.box[0], top: p.ink.box[1] + p.ink.box[2] / 2 }] : null);
  ok(m && m.length === 1 && near(m[0].left + p.d / 2, p.cx, 1) && near(m[0].top, p.cy, 1), "きらめきは玉の円の中だけ（丸い窓が玉と重なる）", { clip: p.ink && p.ink.clip, orb: [p.cx, p.cy, p.d] });
  const p3 = await probe(page, 200), m3 = p3.ink && ((p3.ink && p3.ink.clip === 'none' && p3.ink.radius === '50%' && p3.ink.overflow === 'hidden') ? [{ left: p3.ink.box[0], top: p3.ink.box[1] + p3.ink.box[2] / 2 }] : null);
  ok(m3 && near(m3[0].left + p3.d / 2, p3.cx, 1), "きらめきの円は玉と一緒に動く", { clip: m3, orb: p3.cx });
  const hostKids = await page.evaluate(() => [...document.documentElement.children].filter((e) => e !== __lhmg.orbEl && __lhmg.orbEl.contains(e)).length);
  ok(hostKids === 0, "玉の台は文書の直下に 1 つだけ");

  // 1 回流れたら交替して、次の隙間は 1 行下
  await page.waitForTimeout(p.dur + 250);
  s = await st(page);
  ok(s.coverage !== start && s.orb, "1 回流れたら上下が入れ替わる（交替）", s);
  const q = await probe(page, 0);
  ok(q && q.cy > p.cy + 8, "次の玉は下の隙間を通る", { before: p.cy, after: q && q.cy });
  const g2 = (await gaps(page)).filter((x) => near(x.cy, q.cy, 2));
  ok(g2.length === 1, "次の玉も、そのときの見える隙間の中心", { orb: q.cy, gaps: g2 });

  // 流れている途中で手で上下を入れ替えても、次の玉は見える隙間を通る
  await send(page, { type: "swap" });
  await page.waitForTimeout(q.dur + 250);
  const q2 = await probe(page, 0), g3 = (await gaps(page)).filter((x) => near(x.cy, q2.cy, 2));
  ok(q2 && q2.cy > q.cy && g3.length === 1, "途中で手で上下を入れ替えても、次の玉は見える隙間の中心を通る", { before: q.cy, after: q2 && q2.cy, gaps: g3 });

  // 途中でやめる → 台が消え、上下は始める前の向きに戻る
  s = await send(page, { type: "orb", on: false });
  ok(!s.orb && s.coverage === start && !(await page.evaluate(() => !!__lhmg.orbEl)), "途中でやめると玉が消え、上下は始める前の向きに戻る", s);
  ok(await page.evaluate(() => !!__lhmg.host), "マスクは付けたまま");

  // もう一度始める → 最初から
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(p.dur + 250);
  const mid = await probe(page, 0);
  s = await send(page, { type: "orb", on: true });
  const again = await probe(page, 0);
  ok(s.orb && s.coverage === start && near(again.cy, p.cy, 2) && mid.cy > again.cy, "動いている途中でもう一度送ると、向きを戻して最初から", { mid: mid.cy, again: again.cy });
  await send(page, { type: "orb", on: false });

  // スクロールして、前の行が画面の外にあるときも、画面の一番上の行の上半分から
  await page.evaluate(() => window.scrollTo(0, 32 * 6 + 10));
  await page.waitForTimeout(300);
  for (const cov of ["top", "bottom"]) {
    await send(page, { type: "set", coverage: cov });
    s = await send(page, { type: "orb", on: true });
    const pr = await probe(page, 0);
    const topLine = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll("p")) { const r = document.createRange(); r.selectNodeContents(el); for (const q of r.getClientRects()) if (q.bottom > 0 && q.top < innerHeight) out.push({ top: q.top + scrollY, h: q.height }); }
      return out.sort((x, y) => x.top - y.top)[0];
    });
    const covered = (await page.evaluate(() => __lhmg.rects)).some((r) => pr.cx >= r.x && pr.cx <= r.x + r.w && pr.cy > r.y + 1 && pr.cy < r.y + r.h - 1);
    ok(pr && near(pr.cy, topLine.top + topLine.h * 0.25, 2) && !covered, `スクロール後（${cov} から）も、画面の一番上の行の上半分から始まり、その上半分は隠されていない`, { orb: pr && pr.cy, line: topLine, cov: s.coverage, covered });
    await send(page, { type: "orb", on: false });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  // 画面の下まで流れたら終わり、上下は元の向き。マスクは残る
  s = await send(page, { type: "set", coverage: "top" });
  s = await send(page, { type: "orb", on: true });
  ok(s.orb && s.coverage === "bottom", "上下モード（上半分）から始めても、一番上の行の上半分が見える向き（下半分）に替えてから走る", s);
  const t0 = Date.now();
  let seen = 0, lastCy = -1, mono = true;
  while (Date.now() - t0 < 60000) {
    s = await st(page);
    if (!s.orb) break;
    const pr = await probe(page, 0);
    if (pr && pr.cy !== lastCy) { if (pr.cy < lastCy) mono = false; lastCy = pr.cy; seen++; }
    await page.waitForTimeout(150);
  }
  ok(!s.orb && s.coverage === "top" && await page.evaluate(() => !!__lhmg.host && !__lhmg.orbEl), "画面の下まで来たら終わり。上下は始める前の向き、マスクは残る", s);
  ok(seen >= 7 && mono && lastCy <= 330 + 5, "上から下へ 1 行ずつ、画面の中の隙間だけを通る", { seen, lastCy });

  // 他の操作で止まる
  await send(page, { type: "orb", on: true });
  s = await send(page, { type: "fullscreen", on: true });
  ok(!s.orb && s.fs && !(await page.evaluate(() => !!__lhmg.orbEl)), "全画面モードにすると玉は止まる", s);
  await send(page, { type: "fullscreen", on: false });
  await send(page, { type: "orb", on: true });
  s = await send(page, { type: "full" });
  ok(!s.orb && s.coverage === "full" && !(await page.evaluate(() => !!__lhmg.orbEl)), "全行モードにすると玉は止まる", s);
  await send(page, { type: "set", coverage: "off" });
  s = await send(page, { type: "orb", on: true });
  s = await send(page, { type: "half" });
  ok(!s.orb && s.coverage === "off" && !(await page.evaluate(() => !!__lhmg.orbEl)), "マスクをオフにすると玉は止まる", s);
  // 全画面から始めると全画面は終わる
  await send(page, { type: "fullscreen", on: true });
  s = await send(page, { type: "orb", on: true });
  ok(s.orb && !s.fs && (s.coverage === "top" || s.coverage === "bottom"), "全画面モード中に始めると、全画面を終えて上下モードで走る", s);
  await send(page, { type: "orb", on: false });
  await ctx.close();
}
{ // 4K 相当（dpr 1.5、設定は実ピクセル）: 速さは画面上の見かけで 設定 ÷ dpr
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330, dpr: 1.5 });
  await setCfg(page, { ...CFG, orbZoom: false });   // 1.0.102 からページ拡大に合わせるは既定でオン。ここはオフのときの動き
  await send(page, { type: "orb", on: true });
  const p1 = await probe(page, 100), p2 = await probe(page, 250);
  ok(near((p1.cx - p2.cx) / 0.15, SPEED / 1.5, SPEED / 1.5 * 0.1), "拡大率（dpr）が 1.5 なら、画面の見かけの速さは 設定 ÷ 1.5（設定は実ピクセル毎秒）", { v: (p1.cx - p2.cx) / 0.15 });
  await ctx.close();
}
// 広い隙間（段落のあいだ）と、きらめきの色
{
  const wide = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0 0 70px;width:640px}</style>${Array.from({ length: 12 }, (_, i) => `<p>${i}. ${para}</p>`).join("")}`;
  const { ctx, page } = await openPage(browser, { html: wide, w: 1000, h: 600 });
  await setCfg(page, CFG);
  await send(page, { type: "orb", on: true });
  const first = await probe(page, 0);
  ok(first.orbs.length === 1 && near(first.d, 30 * 1.35 + 4, 1), "広い段落のあいだでも、最初の玉（一番上の行の上半分）はふつうの大きさ 1 つ", { n: first.orbs.length, d: first.d });
  let two = null;
  for (let i = 0; i < 12 && !two; i++) {
    await page.waitForTimeout(first.dur + 250);
    const pr = await probe(page, 0);
    if (pr && pr.orbs.length === 2) two = pr;
    if (!(await st(page)).orb) break;
  }
  ok(two && two.orbs.every((o) => near(o.d, first.d, 0.5)), "広い隙間では、ふつうの大きさの玉が 2 つ縦に並ぶ", two && two.orbs);
  ok(two && two.orbs[1].cy > two.orbs[0].cy && near(two.orbs[0].cx, two.orbs[1].cx, 0.5), "2 つの玉は上下に並び、横の位置は同じ", two && two.orbs);
  const t2 = two && await probe(page, 200);
  ok(t2 && near(t2.orbs[0].cx, t2.orbs[1].cx, 0.5) && t2.orbs[0].cx < two.orbs[0].cx, "2 つの玉は一緒に左へ動く", t2 && t2.orbs);
  const arcs2 = two && [...two.ink.clip.matchAll(/M\s*([-\d.]+)[, ]+([-\d.]+)/g)];
  ok(arcs2 && arcs2.length === 2, "きらめきの切り抜きも 2 つの円", two && two.ink.clip);
  await send(page, { type: "orb", on: false });
  await setCfg(page, { ...CFG, orbColor: "#ff4000" });
  await send(page, { type: "orb", on: true });
  const pc = await probe(page, 0);
  ok(pc.ink.color === "rgb(255, 64, 0)", "きらめきの色は設定で変えられる", pc.ink.color);
  await ctx.close();
}
// 大きさの倍率
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, { ...CFG, orbScale: 2 });
  await send(page, { type: "orb", on: true });
  const p = await probe(page, 0);
  ok(p.orbs.length === 1 && near(p.d, (30 * 1.35 + 4) * 2, 1), "玉の大きさの倍率 2 なら、直径はふつうの 2 倍で、玉は 1 つ", { n: p.orbs.length, d: p.d });
  const m = ((p.ink && p.ink.clip === 'none' && p.ink.radius === '50%' && p.ink.overflow === 'hidden') ? [{ left: p.ink.box[0], top: p.ink.box[1] + p.ink.box[2] / 2 }] : null);
  ok(m.length === 1 && near(m[0].left + p.d / 2, p.cx, 1), "きらめきの丸い窓も同じ大きさ", p.ink.clip);
  await send(page, { type: "orb", on: false });
  await setCfg(page, { ...CFG, orbScale: 0.5 });
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout((await probe(page, 0)).dur + 250);
  const q = await probe(page, 0);
  ok(q.orbs.length === 1 && near(q.d, (30 * 1.35 + 4) * 0.5, 1), "倍率 0.5 なら半分の大きさ。ふつうの隙間では 1 つのまま（2 つに分かれない）", { n: q.orbs.length, d: q.d });
  await ctx.close();
}
{
  const wide = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif}p{margin:0 0 70px;width:640px}</style>${Array.from({ length: 12 }, (_, i) => `<p>${i}. ${para}</p>`).join("")}`;
  const { ctx, page } = await openPage(browser, { html: wide, w: 1000, h: 600 });
  await setCfg(page, { ...CFG, orbScale: 2.5 });
  await send(page, { type: "orb", on: true });
  let max = 0;
  for (let i = 0; i < 8; i++) {
    const pr = await probe(page, 0);
    if (!pr) break;
    max = Math.max(max, pr.orbs.length);
    await page.waitForTimeout(pr.dur + 250);
  }
  ok(max === 1, "大きな玉（倍率 2.5）が広い隙間より大きければ、広い隙間でも玉は 1 つ", max);
  await ctx.close();
}
// ブログのような複雑なページ（固定の見出し、横の目次、中央の本文、段ごとに違う字の大きさ）で、きらめきの字が元の字に重なる
{
  const { ctx, page } = await openPage(browser, { file: "blog.html", w: 1100, h: 700 });
  await setCfg(page, { ...CFG, orbSpeed: 150 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "pick", on: true });
  await page.mouse.click(600, 300);
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => {
    const o = __lhmg.orbEl, ink = o.lastChild;
    o.getAnimations({ subtree: true }).forEach((x) => x.pause());
    const real = new Map(), range = document.createRange(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode()); ) for (let i = 0; i < t.nodeValue.length; i++) {
      range.setStart(t, i); range.setEnd(t, i + 1);
      const q = range.getClientRects()[0];
      if (q) real.set(Math.round(q.left + scrollX) + "," + Math.round(q.top + scrollY), { ch: t.nodeValue[i], w: q.width, h: q.height });
    }
    let match = 0, size = 0;
    const gl = [...ink.firstChild.children];
    for (const g of gl) {
      const k = real.get(Math.round(parseFloat(g.style.left)) + "," + Math.round(parseFloat(g.style.top)));
      range.selectNodeContents(g.firstChild);
      const q = range.getClientRects()[0];
      if (k && k.ch === g.textContent) match++;
      if (k && q && Math.abs(q.width - k.w) < 0.6 && Math.abs(q.height - k.h) < 0.6) size++;
    }
    return { n: gl.length, match, size, x: gl.map((g) => parseFloat(g.style.left)) };
  });
  ok(r.n > 10 && r.match === r.n, "きらめきの字は、すべて、同じ位置にある元の字と同じ字", { n: r.n, match: r.match });
  ok(r.size === r.n, "きらめきの字の大きさ（幅・高さ）も元の字と同じ（書体・大きさを写している）", { n: r.n, size: r.size });
  ok(Math.min(...r.x) > 240, "本文をクリックしたので、横の目次の字は含まない", Math.min(...r.x));
  await ctx.close();
}
// クリックで紫の玉モード
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, CFG);
  await page.evaluate(() => { window.__hits = 0; document.addEventListener("mousedown", () => __hits++); document.addEventListener("click", () => __hits++); });
  let s = await send(page, { type: "pick" });
  ok(s.pick && !s.lock && !s.orb && (s.coverage === "top" || s.coverage === "bottom"), "始めると上下モードになり、まだ玉は流れない", s);
  const lines = await page.evaluate(() => {
    const r = [...__lhmg.rects].sort((p, q) => p.y - q.y);
    return [...document.querySelectorAll("p")].slice(0, 2).flatMap((p) => [...p.getClientRects()].length ? [...(() => { const g = document.createRange(); g.selectNodeContents(p.firstChild); return g.getClientRects(); })()].map((q) => ({ top: q.top + scrollY, bottom: q.bottom + scrollY })) : []);
  });
  const L3 = lines[3], L4 = lines[4];
  await page.mouse.click(300, L3.top + (L3.bottom - L3.top) * 0.25);
  let p = await probe(page, 0);
  ok(p && near(p.cy, L3.top + (L3.bottom - L3.top) * 0.25, 2), "行の上半分をクリックすると、その行の上半分から流れる", { cy: p && p.cy, line: L3 });
  ok(await page.evaluate(() => __hits === 0), "クリックはページに届かない");
  await page.mouse.click(300, L3.top + (L3.bottom - L3.top) * 0.8);
  p = await probe(page, 0);
  const gy = (L3.top + (L3.bottom - L3.top) * 0.5 + L4.top + (L4.bottom - L4.top) * 0.5) / 2;
  ok(p && near(p.cy, gy, 2), "行の下半分をクリックすると、その行と次の行の隙間から（もう一度クリックすると、その場所から始め直す）", { cy: p && p.cy, gap: gy });
  const y0 = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 200); await page.waitForTimeout(400);
  ok(await page.evaluate((y) => scrollY > y, y0), "ホイールのスクロールは通る");
  await page.waitForTimeout(p.dur + 300);
  s = await st(page);
  ok(s.orb && s.pick, "1 回流れ終わると、ふつうの紫の玉と同じく下の隙間へ続く", s);
  await page.keyboard.press("Escape");
  s = await st(page);
  ok(!s.pick && !s.orb && s.coverage === "off" && await page.evaluate(() => !__lhmg.orbEl), "Esc で終わり、玉も止まり、マスクもオフ", s);
  s = await send(page, { type: "pick", on: true });
  s = await send(page, { type: "lock", on: true });
  ok(s.lock && !s.pick, "クリック入れ替えモードを始めると、クリックで紫の玉モードは終わる", s);
  s = await send(page, { type: "pick", on: true });
  ok(s.pick && !s.lock, "逆も同じ", s);
  s = await send(page, { type: "set", coverage: "full" });
  ok(!s.pick && s.coverage === "full", "全行モードにすると自動で終わる", s);
  await ctx.close();
}
// きらめきの色の RGB の入力（ポップアップ）→ storage → 走っているきらめきの字、の流れ。stub の storage はページごとなので、ポップアップが保存した値を、そのまま content のページの storage に入れる。
{
  const { stub } = await import("./lib.mjs");
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  const pop = await ctx.newPage();
  await pop.addInitScript(stub);
  await pop.goto("file://" + path.join(root, "src/popup.html"));
  await pop.waitForTimeout(300);
  await setCfg(page, CFG);
  await send(page, { type: "orb", on: true });
  const before = await probe(page, 0);
  await pop.selectOption("#orbKind", "fill"); await pop.dispatchEvent("#orbKind", "change");
  await pop.fill("#orbColorR", "0"); await pop.dispatchEvent("#orbColorR", "change");
  await pop.fill("#orbColorG", "64"); await pop.dispatchEvent("#orbColorG", "change");
  await pop.fill("#orbColorB", "255"); await pop.dispatchEvent("#orbColorB", "change");
  const saved = await pop.evaluate(() => browser.storage.local.get("lhmg").then((r) => r.lhmg));
  ok(saved && saved.orbColor === "#0040ff", "ポップアップの RGB（R 0 G 64 B 255）が #0040ff として storage に保存される", saved && saved.orbColor);
  await page.evaluate((v) => browser.storage.local.set({ lhmg: v }), saved);
  await page.waitForTimeout(200);
  const after = await probe(page, 0);
  ok((await st(page)).orb && after.ink.color === "rgb(0, 64, 255)" && before.ink.color === "rgb(255, 80, 0)", "走っている玉のきらめきの色が、保存の変更でその場で変わる（次の回を待たない）", { before: before.ink.color, after: after && after.ink.color });
  await ctx.close();
}
{
  // 向き（左から右）と、次の行までの間
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, { ...CFG, orbDir: "ltr", orbPause: 1500 });
  await send(page, { type: "orb", on: true });
  const p = await probe(page, 0), pe = await probe(page, p.dur), pm = await probe(page, p.dur / 2);
  ok(pe.cx > p.cx && pm.cx > p.cx && pm.cx < pe.cx, "向きを左から右にすると、左端から右端へ動く", { from: p.cx, mid: pm.cx, to: pe.cx });
  const mm = pm.ink && ((pm.ink && pm.ink.clip === 'none' && pm.ink.radius === '50%' && pm.ink.overflow === 'hidden') ? [{ left: pm.ink.box[0], top: pm.ink.box[1] + pm.ink.box[2] / 2 }] : null);
  ok(mm && near(mm[0].left + pm.d / 2, pm.cx, 1), "左から右でも、きらめきの円は玉と一緒に動く", { clip: mm, orb: pm.cx });
  await page.evaluate(() => __lhmg.orbEl.getAnimations({ subtree: true }).forEach((x) => x.play()));
  await page.waitForTimeout(Math.max(0, p.dur - p.dur / 2) + 400);
  const cov1 = (await st(page)).coverage, kids1 = await page.evaluate(() => __lhmg.orbEl.children.length);
  await page.waitForTimeout(700);
  const cov2 = (await st(page)).coverage, kids2 = await page.evaluate(() => __lhmg.orbEl.children.length);
  ok(kids1 === 0 && kids2 === 0 && cov1 === cov2, "次の行までの間（1500 ms）は、玉が消え、上下も入れ替わらない", { kids1, kids2, cov1, cov2 });
  await page.waitForTimeout(900);
  const kids3 = await page.evaluate(() => __lhmg.orbEl && __lhmg.orbEl.children.length), cov3 = (await st(page)).coverage;
  ok(kids3 > 0 && cov3 !== cov1, "間が過ぎると、上下を入れ替えて次の行の隙間から流れる", { kids3, cov3 });
  await ctx.close();
}

{
  // 色反転の玉: 白い円 + difference。きらめきの字の層は作らず、下の字がそのまま反転する
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, { ...CFG, orbKind: "invert", orbDot: false });
  await send(page, { type: "orb", on: true });
  const p = await probe(page, 0);
  ok(p.bg === "rgb(255, 255, 255)" && (await page.evaluate(() => getComputedStyle(__lhmg.orbEl.firstChild).mixBlendMode)) === "difference" && p.radius === "50%", "色反転の玉は、白い円 + mix-blend-mode: difference", { bg: p.bg });
  ok(p.kids === 1 && !p.ink, "色反転では、きらめきの字の層を作らない（字はそのまま反転）", { kids: p.kids });
  ok(await page.evaluate(() => !__lhmg.orbEl.querySelector(":scope > div > div")), "色反転の玉の中に子要素はない");
  await ctx.close();
}

{
  // 重なり: 2 つの玉が縦に重なる広い隙間（行の間が広い）。重なったところが二重に反転して元に戻らない
  const wide = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/130px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0;width:640px}</style>${Array.from({ length: 6 }, (_, i) => `<p>${i}. 日本語の長い段落です。</p>`).join("")}`;
  // 玉の要素の数と、1 つ目の要素の中の円の中心の高さ（円の和の要素なら 2 つ）と直径
  const sample = (page) => page.evaluate(() => { const o = __lhmg.orbEl, ks = o ? [...o.children] : [], q = ks[0] && ks[0].getBoundingClientRect(), d = q ? q.width : 0; return { n: ks.length, d, tops: q ? (q.height > d * 1.05 ? [q.top + d / 2, q.bottom - d / 2] : [q.top + d / 2]) : [], clip: ks.map((k) => k.style.clipPath), cov: __lhmg.state().coverage }; });
  for (const dpr of [1, 1.5, 2]) {
    // 上下の半円: 重なる 2 つの玉を同時に流し、中心の真ん中の線で切り分ける
    const { ctx, page } = await openPage(browser, { html: wide, w: 800, h: 520, dpr });
    await setCfg(page, { ...CFG, orbKind: "invert", orbOverlap: "half", orbScale: 2, orbSpeed: 300 });
    await send(page, { type: "orb", on: true });
    let info = await sample(page);
    for (let i = 0; i < 200 && info.tops.length < 2; i++) { await page.waitForTimeout(40); info = await sample(page); }
    ok(info.n === 1, "上下の半円: 広い隙間では 2 つの円を 1 つの形にして同時に流す", info);
    const dist = info.tops[1] - info.tops[0];
    ok(dist < info.d && dist > 0, "この隙間では 2 つの玉が実際に重なる（中心の間隔 < 直径）", { dist, d: info.d });
    ok(info.n === 1 && info.clip[0].startsWith("path("), "2 つの円は 1 つの要素（円の和の clip-path）になる", info.clip);
    await page.evaluate(() => __lhmg.orbEl.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = x.effect.getTiming().duration * 0.5; }));
    await page.waitForTimeout(250);
    const geo = await page.evaluate(() => { const r = __lhmg.orbEl.firstChild.getBoundingClientRect(); return { cx: r.left + r.width / 2 }; });
    const ymid = (info.tops[0] + info.tops[1]) / 2; 
    const col = await pixels(page, await page.screenshot(), Array.from({ length: 41 * dpr }, (_, i) => [(geo.cx) * dpr, (ymid - 20) * dpr + i]));
    ok(col.every((c) => c[0] < 8 && c[1] < 8 && c[2] < 8), `重なりの真ん中の付近（上下 20 px を実画素 1 つずつ。画面の倍率 ${dpr}）は、白い背景が 1 回だけ反転して黒（二重に反転して白に戻らない。切り分けの線にも継ぎ目がない）`, { col: col.slice(0, 4), ymid });
    await page.screenshot({ path: `/tmp/overlap-half-${dpr}.png` });
    // 対照: 同じ 2 つの円を別々の要素にして重ねると、重なりは二重に反転して白に戻る（この確認が効くことを確かめる）
    await page.evaluate(() => {
      const o = __lhmg.orbEl, k = o.firstChild, q = k.getBoundingClientRect(), D = q.width;
      k.style.setProperty("clip-path", "none", "important"); k.style.setProperty("background", "transparent", "important"); k.style.setProperty("mix-blend-mode", "normal", "important");
      for (const top of [q.top, q.bottom - D]) {
        const c = document.createElement("div");
        c.style.cssText = `all:initial;position:fixed;left:${q.left}px;top:${top}px;width:${D}px;height:${D}px;border-radius:50%;background:#fff;mix-blend-mode:difference;z-index:2147483646`;
        o.appendChild(c);
      }
    });
    await page.waitForTimeout(250);
    const [c2] = await pixels(page, await page.screenshot(), [[geo.cx * dpr, ymid * dpr]]);
    ok(c2[0] > 247, "（対照）切り分けなしで重ねると、重なりは白に戻る", c2);
    await page.screenshot({ path: `/tmp/overlap-double-${dpr}.png` });
    await ctx.close();
  }
  {
    // 2 回に分ける: 同じ隙間を、上の玉、下の玉の順に別々に流す。同時には 1 つしか出ない
    const { ctx, page } = await openPage(browser, { html: wide, w: 800, h: 520 });
    await setCfg(page, { ...CFG, orbKind: "invert", orbOverlap: "split", orbScale: 2, orbSpeed: 1500 });
    await send(page, { type: "orb", on: true });
    const seq = [], t0 = Date.now();
    let maxKids = 0;
    while (Date.now() - t0 < 9000 && seq.length < 6) {
      const r = await sample(page);
      maxKids = Math.max(maxKids, r.n);
      const y = r.n ? Math.round(r.tops[0]) : null, last = seq.at(-1);
      if (y !== null && (!last || last.y !== y)) seq.push({ y, cov: r.cov });
      await page.waitForTimeout(30);
    }
    const pair = seq.findIndex((q, i) => i > 0 && q.cov === seq[i - 1].cov && q.y > seq[i - 1].y);
    ok(maxKids === 1 && pair > 0, "2 回に分ける: 同時に出る玉は常に 1 つ。同じ上下の向きのまま、上の玉のあとに下の玉が流れる", { maxKids, seq });
    await ctx.close();
  }
}

{
  // 中心の点: 玉の中心に 5px の点。色反転でも色指定でも、赤に白の縁で見える
  for (const kind of ["invert", "fill"]) {
    const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
    await setCfg(page, { ...CFG, orbKind: kind, orbDot: true });
    await send(page, { type: "orb", on: true });
    await page.evaluate(() => __lhmg.orbEl.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = x.effect.getTiming().duration * 0.5; }));
    await page.waitForTimeout(250);
    const g = await page.evaluate(() => { const kids = [...__lhmg.orbEl.children], dot = kids.at(-1), orb = kids[0], a = dot.getBoundingClientRect(), b = orb.getBoundingClientRect(); return { n: kids.length, dw: a.width, dcx: a.left + a.width / 2, dcy: a.top + a.height / 2, ocx: b.left + b.width / 2, ocy: b.top + b.height / 2, bg: getComputedStyle(dot).backgroundColor, z: dot.style.zIndex }; });
    ok(g.dw === 5 && Math.abs(g.dcx - g.ocx) < 0.6 && Math.abs(g.dcy - g.ocy) < 0.6 && g.bg === "rgb(255, 0, 0)" && g.z === "2147483646", `${kind === "invert" ? "色反転" : "色指定"}の玉: 点は玉の中心にあり、玉と一緒に動く`, g);
    const [c] = await pixels(page, await page.screenshot(), [[g.dcx, g.dcy]]);
    ok(c[0] > 200 && c[1] < 60 && c[2] < 60, `${kind === "invert" ? "色反転" : "色指定"}の玉の上でも点が赤く見える`, c);
    await page.screenshot({ path: `/tmp/dot-${kind}.png`, clip: { x: Math.max(0, g.dcx - 80), y: Math.max(0, g.dcy - 40), width: 160, height: 80 } });
    await ctx.close();
  }
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 330 });
  await setCfg(page, { ...CFG, orbKind: "invert" });
  await send(page, { type: "orb", on: true });
  ok(await page.evaluate(() => __lhmg.orbEl.children.length) === 1, "点の設定がオフなら、点は出ない");
  await ctx.close();
}

await browser.close();
console.log(`\n${n - fails}/${n} ok`);
process.exit(fails ? 1 : 0);

