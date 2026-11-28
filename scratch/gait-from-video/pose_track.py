#!/usr/bin/env python3
"""Keypoints of one animal through a clip (docs/gait-from-video.md): a box a frame from RT-DETR (Apache-2.0,
PekingU/rtdetr_r50vd_coco_o365), 17 keypoints in it from ViTPose+ (Apache-2.0, usyd-community/vitpose-plus-base, its
AP-10K head: the dataset is CC BY 4.0), and the camera's own motion from the background (features outside every box).

  python -I pose_track.py CLIP OUT.npz --models DIR [--pick x,y] [--device mps]

Not in the game's venv: torch + transformers in a venv of their own (see the doc). Reads the clip only through OpenCV.
"""
import argparse
import sys

import cv2
import numpy as np
import torch
from transformers import AutoProcessor, RTDetrForObjectDetection, VitPoseForPoseEstimation

# The points as the Transformers port gives them for its animal heads (3 and 4): the human COCO order laid on the animal (its
# config names them Nose .. L_Wrist .. L_Ankle). Seen on these clips: 3 and 4 fall at the ears' bases, 'elbow' at the carpus,
# 'knee' at the hock, 'hip' on the rump near the tail's root; no point marks the withers or the tail.
AP10K = ["nose", "l_eye", "r_eye", "l_ear", "r_ear", "l_shoulder", "r_shoulder", "l_elbow", "r_elbow", "l_front_paw", "r_front_paw",
         "l_hip", "r_hip", "l_knee", "r_knee", "l_back_paw", "r_back_paw"]
ANIMALS = {"bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe"}


def iou(a, b):
    x0, y0, x1, y1 = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
    i = max(0, x1 - x0) * max(0, y1 - y0)
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i + 1e-9)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("clip"), ap.add_argument("out"), ap.add_argument("--models", required=True)
    ap.add_argument("--pick", default=None, help="x,y in the first frame: the animal whose box is nearest")
    ap.add_argument("--device", default="mps" if torch.backends.mps.is_available() else "cpu")
    ap.add_argument("--det", default="rtdetr_r50vd_coco_o365"), ap.add_argument("--pose", default="vitpose-plus-base")
    ap.add_argument("--head", type=int, default=3, help="ViTPose+ dataset index: 3 AP-10K, 4 APT-36K")
    ap.add_argument("--thr", type=float, default=0.15, help="the detector's score floor: low, because COCO has no deer, wolf or bison and calls them horse, cow or dog with little confidence")
    a = ap.parse_args()
    dev = a.device
    dproc = AutoProcessor.from_pretrained(f"{a.models}/{a.det}")
    det = RTDetrForObjectDetection.from_pretrained(f"{a.models}/{a.det}").to(dev).eval()
    pproc = AutoProcessor.from_pretrained(f"{a.models}/{a.pose}")
    pose = VitPoseForPoseEstimation.from_pretrained(f"{a.models}/{a.pose}").to(dev).eval()
    names = det.config.id2label
    cap = cv2.VideoCapture(a.clip)
    fps, W, H = cap.get(cv2.CAP_PROP_FPS), int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    pick = [float(v) for v in a.pick.split(",")] if a.pick else None
    boxes, kpts, conf, cam, others = [], [], [], [], []
    prev, prev_gray, n = None, None, 0
    while True:
        ok, bgr = cap.read()
        if not ok:
            break
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        with torch.no_grad():
            o = det(**dproc(images=rgb, return_tensors="pt").to(dev))
        r = dproc.post_process_object_detection(o, target_sizes=torch.tensor([(H, W)]), threshold=a.thr)[0]
        cand = sorted(((b.tolist(), float(s)) for b, s, l in zip(r["boxes"].cpu(), r["scores"].cpu(), r["labels"].cpu()) if names[int(l)] in ANIMALS), key=lambda c: -c[1])
        cand = [c for i, c in enumerate(cand) if all(iou(c[0], q[0]) < 0.6 for q in cand[:i])]   # one box an animal, whatever it was called
        box = None
        if cand:
            if prev is not None:
                best = max(cand, key=lambda c: iou(c[0], prev))
                box = best[0] if iou(best[0], prev) > 0.2 else None
            elif pick:
                box = min(cand, key=lambda c: ((c[0][0] + c[0][2]) / 2 - pick[0]) ** 2 + ((c[0][1] + c[0][3]) / 2 - pick[1]) ** 2)[0]
            else:
                box = max(cand, key=lambda c: (c[0][2] - c[0][0]) * (c[0][3] - c[0][1]) * c[1])[0]
        if box is None and prev is not None:
            box = prev   # a missed frame: the last box (the keypoints' scores say how far to trust it)
        # the camera's own motion: features tracked from the last frame outside every animal's box (a similarity fit)
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        M = np.array([[1, 0, 0], [0, 1, 0]], float)
        if prev_gray is not None:
            mask = np.full((H, W), 255, np.uint8)
            for b, _ in cand + ([(box, 1)] if box else []):
                x0, y0, x1, y1 = [int(v) for v in b]
                px, py = int(0.15 * (x1 - x0)) + 8, int(0.1 * (y1 - y0)) + 8
                mask[max(0, y0 - py):y1 + py, max(0, x0 - px):x1 + px] = 0
            p0 = cv2.goodFeaturesToTrack(prev_gray, 600, 0.01, 8, mask=mask)
            if p0 is not None and len(p0) >= 12:
                p1, st, _ = cv2.calcOpticalFlowPyrLK(prev_gray, gray, p0, None, winSize=(21, 21), maxLevel=3)
                g = st.ravel() == 1
                if g.sum() >= 12:
                    A, _ = cv2.estimateAffinePartial2D(p0[g], p1[g], method=cv2.RANSAC, ransacReprojThreshold=1.5)
                    if A is not None:
                        M = A
        cam.append(M)
        prev_gray = gray
        if box is None:
            boxes.append([np.nan] * 4), kpts.append(np.full((17, 2), np.nan)), conf.append(np.zeros(17))
        else:
            x0, y0, x1, y1 = box
            inp = pproc(rgb, boxes=[[[x0, y0, x1 - x0, y1 - y0]]], return_tensors="pt").to(dev)
            with torch.no_grad():
                po = pose(**inp, dataset_index=torch.tensor([a.head], device=dev))
            res = pproc.post_process_pose_estimation(po, boxes=[[[x0, y0, x1 - x0, y1 - y0]]])[0][0]
            boxes.append(box), kpts.append(res["keypoints"].cpu().numpy()), conf.append(res["scores"].cpu().numpy())
            prev = box
        others.append(len(cand))
        n += 1
        if n % 50 == 0:
            print(n, "frames", file=sys.stderr)
    np.savez(a.out, fps=fps, size=[W, H], boxes=np.array(boxes, float), kpts=np.array(kpts, float), conf=np.array(conf, float),
             cam=np.array(cam, float), others=np.array(others), names=np.array(AP10K))
    print(f"{n} frames at {fps:.3f} fps, {W}x{H}; a box in {int(np.isfinite(np.array(boxes, float)[:, 0]).sum())}; mean keypoint score {np.mean(conf):.2f}")


if __name__ == "__main__":
    main()
