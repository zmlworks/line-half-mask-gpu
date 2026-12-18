// 重なった文字色（きらめき）の確認（1.0.106）: 丸い窓が玉と一緒に動き、写した字が元の字と 1px 未満で重なり、玉の中の字がきらめきの色になること。
// 使い方: node tests/ink.mjs
import { firefox, openPage, send, setCfg } from './lib.mjs';

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'}  ${msg}${info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 400)}`); };
const para = '日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。';
const page1 = (extra = '') => `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0;width:760px}${extra}</style>${Array.from({ length: 40 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join('')}`;
const blank = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0;width:900px;display:flex;justify-content:space-between}</style>${Array.from({ length: 40 }, (_, i) => `<p><span>${i}. 左のはしの文です。</span><span>右のはしの文です。</span></p>`).join('')}`;
const browser = await firefox.launch();

// 玉と丸い窓の位置、写した字と元の字のずれ、玉の中のきらめき色の画素
async function check(page, dpr) {
  // 画面と位置を同じ瞬間にする。動き始めたかは、止める前に見る（止めたあとの playState では分からない）
  const started = await page.evaluate(() => {
    const o = __lhmg.orbEl, ink = o && [...o.children].find((e) => e.firstChild);
    const st = ink ? ink.getAnimations().map((a) => a.playState === 'running' || a.playState === 'finished') : [];
    if (o) o.getAnimations({ subtree: true }).forEach((a) => a.pause());
    return st.length > 0 && st.every(Boolean);
  });
  const shot = (await page.screenshot()).toString('base64');
  return page.evaluate(async ([b64, dpr, started]) => {
    const o = __lhmg.orbEl;
    if (!o) return { orb: false };
    o.getAnimations({ subtree: true }).forEach((a) => a.pause());
    const orb = [...o.children].find((e) => !e.firstChild && e.style.width !== '5px');
    const ink = [...o.children].find((e) => e.firstChild);
    if (!orb || !ink) return { orb: !!orb, ink: !!ink };
    const q = orb.getBoundingClientRect(), w = ink.getBoundingClientRect();
    const range = document.createRange(), real = [];
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = tw.nextNode()); ) for (let i = 0; i < t.nodeValue.length; i++) { range.setStart(t, i); range.setEnd(t, i + 1); const r = range.getClientRects()[0]; if (r) real.push({ ch: t.nodeValue[i], l: r.left, t: r.top }); }
    let cnt = 0, worst = 0, miss = 0;
    for (const c of ink.firstChild.children) {
      const r = c.getBoundingClientRect();
      if (r.right < q.left - 2 || r.left > q.right + 2 || r.bottom < q.top - 2 || r.top > q.bottom + 2) continue;
      cnt++;
      const m = real.find((p) => p.ch === c.textContent && Math.abs(p.l - r.left) < 30 && Math.abs(p.t - r.top) < 30);
      if (!m) { miss++; continue; }
      worst = Math.max(worst, Math.abs(m.l - r.left), Math.abs(m.t - r.top));
    }
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height).data, k = cv.width / innerWidth;
    const cx = q.left + q.width / 2, cy = q.top + q.height / 2, R = q.width / 2;
    let inside = 0, orangeIn = 0, orangeOut = 0;
    for (let y = 0; y < innerHeight; y += 0.5) for (let x = 0; x < innerWidth; x += 0.5) {
      const i = (Math.round(y * k) * cv.width + Math.round(x * k)) * 4, p = [d[i], d[i + 1], d[i + 2]];
      const orange = p[0] > 150 && p[1] > 30 && p[1] < 170 && p[2] < 110 && p[0] - p[2] > 80;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist < R - 2) { inside++; if (orange) orangeIn++; } else if (dist > R + 3 && orange) orangeOut++;
    }
    return { orb: true, ink: true, started, dx: +(w.left - q.left).toFixed(2), dy: +(w.top - q.top).toFixed(2), dw: +(w.width - q.width).toFixed(2),
      clones: cnt, miss, worst: +worst.toFixed(2), orangeIn, orangeOut, cx: +cx.toFixed(1) };
  }, [shot, dpr, started]);
}
const good = (s) => s.orb && s.ink && s.started && Math.abs(s.dx) < 1 && Math.abs(s.dy) < 1 && s.clones > 0 && s.miss === 0 && s.worst < 1 && s.orangeIn > 5 && s.orangeOut <= 40;

const cases = [
  ['通常（新しい既定: 単色、玉 1.7 倍）', page1(), { solid: true, orbScale: 1.7 }, 1.5, 2200, 0],
  ['縞、玉 1 倍', page1(), { solid: false, orbScale: 1 }, 1, 2200, 0],
  ['全行を隠すモード', page1(), { solid: true, orbScale: 1.7, orbAll: true }, 1.5, 2200, 0],
  ['全行を隠すモード、縞', page1(), { solid: false, orbScale: 1.7, orbAll: true }, 1, 2200, 0],
  ['スクロール後', page1(), { solid: true, orbScale: 1.7 }, 1.5, 2200, 600],
  ['スクロール後、全行を隠すモード', page1(), { solid: true, orbScale: 1.7, orbAll: true }, 1.5, 2200, 600],
  ['半行ずつモード', page1(), { solid: true, orbScale: 1.7, orbHalf: true }, 1.5, 2200, 0],
  ['dpr 2（ページ拡大）', page1(), { solid: true, orbScale: 1.7 }, 2, 2200, 0],
  ['左から右', page1(), { solid: true, orbScale: 1.7, orbDir: 'ltr' }, 1.5, 2200, 0],
  ['色反転＋文字色を指定', page1(), { solid: true, orbScale: 1.7, orbKind: 'invert', orbInk: true }, 1.5, 2200, 0],
];
for (const [name, html, cfg, dpr, wait, scroll] of cases) {
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 480, dpr });
  await setCfg(page, { speed: 0, rot: false, ...cfg });
  await send(page, { type: 'set', coverage: 'bottom' });
  await send(page, { type: 'orb', on: true });
  await page.waitForTimeout(wait);
  if (scroll) { await page.evaluate((y) => scrollBy(0, 24)); await page.waitForTimeout(300); }
  const s = await check(page, dpr);
  ok(good(s), name + ': 丸い窓が玉と重なり、写した字は元の字と 1px 未満で一致し、玉の中だけ字がきらめきの色になる', s);
  await ctx.close();
}

// 空白を飛ぶ: 飛んだあと
{
  const { ctx, page } = await openPage(browser, { html: blank, w: 1000, h: 480, dpr: 1.5 });
  await setCfg(page, { speed: 0, rot: false, solid: true, orbScale: 1.7, orbSpeed: 400 });
  await send(page, { type: 'set', coverage: 'bottom' });
  await send(page, { type: 'orb', on: true });
  let s = null;
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(100);
    // 止めずに位置だけ見る（止めて調べるあいだにも、行の終わりのタイマーは実時間で進むので、何度も止めると飛んだあとに届かない）
    const cx = await page.evaluate(() => { const o = __lhmg.orbEl, orb = o && [...o.children].find((e) => !e.firstChild && e.style.width !== '5px'); if (!orb) return null; const q = orb.getBoundingClientRect(); return q.left + q.width / 2; });
    if (cx !== null && cx < 500) { s = await check(page, 1.5); break; }
  }
  ok(s && good(s), '空白を飛んだあと: 丸い窓が玉と重なり、写した字は元の字と一致し、玉の中だけ字がきらめきの色になる', s);
  await ctx.close();
}
await browser.close();
console.log((n - fails) + '/' + n);
process.exit(fails ? 1 : 0);
