// 設定の画面。縞の設定は storage に保存し、開いているタブへすぐ反映する。マスクの操作はいまのタブだけ（background 経由）。
const api = globalThis.browser || globalThis.chrome;
const E = StripeWanderEngine, $ = (id) => document.getElementById(id);
const NUM = ["wa", "wb", "speed", "rotSpeed", "orbSpeed", "orbScale", "orbMag", "orbPause", "orbAlpha"], CHK = ["aa", "rot", "rndFlow", "rndRot", "rndWander", "solid", "pa", "pb", "pc", "eng", "orbDot", "orbZoom", "orbInk", "orbHalf", "orbAll", "orbPastel", "orbLite"], COL = ["ca", "cb", "sc", "orbColor", "orbFill"], RGB = ["R", "G", "B"];
const INV = { full: "off", off: "full", top: "bottom", bottom: "top" }, NAME = { off: "オフ", full: "オン（全行）", top: "上半分から交互", bottom: "下半分から交互" };
let cfg = Object.assign(E.defaults(), { ratio: 50 }), cur = null;

const ask = (cmd) => api.runtime.sendMessage({ type: "cmd", cmd }).catch(() => null);
const clampRatio = (v) => Math.max(50, Math.min(90, Math.round(Number(v)) || 50));

function showState(s) {
  cur = s;
  document.querySelectorAll(".pad button[data-cov]").forEach((b) => {
    b.className = s && b.dataset.cov === s.coverage ? "on" : "";
    b.setAttribute("aria-checked", String(!!s && b.dataset.cov === s.coverage));
    b.disabled = !s;
  });
  $("full").disabled = $("lock").disabled = $("pick").disabled = $("inv").disabled = !s;
  $("lock").textContent = s && s.lock ? "クリック入れ替えを終える" : "クリック入れ替えモード";
  $("pick").textContent = s && s.pick ? "クリックで色反転の玉を終える" : "クリックで色反転の玉モード";
  $("status").textContent = s ? "いまのタブ: " + NAME[s.coverage] + (s.fs ? "（全画面）" : "") + (s.lock ? "（クリックで入れ替え）" : "") + (s.pick ? "（クリックで色反転の玉）" : "") : "このページでは使えません（Firefox の内部のページなど）。";
}

function show() {
  $("mode").checked = cfg.mode === 1;
  NUM.forEach((k) => { $(k).value = cfg[k]; });
  $("orbSpeedRange").value = cfg.orbSpeed;
  CHK.forEach((k) => { $(k).checked = cfg[k]; });
  COL.forEach((k) => {
    const v = parseInt(cfg[k].slice(1), 16);
    RGB.forEach((c, i) => { $(k + c).value = (v >> (16 - 8 * i)) & 255; $(k + c).disabled = k === "sc" ? !cfg.solid : k === "orbColor" ? cfg.orbKind === "invert" && !cfg.orbInk : k === "orbFill" ? false : !cfg.mode; });
  });
  $("ratio").value = cfg.ratio;
  $("rotSpeed").disabled = !cfg.rot;
  $("orbDir").value = cfg.orbDir;
  $("orbKind").value = cfg.orbKind;
  $("orbOverlap").value = cfg.orbOverlap;
  $("orbOrder").value = cfg.orbOrder;
  $("rowOverlap").hidden = cfg.orbKind !== "invert";               // 重なりの扱いは色反転の玉だけ
  $("rowFill").hidden = cfg.orbKind !== "fill";                          // 玉の色は色指定の玉だけ
  $("rowInk").hidden = cfg.orbKind !== "invert";                         // 文字色を指定するかは色反転の玉だけ
  $("rowSpark").hidden = cfg.orbKind === "invert" && !cfg.orbInk;
  $("sparkLabel").textContent = cfg.orbKind === "invert" ? "文字色（RGB）" : "重なった文字色（RGB）";        // 色反転では「文字色を指定」のときだけ文字色の欄を出す
  $("engRatio").value = cfg.engRatio;
  $("engRatio").disabled = !cfg.eng;
}

function save() {
  cfg = Object.assign(E.normalize(cfg), { ratio: clampRatio(cfg.ratio) });
  api.storage.local.set({ lhmg: cfg });
  show();
}

const setCov = (c) => ask({ type: "set", coverage: c }).then(showState);
document.querySelectorAll(".pad button[data-cov]").forEach((b) => { b.onclick = () => setCov(b.dataset.cov); });
$("inv").onclick = () => cur && setCov(INV[cur.coverage]);      // オン↔オフ、上半分↔下半分
document.onkeydown = (e) => {
  const c = { ArrowUp: "top", ArrowLeft: "off", ArrowRight: "full", ArrowDown: "bottom" }[e.key];
  if (c && !e.target.matches("input,select")) { e.preventDefault(); setCov(c); }
};
$("lock").onclick = () => ask({ type: "lock" }).then((s) => { showState(s); if (s && s.lock) close(); });
$("pick").onclick = () => ask({ type: "pick" }).then((s) => { showState(s); if (s && s.pick) close(); });
$("help").onclick = (e) => { e.preventDefault(); api.runtime.openOptionsPage(); close(); };
["orbDir", "orbKind", "orbOverlap", "orbOrder"].forEach((k) => { $(k).onchange = () => { cfg[k] = $(k).value; save(); }; });
$("full").onclick = () => ask({ type: "fullscreen" }).then((s) => { showState(s); if (s && s.fs) close(); });
$("mode").onchange = () => { cfg.mode = $("mode").checked ? 1 : 0; save(); };
// 玉の動く速度のレバー: 動かしているあいだは数字だけ合わせ、離したときに保存する。
$("orbSpeedRange").oninput = () => { $("orbSpeed").value = $("orbSpeedRange").value; };
$("orbSpeedRange").onchange = () => { cfg.orbSpeed = $("orbSpeedRange").value; save(); };
NUM.forEach((k) => { $(k).onchange = () => { cfg[k] = $(k).value; save(); }; });
CHK.forEach((k) => { $(k).onchange = () => { cfg[k] = $(k).checked; save(); }; });
COL.forEach((k) => RGB.forEach((c) => { $(k + c).onchange = () => {
  const n = RGB.map((d) => Math.max(0, Math.min(255, Math.round(Number($(k + d).value) || 0))));
  cfg[k] = "#" + n.map((x) => x.toString(16).padStart(2, "0")).join("");
  save();
}; }));
$("engRatio").onchange = () => { cfg.engRatio = $("engRatio").value; save(); };
$("ratio").onchange = () => { cfg.ratio = $("ratio").value; save(); };
api.storage.local.get("lhmg").then((r) => { cfg = Object.assign(r.lhmg && Object.keys(r.lhmg).length ? E.normalize(r.lhmg) : E.defaults(), { ratio: clampRatio(r.lhmg && r.lhmg.ratio) });   // 保存がなければ新しい既定
  show(); });
ask({ type: "get" }).then(showState);
