#!/usr/bin/env python3
"""Stride timing from a side-on clip's keypoints (docs/gait-from-video.md).

  python -I measure.py TRACK.npz OUT.json [--croup-m 1.1] [--from F0 --to F1] [--tol 0.05] [--plot OUT.png]

What it does, in order:
  1. the camera's motion is taken out: every keypoint is carried into the first frame's coordinates by the chain of
     background fits pose_track.py stored, so a planted foot stands still and a pan does not count as travel;
  2. footprints: the model swaps its 'left' and 'right' paws between frames, so the two fore paw points (and the two hind)
     are pooled. A planted foot leaves a run of frames with a point at one place along the travel; the places are the
     peaks of the pooled points' histogram, and a footprint is the longest run of frames with either point within
     `--tol` of a stride (0.05) of its peak. Its ends are carried from the frame outside the tolerance to the place itself
     at the speed the foot crossed with. In a walk or a trot successive footprints of a pair alternate left and right,
     so the footprints in order along the travel are dealt to two feet in turn (a gap of about two spacings skips one);
     which of the two is 'left' is the label the model gave it more often (a vote, reported as label_separation;
     checked by eye on the drawn sheet);
  3. per stride of each foot: the period (touchdown to touchdown), the duty factor, the distance between its
     footprints; per stride of the reference hind foot, each other foot's lag; the nose's height over each fore stride.
Not for a gallop: there the two feet of a pair land close together and step 2's alternation does not hold.
Lengths are in units of the hip points' height (on the rump near the tail's root, above the hind feet's ground line),
measured in the clip. A speed in m/s, and so the Froude number, needs the animal's real hip height: --croup-m.
"""
import argparse
import json

import numpy as np
from scipy.signal import find_peaks, savgol_filter

N = {n: i for i, n in enumerate(["nose", "l_eye", "r_eye", "l_ear", "r_ear", "l_shoulder", "r_shoulder", "l_elbow", "r_elbow", "l_front_paw", "r_front_paw",
                                 "l_hip", "r_hip", "l_knee", "r_knee", "l_back_paw", "r_back_paw"])}


def stabilise(K, cam):
    """Keypoints carried into frame 0's coordinates; also the zoom against frame 0."""
    out, zoom, A = np.empty_like(K), np.ones(len(K)), np.eye(3)
    for t in range(len(K)):
        M = np.vstack([cam[t], [0, 0, 1]])   # last frame -> this frame
        A = A @ np.linalg.inv(M)             # this frame -> frame 0
        out[t] = K[t] @ A[:2, :2].T + A[:2, 2]
        zoom[t] = np.sqrt(abs(np.linalg.det(A[:2, :2])))
    return out, zoom


def fill(x):
    x = x.copy()
    ok = np.isfinite(x)
    if ok.sum() >= 2:
        x[~ok] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), x[ok])
    return x


def footprints(X, t, fps, tol, minf, step=0.0, gap=2):
    """X: (n, 2) the pair's two points along the travel (NaN where the model was unsure). Returns footprints in order
    along the travel: dicts with x, td, lo (s), i0, i1 (frames), cut0, cut1, vote (share of frames the nearer point was
    the model's 'left')."""
    n, bw = len(X), 0.02
    v = X[np.isfinite(X)]
    if len(v) < minf * 2:
        return []
    lo, hi = v.min() - 0.1, v.max() + 0.1
    hist, edges = np.histogram(v, bins=np.arange(lo, hi + bw, bw))
    k = max(1, int(round(tol / bw)))
    hs = np.convolve(hist, np.ones(2 * k + 1), "same")
    pk, _ = find_peaks(hs, distance=max(1, int(0.2 / bw)), height=0.6 * minf)
    out = []
    for p in pk:
        x0 = edges[p] + bw / 2
        for _ in range(2):
            d = np.abs(X - x0)
            d[~np.isfinite(d)] = 1e9
            near, which = d.min(axis=1), d.argmin(axis=1)
            on = near < tol
            best, i = None, 0
            while i < n:   # runs of 'on', bridging gaps of up to `gap` frames
                if on[i]:
                    j, last, cnt = i, i, 1
                    while j + 1 < n and (on[j + 1] or (j + 1 - last) <= gap):
                        j += 1
                        if on[j]:
                            last, cnt = j, cnt + 1
                    if best is None or cnt > best[2]:
                        best = (i, last, cnt)
                    i = j + 1
                else:
                    i += 1
            if best is None or best[2] < minf:
                best = None
                break
            a, b, _ = best
            sel = np.arange(a, b + 1)[on[a:b + 1]]
            x0 = float(np.median(X[sel, which[sel]]))
        if best is None:
            continue
        ta, tb, cut0, cut1 = t[a], t[b], a == 0, b == n - 1
        if not cut0:   # the foot comes in from behind: the point at the frame before that is behind the place and nearest it
            prev = X[a - 1][np.isfinite(X[a - 1]) & (X[a - 1] < x0)]
            if len(prev):
                vv = (X[a, which[a]] - prev.max()) * fps
                ta = t[a - 1] + min(1.0 / fps, max(0.0, (x0 - prev.max()) / vv)) if vv > 1e-6 else t[a]
        if not cut1:   # and leaves ahead
            nxt = X[b + 1][np.isfinite(X[b + 1]) & (X[b + 1] > x0)]
            if len(nxt):
                vv = (nxt.min() - X[b, which[b]]) * fps
                tb = t[b + 1] - min(1.0 / fps, max(0.0, (nxt.min() - x0) / vv)) if vv > 1e-6 else t[b]
        out.append({"x": x0, "td": float(ta), "lo": float(tb), "i0": int(a), "i1": int(b), "cut0": bool(cut0), "cut1": bool(cut1), "vote": float(np.mean(which[sel] == 0))})
    out.sort(key=lambda f: f["x"])
    # one footprint a place: of two whose places are within the tolerance, the longer; and time must run with the travel
    keep = []
    for f in out:
        if keep and f["x"] - keep[-1]["x"] < 2 * tol:
            if f["i1"] - f["i0"] > keep[-1]["i1"] - keep[-1]["i0"]:
                keep[-1] = f
            continue
        keep.append(f)
    # the pair's footprints are a chain: each about half a stride on from the last (`step`, from the half period the
    # pair's own points repeat with), later in time; of all such chains through the candidates, the one that stands longest
    if step and len(keep) >= 2:
        dur = [f["lo"] - f["td"] for f in keep]
        best, back = dur[:], [-1] * len(keep)
        for i in range(len(keep)):
            for j in range(i):
                r = (keep[i]["x"] - keep[j]["x"]) / step
                if keep[i]["td"] > keep[j]["td"] and (0.6 <= r <= 1.4 or 1.6 <= r <= 2.4):
                    sc = best[j] + dur[i] - (0.5 * np.median(dur) if r > 1.5 else 0)
                    if sc > best[i]:
                        best[i], back[i] = sc, j
        i, chain = int(np.argmax(best)), []
        while i >= 0:
            chain.append(keep[i])
            i = back[i]
        keep = chain[::-1]
    return keep


def half_period(raw, body, fps, lo=0.12, hi=1.3):
    """The time a pair's points take to repeat: half a stride in a walk or a trot (left and right alike). The first
    prominent peak of the summed autocorrelation of the speed of each pair's leading and trailing point (the speed, so a
    slow drift against the body does not count as likeness)."""
    n = len(body)
    ac = np.zeros(n - 1)
    for X in raw.values():
        for sig in (np.nanmax(X, axis=1), np.nanmin(X, axis=1)):
            y = fill(sig) - body
            if not np.isfinite(y).all():
                continue
            y = np.diff(savgol_filter(y, 5, 2) if n >= 7 else y)
            y = (y - y.mean()) / (y.std() + 1e-9)
            ac += np.correlate(y, y, "full")[n - 2:] / np.arange(n - 1, 0, -1)
    a0, a1 = max(2, int(lo * fps)), min(int(hi * fps), n // 2)
    if a1 <= a0 + 2:
        return float("nan")
    seg = ac[a0:a1]
    pk, _ = find_peaks(seg, prominence=0.3 * (seg.max() - seg.min()))
    pk = [i for i in pk if seg[i] > 0.5 * seg.max()]
    i = pk[0] if len(pk) else int(seg.argmax())
    if 0 < i < len(seg) - 1:
        dd = seg[i - 1] - 2 * seg[i] + seg[i + 1]
        i = i + (0.5 * (seg[i - 1] - seg[i + 1]) / dd if dd else 0)
    return float((a0 + i) / fps)


def deal(fp):
    """Footprints in order along the travel dealt to the pair's two feet in turn; a gap of about two spacings skips a turn."""
    if not fp:
        return [], [], 0.0
    sp = np.diff([f["x"] for f in fp])
    med = float(np.median(sp)) if len(sp) else 0.0
    feet, k = ([], []), 0
    for i, f in enumerate(fp):
        if i and med > 0:
            k += max(1, int(round((f["x"] - fp[i - 1]["x"]) / med)))
        f["k"] = k   # its place in the pair's sequence (a skipped number: a footprint not found)
        feet[k % 2].append(f)
    return feet[0], feet[1], med


def circ(a):
    a = np.asarray(a, float)
    if not len(a):
        return [float("nan"), float("nan"), 0]
    s, c = np.sin(2 * np.pi * a).mean(), np.cos(2 * np.pi * a).mean()
    m = (np.arctan2(s, c) / (2 * np.pi)) % 1
    d = a - m - np.round(a - m)
    return [float(m), float(np.sqrt((d * d).mean())), len(a)]


def ms(a):
    a = np.asarray(a, float)
    return [float(a.mean()), float(a.std(ddof=1)) if len(a) > 1 else float("nan"), len(a)] if len(a) else [float("nan"), float("nan"), 0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("track"), ap.add_argument("out")
    ap.add_argument("--croup-m", type=float, default=None), ap.add_argument("--tol", type=float, default=0.05, help="a standing foot stays within this share of a stride of its place")
    ap.add_argument("--from", dest="f0", type=int, default=0), ap.add_argument("--to", dest="f1", type=int, default=None)
    ap.add_argument("--thr", type=float, default=0.3), ap.add_argument("--plot", default=None), ap.add_argument("--slow", type=float, default=1.0)
    ap.add_argument("--no-cam", action="store_true", help="a still camera: do not use the background fit")
    ap.add_argument("--period", type=float, default=None, help="the stride period (s) where the autocorrelation picks a wrong one")
    ap.add_argument("--swap", default="", help="'fore', 'hind' or 'fore,hind': the eye's correction where the model's left-right vote is wrong")
    a = ap.parse_args()
    T = np.load(a.track, allow_pickle=False)
    fps = float(T["fps"]) * a.slow
    K, C = T["kpts"][a.f0:a.f1], T["conf"][a.f0:a.f1]
    cam = T["cam"][a.f0:a.f1].copy()
    cam[0] = [[1, 0, 0], [0, 1, 0]]
    if a.no_cam:
        cam[:] = [[1, 0, 0], [0, 1, 0]]
    S, zoom = stabilise(K, cam)
    S[C < a.thr] = np.nan
    n = len(S)
    t = np.arange(n) / fps
    # the body: the middle of the shoulder and hip points; its travel a straight line in time
    body = fill(np.nanmean(S[:, [N["l_shoulder"], N["r_shoulder"], N["l_hip"], N["r_hip"]], 0], axis=1))
    slope, icpt = np.polyfit(t, body, 1)
    d = 1.0 if slope > 0 else -1.0   # the direction of travel on the screen
    pairs = {"F": (N["l_front_paw"], N["r_front_paw"]), "H": (N["l_back_paw"], N["r_back_paw"])}
    gy = {p: np.nanpercentile(S[:, list(ix), 1], 90) for p, ix in pairs.items()}   # the ground line: the lowest the paws go
    hips = np.nanmean(S[:, [N["l_hip"], N["r_hip"]]], axis=1)
    h = float(np.nanmedian(gy["H"] - hips[:, 1]))   # the unit of length: the hip points above the hind feet's ground line
    shoulder = float(np.nanmedian(gy["F"] - np.nanmean(S[:, [N["l_shoulder"], N["r_shoulder"]], 1], axis=1)))
    blen = float(np.nanmedian(np.linalg.norm(S[:, N["nose"]] - hips, axis=1)))   # nose to the hip points: the body's length
    vb = abs(slope) / h   # hip heights a second
    res = {"frames": n, "fps": fps, "direction": "right" if d > 0 else "left", "h_px": h, "shoulder_point_h": shoulder / h, "body_h": blen / h,
           "speed_h_s": float(vb), "speed_bodies_s": float(abs(slope) / blen), "zoom_range": [float(zoom.min()), float(zoom.max())], "mean_score": float(np.nanmean(C))}
    feet, sep, raw = {}, {}, {}
    for p, ix in pairs.items():
        raw[p] = S[:, list(ix), 0] * d / h
    bodyh = (icpt + slope * t) * d / h
    with np.errstate(all="ignore"):
        Th = a.period / 2 if a.period else half_period(raw, bodyh, fps)
    step = vb * Th if Th == Th else 0.0   # half a stride along the ground, in h
    res["half_period_autocorr_s"] = Th
    for p, ix in pairs.items():
        X = raw[p]
        tol = max(0.04, a.tol * 2 * step) if step else max(0.05, a.tol * 1.5)
        fp = footprints(X, t, fps, tol, max(2, int(0.07 * fps)), step)
        A, B, med = deal(fp)
        va, vb_ = (np.mean([f["vote"] for f in A]) if A else 0.5), (np.mean([f["vote"] for f in B]) if B else 0.5)
        left_is_a = (va >= vb_) != (("fore" if p == "F" else "hind") in a.swap)
        feet[p + "L"], feet[p + "R"] = (A, B) if left_is_a else (B, A)
        sep["fore" if p == "F" else "hind"] = float(abs(va - vb_))
    res["label_separation"] = sep
    per, duty, length = {}, {}, {}
    for name, F in feet.items():
        P_, D_, L_ = [], [], []
        for i in range(len(F) - 1):
            if F[i]["cut0"] or F[i + 1]["k"] - F[i]["k"] != 2:
                continue   # a stance already under way at the first frame has no touchdown; a skipped footprint is two strides
            T_ = F[i + 1]["td"] - F[i]["td"]
            P_.append(T_), D_.append((F[i]["lo"] - F[i]["td"]) / T_), L_.append(F[i + 1]["x"] - F[i]["x"])
        per[name], duty[name], length[name] = P_, D_, L_
    ref = "HL" if len(per["HL"]) >= len(per["HR"]) else "HR"
    tdr = [f["td"] for f in feet[ref] if not f["cut0"]]
    allP = [p for v in per.values() for p in v]
    Tm = float(np.median(allP)) if allP else float("nan")
    lags = {}
    for name, F in feet.items():
        l = []
        for f in F:
            if f["cut0"]:
                continue
            prev = [x for x in tdr if x <= f["td"] + 1e-9]
            nxt = [x for x in tdr if x > f["td"] + 1e-9]
            if prev and nxt and nxt[0] - prev[-1] < 1.4 * Tm:
                l.append(((f["td"] - prev[-1]) / (nxt[0] - prev[-1])) % 1)
        lags[name] = l
    allL = [l for v in length.values() for l in v]
    # the nose's height over each stride of a fore foot (against the hip points, so the camera's shake is out): its range, and when it is lowest
    head = fill(S[:, N["nose"], 1]) - fill(hips[:, 1])   # screen y: larger is lower
    head = head - np.polyval(np.polyfit(t, head, 1), t)
    head = savgol_filter(head, 5, 2) / h if n >= 7 else head / h
    hr, hph = [], []
    fref = "FL" if len(per["FL"]) >= len(per["FR"]) else "FR"
    tdf = [f["td"] for f in feet[fref] if not f["cut0"]]
    for k in range(len(tdf) - 1):
        m = (t >= tdf[k]) & (t < tdf[k + 1])
        if m.sum() >= 5 and tdf[k + 1] - tdf[k] < 1.4 * Tm:
            seg = head[m]
            hr.append(float(seg.max() - seg.min())), hph.append(float((t[m][seg.argmax()] - tdf[k]) / (tdf[k + 1] - tdf[k])))
    res.update({"reference": ref, "stride_s": ms(allP), "stride_s_by_foot": {k: ms(v) for k, v in per.items()}, "duty": {k: ms(v) for k, v in duty.items()},
                "lag": {k: circ(v) for k, v in lags.items()}, "length_h": ms(allL), "length_h_by_foot": {k: ms(v) for k, v in length.items()},
                "head": {"against": "hip points", "range_h": ms(hr), "lowest_after_" + fref: circ(hph)},
                "stance": {k: [[f["i0"] + a.f0, f["i1"] + a.f0] for f in F] for k, F in feet.items()},
                "touchdowns_s": {k: [round(f["td"], 3) for f in F] for k, F in feet.items()}})
    if a.croup_m:
        v = vb * a.croup_m
        res.update({"assumed_hip_m": a.croup_m, "speed_mps": float(v), "u": float(v / np.sqrt(9.81 * a.croup_m)), "froude": float(v * v / (9.81 * a.croup_m))})
    json.dump(res, open(a.out, "w"), indent=1)
    f3 = lambda m: f"{m[0]:.3f} +- {m[1]:.3f} (n {m[2]})"
    print(f"{n} frames at {fps:.2f} fps, travelling {res['direction']}; hip points {h:.0f} px up, body {blen / h:.2f} h; speed {vb:.2f} h/s = {abs(slope) / blen:.2f} bodies/s" + (f" = {res['speed_mps']:.2f} m/s, u {res['u']:.2f}" if a.croup_m else "") + f"; zoom {zoom.min():.3f} to {zoom.max():.3f}; label separation fore {sep['fore']:.2f} hind {sep['hind']:.2f}")
    print(f"  half period by autocorrelation {Th:.3f} s; stride {f3(res['stride_s'])} s; length {f3(res['length_h'])} h; reference {ref}")
    for k in ("FL", "FR", "HL", "HR"):
        print(f"  {k}: {len(feet[k])} footprints; period {f3(ms(per[k]))}  duty {f3(ms(duty[k]))}  lag {f3(circ(lags[k]))}  length {f3(ms(length[k]))}")
    print(f"  nose against the hip points: range {f3(res['head']['range_h'])} h, lowest {f3(circ(hph))} of a stride after {fref} lands")
    if a.plot:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(3, 1, figsize=(11, 8), sharex=True, gridspec_kw={"height_ratios": [3, 1.2, 1.2]})
        col = {"FL": "#d95f02", "FR": "#1b9e77", "HL": "#e7298a", "HR": "#7570b3"}
        for p, X in raw.items():
            ax[0].plot(t, X[:, 0], ".", color="0.6" if p == "F" else "0.8", ms=2), ax[0].plot(t, X[:, 1], ".", color="0.6" if p == "F" else "0.8", ms=2)
        for i, name in enumerate(("FL", "FR", "HL", "HR")):
            for f in feet[name]:
                ax[0].plot([f["td"], f["lo"]], [f["x"], f["x"]], color=col[name], lw=3.5, alpha=0.8, label=name if f is feet[name][0] else None)
                ax[1].barh(3 - i, f["lo"] - f["td"], left=f["td"], color=col[name], height=0.7)
        ax[0].plot(t, (icpt + slope * t) * d / h, color="k", lw=0.8, ls="--", label="body")
        ax[0].set_ylabel("along the travel (hip heights)"), ax[0].legend(ncol=5, fontsize=8)
        ax[1].set_yticks([3, 2, 1, 0]), ax[1].set_yticklabels(["FL", "FR", "HL", "HR"]), ax[1].set_ylabel("standing")
        ax[2].plot(t, -head, color="k", lw=1), ax[2].set_ylabel("nose, up (h)"), ax[2].set_xlabel("s")
        fig.tight_layout(), fig.savefig(a.plot, dpi=80)


if __name__ == "__main__":
    main()
