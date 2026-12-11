# 句点の目立たせ方（A 赤い字 / B 赤い縦線 / C 穴）の画素の確認。
# 使い方: python3 tests/punct.py 素の画面.png 単色マスクだけ.png 試す画面.png 情報.json   情報.json: {"mode": 0|1|2, "marks": [[x,y,w,h]...], "holes": [[x,y,w,h]...]}
import json, sys
import numpy as np
from PIL import Image
load = lambda f: np.asarray(Image.open(f).convert("RGB")).astype(int)
plain, masked, test = load(sys.argv[1]), load(sys.argv[2]), load(sys.argv[3])
info = json.load(open(sys.argv[4]))
ink = lambda im: im.max(2) < 140
red = lambda im: (im[:, :, 0] > 150) & (im[:, :, 1] < 120) & (im[:, :, 2] < 120)
def bbox(m):
    ys, xs = np.nonzero(m)
    return None if len(xs) == 0 else (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
out = []
if info["mode"] in (0, 1):
    for x, y, w, h in info["marks"]:
        x0, y0, x1, y1 = int(round(x)), int(round(y)), int(round(x + w)), int(round(y + h))
        cell = (slice(y0, y1), slice(x0, x1))
        tr = bbox(red(test)[cell])
        pi = bbox(ink(plain)[cell])
        r = {"ink": pi, "red": tr}
        if pi and tr:
            if info["mode"] == 0:      # 赤い字: 赤い字の四角の中の墨の 85% 以上が赤で覆われ（cover[1]）、赤い画素の 65% 以上が元の墨の上にある（cover[0]。赤い字の縁のにじみは墨と判定されないため 100% にならない）
                R, I = red(test)[cell], ink(plain)[cell]
                box = np.zeros_like(R); box[tr[1]:tr[3] + 1, tr[0]:tr[2] + 1] = True
                if info.get("line"):          # B も一緒のとき: 縦線の列は数えない
                    keep = np.ones(R.shape[1], bool)
                    for c in range(R.shape[1]):
                        if R[:, c].sum() >= 0.9 * R.shape[0]: keep[c] = False
                    R, I = R[:, keep], I[:, keep]
                    box = box[:, keep]
                both = int((R & I).sum())
                r["cover"] = [round(both / max(1, int(R.sum())), 2), round(both / max(1, int((I & box).sum())), 2)]
                r["ok"] = bool(r["cover"][1] >= 0.85 and r["cover"][0] >= 0.65)
            else:                      # 赤い縦線: 墨の中心に近く、行の高さの 9 割以上、幅 2 画素前後
                cols = red(test)[cell].sum(0)
                full = np.nonzero(cols >= 0.9 * (y1 - y0))[0]
                cx = (pi[0] + pi[2]) / 2
                r["ok"] = bool(len(full) >= 1 and abs((full.min() + full.max()) / 2 - cx) <= 2.5 and len(full) <= 3)
                r["line"] = [int(full.min()), int(full.max())] if len(full) else None
        else:
            r["ok"] = False
        out.append(r)
else:
    for x, y, w, h in info["holes"]:
        cell = (slice(int(y), int(y + h)), slice(int(x), int(x + w)))
        base = int(ink(plain)[cell].sum())            # 素の画面の墨
        got = int(ink(test)[cell].sum())              # 穴から見える墨
        if info.get("line"):                          # B も一緒のとき: 縦線が覆うぶん、見える墨は少なくなる
            got = got + int(red(test)[cell].sum()) - int((red(test)[cell] & ~ink(plain)[cell]).sum())
            base = base
        ctl = int(ink(masked)[cell].sum())            # 穴なし（単色マスクだけ）の墨
        out.append({"plain": base, "hole": got, "masked": ctl, "ok": bool(base > 0 and got >= 0.8 * base and ctl == 0)})
print(json.dumps(out))
