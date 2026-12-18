// 全行を隠して、玉のところだけ見せるモード（1.0.104、orbAll）の確認。使い方: node tests/all.mjs
import { firefox, openPage, send, setCfg } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0;width:760px}</style>${Array.from({ length: 30 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;
const browser = await firefox.launch();

// 画面の画素から、行の中で縞に覆われている割合と、玉の円の中で字（黒や、重なった文字色）が見えているかを数える
async function look(page) {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, k = c.width / innerWidth;
    const px = (x, y) => { const i = (Math.round(y * k) * c.width + Math.round(x * k)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const dark = (p) => p[0] + p[1] + p[2] < 200;
    const rects = __lhmg.rects.map((r) => ({ ...r, x: r.x - scrollX, y: r.y - scrollY }));
    const o = __lhmg.orbEl, orb = o && [...o.children].find((e) => !e.firstChild && e.style.width !== "5px");
    const q = orb && orb.getBoundingClientRect();
    let inLine = 0, inDark = 0, inOrb = 0, orbDark = 0, orbInk = 0;
    for (const r of rects) for (let y = r.y + 2; y < r.y + r.h - 2; y += 1) for (let x = r.x + 2; x < r.x + r.w - 2; x += 1) {
      if (y < 0 || y >= innerHeight) continue;
      const inside = q && Math.hypot(x - (q.left + q.width / 2), y - (q.top + q.height / 2)) < q.width / 2 - 3;
      const p = px(x, y);
      if (inside) { inOrb++; if (dark(p)) orbDark++; else if (!(p[2] > 150 && p[0] < 120)) orbInk++; }
      else { inLine++; if (dark(p)) inDark++; }
    }
    return { rects: rects.length, full: rects.filter((r) => r.h > 26).length, cover: inDark / Math.max(1, inLine), orb: !!q, orbDark: orbDark / Math.max(1, inOrb), orbInk: orbInk / Math.max(1, inOrb),
      red: [...document.documentElement.children].some((e) => e.style.zIndex === "2147483646" && e.children.length && e !== __lhmg.orbEl) };
  }, shot);
}

// 1. 既定はオフ。オフなら、これまでどおり行の半分だけ覆う
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 420 });
  const d = await page.evaluate(() => ({ all: undefined }));
  await setCfg(page, { speed: 0, rot: false, ratio: 50 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(800);
  const s = await look(page);
  ok(s.full === 0, "オフ（既定）では、行の半分だけ覆う", s);
  await ctx.close();
}

// 2. オン: 全ての行を上下とも覆い、玉の円のところだけ見える
for (const kind of ["fill", "invert"]) {
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 420 });
  await setCfg(page, { speed: 0, rot: false, ratio: 50, orbAll: true, orbKind: kind, orbSpeed: 150 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(900);
  const s = await look(page);
  ok(s.rects > 5 && s.full === s.rects, `${kind}: 全ての行を上下とも覆う`, s);
  ok(s.cover > 0.45, `${kind}: 玉の外の行は、不透明な縞で覆われている`, s);
  ok(s.orb && (kind === "invert" ? s.orbInk > 0.02 : s.orbDark < 0.3), `${kind}: 玉の円の中は縞に覆われていない（色反転の円は黒くなるので、反転した字が見えることで確かめる）`, s);
  ok(s.orbInk > 0.02, `${kind}: 玉の円の中に字が見える`, s);
  await ctx.close();
}

// 3. 玉が動いていないとき（玉モードでない）は、全ての行が覆われたまま。句点の印も隠れる
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 420 });
  await setCfg(page, { speed: 0, rot: false, ratio: 50, orbAll: true, pa: true, pb: true });
  await send(page, { type: "set", coverage: "bottom" });
  await page.waitForTimeout(400);
  const s = await look(page);
  ok(s.rects > 5 && s.full === s.rects && s.cover > 0.45, "玉モードでなくても、オンなら全ての行を覆う", s);
  ok(s.red, "句点の印は、窓の下（z-index を 1 つ下）に置く", s);
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(700);
  await send(page, { type: "orb", on: false });
  await page.waitForTimeout(400);
  const t = await look(page);
  const clip = await page.evaluate(() => __lhmg.host.style.clipPath.length > 0 && __lhmg.host.getAnimations().length === 0);
  ok(t.full === t.rects && clip, "玉を止めると、穴は消えて全ての行が覆われたまま", { ...t, clip });
  await ctx.close();
}

// 4. 次の行までの間は、玉が消えて、全ての行が覆われる
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 420 });
  await setCfg(page, { speed: 0, rot: false, ratio: 50, orbAll: true, orbSpeed: 1500, orbPause: 1500 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  let seen = null;
  for (let i = 0; i < 80 && !seen; i++) {
    await page.waitForTimeout(50);
    const s = await look(page);
    if (!s.orb && i > 3) seen = s;
  }
  ok(seen && seen.full === seen.rects && seen.cover > 0.45, "次の行までの間は、全ての行が覆われる", seen);
  const anims = await page.evaluate(() => __lhmg.host.getAnimations().length);
  ok(anims === 0, "次の行までの間は、玉の穴もない", { anims });
  await ctx.close();
}

// 5. 半行ずつモードと組み合わせても、全ての行を覆い、玉のところだけ見える
{
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 420 });
  await setCfg(page, { speed: 0, rot: false, ratio: 50, orbAll: true, orbHalf: true, orbSpeed: 150 });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(900);
  const s = await look(page);
  ok(s.full === s.rects && s.orb && s.orbDark < 0.3 && s.orbInk > 0.02, "半行ずつモードでも、全ての行を覆い、玉のところだけ見える", s);
  await ctx.close();
}
await browser.close();
console.log(`${n - fails}/${n}`);
process.exit(fails ? 1 : 0);
