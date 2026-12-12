// Gesturefy からの外部メッセージの受け方（background.js）。ブラウザは使わない。使い方: node tests/external.mjs
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let n = 0, fails = 0;
const ok = (c, msg, info) => { n++; if (!c) fails++; console.log(`${c ? "OK  " : "FAIL"}  ${msg}${info === undefined ? "" : "  " + JSON.stringify(info)}`); };

const GESTUREFY = "{506e023c-7f2b-40a3-8066-bc5deb40aebe}";
const extListeners = [];
let coverage = "off", lockState = false, pickState = false;
const sent = [];
const api = {
  tabs: {
    query: async () => [{ id: 7 }],
    sendMessage: async (id, m) => {
      sent.push({ ...m });
      return { coverage, fs: false, lock: lockState, pick: pickState };
    }
  },
  scripting: { executeScript: async () => {} },
  commands: { onCommand: { addListener() {} } },
  runtime: {
    onMessage: { addListener() {} },
    onMessageExternal: { addListener: (f) => extListeners.push(f) }
  }
};
globalThis.browser = api;
new Function(fs.readFileSync(path.join(root, "src/background.js"), "utf8"))();
ok(extListeners.length === 1, "onMessageExternal を登録する");
const fire = (m, id) => extListeners[0](m, id == null ? { id: GESTUREFY } : (id === false ? {} : { id }));

function typesAfter(fn) {
  sent.length = 0;
  return Promise.resolve(fn()).then(() => sent.map((x) => x.type).filter((t) => t !== "get"));
}

ok((await typesAfter(() => fire({ cmd: "half" }))).join() === "half", "JSON {cmd:half} を half として渡す", sent);
ok((await typesAfter(() => fire("half"))).join() === "half", "文字列 half も受け取る");
ok((await typesAfter(() => fire('{"cmd":"half"}'))).join() === "half", "パースせず送られた JSON 文字列も受け取る");
ok((await typesAfter(() => fire({ cmd: "full" }))).join() === "full", "JSON {cmd:full} を full として渡す");
ok((await typesAfter(() => fire("full"))).join() === "full", "文字列 full も受け取る");

ok((await typesAfter(() => fire({ cmd: "lock" }))).join() === "lock", "JSON {cmd:lock} を lock として渡す");
ok((await typesAfter(() => fire("lock"))).join() === "lock", "文字列 lock も受け取る");
ok(sent.find((x) => x.type === "lock").on === true, "lock の開始/終了は background が決めて on を付ける（ロック中でなければ開始）", sent);
lockState = true;
await typesAfter(() => fire({ cmd: "lock" }));
ok(sent.find((x) => x.type === "lock").on === false, "ロック中に lock を受けると終了（on: false）", sent);
lockState = false;

ok((await typesAfter(() => fire({ cmd: "orbclick" }))).join() === "pick", "JSON {cmd:orbclick} をクリックで紫の玉モード（pick）として渡す");
ok((await typesAfter(() => fire("orbclick"))).join() === "pick", "文字列 orbclick も受け取る");
ok(sent.find((x) => x.type === "pick").on === true, "orbclick の開始/終了も background が決める（モード中でなければ開始）", sent);
pickState = true;
await typesAfter(() => fire({ cmd: "orbclick" }));
ok(sent.find((x) => x.type === "pick").on === false, "モード中に orbclick を受けると終了（on: false）", sent);
pickState = false;

coverage = "off";
ok((await typesAfter(() => fire({ cmd: "swap" }))).join() === "", "オフのとき swap は入れ替えを送らない（状態を見るだけ）", sent);
coverage = "full";
ok((await typesAfter(() => fire("swap"))).join() === "", "全行のとき swap は入れ替えを送らない");
coverage = "top";
ok((await typesAfter(() => fire({ cmd: "swap" }))).join() === "swap", "上半分のとき swap を渡す", sent);
coverage = "bottom";
ok((await typesAfter(() => fire("swap"))).join() === "swap", "下半分のとき swap を渡す");

ok((await typesAfter(() => fire({ cmd: "half" }, "other@example.com"))).length === 0, "Gesturefy 以外の ID は無視する");
ok((await typesAfter(() => fire({ cmd: "half" }, false))).length === 0, "送り主がないときは無視する");
ok((await typesAfter(() => fire({ cmd: "nope" }))).length === 0, "知らないコマンドは無視する");
ok((await typesAfter(() => fire({ type: "half" }))).length === 0, "cmd のないオブジェクトは無視する");
ok((await typesAfter(() => fire(null))).length === 0, "空のメッセージは無視する");

console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
