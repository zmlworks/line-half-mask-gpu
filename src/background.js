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
  await send(msg);
  return send({ type: "get" }, { frameId: 0 });
}

api.commands.onCommand.addListener((name) => { if (SHORTCUTS[name]) toTab(SHORTCUTS[name]); });
api.runtime.onMessage.addListener((m) => (m && m.type === "cmd" ? toTab(m.cmd) : undefined));
