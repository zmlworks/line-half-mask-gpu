// 色反転の玉で「文字色を指定」（1.0.101）の確認。使い方: node tests/invert-ink.mjs
import path from "path";
import { firefox, openPage, send, setCfg, root } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info).slice(0, 300)}`); };
const CFG = { mode: 0, speed: 0, rot: false, aa: false, ratio: 50, solid: true, sc: "#ffffff", orbSpeed: 150, orbKind: "invert", orbScale: 2 };
const para = "日本語の長い段落です。行の上半分と下半分を交互に覆います。This English sentence is mixed in so that the line wraps。";
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px 40px;font:20px/32px "Noto Sans CJK JP",sans-serif;background:#fff;color:#000}p{margin:0;width:640px}</style>${Array.from({ length: 30 }, (_, i) => `<p>${i}. ${para}${para}</p>`).join("")}`;
const browser = await firefox.launch();

// 玉を途中で止め、玉の円の内側の画素を数える。玉の位置は、玉の要素の四角から。
async function shot(page, file) {
  const box = await page.evaluate(() => {
    const o = __lhmg.orbEl, orbs = [...o.children].filter((k) => !k.firstChild && k.style.width !== "5px"), r = orbs[0].getBoundingClientRect();
    o.getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = x.effect.getTiming().duration * 0.5; });
    const q = orbs[0].getBoundingClientRect();
    return { cx: q.left + q.width / 2, cy: (Math.min(...orbs.map((e) => e.getBoundingClientRect().top)) + Math.max(...orbs.map((e) => e.getBoundingClientRect().bottom))) / 2, d: q.width,
      ink: [...o.children].some((k) => k.firstChild), blend: getComputedStyle(orbs[0]).mixBlendMode };
  });
  await page.waitForTimeout(300);
  const buf = await page.screenshot({ path: file });
  const counts = await page.evaluate(async ([b64, b]) => {
    const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const x = c.getContext("2d"); x.drawImage(img, 0, 0);
    const R = b.d / 2 - 3, out = { green: 0, white: 0, black: 0, inside: 0 };
    for (let y = Math.floor(b.cy - R); y <= b.cy + R; y++) for (let px = Math.floor(b.cx - R); px <= b.cx + R; px++) {
      if (Math.hypot(px - b.cx, y - b.cy) > R) continue;
      const [r, g, bl] = x.getImageData(px, y, 1, 1).data; out.inside++;
      if (g > 200 && r < 60 && bl < 60) out.green++;
      else if (r > 230 && g > 230 && bl > 230) out.white++;
      else if (r < 30 && g < 30 && bl < 30) out.black++;
    }
    return out;
  }, [buf.toString("base64"), box]);
  return { box, counts };
}

for (const [name, cfg] of [["default", {}], ["ink-green", { orbInk: true, orbColor: "#00ff00" }]]) {
  const { ctx, page } = await openPage(browser, { html, w: 1000, h: 400, dpr: 1 });
  await setCfg(page, { ...CFG, ...cfg });
  await send(page, { type: "set", coverage: "bottom" });
  await send(page, { type: "orb", on: true });
  await page.waitForTimeout(500);
  const s = await shot(page, path.join(root, "tests/out", `invert-${name}.png`));
  if (name === "default") {
    ok(!s.box.ink && s.box.blend === "difference", "色反転の既定: 字の重ねはなく、difference の反転だけ", s.box);
    ok(s.counts.green === 0 && s.counts.white > 50 && s.counts.black > 50, "色反転の既定: 玉の中は反転したまま（黒い字が白くなる）", s.counts);
  } else {
    ok(s.box.ink, "「文字色を指定」: 字の重ねが出る", s.box);
    ok(s.counts.green > 50, "「文字色を指定」: 玉の中の字が指定の色（#00ff00）そのままで見える", s.counts);
    ok(s.counts.black > 50, "「文字色を指定」でも、玉の地は反転したまま（白い地が黒くなる）", s.counts);
  }
  await ctx.close();
}
await browser.close();
console.log(`\n${n - fails}/${n} ok`);
process.exit(fails ? 1 : 0);
