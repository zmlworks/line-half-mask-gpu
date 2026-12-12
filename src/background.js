// ショートカットとポップアップの操作を、いまのタブの content.js へ伝える。
// 入っていないタブ（拡張を入れる前から開いていたタブ）には、その場で content.js を入れる。
const api = globalThis.browser || globalThis.chrome;
const FILES = ["engine.js", "lines.js", "content.js"];
const SHORTCUTS = { "toggle-mask": { type: "toggle" }, "swap-parity": { type: "swap" }, fullscreen: { type: "fullscreen" } };

async function toTab(msg) {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab) return null;
  const send = (m, opt) => api.tabs.sendMessage(tab.id, m, opt).catch(() => null);
  let top = await send({ type: "get" }, { frameId: 0 });
  if (!top) {
    try { await api.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: FILES }); } catch (_) { return null; }
    top = await send({ type: "get" }, { frameId: 0 });
  }
  if (!top) return null;
  if (msg.type === "get") return top;
  if (msg.type === "lock" && msg.on == null) msg = { type: "lock", on: !top.lock };      // 入れ替えモードは、一番上のページの状態で決める
  if (msg.type === "pick" && msg.on == null) msg = { type: "pick", on: !top.pick };      // クリックで色反転の玉モードも同じ
  await send(msg);
  return send({ type: "get" }, { frameId: 0 });
}

api.commands.onCommand.addListener((name) => { if (SHORTCUTS[name]) toTab(SHORTCUTS[name]); });
api.runtime.onMessage.addListener((m) => (m && m.type === "cmd" ? toTab(m.cmd) : undefined));

// Gesturefy（「他のアドオンにメッセージを送る」）からの操作。送り主が Gesturefy のときだけ受け、いまのタブへ同じ命令を渡す。
const GESTUREFY = "{506e023c-7f2b-40a3-8066-bc5deb40aebe}";
function extCmd(m) {
  if (typeof m === "string") {
    m = m.trim();
    if (m.charAt(0) === "{") { try { m = JSON.parse(m); } catch (_) { return m; } }
    else return m;
  }
  return m && typeof m.cmd === "string" ? m.cmd.trim() : "";
}
api.runtime.onMessageExternal.addListener((m, sender) => {
  if (!sender || sender.id !== GESTUREFY) return;
  const cmd = extCmd(m);
  if (cmd === "half") return toTab({ type: "half" });
  if (cmd === "full") return toTab({ type: "full" });
  if (cmd === "lock") return toTab({ type: "lock" });
  if (cmd === "orbclick") return toTab({ type: "pick" });
  if (cmd === "swap") {
    return toTab({ type: "get" }).then((st) => (st && (st.coverage === "top" || st.coverage === "bottom") ? toTab({ type: "swap" }) : st || null));
  }
});
