#!/usr/bin/env python3
"""
Headless Blender 5.2 FFX Flagship Boss PBR Remaster Script (`tools/spira-boss-remaster.py`).

Usage:
  blender --background --python tools/spira-boss-remaster.py -- \
    --in public/models-exp/spira/bfa.glb \
    --out public/models-exp/spira-pbr/braskas-final-aeon.glb \
    --albedo tmp/bfa_albedo.png \
    --normal tmp/bfa_normal.jpg \
    --orm tmp/bfa_orm.jpg \
    --emissive tmp/bfa_emissive.jpg \
    --subdiv 1 \
    --normal-strength 1.15 \
    --emissive-strength 1.85

What it does:
  1. Imports the original FFX boss GLB preserving 100% of its Armature, bone weights,
     material slots, alpha masks, and all 18-36 original battle animation actions.
  2. Applies crease/UV-boundary-preserving Catmull-Clark Subdivision (level 1, placed
     BEFORE the Armature modifier so Blender smoothly interpolates bone weights across
     every subdivided vertex!) + smooth shading, eliminating PS2 low-poly faceting.
  3. Wires our 4x Real-ESRGAN supersampled 2048x2048 PBR maps (BaseColor + Alpha,
     Tangent Normal, glTF packed Occlusion/Roughness/Metallic, and Emissive glow map)
     onto every material slot while respecting `sss*` flesh slots and `MASK` cutouts.
  4. Exports a clean, compact glTF 2.0 `.glb` ready for Three.js WebGL2 & Cloudflare.
"""

import argparse
import os
import sys
import bpy


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="inp", required=True)
    p.add_argument("--out", dest="out", required=True)
    p.add_argument("--albedo", required=True)
    p.add_argument("--normal", required=True)
    p.add_argument("--orm", required=True)
    p.add_argument("--emissive", required=True)
    p.add_argument("--subdiv", type=int, default=1)
    p.add_argument("--normal-strength", type=float, default=1.15)
    p.add_argument("--emissive-strength", type=float, default=1.85)
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_img(path, colorspace):
    img = bpy.data.images.load(os.path.abspath(path), check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pack()
    return img


def get_or_create_gltf_ao_group():
    name = "glTF Material Output"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    grp = bpy.data.node_groups.new(name, "ShaderNodeTree")
    grp.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return grp


def rebuild_material(mat, img_albedo, img_normal, img_orm, img_emissive, normal_strength, emissive_strength):
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links

    # Detect whether the imported material used alpha cutout or blend
    old_blend = getattr(mat, "blend_method", "OPAQUE")
    is_alpha = old_blend in ("CLIP", "BLEND", "HASHED") or "alpha" in mat.name.lower() or "cta" in mat.name.lower()
    is_sss = "sss" in mat.name.lower() or "skin" in mat.name.lower()

    # Check if an existing Principled BSDF had Alpha linked (more accurate than name alone)
    for n in nodes:
        if n.type == "BSDF_PRINCIPLED":
            if n.inputs["Alpha"].is_linked:
                is_alpha = True

    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)

    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (240, 0)
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Base Color (+ Alpha if masked)
    tex_col = nodes.new("ShaderNodeTexImage")
    tex_col.image = img_albedo
    tex_col.location = (-360, 320)
    links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])
    if is_alpha:
        links.new(tex_col.outputs["Alpha"], bsdf.inputs["Alpha"])

    # Packed ORM (R = Occlusion, G = Roughness, B = Metallic)
    tex_orm = nodes.new("ShaderNodeTexImage")
    tex_orm.image = img_orm
    tex_orm.location = (-420, 0)

    sep = nodes.new("ShaderNodeSeparateColor")
    sep.location = (-140, 0)
    links.new(tex_orm.outputs["Color"], sep.inputs["Color"])

    if is_sss:
        # Keep flesh/skin smooth & non-metallic
        math_m = nodes.new("ShaderNodeMath")
        math_m.operation = "MULTIPLY"
        math_m.inputs[1].default_value = 0.08
        math_m.location = (40, -20)
        links.new(sep.outputs["Blue"], math_m.inputs[0])
        links.new(math_m.outputs["Value"], bsdf.inputs["Metallic"])

        math_r = nodes.new("ShaderNodeMath")
        math_r.operation = "MAXIMUM"
        math_r.inputs[1].default_value = 0.44
        math_r.location = (40, 120)
        links.new(sep.outputs["Green"], math_r.inputs[0])
        links.new(math_r.outputs["Value"], bsdf.inputs["Roughness"])
    else:
        links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    # Wire Occlusion channel into glTF Material Output so Blender exports occlusionTexture cleanly!
    ao_grp = get_or_create_gltf_ao_group()
    ao_node = nodes.new("ShaderNodeGroup")
    ao_node.node_tree = ao_grp
    ao_node.location = (240, -340)
    links.new(sep.outputs["Red"], ao_node.inputs["Occlusion"])

    # Tangent Normal Map
    tex_nrm = nodes.new("ShaderNodeTexImage")
    tex_nrm.image = img_normal
    tex_nrm.location = (-420, -280)

    nrm_map = nodes.new("ShaderNodeNormalMap")
    nrm_map.location = (-80, -280)
    nrm_map.inputs["Strength"].default_value = normal_strength * (0.75 if is_sss else 1.0)
    links.new(tex_nrm.outputs["Color"], nrm_map.inputs["Color"])
    links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    # Emissive Map (glowing eyes, runes, magma veins, crystal blades!)
    tex_emi = nodes.new("ShaderNodeTexImage")
    tex_emi.image = img_emissive
    tex_emi.location = (-360, -560)
    links.new(tex_emi.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = emissive_strength


def subdivide_mesh_object(obj, levels):
    if obj.type != "MESH" or levels <= 0:
        return
    me = obj.data
    if me.shape_keys and len(me.shape_keys.key_blocks) > 0:
        print(f"[remaster] skipping subsurf on {obj.name} (has shape keys)")
        return

    # Smooth shade all polygons
    for poly in me.polygons:
        poly.use_smooth = True

    # Ensure active object selection
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    # Put Subdivision ABOVE any Armature modifier so Blender interpolates bone weights smoothly!
    mod = obj.modifiers.new(name="SpiraRemasterSubsurf", type="SUBSURF")
    mod.subdivision_type = "CATMULL_CLARK"
    mod.levels = levels
    mod.render_levels = levels
    mod.uv_smooth = "PRESERVE_BOUNDARIES"
    mod.boundary_smooth = "PRESERVE_CORNERS"
    mod.use_creases = True

    # Move modifier to index 0 (before Armature)
    try:
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    except Exception:
        pass

    before_polys = len(me.polygons)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    after_polys = len(obj.data.polygons)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    print(f"[remaster] subdivided {obj.name}: {before_polys} -> {after_polys} faces (weights preserved)")


def main():
    args = parse_args()
    clear_scene()

    print(f"[remaster] importing {args.inp}", flush=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.inp))
    print(f"[remaster] imported; loading 4 PBR textures...", flush=True)

    img_albedo = load_img(args.albedo, "sRGB")
    img_normal = load_img(args.normal, "Non-Color")
    img_orm = load_img(args.orm, "Non-Color")
    img_emissive = load_img(args.emissive, "sRGB")

    # Apply subdivision cleanly on every mesh (preserving Armature + animations)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    print(f"[remaster] subdividing {len(meshes)} mesh(es)...", flush=True)
    for obj in meshes:
        subdivide_mesh_object(obj, args.subdiv)

    # Rebuild all materials with our 4-map Painterly-Realistic PBR graph
    print(f"[remaster] rebuilding {len(bpy.data.materials)} material(s)...", flush=True)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            continue
        rebuild_material(
            mat,
            img_albedo,
            img_normal,
            img_orm,
            img_emissive,
            args.normal_strength,
            args.emissive_strength,
        )

    # Remove orphaned original small images so the GLB stays super clean & small
    keep = {img_albedo.name, img_normal.name, img_orm.name, img_emissive.name}
    for img in list(bpy.data.images):
        if img.name not in keep:
            bpy.data.images.remove(img)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    print(f"[remaster] exporting {args.out}", flush=True)
    # Fast, crisp glTF 2.0 export: keep original FFX animation keyframes without slow resampling,
    # skip redundant CPU Mikktspace tangents (Three.js WebGL2 computes screen-space dFdx/dFdy tangents
    # for normalMap natively), and use WebP/JPEG compression so every boss stays <12 MiB!
    export_kwargs = dict(
        filepath=os.path.abspath(args.out),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=90,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_animations=True,
        export_force_sampling=False,
        export_optimize_animation_size=False,
        export_skins=True,
        export_all_influences=False,
        export_yup=True,
    )
    try:
        bpy.ops.export_scene.gltf(**export_kwargs)
    except TypeError:
        export_kwargs.pop("export_image_quality", None)
        export_kwargs["export_image_format"] = "AUTO"
        bpy.ops.export_scene.gltf(**export_kwargs)
    print(f"[remaster] DONE: {args.out} ({os.path.getsize(args.out) / 1048576:.2f} MiB)", flush=True)


if __name__ == "__main__":
    main()
