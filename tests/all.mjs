// 全行を隠して、玉のところだけ見せるモード（orbAll）の確認。1.0.105: 円の中は通常どおり行の半分だけ見え、穴は clip-path ではなく transform で動く。
// 使い方: node tests/all.mjs
import { firefox, openPage, send, setCfg } from './lib.mjs';

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'}  ${msg}${info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 300)}`); };
const para = '日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。';
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#c00}p{margin:0;width:760px}</style>${Array.from({ length: 30 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join('')}</style>`;
const browser = await firefox.launch();

// 画面の画素から、玉の円の外と中で、行の帯ごとに縞・黒（重ね）に覆われている割合を数える
async function look(page) {
  const shot = (await page.screenshot()).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, k = c.width / innerWidth;
    const px = (x, y) => { const i = (Math.round(y * k) * c.width + Math.round(x * k)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const dark = (p) => p[0] + p[1] + p[2] < 200;
    const inked = (p) => (p[0] > 150 && p[1] < 100 && p[2] < 100) || (p[0] < 100 && p[1] > 150 && p[2] > 150);   // 赤い字と、色反転の玉の中の水色の字（単色の板 #006080 は含めない）
    const rects = __lhmg.rects.map((r) => ({ ...r, x: r.x - scrollX, y: r.y - scrollY }));
    const rest = [...document.documentElement.children].find((e) => e !== __lhmg.host && e.style.clipPath && e.style.zIndex === '2147483647');
    // 行全体: 窓の帯（半分）と、重ねの全行の帯
    const full = rest ? [...rest.style.clipPath.matchAll(/M\s*([-\d.]+)[, ]+([-\d.]+)\s*h\s*([-\d.]+)\s*v\s*([-\d.]+)/g)].map((m) => ({ x: +m[1] - scrollX, y: +m[2] - scrollY, w: +m[3], h: +m[4] })) : rects;
    const o = __lhmg.orbEl, orb = o && [...o.children].find((e) => !e.firstChild && e.style.width !== '5px');
    const q = orb && orb.getBoundingClientRect();
    const inOrb = (x, y) => q && Math.hypot(x - (q.left + q.width / 2), y - (q.top + q.height / 2)) < q.width / 2 - 3;
    const outOrb = (x, y) => !q || Math.hypot(x - (q.left + q.width / 2), y - (q.top + q.height / 2)) > q.width / 2 + 3;
    const count = (list, pred) => { let t = 0, dk = 0, ink = 0, sc = 0; for (const r of list) for (let y = r.y + 2; y < r.y + r.h - 2; y += 1) for (let x = r.x + 2; x < r.x + r.w - 2; x += 1) {
      if (y < 0 || y >= innerHeight || !pred(x, y)) continue; const p = px(x, y); t++; if (dark(p)) dk++; if (inked(p)) ink++; if (p[0] < 30 && Math.abs(p[1] - 96) < 30 && Math.abs(p[2] - 128) < 30) sc++; } return { t, dark: dk / Math.max(1, t), ink: ink / Math.max(1, t), solid: sc / Math.max(1, t) }; };
    // 円の中で、窓の帯（隠す半分）と、行全体のうち窓でない部分（見える半分）
    const masked = count(rects, inOrb);
    const visible = count(full.flatMap((f) => { const cut = rects.filter((r) => r.x < f.x + f.w && r.x + r.w > f.x && r.y < f.y + f.h - 1 && r.y + r.h > f.y + 1);
      if (!cut.length) return [f]; const top = Math.min(...cut.map((r) => r.y)), bot = Math.max(...cut.map((r) => r.y + r.h));
      return [{ ...f, h: top - f.y }, { ...f, y: bot, h: f.y + f.h - bot }].filter((r) => r.h > 4); }), inOrb);
    const outside = count(full, outOrb);
    const anims = document.getAnimations().map((a) => a.effect.getKeyframes().some((f) => 'clipPath' in f));
    const box = rest && rest.firstChild, ba = box && box.getAnimations()[0], oa = orb && orb.getAnimations()[0];
    return { rects: rects.length, fullRects: rects.filter((r) => r.h > 26).length, rest: !!rest, orb: !!q, outside: outside.dark, outsideInk: outside.ink, outsideSolid: outside.solid, inMasked: masked.dark, inMaskedSolid: masked.solid, inVisible: visible.dark, inVisibleInk: visible.ink,
      clipAnims: anims.filter(Boolean).length, boxTransform: !!ba && ba.effect.getKeyframes().every((f) => !('clipPath' in f)) && ba.effect.getKeyframes().some((f) => 'transform' in f),
      sync: !!(ba && oa) && ba.startTime === oa.startTime && ba.effect.getTiming().duration === oa.effect.getTiming().duration,
      dx: ba && oa ? Math.abs((box.getBoundingClientRect().left - (parseFloat(box.style.left) || 0)) - orb.getBoundingClientRect().left) : null,   // 縞のときは箱を上下左右に広げている（left が負）ので、そのぶん戻して穴の左端を出す
      red: [...document.documentElement.children].some((e) => e !== __lhmg.orbEl && [...e.children].some((c) => c.style.background === 'rgb(255, 0, 0)' || c.style.color === 'rgb(255, 0, 0)')) };
  }, shot);
}
async function start(cfg, w = 1000, h = 420) {
  const { ctx, page } = await openPage(browser, { html, w, h });
  await setCfg(page, { speed: 0, rot: false, ratio: 50, ...cfg });
  await send(page, { type: 'set', coverage: 'bottom' });
  return { ctx, page };
}

// 1. 既定はオフ。オフなら、これまでどおり行の半分だけ覆う
{
  const { ctx, page } = await start({});
  await send(page, { type: 'orb', on: true });
  await page.waitForTimeout(800);
  const s = await look(page);
  ok(!s.rest && s.fullRects === 0 && s.outside < 0.6, 'オフ（既定）では、重ねはなく、行の半分だけ覆う', s);
  await ctx.close();
}

// 2. オン: 円の外は全ての行が隠れ、円の中は通常どおり行の半分だけ見える。穴は transform で動き、玉と同時に始まる
for (const kind of ['fill', 'invert']) {
  const { ctx, page } = await start({ orbAll: true, orbKind: kind, orbSpeed: 150 });
  await send(page, { type: 'orb', on: true });
  await page.waitForTimeout(900);
  const s = await look(page);
  ok(s.rest && s.fullRects === 0, kind + ': 玉が動いているあいだ、窓は通常どおり行の半分', s);
  ok(s.outsideInk < 0.005, kind + ': 円の外は、全ての行が隠れている（字が見えない）', s);
  ok((s.inMasked > 0.3 && s.inMasked < 0.7) || s.inMaskedSolid > 0.97, kind + ': 円の中でも、隠す側の半分は縞（単色モードなら板の色）で覆われている', s);
  ok(s.inVisible < 0.25 || (kind === 'invert' && s.inVisible < 0.97), kind + ': 円の中の、見える側の半分は見えている', s);
  ok(s.clipAnims === 0 && s.boxTransform && s.sync, kind + ': clip-path のアニメーションはなく、穴は transform で玉と同時に動く', s);
  ok(s.dx !== null && s.dx < 1, kind + ': 穴の箱と玉の横の位置がぴったり合う', s);
  await ctx.close();
}

// 3. 玉が動いていないとき（玉モードでない）は、全ての行が覆われたまま。句点の印も隠れる
{
  const { ctx, page } = await start({ orbAll: true, pa: true, pb: true });
  await page.waitForTimeout(400);
  const s = await look(page);
  ok(!s.rest && s.fullRects === s.rects && s.outside > 0.45, '玉モードでなくても、オンなら全ての行を覆う', s);
  const z = await page.evaluate(() => [...document.documentElement.children].filter((e) => [...e.children].some((c) => c.style.color === 'rgb(255, 0, 0)')).map((e) => e.style.zIndex));
  ok(z.length === 1 && z[0] === '2147483646', '句点の印は、窓の下（z-index を 1 つ下）に置く', z);
  await send(page, { type: 'orb', on: true });
  await page.waitForTimeout(700);
  await send(page, { type: 'orb', on: false });
  await page.waitForTimeout(400);
  const t = await look(page);
  ok(!t.rest && t.fullRects === t.rects, '玉を止めると、重ねは消えて全ての行が覆われたまま', t);
  await ctx.close();
}

// 4. 次の行までの間は、玉が消えて、全ての行が覆われる
{
  const { ctx, page } = await start({ orbAll: true, orbSpeed: 1500, orbPause: 1500 });
  await send(page, { type: 'orb', on: true });
  let seen = null;
  for (let i = 0; i < 80 && !seen; i++) {
    await page.waitForTimeout(50);
    const s = await look(page);
    if (!s.orb && i > 3) seen = s;
  }
  ok(seen && !seen.rest && seen.fullRects === seen.rects, '次の行までの間は、重ねも玉もなく、全ての行が覆われる', seen);
  await ctx.close();
}

// 5. 半行ずつモードと組み合わせても同じ
{
  const { ctx, page } = await start({ orbAll: true, orbHalf: true, orbSpeed: 150 });
  await send(page, { type: 'orb', on: true });
  await page.waitForTimeout(900);
  const s = await look(page);
  ok(s.rest && s.outsideInk < 0.005 && ((s.inMasked > 0.3 && s.inMasked < 0.7) || s.inMaskedSolid > 0.97) && s.inVisible < 0.25, '半行ずつモードでも、円の外は全行が隠れ、円の中は行の半分だけ見える', s);
  await ctx.close();
}
// 6. 単色モードでも同じ。重ねは単色の板で、縞の写しはない
{
  const { ctx, page } = await start({ orbAll: true, solid: true, sc: '#006080', orbSpeed: 150 });
  await send(page, { type: 'orb', on: true });
  await page.waitForTimeout(900);
  const s = await look(page);
  const copies = await page.evaluate(() => { const rest = [...document.documentElement.children].find((e) => e !== __lhmg.host && e.style.clipPath && e.style.zIndex === '2147483647'); return rest ? [...rest.querySelectorAll('*')].filter((e) => getComputedStyle(e).backgroundImage.includes('linear-gradient')).length : -1; });
  ok(s.rest && s.outsideInk < 0.005 && s.outsideSolid > 0.97 && s.inMaskedSolid > 0.97 && copies === 0, '単色モード: 円の外は全行が単色の板で隠れ、重ねに縞の写しはない', { ...s, copies });
  await ctx.close();
}
await browser.close();
console.log((n - fails) + '/' + n);
process.exit(fails ? 1 : 0);
