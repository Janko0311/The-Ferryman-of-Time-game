# BLENDER_PIPELINE.md — 3D Pop-up Origami & Journey/Sky Lighting Spec (Phase 2)

> ✅ **PHASE 2 ACTIVE**: 3D Pop-up Origami & Blender MCP pipeline is unlocked (Phase 1 v3.0 signed off). Assets are generated procedurally by `scripts/blender_build_origami.py` into `public/models/*.glb`.

---

## 1. Coordinate & Morph-Target Contract
- Build all flat paper cutouts on Blender's `XY` plane (`Z = 0`) and export `.glb` with `export_yup=True`, `export_morph=True`, and Draco compression (`< 100` draw calls).
- Every riverbank memory prop (`memory_props_*.glb`: stone arch bridge, vintage bicycle, courtyard eaves, old railway station) MUST include `Basis` (flat `Y = 0` cutout) and `Popped` (`90°` folded 3D origami sculpture animated via `Elastic.Out`).

## 2. 4-Act Atmospheric Shader & Camera Spec
- **Procedural Washi Material**: `Noise Texture` -> `Bump` (`0.12`) + `Principled BSDF` (`Roughness: 0.85`, `Subsurface Weight: 0.65`) lit by `2700K` warm amber interior point lights (`#F5B041`).
- **Sky Transition**: Interpolate hemisphere sky/fog from Starry Indigo (`#091024`) through Warm Twilight Plum (`#7A4942`) to Sacred Golden Dawn (`#D99B43`), paired with soft `Bloom` clamped below `#FFF8E7`.
- **Single Wide Camera**: `fov: 40` elevated trailing perspective framing 1 boat (`X = 0`) in 1P or 2 parallel boats (`X = -1.8`, `X = +1.8`) in Co-op ("同舟共济").


---

## 3. Phase 2 Implementation Map (ACTIVE)

- **Asset Builder**: `scripts/blender_build_origami.py` runs inside Blender (live MCP session or headless `blender --background --python`) and regenerates every `.glb` under `public/models/` with `Basis` / `Popped` shape keys, flat-panel UVs (`TEXCOORD_0`), Draco compression and `export_yup=True`, `export_morph=True`.
- **Generated Assets** (`public/models/`):

| File | Mesh / Primitives | Focus |
|---|---|---|
| `origami_boat.glb` | 92 verts, 94 faces, 3 primitives | Paper boat hero (sail / hull / lantern) |
| `memory_props_bridge.glb` | 276 verts, 302 faces, 4 primitives | Chapter 1 — stone arch bridge |
| `memory_props_bicycle.glb` | 1692 verts, 1762 faces, 6 primitives | Chapter 2 — vintage bicycle |
| `memory_props_eaves.glb` | 802 verts, 847 faces, 7 primitives | Chapter 3 — courtyard eaves |
| `memory_props_station.glb` | 874 verts, 967 faces, 9 primitives | Chapter 4 — old railway station |

  All five GLBs carry `KHR_draco_mesh_compression`, `TEXCOORD_0`, roughness `0.85`, and 29 primitives total (well under the `< 100` draw-call budget; ~31 draw calls per frame including post-processing in the browser).
- **Runtime Stage**: `src/stage/OrigamiStage3D.tsx` loads the GLBs through a Draco-configured `GLTFLoader` (`public/draco/`), adds a procedural `CanvasTexture` washi bump (the Blender Noise -> Bump node graph is not exported by glTF), drives `Popped` with `Elastic.Out` as each chapter arrives, lights props with 2700K `#F5B041` point lights + additive halos, and renders the sky/water shaders through `@react-three/postprocessing` (`Bloom` + custom `DawnClampEffect` capping output at `#FFF8E7`).
- **Gameplay Preservation**: `src/stage/GameplayCueOverlay.tsx` keeps the 60fps `judgmentSystem.tick60Hz` loop, chapter/lyric sync and 2D lantern cues alive above the WebGL canvas without per-frame React state; the 3D stage reads store/audio state via `getState()` only.
- **Dependencies**: `three@0.180.0`, `@react-three/fiber@9.8.2`, `@react-three/postprocessing@3.2.2`, `postprocessing@6.39.6` (pinned for peer compatibility).
