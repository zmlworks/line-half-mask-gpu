// 行の窓の計算（bands）の確認（ブラウザなし）。使い方: node tests/lines.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../src/lines.js");
const L = globalThis.LineHalfMaskLines;
let n = 0, fails = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log("FAIL", msg); } };
const line = (row, top) => ({ row, top, bottom: top + 40, left: 10, right: 210, clip: null });
const lines = [line(0, 0), line(1, 40), line(2, 80), line(3, 120)];
const view = { left: 0, top: 0, right: 500, bottom: 500 };
const part = (b) => b.map((r) => [r.top, r.height]);

let b = L.bands(lines, view, "bottom", 50);                       // 0 行目は下半分、1 行目は上半分、…
ok(JSON.stringify(part(b)) === JSON.stringify([[20, 20], [40, 20], [100, 20], [120, 20]]), "bottom: " + JSON.stringify(part(b)));
b = L.bands(lines, view, "top", 50);
ok(JSON.stringify(part(b)) === JSON.stringify([[0, 20], [60, 20], [80, 20], [140, 20]]), "top: " + JSON.stringify(part(b)));
b = L.bands(lines, view, "full", 50);
ok(b.length === 4 && b.every((r, i) => r.top === i * 40 && r.height === 40 && r.left === 10 && r.width === 200), "full");
b = L.bands(lines, view, "bottom", 70);                          // 割合 70%: 下は下の 70%、上は上の 70%
b = b.map((r) => ({ ...r, top: Math.round(r.top * 100) / 100 }));
ok(JSON.stringify(part(b)) === JSON.stringify([[12, 28], [40, 28], [92, 28], [120, 28]]), "ratio 70: " + JSON.stringify(part(b)));
b = L.bands(lines, { left: 0, top: 50, right: 100, bottom: 100 }, "full", 50);   // 範囲で切る
ok(b.length === 2 && b[0].top === 50 && b[0].height === 30 && b[0].width === 90 && b[1].top === 80 && b[1].height === 20, "view clip");
ok(L.bands([{ row: 0, top: 0, bottom: 40, left: 0, right: 100, clip: { left: 0, top: 30, right: 50, bottom: 35 } }], view, "full", 50).length === 1, "ancestor clip keeps the visible part");
ok(L.bands([{ row: 0, top: 0, bottom: 40, left: 0, right: 100, clip: { left: 200, top: 0, right: 300, bottom: 40 } }], view, "full", 50).length === 0, "outside the clip is dropped");
ok(L.bands([], view, "full", 50).length === 0, "empty");
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
