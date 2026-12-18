#!/bin/sh
# 本物の拡張として読み込んで確かめる（web-ext + Playwright の Firefox + Xvfb）。
# ショートカット（background → content script）で、マスクが出る → 全画面 → 本物のクリックで全画面が終わる → マスクが消える、をページ側から見て確かめ、画面も撮る。
# 使い方: tests/e2e.sh  （web-ext、xvfb-run、xfwm4、xdotool、ffmpeg が必要）
set -eu
cd "$(dirname "$0")/.."
ROOT=$(pwd)
WEBEXT=${WEBEXT:-/workspace/ff-tools/node_modules/.bin/web-ext}
FIREFOX=${FIREFOX:-$HOME/.cache/ms-playwright/firefox-1555/firefox/firefox}
mkdir -p screenshots tests/out
LOG=$ROOT/tests/out/e2e-beacons.log; : > "$LOG"
node -e '
const http = require("http"), fs = require("fs");
const text = "縞の試験ページです。行の上半分と下半分を交互に覆います。This line is long enough to wrap. ".repeat(6);
http.createServer((q, r) => {
  if (q.url.startsWith("/b")) { fs.appendFileSync(process.argv[1], q.url.slice(3) + "\n"); r.end("ok"); return; }
  r.setHeader("content-type", "text/html; charset=utf-8");
  r.end(`<!doctype html><meta charset=utf-8><body style="margin:0;font:24px/1.8 sans-serif;padding:40px;max-width:900px"><h1>e2e</h1>${"<p>" + text + "</p>".repeat(1)}${"<p>" + text + "</p>"}<a id=l href="#l" onclick="window.__c=1">リンク</a><script>
    setInterval(() => { const o = [...document.documentElement.children].find((k) => k.style.zIndex === "2147483647"); const on = !!o;   // 句点の印の重ね（1.0.102 から既定で A・B がオン）は後ろに来るので、最初の重ね（縞の板）を見る
      const e = document.elementFromPoint(640, 400); const hit = on && o.contains(e);
      fetch("/b?overlay=" + on + "&hit=" + hit + "&anims=" + document.getAnimations().length + "&t=" + Date.now()); }, 500);
  <\/script>`);
}).listen(18766, "127.0.0.1");' "$LOG" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
timeout 170 xvfb-run -a -s "-screen 0 1280x800x24" sh -c "
  xfwm4 --compositor=off --sm-client-disable >/dev/null 2>&1 &
  sleep 2
  $WEBEXT run -s src --firefox $FIREFOX --no-input --no-reload --start-url http://127.0.0.1:18766/ >/dev/null 2>&1 &
  WE=\$!
  echo before >> $LOG
  sleep 18
  xdotool mousemove 1200 700 click 1; sleep 1
  echo mask-on >> $LOG
  xdotool key alt+shift+w; sleep 4
  ffmpeg -loglevel error -y -f x11grab -video_size 1280x800 -i \$DISPLAY -frames:v 1 -update 1 $ROOT/screenshots/e2e-mask.png
  echo fs-on >> $LOG
  xdotool key alt+shift+z; sleep 4
  ffmpeg -loglevel error -y -f x11grab -video_size 1280x800 -i \$DISPLAY -frames:v 1 -update 1 $ROOT/screenshots/e2e-fullscreen.png
  echo fs-after-click >> $LOG
  xdotool mousemove 640 400 click 1; sleep 4
  echo mask-off >> $LOG
  xdotool key alt+shift+w; sleep 4
  kill -INT \$WE; sleep 2; true"
python3 - "$LOG" <<'PY'
import sys
lines = open(sys.argv[1]).read().split("\n")
phase, seen = None, {}
for l in lines:
    if l in ("before", "mask-on", "fs-on", "fs-after-click", "mask-off"): phase = l; continue
    if l.startswith("overlay="):
        d = dict(kv.split("=") for kv in l.split("&") if "=" in kv)
        seen.setdefault(phase, []).append((d["overlay"], d["hit"], int(d["anims"])))
def last(p): return seen.get(p, [("none", "none", 0)])[-1]
print("beacons per phase:", {k: len(v) for k, v in seen.items()})
r = {p: last(p) for p in ("before", "mask-on", "fs-on", "fs-after-click", "mask-off")}
print(r)
ok = (r["before"][0] == "false" and r["mask-on"][0] == "true" and r["mask-on"][1] == "false" and r["mask-on"][2] >= 1
      and r["fs-on"][0] == "true" and r["fs-on"][1] == "true"
      and r["fs-after-click"][0] == "true" and r["fs-after-click"][1] == "false" and r["mask-off"][0] == "false")
print("OK" if ok else "FAIL")
sys.exit(0 if ok else 1)
PY
