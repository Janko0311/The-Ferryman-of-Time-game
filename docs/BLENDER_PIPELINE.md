# BLENDER_PIPELINE.md — 3D Pop-up Origami & Journey/Sky Lighting Spec (Phase 2)

> ⚠️ **PHASE LOCK**: **DO NOT EXECUTE IN PHASE 1.** Locked until Phase 1 v3.0 Poetic UI sign-off.

---

## 1. Coordinate & Morph-Target Contract
- Build all flat paper cutouts on Blender's `XY` plane (`Z = 0`) and export `.glb` with `export_yup=True`, `export_morph=True`, and Draco compression (`< 100` draw calls).
- Every riverbank memory prop (`memory_props_*.glb`: stone arch bridge, vintage bicycle, courtyard eaves, old railway station) MUST include `Basis` (flat `Y = 0` cutout) and `Popped` (`90°` folded 3D origami sculpture animated via `Elastic.Out`).

## 2. 4-Act Atmospheric Shader & Camera Spec
- **Procedural Washi Material**: `Noise Texture` -> `Bump` (`0.12`) + `Principled BSDF` (`Roughness: 0.85`, `Subsurface Weight: 0.65`) lit by `2700K` warm amber interior point lights (`#F5B041`).
- **Sky Transition**: Interpolate hemisphere sky/fog from Starry Indigo (`#091024`) through Warm Twilight Plum (`#7A4942`) to Sacred Golden Dawn (`#D99B43`), paired with soft `Bloom` clamped below `#FFF8E7`.
- **Single Wide Camera**: `fov: 40` elevated trailing perspective framing 1 boat (`X = 0`) in 1P or 2 parallel boats (`X = -1.8`, `X = +1.8`) in Co-op ("同舟共济").
