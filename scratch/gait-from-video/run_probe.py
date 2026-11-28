#!/usr/bin/env python3
"""The probe's driver (docs/gait-from-video.md): every clip in clips.json tracked, measured, drawn and laid beside the
engine at the same relative speed. Writes results.json and one sheet and one plot a clip beside it.

  python -I run_probe.py --clips DIR --models DIR --python PATH/TO/pose-venv/bin/python --node PATH/TO/node [--only id]

clips.json rows: id, species, clip (under --clips), model (the engine's GLB), hip_m (the animal's assumed hip height: the
only number not read from the clip), optional: mass_kg (a species with no locomotion row on the tile), from, to (frames),
period (s, where the autocorrelation needs a hand), pick ("x,y"), sheet (frames to draw), no_cam.
"""
import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def sh(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode:
        sys.stderr.write(r.stderr[-2000:])
        raise SystemExit(f"failed: {' '.join(cmd[:4])}")
    return r.stdout


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--clips", required=True), ap.add_argument("--models", required=True), ap.add_argument("--python", required=True)
    ap.add_argument("--node", required=True), ap.add_argument("--work", default=None), ap.add_argument("--only", default=None)
    a = ap.parse_args()
    work = a.work or os.path.join(a.clips, "_work")
    rows = json.load(open(os.path.join(HERE, "clips.json")))["clips"]
    py = ["arch", "-arm64", a.python, "-I"]
    out = {}
    res_path = os.path.join(HERE, "results.json")
    if a.only and os.path.exists(res_path):
        out = json.load(open(res_path))
    for c in rows:
        if a.only and c["id"] not in a.only.split(","):
            continue
        w = os.path.join(work, c["id"])
        os.makedirs(w, exist_ok=True)
        clip, track = os.path.join(a.clips, c["clip"]), os.path.join(HERE, "tracks", c["id"] + ".npz")
        if not os.path.exists(track):
            sh(py + [os.path.join(HERE, "pose_track.py"), clip, track, "--models", a.models] + (["--pick", c["pick"]] if c.get("pick") else []), cwd=w)
        extra = ["--croup-m", str(c["hip_m"])]
        for k, f in (("from", "--from"), ("to", "--to"), ("period", "--period"), ("slow", "--slow")):
            if c.get(k) is not None:
                extra += [f, str(c[k])]
        if c.get("no_cam"):
            extra.append("--no-cam")
        m = {}
        for tol in (0.03, 0.05, 0.08):   # how far the duty factor depends on the one tolerance in the method
            mj = os.path.join(w, f"m_{tol}.json")
            sh(py + [os.path.join(HERE, "measure.py"), track, mj, "--tol", str(tol)] + extra + (["--plot", os.path.join(HERE, f"{c['id']}_plot.png")] if tol == 0.05 else []), cwd=w)
            m[str(tol)] = json.load(open(mj))
        M = m["0.05"]
        fr = c.get("sheet") or ",".join(str(int(v)) for v in [c.get("from", 0) + (M["frames"] - 1) * i / 7 for i in range(8)])
        if os.path.exists(clip):   # the clips are not kept: the sheet is drawn while one is at hand
            sh(py + [os.path.join(HERE, "draw_kpts.py"), clip, track, os.path.join(HERE, f"{c['id']}_keypoints.jpg"), "--frames", fr, "--cols", "4", "--crop", "--h", "230", "--marks", os.path.join(w, "m_0.05.json")], cwd=w)
        eng = [a.node, os.path.join(HERE, "engine_at.mjs"), c["model"], "--u", f"{M['u']:.4f}", "--json"]
        if M["u"] != M["u"]:
            continue
        E = {"row": json.loads(sh(eng).strip().splitlines()[-1])}
        if c.get("mass_kg"):
            E["mass"] = json.loads(sh(eng + ["--mass", str(c["mass_kg"])]).strip().splitlines()[-1])
        for k in m:
            m[k].pop("stance", None)
        out[c["id"]] = {"clip": c, "measured": M, "by_tol": {k: {"duty": v["duty"], "stride_s": v["stride_s"], "lag": v["lag"]} for k, v in m.items()}, "engine": E}
        d = M["duty"]
        print(f"{c['id']}: u {M['u']:.2f}, stride {M['stride_s'][0]:.3f} +- {M['stride_s'][1]:.3f} s (half period by autocorrelation {M['half_period_autocorr_s']:.3f}), L {M['length_h'][0]:.2f} h, duty F {(d['FL'][0] + d['FR'][0]) / 2:.2f} H {(d['HL'][0] + d['HR'][0]) / 2:.2f} | engine {E['row']['runs'][0]['gait']} {E['row']['runs'][0]['period'][0]:.3f} s, L {E['row']['runs'][0]['length_h'][0]:.2f} h")
    json.dump(out, open(res_path, "w"), indent=1)


if __name__ == "__main__":
    main()
