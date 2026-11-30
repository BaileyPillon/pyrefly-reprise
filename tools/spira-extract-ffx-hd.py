#!/usr/bin/env python3
"""
Extract ALL 7 authentic Square Enix FFX HD Remaster Party Heroes + Weapons + Land-Battle
Animations, ALL 4 missing FFX HD Summon Aeons (Valefor, Ifrit, Ixion, Shiva), and the
authentic Zanarkand Ruins Campfire Stage (`zkrn00`) directly from the unpacked FFX HD
Remaster tree (`D:/Tools/ffx-parity/assets/raw`) using `phyre2gltf`.

Writes raw `.glb` outputs into `scratch/ffx-hd-raw/` (outside git) ready for 4x CUDA
Real-ESRGAN texture upscaling, curved Phong subdivision, and WebP PBR packing into
`public/models-exp/spira-hd/`.
"""

import json
import os
import sys
import time

ASSETS = "D:/Tools/ffx-parity/assets"
PHYRE_TOOLS = os.path.join(ASSETS, "tools", "phyre2gltf")
SHIM_DIR = os.path.join(ASSETS, "tools", "shim")
for p in (PHYRE_TOOLS, SHIM_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

import ffx_gltf as fg
import ffx_motion as fm
import ffx_anim_gltf as fa
import ffx_stage
import ffx_scales
import element_names
from glb_writer import Glb

OUT_DIR = "C:/Users/Antigravity2/.gemini/antigravity/brain/fd49bc42-d8fc-49d1-b0de-64f91413d3ce/scratch/ffx-hd-raw"

# Standard land-battle motion slots (BtlMotionId in mot_btl.cs) -> clean runtime clip names
BATTLE_SLOTS = [
    (0x10, "idle"),
    (0x11, "idle2"),
    (0x18, "critical"),
    (0x28, "defend_start"),
    (0x29, "defend"),
    (0x38, "hurt"),
    (0x39, "hurt2"),
    (0x48, "ko"),
    (0x49, "ko_hold"),
    (0x50, "run"),
    (0x58, "attack"),
    (0x59, "attack_follow"),
    (0x5A, "attack2"),
    (0x5B, "attack3"),
    (0x60, "cast_windup"),
    (0x61, "cast_hold"),
    (0x62, "cast"),
    (0x68, "cast2_windup"),
    (0x69, "cast2_hold"),
    (0x6A, "cast2"),
    (0x78, "skill_windup"),
    (0x7A, "skill"),
    (0x88, "item_windup"),
    (0x8A, "item"),
    (0x90, "victory"),
    (0x91, "victory_loop"),
    # Monster-specific slots (Wendigo sleep, raise arms, arms-up idle, lower arms, counter)
    (0x40, "sleep"),
    (0x51, "run_mon"),
    (0xA0, "raise_arms"),
    (0xA1, "idle_up"),
    (0xA2, "lower_arms"),
    (0xB0, "raise_arms2"),
    (0xB1, "idle_up2"),
    (0xB2, "attack_up"),
    (0xB8, "lower_arms2"),
    (0xC0, "counter"),
]

# Lake Macalania Authentic FFX HD Bosses (replacing Meshy AI Wendigo & Guado Guardians!)
LAKE_FOES = [
    ("wendigo",        "m212", 4308),
    ("guado-guardian", "m213", 4309),
]

# All 7 FFX Party Heroes: (id, chr_id, gid, weapon_id, weapon_name, attach_elem_idx)
HEROES = [
    ("tidus",   "c001", 1, "w001", "Brotherhood",   50),  # r_weapon
    ("yuna",    "c002", 2, "w011", "Summoner Staff", 24), # r_weapon
    ("auron",   "c003", 3, "w021", "Katana",        63),  # r_weapon
    ("kimahri", "c004", 4, "w031", "Ronso Spear",   36),  # r_weapon
    ("wakka",   "c005", 5, "w041", "Official Ball", 50),  # r_hand_eff
    ("lulu",    "c006", 6, "w051", "Moogle",        121), # r_weapon
    ("rikku",   "c007", 7, "w061", "Al Bhed Claw",  22),  # r_weapon
]

# All 4 FFX Summon Aeons (Bahamut s006 and Anima s007 are already in public/models-exp/spira/)
AEONS = [
    ("valefor", "s001", 12289),
    ("ifrit",   "s002", 12290),
    ("ixion",   "s003", 12291),
    ("shiva",   "s004", 12292),
]


def collect_clips(ps2_root, sub_dir, mid, gid):
    recs = {}
    sources = [
        ("regmot", os.path.join(ps2_root, "battle", "mot", "regmot.mgrp")),
        ("resident1", os.path.join(ps2_root, sub_dir, mid, "mot", "resident1.mgrp")),
        ("resident0", os.path.join(ps2_root, sub_dir, mid, "mot", "resident0.mgrp")),
    ]
    for label, path in sources:
        if not os.path.exists(path):
            continue
        for G in fm.parse_mgrp(path):
            if G.id != gid:
                continue
            for S in G.seqs:
                if not S.segments or S.segments[0].get("clip") is None:
                    continue
                seg = S.segments[0]
                clip = G.clips[seg["clip"]]
                aid = (G.id << 16) | S.id
                if aid not in recs:
                    recs[aid] = (clip, seg, label)
    return recs


def build_animated_actor(ps3_root, ps2_root, texlib, sub_dir, actor_id, mid, gid, out_glb):
    t0 = time.time()
    chr_path = os.path.join(ps2_root, sub_dir, mid, "mdl", mid + ".chr")
    chr_info = fm.read_chr(chr_path)
    recs = collect_clips(ps2_root, sub_dir, mid, gid)

    g = Glb()
    mdl_path = os.path.join(ps3_root, sub_dir, mid, "mdl", "d3d11", mid + ".dae.phyre")
    res = fg.add_actor(g, texlib, mdl_path, actor_id, {}, rot=True, model_id=mid)
    root_elems = set(e for e, n in res.node_by_elem.items() if n in res.root_nodes)

    list1 = chr_info["default_lists"][1] if len(chr_info["default_lists"]) > 1 else []
    added = []
    seen_aids = {}
    for slot_idx, clip_name in BATTLE_SLOTS:
        if slot_idx >= len(list1):
            continue
        aid = list1[slot_idx]
        if not aid or aid not in recs:
            continue
        clip, seg, bank = recs[aid]
        frames = list(range(seg["start"], seg["end"]))
        if not frames:
            continue
        tracks = fa.clip_tracks(clip, frames, chr_info, root_elems)
        fa.add_clip_animation(g, res, clip_name, clip, seg["start"], seg["end"], chr_info, compact=True, tracks=tracks)
        added.append(clip_name)
        seen_aids[clip_name] = f"0x{aid:08X}"

    # Fallback: if no `idle` found in list1, grab first available clip from recs
    if "idle" not in seen_aids and recs:
        aid = next(iter(recs))
        clip, seg, bank = recs[aid]
        frames = list(range(seg["start"], seg["end"]))
        tracks = fa.clip_tracks(clip, frames, chr_info, root_elems)
        fa.add_clip_animation(g, res, "idle", clip, seg["start"], seg["end"], chr_info, compact=True, tracks=tracks)
        added.append("idle(fallback)")

    g.j["scenes"][0]["extras"] = {"ffx": {"model": mid, "actor": actor_id}}
    n = g.write(out_glb)
    print(f"[extract] {actor_id:10s} ({mid}) -> {n/1048576:.2f} MiB, {len(added)} clips {added[:8]} ({time.time()-t0:.1f}s)", flush=True)
    return added


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    ps3_root = os.path.join(ASSETS, "raw", "ffx_data", "gamedata", "ps3data")
    ps2_root = os.path.join(ASSETS, "raw", "ffx_ps2", "ffx", "master", "jppc")
    texlib = fg.TexLib(ps3_root)

    only = set(sys.argv[1:])
    if only and "lake-foes" in only:
        print("=== Extracting Authentic FFX HD Lake Macalania Foes (Wendigo m212 & Guado Guardian m213) ===", flush=True)
        for foe_id, mid, gid in LAKE_FOES:
            out_glb = os.path.join(OUT_DIR, f"{foe_id}.glb")
            build_animated_actor(ps3_root, ps2_root, texlib, "chr/mon", foe_id, mid, gid, out_glb)
        return

    weapons_meta = {}
    print("=== Extracting ALL 7 Authentic FFX HD Party Heroes + Weapons ===", flush=True)
    for actor_id, mid, gid, wid, wname, attach_elem in HEROES:
        out_glb = os.path.join(OUT_DIR, f"{actor_id}.glb")
        build_animated_actor(ps3_root, ps2_root, texlib, "chr/pc", actor_id, mid, gid, out_glb)

        # Extract authentic FFX HD weapon!
        w_glb = os.path.join(OUT_DIR, f"{actor_id}-weapon.glb")
        wg = Glb()
        wpath = os.path.join(ps3_root, "chr", "wep", wid, "mdl", "d3d11", wid + ".dae.phyre")
        wres, wnode = fg.add_model(wg, texlib, wpath, f"{actor_id}_weapon", {}, rot=True, model_id=wid)
        if getattr(wres, "detached_wrapper", False):
            wg.add_scene_root(wnode)
        en = element_names.names_for(mid).get(attach_elem, "")
        wn = wg.write(w_glb)
        weapons_meta[actor_id] = {
            "weapon": wname,
            "model": wid,
            "file": f"{actor_id}-weapon.glb",
            "attachNode": f"SkeletonNode_{attach_elem}",
            "attachElement": en,
            "attachLocalRotationQuat": [1, 0, 0, 0],
        }
        print(f"  [weapon] {actor_id:10s} {wname} ({wid}) -> {wn/1024:.0f} KiB @ SkeletonNode_{attach_elem} ({en})", flush=True)

    with open(os.path.join(OUT_DIR, "weapons.json"), "w", encoding="utf-8") as f:
        json.dump(weapons_meta, f, indent=2)

    print("\n=== Extracting ALL 4 Authentic FFX HD Summon Aeons ===", flush=True)
    for aeon_id, sid, gid in AEONS:
        out_glb = os.path.join(OUT_DIR, f"{aeon_id}.glb")
        build_animated_actor(ps3_root, ps2_root, texlib, "chr/sum", aeon_id, sid, gid, out_glb)

    print("\n=== Extracting Authentic FFX HD Zanarkand Ruins Campfire Stage (zkrn00) ===", flush=True)
    t0 = time.time()
    sg = Glb()
    srep = {}
    sinfo = ffx_stage.add_stage(sg, texlib, os.path.join(ps3_root, "map", "zkrn", "zkrn00", "mdl", "d3d11", "zkrn00.dae.phyre"), srep, rot=True)
    sn = sg.write(os.path.join(OUT_DIR, "stage-zkrn00.glb"))
    print(f"[extract] stage-zkrn00.glb -> {sn/1048576:.2f} MiB, {sinfo['segments']} segs, bbox={sinfo['bbox_min'].round(1).tolist()}..{sinfo['bbox_max'].round(1).tolist()} ({time.time()-t0:.1f}s)", flush=True)


if __name__ == "__main__":
    main()
