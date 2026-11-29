// 設定の画面。縞の設定は storage に保存し、開いているタブへすぐ反映する。マスクの操作はいまのタブだけ（background 経由）。
const api = globalThis.browser || globalThis.chrome;
const E = StripeWanderEngine, $ = (id) => document.getElementById(id);
const NUM = ["wa", "wb", "speed", "angle", "alpha", "rotSpeed"], CHK = ["aa", "rot", "rndFlow", "rndRot", "rndWander"], COL = ["ca", "cb"];
const PAD = ["top", "off", "full", "bottom"], NAME = { off: "オフ", full: "オン（全行）", top: "上半分から交互", bottom: "下半分から交互" };
let cfg = Object.assign(E.defaults(), { ratio: 50 });

const ask = (cmd) => api.runtime.sendMessage({ type: "cmd", cmd }).catch(() => null);
const clampRatio = (v) => Math.max(50, Math.min(90, Math.round(Number(v)) || 50));

function showState(s) {
  document.querySelectorAll(".pad button").forEach((b) => {
    b.className = s && b.dataset.cov === s.coverage ? "on" : "";
    b.setAttribute("aria-checked", String(!!s && b.dataset.cov === s.coverage));
    b.disabled = !s;
  });
  $("full").disabled = !s;
  $("full").textContent = s && s.fs ? "全画面を終える" : "全画面で縞を出す";
  $("status").textContent = s ? "いまのタブ: " + NAME[s.coverage] + (s.fs ? "（全画面）" : "") : "このページでは使えません（Firefox の内部のページなど）。";
}

function show() {
  document.querySelector(`input[name=mode][value="${cfg.mode}"]`).checked = true;
  NUM.forEach((k) => { $(k).value = cfg[k]; });
  CHK.forEach((k) => { $(k).checked = cfg[k]; });
  COL.forEach((k) => { $(k).value = cfg[k]; $(k).disabled = !cfg.mode; });
  $("ratio").value = cfg.ratio;
  $("dir").value = cfg.dir;
  $("rotCw").value = cfg.rotCw ? "1" : "0";
  $("rotSpeed").disabled = $("rotCw").disabled = !cfg.rot;
}

function save() {
  cfg = Object.assign(E.normalize(cfg), { ratio: clampRatio(cfg.ratio) });
  api.storage.local.set({ lhmg: cfg });
  show();
}

const setCov = (c) => ask({ type: "set", coverage: c }).then(showState);
document.querySelectorAll(".pad button").forEach((b) => { b.onclick = () => setCov(b.dataset.cov); });
document.onkeydown = (e) => {
  const c = { ArrowUp: "top", ArrowLeft: "off", ArrowRight: "full", ArrowDown: "bottom" }[e.key];
  if (c && !e.target.matches("input,select")) { e.preventDefault(); setCov(c); }
};
$("full").onclick = () => ask({ type: "fullscreen" }).then((s) => { showState(s); if (s && s.fs) close(); });
document.querySelectorAll("input[name=mode]").forEach((r) => { r.onchange = () => { cfg.mode = +r.value; save(); }; });
NUM.forEach((k) => { $(k).onchange = () => { cfg[k] = $(k).value; save(); }; });
CHK.forEach((k) => { $(k).onchange = () => { cfg[k] = $(k).checked; save(); }; });
COL.forEach((k) => { $(k).onchange = () => { cfg[k] = $(k).value; save(); }; });
$("ratio").onchange = () => { cfg.ratio = $("ratio").value; save(); };
$("dir").onchange = () => { cfg.dir = +$("dir").value; save(); };
$("rotCw").onchange = () => { cfg.rotCw = $("rotCw").value === "1"; save(); };
api.storage.local.get("lhmg").then((r) => { cfg = Object.assign(E.normalize(r.lhmg), { ratio: clampRatio(r.lhmg && r.lhmg.ratio) }); show(); });
ask({ type: "get" }).then(showState);
