// 1.0.110 と 1.0.111 の確認: 全行隠しの重ねが残らないこと、半行ずつ＋全行隠しの間、進み方＋軽量＋全行隠しの幕、measure() の走査が 1 回であること。
// 使い方: node tests/regression.mjs
import { firefox, openPage, send, setCfg } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log((c ? "OK  " : "FAIL") + "  " + msg + (info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 1500))); };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = "<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px 'Noto Sans CJK JP',sans-serif;background:#fff;color:#000}p{margin:0;width:640px}</style>" + Array.from({ length: 40 }, (_, i) => "<p>" + i + ". " + para + para + "</p>").join("");
const browser = await firefox.launch();

async function start(cfg, opt = {}) {
  const { ctx, page } = await openPage(browser, { html, w: opt.w || 1000, h: opt.h || 600, dpr: opt.dpr || 1 });
  await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#006080", ratio: 50, orbSpeed: 300, orbPause: 0, orbZoom: true, ...cfg });
  await page.evaluate(() => { const L = LineHalfMaskLines, orig = L.collectLines; window.__scans = 0; L.collectLines = function (...a) { window.__scans++; return orig.apply(this, a); }; });
  await send(page, { type: "set", coverage: "bottom" });
  return { ctx, page };
}
// 重ね（restEl）: 窓でも玉でもない、clip-path で切り抜いた html の直下の要素。印（句点）の重ねは clip-path を持たない。
const restCount = (page) => page.evaluate(() => [...document.documentElement.children].filter((e) => e !== __lhmg.host && e !== __lhmg.orbEl && e.style.clipPath).length);
const moving = (page) => page.evaluate(() => !!(__lhmg.orbEl && __lhmg.orbEl.children.length));
async function waitRest(page) {
  for (let i = 0; i < 60; i++) { if ((await restCount(page)) > 0 && (await moving(page))) return true; await page.waitForTimeout(50); }
  return false;
}
// 玉の大きさ D を、本体と同じ決め方（画面の中の行の高さの中央値から）で出す
const dOf = "(() => { const rows = new Map(); for (const l of LineHalfMaskLines.collectLines(() => false)) { if (!rows.has(l.row)) rows.set(l.row, []); rows.get(l.row).push(l); } const hs = [...rows.values()].map((ls) => ls.reduce((a, l) => a + l.bottom - l.top, 0) / ls.length).sort((a, b) => a - b); return Math.round(hs[hs.length >> 1] * 1.35 + 4); })()";

// 1. 全行隠しの玉が動いているあいだに作り直しが起きても、重ね（restEl）が残らない
{
  const { ctx, page } = await start({ orbAll: true, orbSpeed: 150 });
  const kids0 = await page.evaluate(() => document.documentElement.children.length);
  await send(page, { type: "orb", on: true });
  ok(await waitRest(page), "全行隠し: 玉が動くと重ねが出る", { rest: await restCount(page) });
  const kidsOn = await page.evaluate(() => document.documentElement.children.length);
  const check = async (label) => {
    await page.waitForTimeout(900);
    const rest = await restCount(page), kids = await page.evaluate(() => document.documentElement.children.length);
    ok(rest <= 1 && kids <= kidsOn, label + "のあと、古い重ねが残らない", { rest, kids, kidsOn });
  };
  await page.setViewportSize({ width: 900, height: 560 });
  await check("画面サイズ変更");
  await page.evaluate(() => dispatchEvent(new Event("resize")));   // 倍率（devicePixelRatio）の変化も、同じ作り直し（onResize）を通る
  await check("倍率の変化と同じ作り直し");
  await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#006080", ratio: 50, orbSpeed: 150, orbPause: 0, orbZoom: true, orbAll: true, orbScale: 1.2 });
  await check("設定変更");
  await send(page, { type: "orb", on: false });
  await page.waitForTimeout(500);
  const rest = await restCount(page), kids = await page.evaluate(() => document.documentElement.children.length);
  ok(rest === 0 && kids <= kids0 + 2, "玉を止めたあと、重ねは残らない", { rest, kids, kids0 });
  await ctx.close();
}
// 1b. 倍率（devicePixelRatio）2 で開いた画面でも同じ
{
  const { ctx, page } = await start({ orbAll: true, orbSpeed: 150 }, { dpr: 2 });
  await send(page, { type: "orb", on: true });
  await waitRest(page);
  await page.evaluate(() => dispatchEvent(new Event("resize")));
  await page.waitForTimeout(900);
  ok((await restCount(page)) === 1, "倍率 2 でも、作り直しのあと重ねは 1 つだけ", { rest: await restCount(page), dpr: await page.evaluate(() => devicePixelRatio) });
  await ctx.close();
}

// 2. 半行ずつ＋全行隠し: 1 回目と 2 回目のあいだの間も、2 回目のあとの間も、全ての行を覆う
{
  const { ctx, page } = await start({ orbAll: true, orbHalf: true, orbSpeed: 600, orbPause: 700 }, { h: 400 });
  await send(page, { type: "orb", on: true });
  const log = []; const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    const s = await page.evaluate(() => {
      const m = __lhmg.orbEl && __lhmg.orbEl.children[0], q = m && m.getBoundingClientRect();
      const rest = [...document.documentElement.children].some((e) => e !== __lhmg.host && e !== __lhmg.orbEl && e.style.clipPath);
      // 画面の下の縁で切れた行は 26 px 以下になりうるので、1 つまでは許す
      return { cy: q ? Math.round(q.top + q.height / 2 + scrollY) : null, full: __lhmg.rects.filter((r) => r.h > 26).length >= __lhmg.rects.length - 1 && __lhmg.rects.some((r) => r.h > 26), rest };
    });
    s.t = Date.now() - t0;
    log.push(s);
    if (!(await send(page, { type: "get" })).orb && log.length > 5) break;
    await page.waitForTimeout(20);
  }
  const segs = [];
  for (const s of log) {
    const last = segs[segs.length - 1];
    if (last && (s.cy === null) === last.gap) last.items.push(s); else segs.push({ gap: s.cy === null, items: [s] });
  }
  const passes = segs.filter((g) => !g.gap).map((g) => ({ cy: g.items[Math.floor(g.items.length / 2)].cy, rest: g.items.some((s) => s.rest) }));
  const gaps = segs.filter((g) => g.gap && g.items.length > 3).map((g) => ({ full: g.items.slice(1, -1).every((s) => s.full && !s.rest), ms: g.items[g.items.length - 1].t - g.items[0].t }));
  const paired = passes.length >= 4 && passes[0].cy === passes[1].cy && passes[2].cy === passes[3].cy;
  ok(paired, "半行ずつ＋全行隠し: 同じ隙間を 2 回ずつ流れる", passes.slice(0, 4));
  ok(passes.length >= 2 && passes[0].rest && passes[1].rest, "半行ずつ＋全行隠し: 流れているあいだは重ねが出る", passes.slice(0, 4));
  ok(paired && gaps.length >= 1 && gaps[0].full, "1 回目と 2 回目のあいだの間は、重ねも玉もなく、全ての行が覆われる", gaps.slice(0, 4));
  ok(paired && gaps.length >= 2 && gaps[1].full, "2 回目のあと、次の行までの間も、全ての行が覆われる", gaps.slice(0, 4));
  await ctx.close();
}

// 3. 進み方（下へ・上へ・文単位）＋軽量＋全行隠し: 幕の窓の幅が D
for (const orbOrder of ["down", "up", "sentence"]) {
  const { ctx, page } = await start({ orbLite: true, orbAll: true, orbOrder, orbSpeed: 200 }, { h: 700 });
  await send(page, { type: "orb", on: true });
  let s = null;
  for (let i = 0; i < 60 && !s; i++) {
    await page.waitForTimeout(50);
    s = await page.evaluate("(D => { const m = __lhmg.orbEl && __lhmg.orbEl.children[0]; const rest = [...document.documentElement.children].find((e) => e !== __lhmg.host && e !== __lhmg.orbEl && e.style.clipPath); if (!m || !rest) return null; const cs = [...rest.querySelectorAll('div')].filter((d) => d.getAnimations().length).map((d) => d.getBoundingClientRect()).sort((a, b) => a.left - b.left); if (cs.length !== 2) return null; const q = m.getBoundingClientRect(); return { D, width: cs[1].left - cs[0].right, mx: q.left + q.width / 2, mid: (cs[0].right + cs[1].left) / 2, curtains: cs.length }; })(" + dOf + ")");
  }
  ok(s && s.curtains === 2 && Math.abs(s.width - s.D) <= 2 && Math.abs(s.mid - s.mx) < 3, orbOrder + "＋軽量＋全行隠し: 左右 2 枚の幕で、窓の幅は D（±2 px）、真ん中に印", s);
  await ctx.close();
}

// 4. 玉が動いているあいだ、measure() 1 回につき collectLines は 1 回
for (const [label, cfg] of [["通常", {}], ["軽量", { orbLite: true }], ["全行隠し", { orbAll: true }], ["軽量＋全行隠し", { orbLite: true, orbAll: true }], ["句点 A・B", { pa: true, pb: true }], ["文単位", { orbOrder: "sentence" }]]) {
  const { ctx, page } = await start({ orbSpeed: 150, ...cfg });
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(700);
  const counts = [];
  for (let i = 0; i < 3; i++) {
    counts.push(await page.evaluate(() => { const a = window.__scans; __lhmg.measure(); return window.__scans - a; }));
    await page.waitForTimeout(200);
  }
  ok((await moving(page)) && counts.every((c) => c === 1), label + ": 玉が動いているあいだ、measure() 1 回の collectLines は 1 回", counts);
  await ctx.close();
}


// 5. 1.0.111: 単色モードでは縞の動きを止める（画面の大きさの板、will-change なし、アニメーションなし）。縞に戻す・全行・全画面では縞の動きが始まる
const plate = (page) => page.evaluate(() => { const st = __lhmg.host && __lhmg.host.firstChild.firstChild; return st ? { inset: st.style.inset, left: st.style.left, wc: st.style.willChange, anims: st.getAnimations().length, big: st.offsetWidth > innerWidth || st.offsetHeight > innerHeight, bg: getComputedStyle(st).backgroundColor } : null; });
{
  const base = { solid: true, sc: "#006080" };
  const { ctx, page } = await start(base);
  await page.waitForTimeout(300);
  let p = await plate(page);
  ok(p && p.inset === "0px" && p.wc !== "transform" && p.anims === 0 && !p.big, "単色モード: 板は画面の大きさ（inset: 0）で、will-change も縞のアニメーションもない", p);
  const steps = [
    ["単色から縞へ", { solid: false }, true], ["縞から単色へ", { solid: true }, false],
    ["単色のまま全行へ", { solid: true }, true, { type: "set", coverage: "full" }], ["全行から上下へ戻す", { solid: true }, false, { type: "set", coverage: "bottom" }],
    ["単色のまま全画面へ", { solid: true }, true, { type: "fullscreen", on: true }], ["全画面を終える", { solid: true }, false, { type: "fullscreen", on: false }],
  ];
  for (const [label, c, stripe, msg] of steps) {
    await setCfg(page, { speed: 0, rot: false, solid: true, sc: "#006080", ratio: 50, orbSpeed: 300, orbPause: 0, orbZoom: true, ...c });
    if (msg) await send(page, msg);
    await page.waitForTimeout(400);
    p = await plate(page);
    ok(p && (stripe ? p.anims > 0 && p.big && p.wc === "transform" : p.anims === 0 && !p.big && p.inset === "0px"), label + (stripe ? ": 縞の板と縞のアニメーションが始まる" : ": 縞のアニメーションが止まり、画面の大きさの板に戻る"), p);
  }
  await ctx.close();
}

// 6. 1.0.111: 全行隠し＋縞モードでは、重ね（restEl）に縞の板の写しがあり、板と開始時刻がそろっている。単色モードでは写しがない
const restInfo = (page) => page.evaluate(() => {
  const st = __lhmg.host.firstChild.firstChild, rest = [...document.documentElement.children].find((e) => e !== __lhmg.host && e !== __lhmg.orbEl && e.style.clipPath);
  if (!rest) return null;
  const cps = [...rest.querySelectorAll("div")].filter((d) => getComputedStyle(d).backgroundImage.includes("linear-gradient"));
  const src = st.getAnimations().map((a) => a.startTime), tf = (e) => getComputedStyle(e).transform + "|" + getComputedStyle(e).backgroundImage;
  return { copies: cps.length, synced: cps.length > 0 && cps.every((c) => c.getAnimations().length === src.length && c.getAnimations().every((a, i) => a.startTime === src[i])), same: cps.length > 0 && cps.every((c) => tf(c) === tf(st)), flat: [...rest.querySelectorAll("div")].some((d) => getComputedStyle(d).backgroundColor === "rgb(0, 96, 128)") };
});
for (const [label, cfg] of [["通常", {}], ["軽量", { orbLite: true }]]) {
  for (const solid of [false, true]) {
    const { ctx, page } = await start({ ...cfg, orbAll: true, solid, sc: "#006080", orbSpeed: 100 });
    await send(page, { type: "orb", on: true });
    ok(await waitRest(page), label + (solid ? "・単色" : "・縞") + "＋全行隠し: 重ねが出る");
    await page.waitForTimeout(300);
    const s = await restInfo(page);
    ok(s && (solid ? s.copies === 0 && s.flat : s.copies > 0 && s.synced && s.same), label + (solid ? "・単色＋全行隠し: 重ねは単色の板で、縞の写しはない" : "・縞＋全行隠し: 重ねに縞の板の写しがあり、板と同じ見た目・同じ開始時刻で動く"), s);
    await ctx.close();
  }
}

await browser.close();
console.log((n - fails) + "/" + n);
process.exit(fails ? 1 : 0);
