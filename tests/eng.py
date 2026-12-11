# 英文の境目の画素の確認。マスクは単色の青。
# 使い方: python3 tests/eng.py 画面.png 情報.json   情報.json: {"bands": [[x, y, w, h, covered(true/false)], ...]}  帯の内側（縁の 1 画素を除く）が、covered なら青、でなければ青でないこと。
import json, sys
import numpy as np
from PIL import Image
im = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int)
blue = (im[:, :, 2] > 150) & (im[:, :, 0] < 120)
out = []
for x, y, w, h, covered in json.load(open(sys.argv[2]))["bands"]:
    x0, x1, y0, y1 = int(np.ceil(x)) + 1, int(np.floor(x + w)) - 1, int(np.ceil(y)) + 1, int(np.floor(y + h)) - 1
    if x1 <= x0 or y1 <= y0:
        continue
    cell = blue[y0:y1, x0:x1]
    frac = float(cell.mean()) if cell.size else -1.0
    out.append({"covered": covered, "blue": round(frac, 2), "ok": bool(frac > 0.98 if covered else frac < 0.02)})
print(json.dumps(out))
