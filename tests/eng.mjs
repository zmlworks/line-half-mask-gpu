// 英文の単語だけ、上下の境目を「上から engRatio%」にする試験機能の確認。使い方: node tests/eng.mjs
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 400)}`); };
const tmp = path.join(root, "tests", "out"), shots = "/workspace/out/line-half-mask-gpu/shots-punct";
fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(shots, { recursive: true });
const BLUE = { mode: 1, ca: "#2060ff", cb: "#2060ff", wa: 5, wb: 5, speed: 0, rot: false, aa: false, ratio: 50 };
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:24px 40px;font:26px/52px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0 0 10px;width:820px}</style>
<p>日本語の文章です。English words here, mixed 日本語 and text. 数字 123 と v1.2 も。Next sentence.</p>
<p>English only line with several words. 日本語だけの行。 Mixed 混ぜた line です。</p>
<p>三つ目の段落。Some English words appear here too. おわり。</p>
${Array.from({ length: 60 }, (_, i) => `<p>段落${i}。これは長いページの一部です。English sentence ${i} appears. 次の文。</p>`).join("")}`;

// 独立の答え: 本文の文字の各行（Range の四角）を DOM の順に並べ、行の箱（上端・下端）を作る。英文の単語は空白区切りの ASCII の並び（英字を含む）。
const oracle = (page, coverage, ratio, eng) => page.evaluate(([cov, ratio, eng]) => {
  const range = document.createRange(), lines = [];
  for (const p of document.querySelectorAll("p")) for (const t of p.childNodes) {
    if (t.nodeType !== 3) { for (const u of t.childNodes) if (u.nodeType === 3) collect(u); continue; }
    collect(t);
  }
  function collect(t) {
    range.selectNodeContents(t);
    for (const q of range.getClientRects()) {
      const hit = lines.find((l) => Math.min(l.bottom, q.bottom) - Math.max(l.top, q.top) > 0.5 * Math.min(l.bottom - l.top, q.height));
      if (hit) { hit.top = Math.min(hit.top, q.top); hit.bottom = Math.max(hit.bottom, q.bottom); } else lines.push({ top: q.top, bottom: q.bottom });
    }
  }
  lines.sort((a, b) => a.top - b.top);
  const words = [], ja = [];
  for (const p of document.querySelectorAll("p")) {
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let t; (t = walker.nextNode());) {
      const s = t.nodeValue;
      // 実装と同じ分け方: ASCII の並び（英字を含む）が英文の単語。それ以外の、空白でない並び（日本語など）
      const push = (a, b, arr) => { range.setStart(t, a); range.setEnd(t, b); for (const r of range.getClientRects()) arr.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }); };
      for (const m of s.matchAll(/[\x21-\x7e]+/g)) if (/[A-Za-z]/.test(m[0])) push(m.index, m.index + m[0].length, words);
      for (const m of s.matchAll(/[^\s\x21-\x7e]+/g)) push(m.index, m.index + m[0].length, ja);
    }
  }
  const bands = [];
  const lineOf = (w) => lines.findIndex((l) => (w.top + w.bottom) / 2 >= l.top && (w.top + w.bottom) / 2 <= l.bottom);
  const frac = ratio / 100, e = eng / 100;
  for (const w of words) {
    const i = lineOf(w); if (i < 0) continue;
    const l = lines[i], h = l.bottom - l.top;
    const bottomPart = (i % 2 === 0) === (cov === "bottom");        // この行は下側を覆う
    const y0 = bottomPart ? l.top + h * (1 - frac) : l.top + h * frac, y1 = l.top + h * e;
    if (Math.abs(y1 - y0) < 1) continue;
    // 既定の境目と英文の境目のあいだの帯: 下側を覆う行なら、境目が下がると覆いから外れる。上側を覆う行なら、境目が下がると覆いに入る
    const covered = bottomPart ? y1 < y0 : y1 > y0;
    if (w.top > innerHeight || w.bottom < 0) continue;
    bands.push([w.left, Math.min(y0, y1), w.right - w.left, Math.abs(y1 - y0), covered]);
  }
  // 日本語の並び: その行の既定の覆い（帯の中で、既定どおりか）
  const jaBands = [];
  for (const w of ja) {
    const i = lineOf(w); if (i < 0) continue;
    const l = lines[i], h = l.bottom - l.top;
    const bottomPart = (i % 2 === 0) === (cov === "bottom");
    if (w.top > innerHeight || w.bottom < 0) continue;
    // 日本語の並び: 下側を覆う行は 75〜95% が覆われ、5〜25% は覆われない。上側を覆う行はその逆（英文の境目 70% をまたぐ位置も見る）
    jaBands.push(bottomPart ? [w.left, l.top + h * 0.75, w.right - w.left, h * 0.2, true] : [w.left, l.top + h * 0.75, w.right - w.left, h * 0.2, false]);
    jaBands.push(bottomPart ? [w.left, l.top + h * 0.05, w.right - w.left, h * 0.2, false] : [w.left, l.top + h * 0.05, w.right - w.left, h * 0.2, true]);
  }
  return { bands, jaRects: ja.filter((w) => w.top >= 0 && w.bottom <= innerHeight), enRects: words.filter((w) => w.top >= 0 && w.bottom <= innerHeight) };
}, [coverage, ratio, eng]);

const browser = await firefox.launch();
{
  const { ctx, page } = await openPage(browser, { html, w: 900, h: 420 });
  const shotPng = async (file) => { await page.waitForTimeout(500); const png = path.join(tmp, file + ".png"); await page.screenshot({ path: png }); return png; };
  const check = async (label, cov, ratio, eng, file) => {
    // 英文の境目オフの画面と比べる: 日本語の並びの範囲（となりの英文との境の 1 画素を除く）は 1 画素も変わらず、英文の単語の範囲は変わる
    await setCfg(page, { ...BLUE, ratio, eng: false });
    await send(page, { type: "set", coverage: cov });
    const off = await shotPng(file + "-off");
    await setCfg(page, { ...BLUE, ratio, eng: true, engRatio: eng });
    await send(page, { type: "set", coverage: cov });
    const png = await shotPng(file);
    const o = await oracle(page, cov, ratio, eng);
    const js = path.join(tmp, file + ".json");
    fs.writeFileSync(js, JSON.stringify({ bands: o.bands }));
    const r = JSON.parse(execFileSync("python3", [path.join(root, "tests/eng.py"), png, js]));
    ok(r.length >= 5 && r.every((x) => x.ok), `${label}: 英文の単語の境目が期待どおり（${r.length} か所）`, r.filter((x) => !x.ok).slice(0, 3));
    const cmp = JSON.parse(execFileSync("python3", ["-c", `
import json, sys
import numpy as np
from PIL import Image
A = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int); B = np.asarray(Image.open(sys.argv[2]).convert("RGB")).astype(int)
d = np.abs(A - B).sum(2) > 30
ja, en = json.loads(sys.argv[3]), json.loads(sys.argv[4])
def box(w):
    return d[max(0, int(w["top"])):int(w["bottom"]) + 1, max(0, int(w["left"])) + 1:int(w["right"])]
H = A.shape[0]
ja = [w for w in ja if 0 <= w["top"] and w["bottom"] <= H]
en = [w for w in en if 0 <= w["top"] and w["bottom"] <= H]
print(json.dumps({"ja": len(ja), "jaChanged": int(sum(int(box(w).sum()) for w in ja)), "en": len(en), "enChanged": int(sum(1 for w in en if box(w).sum() > 0)), "all": int(d.sum())}))
`, off, png, JSON.stringify(o.jaRects), JSON.stringify(o.enRects)]));
    ok(cmp.ja >= 3 && cmp.jaChanged === 0 && cmp.enChanged >= 3, `${label}: 日本語の並びは変わらず、英文の単語は変わる`, cmp);
  };
  await setCfg(page, { ...BLUE, eng: true, engRatio: 70 });
  await check("下半分から交互・70%", "bottom", 50, 70, "eng-bottom");
  await check("上半分から交互・70%", "top", 50, 70, "eng-top");
  await setCfg(page, { ...BLUE, eng: true, engRatio: 85 });
  await check("下半分から交互・85%", "bottom", 50, 85, "eng-85");
  await setCfg(page, { ...BLUE, eng: true, engRatio: 70, ratio: 60 });
  await check("マスクの割合 60%・英文 70%", "bottom", 60, 70, "eng-r60");
  // 全行では変わらない
  await setCfg(page, { ...BLUE, eng: true, engRatio: 70 });
  await send(page, { type: "set", coverage: "full" });
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => __lhmg.holes.length === 0), "全行のときは、英文の境目は効かない（穴も足す帯も無い）");
  // オフなら何もしない
  await setCfg(page, { ...BLUE, eng: false });
  await send(page, { type: "set", coverage: "bottom" });
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => __lhmg.holes.length === 0), "オフなら穴は無い");
  // スクロールしても合う
  await setCfg(page, { ...BLUE, eng: true, engRatio: 70 });
  await page.evaluate(() => scrollTo(0, 900));
  await check("スクロール後（scrollY=900）", "bottom", 50, 70, "eng-scroll");
  await ctx.close();
}

// ---- 画面写真: 日本語と英語が混ざった文章、マスクあり、英文の境目オフ / オン ----
{
  const { ctx, page } = await openPage(browser, { html, w: 900, h: 300 });
  const base = { mode: 0, wa: 5, wb: 5, speed: 0, rot: false, aa: true, ratio: 50 };
  const files = [];
  for (const [name, cfg] of [["eng-off", { eng: false }], ["eng-on", { eng: true, engRatio: 70 }]]) {
    await setCfg(page, { ...base, ...cfg });
    await send(page, { type: "set", coverage: "bottom" });
    await page.waitForTimeout(500);
    const f = path.join(shots, `${name}.png`);
    await page.screenshot({ path: f }); files.push(f);
  }
  execFileSync("python3", ["-c", `
from PIL import Image, ImageDraw, ImageFont
ims = [Image.open(f).convert("RGB") for f in ${JSON.stringify(files)}]
font = ImageFont.load_default(size=18)
W, H = ims[0].size
out = Image.new("RGB", (W, (H + 30) * 2 + 6), (90, 90, 90)); d = ImageDraw.Draw(out)
for i, (im, t) in enumerate(zip(ims, ["English boundary: off (50%)", "English boundary: on (70% from the top, per English word)"])):
    y = i * (H + 36); out.paste(im, (0, y + 30)); d.text((8, y + 5), t, fill=(255, 255, 255), font=font)
out.save("${path.join(shots, "eng-compare.png")}")
`]);
  await ctx.close();
}

// ---- 負荷 ----
{
  const heavy = `<!doctype html><meta charset=utf-8><style>html,body{margin:0;font:18px/1.7 "Noto Sans CJK JP",sans-serif}article{max-width:720px;margin:0 auto;padding:24px}p{margin:0 0 14px}</style><article>${Array.from({ length: 1500 }, (_, i) =>
    `<p>段落${i}。これは長い記事の一部です。行の半分マスクの負荷を測ります。Sentence number ${i} appears here. 同じような文を何度も繰り返します。<b>太字</b>と<code>code</code>も混ぜます。</p>`).join("")}</article>`;
  const { ctx, page } = await openPage(browser, { html: heavy, w: 1920, h: 1080 });
  const out = {};
  for (const [name, cfg] of [["off", {}], ["eng", { eng: true, engRatio: 70 }], ["eng+ABC", { eng: true, engRatio: 70, pa: true, pb: true, pc: true }]]) {
    await setCfg(page, { ...BLUE, ...cfg });
    await send(page, { type: "set", coverage: "bottom" });
    await page.waitForTimeout(600);
    out[name] = await page.evaluate(() => { const t = []; for (let i = 0; i < 15; i++) { const a = performance.now(); __lhmg.measure(); t.push(performance.now() - a); } t.sort((x, y) => x - y); return { ms: +t[7].toFixed(1), holes: __lhmg.holes.length }; });
    await send(page, { type: "set", coverage: "off" });
  }
  console.log("measure() 中央値 ms（1500 段落、1920x1080）:", JSON.stringify(out));
  fs.writeFileSync(path.join(shots, "eng-measure-ms.json"), JSON.stringify(out, null, 1));
  ok(out.eng.holes > 20, "英文の境目で、穴（または足す帯）ができている", out);
  await ctx.close();
}
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
