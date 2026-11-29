# 画面写真の赤い画素と、期待する窓（四角の一覧）を照合する。縁の 1 画素は見ない。
# 使い方: python3 tests/check.py 画像.png 期待.json   期待.json: {"rects": [[x, y, w, h], ...]}
import json, sys
import numpy as np
from PIL import Image
im = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int)
H, W, _ = im.shape
red = (im[:, :, 0] > 200) & (im[:, :, 1] < 90) & (im[:, :, 2] < 90)
exp = json.load(open(sys.argv[2]))
dpr = exp.get("dpr", 1)
inner = np.zeros((H, W), bool)      # 期待の窓を 1 画素縮めたもの（ここは必ず赤）
outer = np.zeros((H, W), bool)      # 期待の窓を 1 画素広げたもの（ここから外は赤でない）
for x, y, w, h in exp["rects"]:
    x0, y0, x1, y1 = x * dpr, y * dpr, (x + w) * dpr, (y + h) * dpr
    inner[max(0, int(np.ceil(y0)) + 1):max(0, int(np.floor(y1)) - 1), max(0, int(np.ceil(x0)) + 1):max(0, int(np.floor(x1)) - 1)] = True
    outer[max(0, int(np.floor(y0)) - 1):max(0, int(np.ceil(y1)) + 1), max(0, int(np.floor(x0)) - 1):max(0, int(np.ceil(x1)) + 1)] = True
missing = int((inner & ~red).sum())
extra = int((red & ~outer).sum())
print(json.dumps({"size": [W, H], "red": int(red.sum()), "inner": int(inner.sum()), "missing": missing, "extra": extra}))
