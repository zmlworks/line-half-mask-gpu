// 半面・全行の開始/終了と、入れ替え（有効なあいだだけ）の確認。使い方: node tests/cmds.mjs
import { firefox, openPage, send, setCfg } from "./lib.mjs";

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info)}`); };
const SOLID = { mode: 1, ca: "#ff0000", cb: "#ff0000", wa: 5, wb: 5, speed: 0, rot: false, aa: false, alpha: 100, ratio: 50 };
const cov = (page) => send(page, { type: "get" }).then((s) => s.coverage);
const hostOn = (page) => page.evaluate(() => !!__lhmg.host);

const browser = await firefox.launch();
const { ctx, page } = await openPage(browser, { file: "sample.html", w: 800, h: 600 });
await setCfg(page, SOLID);

ok((await cov(page)) === "off" && !(await hostOn(page)), "最初はオフ");

ok((await send(page, { type: "half" })).coverage === "bottom" && (await hostOn(page)), "半面の開始（最初は下半分から）");
ok((await send(page, { type: "half" })).coverage === "off" && !(await hostOn(page)), "半面の終了（すでに半面ならオフ）");

await send(page, { type: "set", coverage: "top" });
ok((await send(page, { type: "half" })).coverage === "off", "上半分のとき半面コマンドは終了");
ok((await send(page, { type: "half" })).coverage === "top" && (await hostOn(page)), "もう一度で直前の半面（上半分）に戻る");

await send(page, { type: "set", coverage: "bottom" });
ok((await send(page, { type: "full" })).coverage === "full" && (await hostOn(page)), "半面の途中でも全行を開始する（オフにはしない）");
ok((await send(page, { type: "full" })).coverage === "off" && !(await hostOn(page)), "全行の終了");
ok((await send(page, { type: "full" })).coverage === "full", "オフから全行を開始");
ok((await send(page, { type: "half" })).coverage === "bottom", "全行のあと半面を始めると、全行の前の半面に戻る");

await send(page, { type: "set", coverage: "off" });
const offSwap = await send(page, { type: "swap" });
// ショートカットの入れ替えはオフでも半面を始める（従来どおり）。Gesturefy 側は background が有効なときだけ渡す。
ok(offSwap.coverage === "top" || offSwap.coverage === "bottom", "（内部の swap はオフでも半面を始める。Gesturefy の経路は別試験）", offSwap);

await send(page, { type: "set", coverage: "top" });
ok((await send(page, { type: "swap" })).coverage === "bottom", "上半分の入れ替えは下半分");
ok((await send(page, { type: "swap" })).coverage === "top", "もう一度入れ替えると上半分");

await send(page, { type: "set", coverage: "full" });
ok((await send(page, { type: "half" })).coverage === "top", "全行から半面へは、最後の半面（上半分）");
ok((await send(page, { type: "full" })).coverage === "full", "半面から全行へ");
ok((await send(page, { type: "full" })).coverage === "off", "全行をもう一度で終了");

await ctx.close();
await browser.close();
console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
