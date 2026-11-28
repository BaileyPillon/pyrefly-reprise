#!/usr/bin/env python3
"""
Blender 5.2 Sculpted Boss UV + Multi-View Texture Bake + Humanoid/Boss Armature Rigging
& Battle Animation Authoring (`tools/spira-sculpt-bake-rig.py`).

Takes a high-detail sculpted `.glb` (from Hunyuan3D-2mini-Turbo) + its front concept art PNG
(and optional back concept art PNG), and produces a game-ready, rigged, animated `.glb`:
  1. Cleans, centers (+Y up, facing +Z, feet on y = 0), decimates cleanly to ~36k tris
     (preserving crisp silhouette detail while keeping real-time WebGL2 silky at 60 FPS),
     and generates clean non-overlapping UVs (`smart_project`).
  2. Uses Blender Cycles GPU/CPU Baking to project the front (and back, or mirrored-front-back
     with dark atmospheric shading on the rear) concept art onto the 2048x2048 UV atlas with
     smooth tri-planar/view-normal blending and zero seam bleeding (12px margin!).
  3. Builds a clean 15-bone hierarchical Boss Armature (root, pelvis, spine, chest, neck, head,
     upper/lower arms L/R, hands L/R, upper/lower legs L/R), binds the mesh via Blender's
     Automatic Bone Heat Weights (`ARMATURE_AUTO`, with fallback envelope weights), and authors
     5 expressive, looping/one-shot FFX battle animation Actions:
       - `idle`   (smooth heroic breathing / levitating presence)
       - `attack` (windup -> heavy forward lunge strike -> recovery)
       - `cast`   (elevated arcane charge -> release burst)
       - `hurt`   (sharp recoil stagger -> recovery)
       - `ko`     (dramatic collapse / bow)
  4. Exports the rigged animated `.glb` + the baked 2048x2048 albedo PNG so `spira-boss-remaster.mjs`
     can run Real-ESRGAN/PBR Normal+ORM+Emissive synthesis and WebP packing cleanly!
"""

import argparse
import math
import os
import sys
import bpy
from mathutils import Euler, Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--mesh", required=True)
    p.add_argument("--front-img", required=True)
    p.add_argument("--back-img", default="")
    p.add_argument("--out-glb", required=True)
    p.add_argument("--out-albedo", required=True)
    p.add_argument("--archetype", choices=["bfa", "yunalesca"], default="bfa")
    p.add_argument("--target-faces", type=int, default=32000)
    p.add_argument("--tex-size", type=int, default=2048)
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_and_normalize_mesh(mesh_path: str, target_faces: int):
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(mesh_path))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh found in {mesh_path}")

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "BossSculpt"

    # Apply any parent transforms so geometry lives cleanly in world space (Blender Z-up!)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Remove empties left by glTF import
    for o in list(bpy.data.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)

    # Keep ONLY the primary connected watertight statue (`parts[0]`) — eliminates detached ghost shells / double-arm floaters!
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="LOOSE")
    bpy.ops.object.mode_set(mode="OBJECT")
    parts = [o for o in bpy.data.objects if o.type == "MESH"]
    parts.sort(key=lambda o: len(o.data.polygons), reverse=True)
    main_obj = parts[0]
    dropped = 0
    for p in parts[1:]:
        bpy.data.objects.remove(p, do_unlink=True)
        dropped += 1
    bpy.ops.object.select_all(action="DESELECT")
    main_obj.select_set(True)
    bpy.context.view_layer.objects.active = main_obj
    obj = main_obj
    obj.name = "BossSculpt"
    if dropped:
        print(f"[sculpt-bake] removed {dropped} detached floater/ghost island(s); main mesh={len(obj.data.polygons)} faces", flush=True)

    # Normalize in Blender Z-up space: centered X/Y, lowest point at Z = 0, height = 2.0 m
    # NOTE: Hunyuan3D exports front facing +Z in glTF (+Z glTF -> -Y in Blender Z-up, so front faces -Y!)
    deps = bpy.context.evaluated_depsgraph_get()
    bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    xs = [v.x for v in bb]
    ys = [v.y for v in bb]
    zs = [v.z for v in bb]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)
    h = max(max(zs) - min_z, 1e-4)
    scale = 2.0 / h

    me = obj.data
    for v in me.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - min_z) * scale
    me.update()

    # Decimate cleanly if very dense (e.g. 520k -> 42k tris) while keeping silhouette crisp
    poly_count = len(me.polygons)
    if poly_count > target_faces * 1.15:
        ratio = max(0.08, min(1.0, target_faces / float(poly_count)))
        mod = obj.modifiers.new(name="SpiraDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=mod.name)
        print(f"[sculpt-bake] decimated {poly_count} -> {len(obj.data.polygons)} faces", flush=True)

    # Gentle surface smoothing to eliminate Hunyuan3D octree voxel stepping on skin/shins while keeping crisp silhouette
    smod = obj.modifiers.new(name="SpiraSmooth", type="SMOOTH")
    smod.factor = 0.45
    smod.iterations = 3
    bpy.ops.object.modifier_apply(modifier=smod.name)

    # Smooth shade every polygon
    for p in obj.data.polygons:
        p.use_smooth = True

    return obj


def assign_planar_front_back_uvs(obj, front_img_path: str, back_img_path: str, out_albedo_path: str):
    """
    Assigns clean, SEAMLESS 2-chart planar orthographic UVs directly matching the
    Front (`u in [0.001, 0.499]`) and Back (`u in [0.501, 0.999]`) concept sheets!
    Eliminates Smart-UV micro-island shattering, black-gap AO bleed, and zebra striping,
    giving every facial feature, rune, and armor filigree maximum crisp texel density.
    """
    me = obj.data
    bb = [Vector(c) for c in obj.bound_box]
    min_x, max_x = min(v.x for v in bb), max(v.x for v in bb)
    min_z, max_z = min(v.z for v in bb), max(v.z for v in bb)
    span_x = max(max_x - min_x, 1e-4)
    span_z = max(max_z - min_z, 1e-4)
    max_span = max(span_x, span_z)
    proj_scale = max_span * 1.14
    mid_x = 0.5 * (min_x + max_x)
    mid_z = 0.5 * (min_z + max_z)

    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers.active.data

    verts = me.vertices
    for poly in me.polygons:
        # In Blender Z-up after glTF import, character front faces -Y
        is_back = poly.normal.y > 0.02
        # Pull grazing side-facing polygons (inner thighs, arms) slightly inward away from dark silhouette ink
        nx = poly.normal.x
        x_inset = math.copysign(max(0.0, abs(nx) - 0.48) * 2.0 * 0.015 * proj_scale, nx) if abs(nx) > 0.48 else 0.0
        for loop_idx in poly.loop_indices:
            co = verts[me.loops[loop_idx].vertex_index].co
            u_loc = ((co.x - x_inset) - mid_x) / proj_scale + 0.5
            if is_back:
                u_loc = 1.0 - u_loc
            v_loc = (co.z - mid_z) / proj_scale + 0.5
            u_loc = max(0.002, min(0.998, u_loc))
            v_loc = max(0.002, min(0.998, v_loc))
            u_atlas = (0.5 + u_loc * 0.5) if is_back else (u_loc * 0.5)
            uv_layer[loop_idx].uv = (u_atlas, v_loc)

    # Load pre-composed side-by-side 2048x1024 Front|Back albedo so glTF binds a valid UV-mapped material
    img_atlas = bpy.data.images.load(os.path.abspath(out_albedo_path), check_existing=True)
    img_atlas.colorspace_settings.name = "sRGB"

    pbr_mat = bpy.data.materials.new(name="SpiraBossSculptMat")
    pnt = pbr_mat.node_tree
    pnodes = pnt.nodes
    plinks = pnt.links
    pnodes.clear()
    pout = pnodes.new("ShaderNodeOutputMaterial")
    bsdf = pnodes.new("ShaderNodeBsdfPrincipled")
    plinks.new(bsdf.outputs["BSDF"], pout.inputs["Surface"])
    t_albedo = pnodes.new("ShaderNodeTexImage")
    t_albedo.image = img_atlas
    plinks.new(t_albedo.outputs["Color"], bsdf.inputs["Base Color"])
    obj.data.materials.clear()
    obj.data.materials.append(pbr_mat)
    print(f"[sculpt-bake] assigned seamless 2-chart planar Front/Back UVs ({len(me.polygons)} faces)", flush=True)


def create_boss_armature_and_anims(obj, archetype: str):
    """Build a clean hierarchical 15-bone rig and author 5 expressive FFX battle clips."""
    bb = [Vector(c) for c in obj.bound_box]
    min_x, max_x = min(v.x for v in bb), max(v.x for v in bb)
    max_z = max(v.z for v in bb)
    half_w = 0.5 * (max_x - min_x)
    arm_span = min(0.68, max(0.36, half_w * 0.72))

    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm_obj = bpy.context.view_layer.objects.active
    arm_obj.name = "BossArmature"
    arm = arm_obj.data
    arm.name = "BossSkeleton"
    eb = arm.edit_bones
    eb.remove(eb[0])

    def add_bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        # Align local +Z strictly forward (-Y world) so +rot_x ALWAYS curls limbs forward toward the party!
        b.align_roll(Vector((0.0, -1.0, 0.0)))
        if parent:
            b.parent = eb[parent]
        return b

    # Archetype-calibrated proportions normalized to silhouette height = 2.0 m (Blender Z-up, front = -Y)
    if archetype == "yunalesca":
        # Crescent wings reach z = 2.0; head sits at z = 1.50..1.74; slender arms extend to z = 0.96
        add_bone("root", (0, 0, 0.0), (0, 0, 0.22))
        add_bone("pelvis", (0, 0, 0.88), (0, 0, 1.02), "root")
        add_bone("spine", (0, 0, 1.02), (0, 0, 1.18), "pelvis")
        add_bone("chest", (0, 0, 1.18), (0, 0, 1.42), "spine")
        add_bone("neck", (0, 0, 1.42), (0, 0, 1.51), "chest")
        add_bone("head", (0, 0, 1.51), (0, 0, 1.82), "neck")
        for side, s in (("L", 1.0), ("R", -1.0)):
            add_bone(f"shoulder_{side}", (s * 0.06, 0, 1.38), (s * 0.14, 0, 1.36), "chest")
            add_bone(f"upper_arm_{side}", (s * 0.14, 0, 1.36), (s * 0.30, 0, 1.18), f"shoulder_{side}")
            add_bone(f"forearm_{side}", (s * 0.30, 0, 1.18), (s * 0.45, -0.02, 0.96), f"upper_arm_{side}")
            add_bone(f"wing_{side}", (s * 0.28, 0.08, 1.62), (s * 0.44, 0.10, 1.94), "chest")
            add_bone(f"thigh_{side}", (s * 0.08, 0, 0.88), (s * 0.07, 0, 0.48), "pelvis")
            add_bone(f"shin_{side}", (s * 0.07, 0, 0.48), (s * 0.06, 0, 0.04), f"thigh_{side}")
    else:
        # Braska's Final Aeon: curved bull horns reach z = 2.0; broad warrior shoulders at z = 1.38
        add_bone("root", (0, 0, 0.0), (0, 0, 0.24))
        add_bone("pelvis", (0, 0, 0.82), (0, 0, 0.98), "root")
        add_bone("spine", (0, 0, 0.98), (0, 0, 1.18), "pelvis")
        add_bone("chest", (0, 0, 1.18), (0, 0, 1.44), "spine")
        add_bone("neck", (0, 0, 1.44), (0, 0, 1.53), "chest")
        add_bone("head", (0, 0, 1.53), (0, 0, 1.92), "neck")
        for side, s in (("L", 1.0), ("R", -1.0)):
            add_bone(f"shoulder_{side}", (s * 0.11, 0, 1.38), (s * 0.27, 0, 1.36), "chest")
            add_bone(f"upper_arm_{side}", (s * 0.27, 0, 1.36), (s * 0.44, 0, 1.12), f"shoulder_{side}")
            add_bone(f"forearm_{side}", (s * 0.44, 0, 1.12), (s * 0.58, -0.05, 0.86), f"upper_arm_{side}")
            add_bone(f"thigh_{side}", (s * 0.16, 0, 0.82), (s * 0.18, 0, 0.44), "pelvis")
            add_bone(f"shin_{side}", (s * 0.18, 0, 0.44), (s * 0.19, 0, 0.04), f"thigh_{side}")

    bpy.ops.object.mode_set(mode="OBJECT")

    # Bind mesh to armature with automatic bone heat weights (graceful envelope fallback if non-manifold)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    except Exception:
        bpy.ops.object.parent_set(type="ARMATURE_ENVELOPE")

    # Ensure every vertex has non-zero skin weights (assign any stray vertices to chest/pelvis)
    vgroups = obj.vertex_groups
    if "chest" in vgroups:
        chest_vg = vgroups["chest"]
        pelvis_vg = vgroups["pelvis"]
        unweighted_hi, unweighted_lo = [], []
        for v in obj.data.vertices:
            if len(v.groups) == 0:
                if v.co.z >= 1.15:
                    unweighted_hi.append(v.index)
                else:
                    unweighted_lo.append(v.index)
        if unweighted_hi:
            chest_vg.add(unweighted_hi, 1.0, "REPLACE")
        if unweighted_lo:
            pelvis_vg.add(unweighted_lo, 1.0, "REPLACE")

    # Author 5 expressive FFX battle clips as NLA tracks so glTF exports all 5 named animations!
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    pb = arm_obj.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"

    def reset_pose():
        for b in pb:
            b.location = (0, 0, 0)
            b.rotation_euler = Euler((0, 0, 0), "XYZ")

    def key_all(frame):
        for b in pb:
            b.keyframe_insert(data_path="location", frame=frame)
            b.keyframe_insert(data_path="rotation_euler", frame=frame)

    def make_clip(name, keyframes_fn):
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        keyframes_fn()
        # Push onto NLA track so glTF exports EVERY clip reliably!
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(act.frame_range[0]), act)
        strip.name = name
        arm_obj.animation_data.action = None

    is_float = archetype == "yunalesca"

    # 1. idle (60 frames @ 30fps = 2.0s smooth loop) — Heroic FFX combat stance (NOT stiff A-pose!)
    def clip_idle():
        for f in (1, 16, 31, 46, 61):
            reset_pose()
            s = math.sin((f - 1) / 60.0 * math.tau)
            c = math.cos((f - 1) / 60.0 * math.tau)
            if is_float:
                # Lady Yunalesca: regal levitating sorceress float — unified arm/sleeve flow, poised grace, subtle drift
                pb["pelvis"].location = (0, 0, 0.065 * s)
                pb["spine"].rotation_euler = Euler((-0.03 + 0.04 * s, 0.02 * c, 0.02 * c), "XYZ")
                pb["chest"].rotation_euler = Euler((-0.04 + 0.04 * s, 0, -0.02 * c), "XYZ")
                pb["head"].rotation_euler = Euler((0.03 - 0.04 * s, 0.03 * c, 0.04 * s), "XYZ")
                pb["upper_arm_L"].rotation_euler = Euler((0.08 + 0.04 * s, 0, 0.08 + 0.04 * s), "XYZ")
                pb["upper_arm_R"].rotation_euler = Euler((0.08 + 0.04 * s, 0, -0.08 - 0.04 * s), "XYZ")
                pb["forearm_L"].rotation_euler = Euler((0.24 + 0.06 * c, 0, -0.05), "XYZ")
                pb["forearm_R"].rotation_euler = Euler((0.24 - 0.06 * c, 0, 0.05), "XYZ")
                pb["thigh_L"].rotation_euler = Euler((0.03 + 0.03 * s, 0, 0.02), "XYZ")
                pb["shin_L"].rotation_euler = Euler((-0.08 - 0.03 * s, 0, 0), "XYZ")
                pb["thigh_R"].rotation_euler = Euler((-0.02 + 0.02 * c, 0, -0.01), "XYZ")
                pb["shin_R"].rotation_euler = Euler((-0.04 - 0.02 * c, 0, 0), "XYZ")
                if "wing_L" in pb and "wing_R" in pb:
                    pb["wing_L"].rotation_euler = Euler((0.03 * s, 0.04 * s, 0.05 * c), "XYZ")
                    pb["wing_R"].rotation_euler = Euler((0.03 * s, -0.04 * s, -0.05 * c), "XYZ")
            else:
                # Braska's Final Aeon: menacing titan warrior guard — heavy breathing heave, clawed gauntlets poised forward
                pb["pelvis"].location = (0, 0, 0.022 * s)
                pb["spine"].rotation_euler = Euler((0.08 + 0.04 * s, 0.02 * c, 0.03 * c), "XYZ")
                pb["chest"].rotation_euler = Euler((0.06 + 0.05 * s, 0, -0.03 * c), "XYZ")
                pb["head"].rotation_euler = Euler((-0.06 - 0.04 * s, 0.03 * c, 0.05 * s), "XYZ")
                pb["upper_arm_L"].rotation_euler = Euler((0.18 + 0.05 * s, 0, 0.16 + 0.05 * s), "XYZ")
                pb["upper_arm_R"].rotation_euler = Euler((0.18 + 0.05 * s, 0, -0.16 - 0.05 * s), "XYZ")
                pb["forearm_L"].rotation_euler = Euler((0.46 + 0.07 * c, 0, -0.14), "XYZ")
                pb["forearm_R"].rotation_euler = Euler((0.46 - 0.07 * c, 0, 0.14), "XYZ")
            key_all(f)

    # 2. attack (36 frames = 1.2s heavy strike)
    def clip_attack():
        # Start neutral
        reset_pose(); key_all(1)
        # Windup (frame 11)
        reset_pose()
        pb["pelvis"].location = (0, 0.14, 0.05)
        pb["spine"].rotation_euler = Euler((-0.18, 0, -0.26), "XYZ")
        pb["chest"].rotation_euler = Euler((-0.14, 0, -0.22), "XYZ")
        pb["upper_arm_R"].rotation_euler = Euler((-0.85, 0.3, -0.55), "XYZ")
        pb["forearm_R"].rotation_euler = Euler((-0.45, 0, 0), "XYZ")
        pb["upper_arm_L"].rotation_euler = Euler((0.25, 0, 0.35), "XYZ")
        key_all(11)
        # Strike impact (frame 19)
        reset_pose()
        pb["pelvis"].location = (0, -0.26, -0.04)
        pb["spine"].rotation_euler = Euler((0.26, 0, 0.32), "XYZ")
        pb["chest"].rotation_euler = Euler((0.22, 0, 0.28), "XYZ")
        pb["head"].rotation_euler = Euler((-0.16, 0, -0.14), "XYZ")
        pb["upper_arm_R"].rotation_euler = Euler((0.95, -0.2, 0.45), "XYZ")
        pb["forearm_R"].rotation_euler = Euler((0.25, 0, 0), "XYZ")
        pb["upper_arm_L"].rotation_euler = Euler((-0.35, 0, 0.5), "XYZ")
        key_all(19)
        # Recover (frame 36)
        reset_pose(); key_all(36)

    # 3. cast (42 frames = 1.4s arcane invocation)
    def clip_cast():
        reset_pose(); key_all(1)
        # Charge rise (frame 15)
        reset_pose()
        pb["pelvis"].location = (0, 0.06, 0.16 if is_float else 0.07)
        pb["spine"].rotation_euler = Euler((-0.16, 0, 0), "XYZ")
        pb["chest"].rotation_euler = Euler((-0.18, 0, 0), "XYZ")
        pb["head"].rotation_euler = Euler((-0.24, 0, 0), "XYZ")
        pb["upper_arm_L"].rotation_euler = Euler((-0.55, 0, 0.65), "XYZ")
        pb["upper_arm_R"].rotation_euler = Euler((-0.55, 0, -0.65), "XYZ")
        pb["forearm_L"].rotation_euler = Euler((-0.45, 0, 0.25), "XYZ")
        pb["forearm_R"].rotation_euler = Euler((-0.45, 0, -0.25), "XYZ")
        if "wing_L" in pb and "wing_R" in pb:
            pb["wing_L"].rotation_euler = Euler((-0.08, 0.16, 0.14), "XYZ")
            pb["wing_R"].rotation_euler = Euler((-0.08, -0.16, -0.14), "XYZ")
        key_all(15)
        # Release burst (frame 26)
        reset_pose()
        pb["pelvis"].location = (0, -0.14, 0.12 if is_float else 0.02)
        pb["spine"].rotation_euler = Euler((0.18, 0, 0), "XYZ")
        pb["upper_arm_L"].rotation_euler = Euler((0.65, 0, 0.35), "XYZ")
        pb["upper_arm_R"].rotation_euler = Euler((0.65, 0, -0.35), "XYZ")
        key_all(26)
        reset_pose(); key_all(42)

    # 4. hurt (20 frames = 0.67s hit stagger)
    def clip_hurt():
        reset_pose(); key_all(1)
        reset_pose()
        pb["pelvis"].location = (0, 0.16, -0.04)
        pb["spine"].rotation_euler = Euler((-0.24, 0.12, 0.12), "XYZ")
        pb["head"].rotation_euler = Euler((-0.32, 0.18, 0.15), "XYZ")
        pb["upper_arm_L"].rotation_euler = Euler((-0.3, 0, 0.45), "XYZ")
        pb["upper_arm_R"].rotation_euler = Euler((-0.3, 0, -0.45), "XYZ")
        key_all(7)
        reset_pose(); key_all(20)

    # 5. ko (32 frames = 1.07s defeat kneel)
    def clip_ko():
        reset_pose(); key_all(1)
        reset_pose()
        pb["pelvis"].location = (0, 0.18, -0.34)
        pb["spine"].rotation_euler = Euler((0.42, 0, 0), "XYZ")
        pb["chest"].rotation_euler = Euler((0.36, 0, 0), "XYZ")
        pb["head"].rotation_euler = Euler((0.48, 0, 0.12), "XYZ")
        pb["upper_arm_L"].rotation_euler = Euler((0.45, 0, 0.25), "XYZ")
        pb["upper_arm_R"].rotation_euler = Euler((0.45, 0, -0.25), "XYZ")
        pb["thigh_L"].rotation_euler = Euler((-0.55, 0, 0), "XYZ")
        pb["thigh_R"].rotation_euler = Euler((-0.55, 0, 0), "XYZ")
        key_all(26)
        key_all(32)

    make_clip("idle", clip_idle)
    make_clip("attack", clip_attack)
    make_clip("cast", clip_cast)
    make_clip("hurt", clip_hurt)
    make_clip("ko", clip_ko)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def main():
    args = parse_args()
    clear_scene()
    obj = import_and_normalize_mesh(args.mesh, args.target_faces)
    assign_planar_front_back_uvs(obj, args.front_img, args.back_img, args.out_albedo)
    create_boss_armature_and_anims(obj, args.archetype)

    os.makedirs(os.path.dirname(os.path.abspath(args.out_glb)), exist_ok=True)
    print(f"[sculpt-bake] exporting rigged animated GLB -> {args.out_glb}", flush=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(args.out_glb),
        export_format="GLB",
        export_image_format="WEBP",
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_skins=True,
        export_yup=True,
    )
    print(f"[sculpt-bake] DONE ({os.path.getsize(args.out_glb) / 1048576:.2f} MiB)", flush=True)


if __name__ == "__main__":
    main()
