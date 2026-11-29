#!/usr/bin/env python3
"""
CUDA-accelerated Real-ESRGAN 4x texture upscaler (`tools/spira-upscale-cuda.py`).
Uses ComfyUI's embedded PyTorch + CUDA + spandrel + RealESRGAN_x4plus.pth on RTX GPU.
"""

import argparse
import numpy as np
from PIL import Image
import torch
from spandrel import ModelLoader


def upscale_tiled(model, img_t, scale=4, tile=512, overlap=32):
    _, c, h, w = img_t.shape
    out = torch.zeros((1, c, h * scale, w * scale), dtype=torch.float32, device=img_t.device)
    weights = torch.zeros((1, 1, h * scale, w * scale), dtype=torch.float32, device=img_t.device)

    ys = list(range(0, max(1, h - tile + 1), tile - overlap))
    if not ys or ys[-1] + tile < h:
        ys.append(max(0, h - tile))
    xs = list(range(0, max(1, w - tile + 1), tile - overlap))
    if not xs or xs[-1] + tile < w:
        xs.append(max(0, w - tile))

    with torch.no_grad(), torch.amp.autocast("cuda", dtype=torch.float16, enabled=img_t.is_cuda):
        for y0 in ys:
            y1 = min(h, y0 + tile)
            for x0 in xs:
                x1 = min(w, x0 + tile)
                patch = img_t[:, :, y0:y1, x0:x1]
                pred = model(patch).float().clamp(0.0, 1.0)
                ph, pw = pred.shape[2], pred.shape[3]
                # Soft feathered blend mask so tile seams are invisible
                wy = torch.ones((ph,), device=img_t.device)
                wx = torch.ones((pw,), device=img_t.device)
                fade = min(overlap * scale // 2, ph // 4, pw // 4)
                if fade > 1:
                    ramp = torch.linspace(0.05, 1.0, fade, device=img_t.device)
                    if y0 > 0:
                        wy[:fade] = ramp
                    if y1 < h:
                        wy[-fade:] = ramp.flip(0)
                    if x0 > 0:
                        wx[:fade] = ramp
                    if x1 < w:
                        wx[-fade:] = ramp.flip(0)
                wmask = (wy[:, None] * wx[None, :])[None, None, :, :]
                out[:, :, y0 * scale : y1 * scale, x0 * scale : x1 * scale] += pred * wmask
                weights[:, :, y0 * scale : y1 * scale, x0 * scale : x1 * scale] += wmask

    return (out / weights.clamp(min=1e-6)).clamp(0.0, 1.0)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="inp")
    p.add_argument("--out", dest="out")
    p.add_argument("--model", default="D:/Tools/ComfyUI/ComfyUI/models/upscale_models/RealESRGAN_x4plus.pth")
    p.add_argument("pairs", nargs="*", help="Optional batch input=output pairs")
    args = p.parse_args()

    jobs = []
    if args.inp and args.out:
        jobs.append((args.inp, args.out))
    for pair in args.pairs:
        if "=" not in pair:
            p.error(f"Expected input=output pair, got: {pair}")
        inp, out = pair.split("=", 1)
        jobs.append((inp, out))
    if not jobs:
        p.error("Provide --in/--out or one or more input=output pairs")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    loaded = ModelLoader().load_from_file(args.model)
    model = loaded.model.to(device).eval()

    for inp, out_path in jobs:
        im = Image.open(inp).convert("RGB")
        arr = np.asarray(im, dtype=np.float32) / 255.0
        t = torch.from_numpy(arr).permute(2, 0, 1).unsqueeze(0).to(device)
        out = upscale_tiled(model, t, scale=loaded.scale)
        out_np = (out.squeeze(0).permute(1, 2, 0).cpu().numpy() * 255.0 + 0.5).astype(np.uint8)
        Image.fromarray(out_np, mode="RGB").save(out_path, format="PNG")
        print(f"[upscale-cuda] {inp.split('/')[-1]} {im.size} -> {out_np.shape[1]}x{out_np.shape[0]} on {device}", flush=True)


if __name__ == "__main__":
    main()
