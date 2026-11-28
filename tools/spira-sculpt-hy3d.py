#!/usr/bin/env python3
"""
Local RTX 5070 Ti 3D Boss Sculpt Generator (`tools/spira-sculpt-hy3d.py`).

Uses Tencent's `Hunyuan3D-2mini` (`hunyuan3d-dit-v2-mini-turbo`, pure PyTorch CUDA,
zero custom C++ rasterizer required) to turn a front-view FFVII-Remake concept sheet
into a high-detail 3D watertight sculpted `.glb` mesh oriented +Y up, facing +Z,
feet resting flush on y = 0.

Run via ComfyUI's CUDA 13.0 Python with isolated deps:
  PYTHONPATH=D:/Tools/spira-hy3d-deps;D:/Tools/spira-hy3d-repo \
  D:/Tools/ComfyUI/python_embeded/python.exe tools/spira-sculpt-hy3d.py \
    --in scratch/sculpt-refs/bfa-front.png \
    --out scratch/sculpt-refs/bfa-mesh.glb \
    --steps 8 --octree 320
"""

import argparse
import os
import sys
import time
import numpy as np
from PIL import Image

# Ensure isolated deps & Hunyuan3D-2 repo are on sys.path
for extra in ("D:/Tools/spira-hy3d-deps", "D:/Tools/spira-hy3d-repo"):
    if os.path.isdir(extra) and extra not in sys.path:
        sys.path.insert(0, extra)

os.environ.setdefault("HF_HOME", "D:/Tools/hf-home")

import types
import torch
import trimesh
from rembg import remove as rembg_remove

# `hy3dgen.shapegen.__init__` eagerly imports `postprocessors` which only needs pymeshlab;
# Blender 5.2 handles our mesh decimation & cleanup, so stub pymeshlab if absent.
try:
    import pymeshlab  # noqa: F401
except ImportError:
    _pm = types.ModuleType("pymeshlab")
    _pm.MeshSet = object
    _pm.Mesh = object
    sys.modules["pymeshlab"] = _pm

from hy3dgen.shapegen.pipelines import Hunyuan3DDiTFlowMatchingPipeline


def clean_alpha_image(inp_path: str, out_clean: str) -> Image.Image:
    im = Image.open(inp_path).convert("RGBA")
    # Run rembg background removal so Hunyuan3D gets a razor-clean alpha silhouette
    fg = rembg_remove(im)
    arr = np.asarray(fg)
    ys, xs = np.where(arr[:, :, 3] > 24)
    if len(xs) > 0 and len(ys) > 0:
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        crop = fg.crop((x0, y0, x1, y1))
        side = int(max(crop.width, crop.height) * 1.14)
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.paste(crop, ((side - crop.width) // 2, (side - crop.height) // 2), crop)
        fg = canvas.resize((1024, 1024), Image.Resampling.LANCZOS)
    fg.save(out_clean, format="PNG")
    return fg


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="inp", required=True)
    p.add_argument("--out", dest="out", required=True)
    p.add_argument("--steps", type=int, default=8)
    p.add_argument("--octree", type=int, default=320)
    p.add_argument("--seed", type=int, default=42)
    args = p.parse_args()

    t0 = time.time()
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    clean_path = os.path.splitext(args.out)[0] + "_clean.png"
    print(f"[hy3d] removing background -> {clean_path}", flush=True)
    fg = clean_alpha_image(args.inp, clean_path)

    print(f"[hy3d] loading Hunyuan3D-2mini-turbo on CUDA ({torch.cuda.get_device_name(0)})...", flush=True)
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
        "tencent/Hunyuan3D-2mini",
        subfolder="hunyuan3d-dit-v2-mini-turbo",
        variant="fp16",
    )
    pipe.enable_flashvdm()

    print(f"[hy3d] sculpting 3D mesh (steps={args.steps}, octree={args.octree}, seed={args.seed})...", flush=True)
    gen = torch.Generator(device="cuda").manual_seed(args.seed)
    mesh = pipe(
        image=fg,
        num_inference_steps=args.steps,
        octree_resolution=args.octree,
        num_chunks=20000,
        generator=gen,
        output_type="trimesh",
    )[0]

    # Normalize orientation & scale: center X/Z, feet at y = 0, height = 2.0 m
    bounds = mesh.bounds
    size = bounds[1] - bounds[0]
    center_xz = (bounds[0] + bounds[1]) * 0.5
    mesh.apply_translation([-center_xz[0], -bounds[0][1], -center_xz[2]])
    h = max(float(size[1]), 1e-4)
    mesh.apply_scale(2.0 / h)

    mesh.export(args.out)
    mb = os.path.getsize(args.out) / 1048576
    print(
        f"[hy3d] DONE in {time.time() - t0:.1f}s -> {args.out} ({mb:.2f} MiB, {len(mesh.faces)} faces, {len(mesh.vertices)} verts)",
        flush=True,
    )


if __name__ == "__main__":
    main()
