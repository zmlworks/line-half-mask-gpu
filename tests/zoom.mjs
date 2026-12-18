// 虫眼鏡（orbMag、1.0.107）の確認: 玉に重なった部分の字が、玉の中心のまわりに orbMag 倍に拡大され、玉の位置の字と一致し（別の字にならない）、
// 二重に見えず、隠れる側の半分は拡大した半行マスクで覆われていること。
// 使い方: node tests/zoom.mjs
import { firefox, openPage, send, setCfg } from './lib.mjs';

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'}  ${msg}${info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 500)}`); };
const para = '日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。';
const page1 = () => `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0;width:760px}</style>${Array.from({ length: 40 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join('')}`;
const blank = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0;width:900px;display:flex;justify-content:space-between}</style>${Array.from({ length: 40 }, (_, i) => `<p><span>${i}. 左のはしの文です。</span><span>右のはしの文です。</span></p>`).join('')}`;
const browser = await firefox.launch();

async function check(page) {
  const started = await page.evaluate(() => {
    const o = __lhmg.orbEl, lens = o && [...o.children].filter((e) => e.style.zIndex === '2147483647');
    const st = lens.flatMap((l) => l.getAnimations().map((a) => a.playState === 'running' || a.playState === 'finished'));
    if (o) document.getAnimations().forEach((a) => a.pause());
    return { lens: lens.length, started: st.length > 0 && st.every(Boolean) };
  });
  const shot = (await page.screenshot()).toString('base64');
  return page.evaluate(async ([b64, started]) => {
    document.getAnimations().forEach((a) => a.pause());
    const o = __lhmg.orbEl;
    if (!o) return { orb: false };
    const orbs = [...o.children].filter((e) => !e.firstChild && e.style.width !== '5px');
    const lenses = [...o.children].filter((e) => e.style.zIndex === '2147483647');
    const q = orbs[0].getBoundingClientRect();
    const res = { orb: true, ...started, lenses: lenses.length, lensDx: lenses.length ? +(lenses[0].getBoundingClientRect().left - q.left).toFixed(2) : null };
    if (!lenses.length) return res;
    const Zm = lenses[0].firstChild.getAnimations().length ? null : null;
    // 拡大した字: 写した字の箱の大きさと位置を、元の字の箱と比べる
    const range = document.createRange(), real = [];
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = tw.nextNode()); ) for (let i = 0; i < t.nodeValue.length; i++) { range.setStart(t, i); range.setEnd(t, i + 1); const r = range.getClientRects()[0]; if (r) real.push({ ch: t.nodeValue[i], l: r.left, t: r.top, h: r.height }); }
    const cx = q.left + q.width / 2 + scrollX, cy = q.top + q.height / 2 + scrollY;
    let cnt = 0, miss = 0, worst = 0, ratio = 0, colors = new Set();
    for (const lens of lenses) {
      const z = lens.firstChild, m = new DOMMatrix(getComputedStyle(z).transform), Z = m.a;
      ratio = Z;
      for (const c of z.children) {
        if (!c.textContent || !c.textContent.trim()) continue;
        const r = c.getBoundingClientRect();
        if (r.right < q.left - 2 || r.left > q.right + 2 || r.bottom < q.top - 2 || r.top > q.bottom + 2) continue;
        cnt++;
        colors.add(getComputedStyle(c).color);
        // 写した字の文書座標（拡大前）を、拡大後の画面位置から戻す
        const px = cx - scrollX + (r.left - (cx - scrollX)) / Z, py = cy - scrollY + (r.top - (cy - scrollY)) / Z;   // 画面の座標で比べる
        const hit = real.find((p) => p.ch === c.textContent && Math.abs(p.l - px) < 1 && Math.abs(p.t - py) < 1);
        if (!hit) { miss++; continue; }
        worst = Math.max(worst, Math.abs(r.height / hit.h - Z));
      }
    }
    Object.assign(res, { clones: cnt, miss, sizeErr: +worst.toFixed(3), zoom: ratio, colors: [...colors] });
    // 画素: 円の中に元の字（黒）が出ていない、隠れる半分は半行マスクの色
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height).data, k = cv.width / innerWidth;
    const px = (x, y) => { const i = (Math.round(y * k) * cv.width + Math.round(x * k)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const rects = __lhmg.rects;
    let inside = 0, black = 0, ink = 0, hidden = 0, hiddenMask = 0, shown = 0, shownMask = 0;
    const lr = lenses[0].getBoundingClientRect(), R = lr.width / 2, lx = lr.left + R, ly = lr.top + R;
    const Z = ratio;
    for (let y = lr.top; y < lr.bottom; y += 0.5) for (let x = lr.left; x < lr.right; x += 0.5) {
      if (Math.hypot(x - lx, y - ly) > R - 3) continue;
      inside++;
      const p = px(x, y);
      if (Math.max(...p) < 90) black++;
      // 拡大前の文書座標
      const dx = cx + (x - (cx - scrollX)) / Z, dy = cy + (y - (cy - scrollY)) / Z;   // 拡大前の文書の座標
      const inMask = rects.some((r) => dx >= r.x && dx < r.x + r.w && dy >= r.y + 1.5 && dy < r.y + r.h - 1.5);
      const mask = p[2] > 100 && p[0] < 60 && p[1] > 60 && p[1] < 130;
      if (inMask) { hidden++; if (mask) hiddenMask++; } else { shown++; if (mask) shownMask++; }
    }
    Object.assign(res, { inside, black, hidden, hiddenMaskFrac: +(hiddenMask / Math.max(1, hidden)).toFixed(3), shownMaskFrac: +(shownMask / Math.max(1, shown)).toFixed(3) });
    return res;
  }, [shot, started]);
}

async function run(html, cfg, { dpr = 1, wait = 6500, scroll = 0, cov = 'bottom', blankJump = false } = {}) {
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 480, dpr });
  await setCfg(page, { speed: 0, rot: false, solid: true, orbScale: 1.7, ...cfg });
  await send(page, { type: 'set', coverage: cov });
  await send(page, { type: 'orb', on: true });
  if (blankJump) {
    for (let i = 0; i < 80; i++) {
      await page.waitForTimeout(100);
      const cx = await page.evaluate(() => { const o = __lhmg.orbEl, orb = o && [...o.children].find((e) => !e.firstChild && e.style.width !== '5px'); if (!orb) return null; const q = orb.getBoundingClientRect(); return q.left + q.width / 2; });
      if (cx !== null && cx < 500) break;
    }
  } else await page.waitForTimeout(wait);
  if (scroll) { await page.evaluate((y) => scrollBy(0, y), scroll); await page.waitForTimeout(400); }
  const s = await check(page);
  await ctx.close();
  return s;
}
const zoomed = (s, Z) => s.orb && s.lenses >= 1 && s.started && Math.abs(s.lensDx) < 1 && Math.abs(s.zoom - Z) < 0.01 && s.clones > 0 && s.miss === 0 && s.sizeErr < 0.05
  && s.hiddenMaskFrac > 0.9 && s.shownMaskFrac < 0.1;

// 1 倍: 虫眼鏡の窓は作らない
{
  const s = await run(page1(), { orbMag: 1 });
  ok(s.orb && s.lenses === 0, 'orbMag 1: 虫眼鏡の窓は作らず、従来どおり', s);
  const s2 = await run(page1(), {});
  ok(s2.orb && s2.lenses === 0, '既定（orbMag なし）: 虫眼鏡の窓は作らない', s2);
}
const cases = [
  ['単色、玉 1.7 倍、虫眼鏡 1.6', page1(), { orbMag: 1.6 }, {}, 1.6],
  ['虫眼鏡 2.0', page1(), { orbMag: 2.0 }, {}, 2.0],
  ['全行を隠すモード', page1(), { orbMag: 1.6, orbAll: true }, {}, 1.6],
  ['半行ずつモード', page1(), { orbMag: 1.6, orbHalf: true }, { wait: 2500 }, 1.6],
  ['スクロール後', page1(), { orbMag: 1.6 }, { scroll: 24 }, 1.6],
  ['スクロール後、全行を隠すモード', page1(), { orbMag: 1.6, orbAll: true }, { scroll: 24 }, 1.6],
  ['dpr 2（ページ拡大）', page1(), { orbMag: 1.6 }, { dpr: 2 }, 1.6],
  ['上半分から交互', page1(), { orbMag: 1.6 }, { cov: 'top' }, 1.6],
  ['左から右', page1(), { orbMag: 1.6, orbDir: 'ltr' }, {}, 1.6],
  ['色反転（文字色を指定しない）', page1(), { orbMag: 1.6, orbKind: 'invert' }, {}, 1.6],
  ['色反転＋文字色を指定', page1(), { orbMag: 1.6, orbKind: 'invert', orbInk: true }, {}, 1.6],
  ['縞', page1(), { orbMag: 1.6, solid: false }, {}, 1.6],
  ['空白を飛んだあと', blank, { orbMag: 1.6, orbSpeed: 400 }, { blankJump: true }, 1.6],
];
for (const [name, html, cfg, opt, Z] of cases) {
  const s = await run(html, cfg, opt);
  const stripe = cfg.solid === false;
  const halfOk = stripe ? s.shownMaskFrac < 0.3 : s.hiddenMaskFrac > 0.9 && s.shownMaskFrac < 0.1;
  const inv = cfg.orbKind === 'invert' && !cfg.orbInk;
  const colorOk = inv ? s.colors && s.colors.every((c) => c === 'rgb(0, 0, 0)') : s.colors && s.colors.every((c) => c === 'rgb(255, 80, 0)');
  const dbl = inv || stripe ? true : s.black < 5;   // 色反転で元の色のときと、縞（黒い縞がある）は、黒い画素では二重を判定しない
  ok(zoomed({ ...s, hiddenMaskFrac: halfOk ? 1 : 0, shownMaskFrac: halfOk ? 0 : 1 }, Z) && colorOk && dbl,
    name + ': 円の中の字は ' + Z + ' 倍に拡大され、玉の位置の字と一致し、隠れる半分は拡大した半行マスクで覆われ、' + (inv ? '字は元の色' : '字は重なった文字色') + (inv ? '' : '、元の黒い字は出ない（二重にならない）'), { ...s, halfOk, colorOk, dbl });
}
await browser.close();
console.log((n - fails) + '/' + n);
process.exit(fails ? 1 : 0);
