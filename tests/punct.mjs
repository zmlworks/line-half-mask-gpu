// 句点を目立たせる試験機能（A 赤い字 / B 赤い縦線 / C 穴）の確認。画面写真と、並べた画像も作る。使い方: node tests/punct.mjs
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const tmp = path.join(root, "tests", "out"), shots = process.env.SHOTS || "/workspace/out/line-half-mask-gpu/shots-punct";
fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(shots, { recursive: true });
const BLUE = { mode: 1, ca: "#2060ff", cb: "#2060ff", wa: 5, wb: 5, speed: 0, rot: false, aa: false, ratio: 50 };      // 単色に近い（縞が動かない）マスク
const NAME = ["A 赤い字", "B 赤い縦線", "C 穴を開ける"];
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:24px 40px;font:26px/52px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0 0 12px;width:760px}</style>
<p>これは一つ目の文です。二つ目の文は少し長く、行をまたいで続きます．English text ends here. Mr. Smith paid 3.14 and v1.2 and then waited... and left.</p>
<p>三つ目の段落。短い文。 Another sentence. Final one.</p>
${Array.from({ length: 80 }, (_, i) => `<p>段落${i}。これは長いページの一部です。Sentence ${i}. 次の文。</p>`).join("")}`;
const py = (args) => JSON.parse(execFileSync("python3", [path.join(root, "tests/punct.py"), ...args]));
const shot = async (page, f) => { await page.waitForTimeout(450); await page.screenshot({ path: f }); };

const browser = await firefox.launch();
{
  const { ctx, page } = await openPage(browser, { html, w: 900, h: 420 });
  const plainPng = path.join(tmp, "p-plain.png"), maskedPng = path.join(tmp, "p-masked.png");
  await setCfg(page, { ...BLUE, pa: false, pb: false });
  await send(page, { type: "set", coverage: "off" });
  await shot(page, plainPng);
  ok(await page.evaluate(() => !__lhmg.host && __lhmg.marks.length === 0), "既定（オフ）: 重ねも印も無い");
  await send(page, { type: "set", coverage: "bottom" });
  await shot(page, maskedPng);
  const childCount = await page.evaluate(() => document.documentElement.children.length);
  ok(await page.evaluate(() => __lhmg.marks.length === 0 && __lhmg.holes.length === 0), "既定（オフ）: 印の測定もしない");

  // 検出: 対象になる句点だけ
  await setCfg(page, { ...BLUE, pa: true });
  await page.waitForTimeout(500);
  const first = await page.evaluate(() => __lhmg.marks.slice(0, 9).map((m) => m.ch));
  // 1 段落目: 。 ． here. Mr. left.  2 段落目: 。 。 sentence. one.   ※ 3.14、v1.2、... は対象外
  ok(first.join("") === "。．...。。..", "対象は 。．と、文末の . だけ（3.14 v1.2 ... は除く）", first);
  ok(await page.evaluate(() => __lhmg.marks.every((m) => m.y + m.h > scrollY - innerHeight && m.y < scrollY + 2 * innerHeight)), "印は画面の上下 1 画面ぶんの中だけ");
  ok(await page.evaluate(() => __lhmg.marks.length) < 80, "長いページでも、画面の近くの印だけ（全 80 段落ぶんを作らない）", await page.evaluate(() => __lhmg.marks.length));

  for (const mode of [0, 1, 2]) {
    await setCfg(page, { ...BLUE, ...[{ pa: true }, { pb: true }, { pc: true }][mode] });
    const png = path.join(tmp, `p-mode${mode}.png`), js = path.join(tmp, `p-mode${mode}.json`);
    await shot(page, png);
    const cur = await page.evaluate(() => ({ marks: __lhmg.marks.filter((m) => m.y + m.h < 400).map((m) => [m.x, m.y, m.w, m.h]), holes: __lhmg.holes.filter((h) => h.y + h.h < 400).map((h) => [h.x, h.y, h.w, h.h]), n: document.documentElement.children.length }));
    fs.writeFileSync(js, JSON.stringify({ mode, ...cur }));
    const r = py([plainPng, maskedPng, png, js]);
    const used = mode === 2 ? r.filter((x) => x.plain > 0) : r;      // C: 穴の中に墨がある場所だけ（穴は窓の中だけなので、墨が反対側の半分にある句点は対象外）
    ok(used.length >= 4 && used.every((x) => x.ok), `${NAME[mode]}: 画素で確認（${used.length} か所）`, r.filter((x) => !x.ok && (mode < 2 || x.plain > 0)).slice(0, 2));
    ok(mode === 2 ? cur.n === childCount : cur.n === childCount + 1, `${NAME[mode]}: 追加の要素は ${mode === 2 ? "無し（窓の経路に穴を足すだけ）" : "印の重ね 1 つ"}`, cur.n - childCount);
  }

  // 組み合わせ: A+B、A+C、B+C、A+B+C
  for (const [label, flags] of [["A+B", { pa: true, pb: true }], ["A+C", { pa: true, pc: true }], ["B+C", { pb: true, pc: true }], ["A+B+C", { pa: true, pb: true, pc: true }]]) {
    await setCfg(page, { ...BLUE, ...flags });
    const png = path.join(tmp, `p-${label}.png`), js = path.join(tmp, `p-${label}.json`);
    await shot(page, png);
    const cur = await page.evaluate(() => ({ marks: __lhmg.marks.filter((m) => m.y + m.h < 400).map((m) => [m.x, m.y, m.w, m.h]), holes: __lhmg.holes.filter((h) => h.y + h.h < 400).map((h) => [h.x, h.y, h.w, h.h]), n: document.documentElement.children.length, overlay: [...document.documentElement.children].filter((e) => e.firstElementChild && (getComputedStyle(e.firstElementChild).color === "rgb(255, 0, 0)" || getComputedStyle(e.firstElementChild).backgroundColor === "rgb(255, 0, 0)")).length }));
    const check = async (mode) => { fs.writeFileSync(js, JSON.stringify({ mode, line: !!flags.pb, ...cur })); return py([plainPng, maskedPng, png, js]); };
    if (flags.pb) { const r = await check(1); ok(r.length >= 5 && r.every((x) => x.ok), `${label}: 赤い縦線がある（${r.length} か所）`, r.filter((x) => !x.ok).slice(0, 2)); }
    if (flags.pa) { const r = await check(0); ok(r.length >= 5 && r.every((x) => x.ok), `${label}: 赤い字が元の字の位置にある（${r.length} か所）`, r.filter((x) => !x.ok).slice(0, 2)); }
    if (flags.pc) {
      ok(cur.holes.length >= 5, `${label}: 穴がある（${cur.holes.length}）`);
      if (!flags.pa) { const r = (await check(2)).filter((x) => x.plain > 0); ok(r.length >= 4 && r.every((x) => x.ok), `${label}: 穴から元の字が見える（${r.length} か所）`, r.filter((x) => !x.ok).slice(0, 2)); }
    } else ok(cur.holes.length === 0, `${label}: C がオフなら穴は無い`);
    ok(cur.overlay === 1 && cur.n === childCount + 1, `${label}: 印の重ねは 1 つ`, cur.n - childCount);
  }
  // 全画面では印を出さず、終わると戻る
  await setCfg(page, { ...BLUE, pa: true });
  await page.waitForTimeout(400);
  const redCount = () => page.evaluate(() => { let n = 0; for (const e of document.documentElement.children) if (e.firstElementChild && getComputedStyle(e.firstElementChild).color === "rgb(255, 0, 0)") n += e.children.length; return n; });
  const before = await redCount();
  ok(before > 5, "全画面の前は、赤い字が重なっている", before);
  await send(page, { type: "fullscreen", on: true });
  await page.waitForTimeout(300);
  ok(await redCount() === 0, "全画面のあいだは印を出さない");
  await send(page, { type: "fullscreen", on: false });
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => __lhmg.marks.length) > 5, "全画面を終えると印が戻る");

  // スクロールについてくる（A: 赤い字が元の字の位置に重なる）
  await page.evaluate(() => scrollTo(0, 1234));
  await page.waitForTimeout(600);
  const plain2 = path.join(tmp, "p-plain2.png"), masked2 = path.join(tmp, "p-masked2.png"), a2 = path.join(tmp, "p-a2.png");
  await setCfg(page, { ...BLUE, pa: false, pb: false }); await send(page, { type: "set", coverage: "off" }); await shot(page, plain2);
  await send(page, { type: "set", coverage: "bottom" }); await shot(page, masked2);
  await setCfg(page, { ...BLUE, pa: true }); await shot(page, a2);
  const cur2 = await page.evaluate(() => ({ mode: 0, marks: __lhmg.marks.map((m) => [m.x, m.y - scrollY, m.w, m.h]).filter((m) => m[1] > 0 && m[1] + m[3] < 400), holes: [] }));
  fs.writeFileSync(path.join(tmp, "p-a2.json"), JSON.stringify(cur2));
  const r2 = py([plain2, masked2, a2, path.join(tmp, "p-a2.json")]);
  ok(r2.length >= 4 && r2.every((x) => x.ok), `スクロール後（scrollY=1234）も赤い字が元の字の位置に重なる（${r2.length} か所）`, r2.filter((x) => !x.ok).slice(0, 2));
  await ctx.close();
}

// ---- 並べた画像: 素 / マスクだけ / A / B / C（標準の白黒の縞で）----
{
  const { ctx, page } = await openPage(browser, { html, w: 900, h: 330 });
  const base = { mode: 0, wa: 5, wb: 5, speed: 0, rot: false, aa: true, ratio: 50 };
  const files = [];
  const take = async (label, cfg, cov) => {
    await setCfg(page, cfg); await send(page, { type: "set", coverage: cov });
    const f = path.join(shots, `${label}.png`);
    await shot(page, f); files.push([label, f]);
  };
  await take("0-plain", { ...base }, "off");
  await take("1-mask-only", { ...base }, "bottom");
  for (const m of [0, 1, 2]) await take(`${m + 2}-mode-${"ABC"[m]}`, { ...base, ...[{ pa: true }, { pb: true }, { pc: true }][m] }, "bottom");
  await take("5-mode-ABC", { ...base, pa: true, pb: true, pc: true }, "bottom");
  fs.writeFileSync(path.join(tmp, "side.json"), JSON.stringify(files));
  execFileSync("python3", ["-c", `
import json
from PIL import Image, ImageDraw, ImageFont
files = json.load(open("${path.join(tmp, "side.json")}"))
labels = {"0-plain": "mask off", "1-mask-only": "mask only (feature off)", "2-mode-A": "A: red glyph", "3-mode-B": "B: red vertical rule", "4-mode-C": "C: hole in the mask", "5-mode-ABC": "A+B+C combined"}
ims = [Image.open(f).convert("RGB").crop((0, 0, 900, 330)) for _, f in files]
font = ImageFont.load_default(size=18)
W, H = 900, 330 + 30
out = Image.new("RGB", (W * 2 + 10, (H + 6) * 3), (90, 90, 90))
for i, ((name, _), im) in enumerate(zip(files, ims)):
    x, y = (i % 2) * (W + 10), (i // 2) * (H + 6)
    out.paste(im, (x, y + 30)); d = ImageDraw.Draw(out); d.text((x + 8, y + 5), labels[name], fill=(255, 255, 255), font=font)
out.save("${path.join(shots, "side-by-side.png")}")
# 句点のまわりの拡大（4 倍）: 同じ場所の 5 つを横に並べる
crop = (130, 30, 260, 100)
zs = [im.crop(crop).resize(((crop[2]-crop[0]) * 3, (crop[3]-crop[1]) * 3), Image.NEAREST) for im in ims]
zo = Image.new("RGB", (zs[0].width * len(zs) + 10 * (len(zs) - 1), zs[0].height + 30), (90, 90, 90))
d = ImageDraw.Draw(zo)
for i, ((name, _), z) in enumerate(zip(files, zs)):
    zo.paste(z, (i * (z.width + 10), 30)); d.text((i * (z.width + 10) + 4, 6), labels[name], fill=(255, 255, 255), font=font)
zo.save("${path.join(shots, "zoom.png")}")
`]);
  await ctx.close();
}

// ---- 負荷: 測定にかかる時間（1500 段落の長いページ）----
{
  const heavy = `<!doctype html><meta charset=utf-8><style>html,body{margin:0;font:18px/1.7 "Noto Sans CJK JP",sans-serif}article{max-width:720px;margin:0 auto;padding:24px}p{margin:0 0 14px}</style><article>${Array.from({ length: 1500 }, (_, i) =>
    `<p>段落${i}。これは長い記事の一部です。行の半分マスクの負荷を測ります。Sentence number ${i}. 同じような文を何度も繰り返します。<b>太字</b>と<code>code</code>も混ぜます。</p>`).join("")}</article>`;
  const { ctx, page } = await openPage(browser, { html: heavy, w: 1920, h: 1080 });
  const out = {};
  for (const [name, cfg] of [["off", {}], ["A", { pa: true }], ["B", { pb: true }], ["C", { pc: true }]]) {
    await setCfg(page, { ...BLUE, ...cfg });
    await send(page, { type: "set", coverage: "bottom" });
    await page.waitForTimeout(600);
    out[name] = await page.evaluate(() => { const t = []; for (let i = 0; i < 15; i++) { const a = performance.now(); __lhmg.measure(); t.push(performance.now() - a); } t.sort((x, y) => x - y); return { ms: +t[7].toFixed(1), marks: __lhmg.marks.length, holes: __lhmg.holes.length }; });
    await send(page, { type: "set", coverage: "off" });
  }
  console.log("measure() 中央値 ms（1500 段落、1920x1080）:", JSON.stringify(out));
  fs.writeFileSync(path.join(shots, "measure-ms.json"), JSON.stringify(out, null, 1));
  ok(out.A.marks > 20 && out.B.marks > 20 && out.C.holes > 20, "長いページでも印は画面の近くだけ", out);
  ok(out.A.ms < out.off.ms * 2 + 30 && out.C.ms < out.off.ms * 2 + 30, "測定の時間は、オフの 2 倍＋30ms 以内", out);
  await ctx.close();
}
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
