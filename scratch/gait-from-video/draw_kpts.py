#!/usr/bin/env python3
"""A sheet of frames with the tracked keypoints drawn (docs/gait-from-video.md).

  python -I draw_kpts.py CLIP TRACK.npz OUT.jpg [--frames 0,8,16 | --n 8] [--crop] [--marks MARKS.json]

Near side (the model's 'left' or 'right', whichever it calls it) in warm colours, the other in cool; paws as filled dots,
filled white when the measure calls the foot planted (--marks: the stance table measure.py wrote).
"""
import argparse
import json

import cv2
import numpy as np

EDGES = [(0, 1), (0, 2), (1, 3), (2, 4), (5, 7), (7, 9), (6, 8), (8, 10), (11, 13), (13, 15), (12, 14), (14, 16), (5, 11), (6, 12), (3, 5), (4, 6)]
COL = {i: (40, 160, 255) for i in (5, 7, 9, 11, 13, 15)}   # left: orange (BGR)
COL.update({i: (255, 180, 40) for i in (6, 8, 10, 12, 14, 16)})   # right: blue
PAWS = {9: "FL", 10: "FR", 15: "HL", 16: "HR"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("clip"), ap.add_argument("track"), ap.add_argument("out")
    ap.add_argument("--frames", default=None), ap.add_argument("--n", type=int, default=8), ap.add_argument("--cols", type=int, default=4)
    ap.add_argument("--crop", action="store_true"), ap.add_argument("--marks", default=None), ap.add_argument("--h", type=int, default=300)
    a = ap.parse_args()
    T = np.load(a.track, allow_pickle=False)
    K, C, B = T["kpts"], T["conf"], T["boxes"]
    N = len(K)
    idx = [int(v) for v in a.frames.split(",")] if a.frames else [int(round(v)) for v in np.linspace(0, N - 1, a.n)]
    marks = json.load(open(a.marks)) if a.marks else None
    cap = cv2.VideoCapture(a.clip)
    tiles = []
    for f in idx:
        cap.set(cv2.CAP_PROP_POS_FRAMES, f)
        ok, im = cap.read()
        if not ok:
            continue
        k, c = K[f], C[f]
        s = max(1, int(round((B[f][3] - B[f][1]) / 120))) if np.isfinite(B[f][0]) else 2
        for i, j in EDGES:
            if c[i] > 0.25 and c[j] > 0.25:
                cv2.line(im, tuple(int(v) for v in k[i]), tuple(int(v) for v in k[j]), COL.get(j, COL.get(i, (200, 200, 200))), s, cv2.LINE_AA)
        for i in range(17):
            if c[i] > 0.25:
                col = COL.get(i, (60, 220, 60))
                planted = marks and i in PAWS and any(s0 <= f <= s1 for s0, s1 in marks["stance"][PAWS[i]])
                cv2.circle(im, tuple(int(v) for v in k[i]), 3 * s if i in PAWS else 2 * s, (255, 255, 255) if planted else col, -1, cv2.LINE_AA)
                if i in PAWS:
                    cv2.circle(im, tuple(int(v) for v in k[i]), 3 * s, col, max(1, s // 2), cv2.LINE_AA)
        if a.crop and np.isfinite(B[f][0]):
            x0, y0, x1, y1 = B[f]
            mx, my = 0.2 * (x1 - x0), 0.2 * (y1 - y0)
            im = im[max(0, int(y0 - my)):int(y1 + my), max(0, int(x0 - mx)):int(x1 + mx)]
        im = cv2.resize(im, (int(im.shape[1] * a.h / im.shape[0]), a.h), interpolation=cv2.INTER_AREA)
        cv2.putText(im, f"{f}", (6, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(im, f"{f}", (6, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(im)
    w = max(t.shape[1] for t in tiles)
    tiles = [cv2.copyMakeBorder(t, 0, 0, 0, w - t.shape[1], cv2.BORDER_CONSTANT) for t in tiles]
    rows = [np.hstack(tiles[i:i + a.cols] + [np.zeros_like(tiles[0])] * (a.cols - len(tiles[i:i + a.cols]))) for i in range(0, len(tiles), a.cols)]
    cv2.imwrite(a.out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85])


if __name__ == "__main__":
    main()
