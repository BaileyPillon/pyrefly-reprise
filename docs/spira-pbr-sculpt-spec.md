# Spira 3D Drop-In Meshy PBR Sculpt Specification

Drop any custom stylized PBR `.glb` file into `public/models-exp/spira-pbr/` using the exact filenames below and add its filename stem to `public/spira-pbr-index.json` (e.g. `["seymour-flux", "yunalesca"]`). `SpiraPbrManifest.ts` reads the index once at boot (keeping network requests 404-free) and automatically loads listed sculpts ahead of local fallbacks with zero code edits!

## Global Export Contract (All Models)
- **Format:** Binary glTF 2.0 (`.glb`) with embedded PBR textures (`baseColor`, `normal`, `metallicRoughness`), WebP/PNG up to `2048×2048` (target `3–8 MB` per boss).
- **Orientation:** `+Y` up, character facing **`+Z`**, feet resting flush on **`y = 0`**, centered on `X = 0, Z = 0`.
- **Scaling:** `Spira3dStage.ts` evaluates live posed skinned bounds (`computePosedBox`) and uniformly fits the model to `targetHeight` automatically.
- **Recommended Clip Names:** `idle` (looping), `attack`, `cast`, `hurt`, `ko` (matching substrings like `idle1`, `attack1_00`, `magic2_02`, `dmg1`, `dead_00` are also auto-matched).

## Remaining Custom Sculpt Roster

| Drop-In Path (`public/models-exp/spira-pbr/`) | Encounter | Target Height | Notes |
|---|---|---:|---|
| `seymour-flux.glb` | Mt. Gagazet | `4.1 m` | Armored Seymour with floating lance & Mortiorchis back crest |
| `mortiorchis.glb` | Mt. Gagazet | `2.4 m` | Optional separate fused wing/aura unit (uses spirit core if omitted) |
| `evrae.glb` | The Fahrenheit | `4.5 m` | Winged wyrm hovering `0.55 m` above prow; wingspan readable at 3/4 view |
| `yunalesca.glb` | Zanarkand Dome | `4.5 m` | Floating silhouette (`liftY: 0.15 m`), luminous silk & Medusa/Final form motifs |
| `braskas-final-aeon.glb` | Dream's End | `4.5 m` | Massive Jecht Final Aeon silhouette with greatsword & chest crest |
| `yu-pagoda.glb` | Dream's End | `2.5 m` | Shared floating runic Spiran obelisk (instanced left & right) |
| `bahamut.glb` | FFX Summon / X-2 | `3.8 m` | Optional FFX summon sculpt (`bahamut-ai-rigged.glb` already live for X-2!) |
| `anima.glb` | FFX Summon | `3.9 m` | Chained Fayth Aeon upper torso emerging from portal |

> **Already 100% Meshy PBR on Disk:** All 7 FFX party heroes (`tidus`, `yuna`, `auron`, `wakka`, `lulu`, `rikku`, `kimahri`), 4 FFX Aeons (`valefor`, `ifrit`, `ixion`, `shiva`), all 9 PBR hero weapons (`brotherhood`, `katana`, `staff`, `ball`, `lance`, `claw`, `gclaw`, `doll`, `jug`), Lake Macalania Wendigo + Guardians + Temple/Crystal props (`public/models-exp/lake/`), and AI-rigged PBR Bahamut (`public/models-exp/yrp/bahamut-ai-rigged.glb`).
