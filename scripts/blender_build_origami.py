"""
The Ferryman of Time — Phase 2 Procedural Origami Asset Builder
================================================================
Run inside Blender (5.x) via the MCP for Blender bridge or:

    blender --background --python scripts/blender_build_origami.py

Outputs (public/models/*.glb):
  - origami_boat.glb
  - memory_props_bridge.glb
  - memory_props_bicycle.glb
  - memory_props_eaves.glb
  - memory_props_station.glb

Contract (docs/BLENDER_PIPELINE.md):
  * Every flat paper cutout is built on Blender's XY plane (Z = 0) as the
    `Basis` shape key and exported with export_yup=True (so Basis lies flat
    on Y = 0 in glTF).
  * Every asset carries a `Popped` shape key holding the 90-degree folded
    3D origami sculpture. The runtime animates Basis -> Popped with
    Elastic.Out.
  * Materials are procedural Washi: Noise Texture -> Bump (0.12) ->
    Principled BSDF (Roughness 0.85, Subsurface Weight 0.65).
  * Export uses GLB + Draco compression + morph targets. Each asset is a
    single mesh with a handful of material primitives, keeping the whole
    stage well below 100 draw calls.
"""

from __future__ import annotations

import math
import os
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "models"


# ---------------------------------------------------------------------------
# Palette (sRGB hex -> linear for Blender)
# ---------------------------------------------------------------------------

def srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(hex_color: str, alpha: float = 1.0):
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


PALETTE = {
    "washi_ivory":  {"hex": "#F5EFE2"},
    "washi_cream":  {"hex": "#E7D8BA"},
    "washi_gold":   {"hex": "#F5C76B"},
    "washi_amber":  {"hex": "#E89F65"},
    "washi_plum":   {"hex": "#8F5B52"},
    "washi_plum_dark": {"hex": "#5E3E3E"},
    "washi_indigo": {"hex": "#2C3E6B"},
    "washi_deep":   {"hex": "#1B2540"},
    "washi_dusk":   {"hex": "#7CA5D8"},
    "washi_stone":  {"hex": "#C4C8D6"},
    "washi_glow":   {"hex": "#F5B041", "emissive": "#F5B041", "emission": 1.35},
}


# ---------------------------------------------------------------------------
# Procedural Washi materials
# ---------------------------------------------------------------------------

def build_washi_materials():
    mats = {}
    for name, spec in PALETTE.items():
        mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        mat.use_nodes = True
        mat.use_backface_culling = True
        nt = mat.node_tree
        nt.nodes.clear()

        out = nt.nodes.new("ShaderNodeOutputMaterial")
        out.location = (480, 0)

        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (160, 0)
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        rgba = hex_to_linear_rgba(spec["hex"])
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = 0.85
        bsdf.inputs["Subsurface Weight"].default_value = 0.65
        bsdf.inputs["Subsurface Radius"].default_value = (0.9, 0.45, 0.25)
        bsdf.inputs["Subsurface Scale"].default_value = 0.06
        bsdf.inputs["Metallic"].default_value = 0.0

        # Procedural Washi grain: Noise -> Bump (0.12) -> Principled Normal
        coord = nt.nodes.new("ShaderNodeTexCoord")
        coord.location = (-760, 120)

        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.location = (-560, 120)
        noise.inputs["Scale"].default_value = 36.0
        noise.inputs["Detail"].default_value = 4.0
        noise.inputs["Roughness"].default_value = 0.55

        bump = nt.nodes.new("ShaderNodeBump")
        bump.location = (-300, 120)
        bump.inputs["Strength"].default_value = 0.12
        bump.inputs["Distance"].default_value = 0.02

        nt.links.new(coord.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

        if "emissive" in spec:
            bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba(spec["emissive"])
            bsdf.inputs["Emission Strength"].default_value = spec.get("emission", 1.0)

        mats[name] = mat
    return mats


# ---------------------------------------------------------------------------
# 2D polygon helpers (local panel coordinates u, v)
# ---------------------------------------------------------------------------

def _signed_area(pts):
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        a += x1 * y2 - x2 * y1
    return a * 0.5


def normalize_poly(pts):
    cleaned = []
    for p in pts:
        x, y = float(p[0]), float(p[1])
        if not cleaned or (abs(cleaned[-1][0] - x) > 1e-6 or abs(cleaned[-1][1] - y) > 1e-6):
            cleaned.append((x, y))
    if len(cleaned) > 1 and abs(cleaned[0][0] - cleaned[-1][0]) < 1e-6 and abs(cleaned[0][1] - cleaned[-1][1]) < 1e-6:
        cleaned.pop()
    if len(cleaned) < 3:
        return []
    if _signed_area(cleaned) < 0:
        cleaned.reverse()
    return cleaned


def rect_poly(u0, v0, u1, v1):
    return normalize_poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


def circle_poly(cx, cy, r, n=24, phase=0.0):
    return normalize_poly([
        (cx + r * math.cos(phase + 2.0 * math.pi * i / n),
         cy + r * math.sin(phase + 2.0 * math.pi * i / n))
        for i in range(n)
    ])


def ring_pieces(cx, cy, r_in, r_out, n, mat_name, phase=0.0):
    pieces = []
    for i in range(n):
        a0 = phase + 2.0 * math.pi * i / n
        a1 = phase + 2.0 * math.pi * (i + 1) / n
        quad = [
            (cx + r_in * math.cos(a0), cy + r_in * math.sin(a0)),
            (cx + r_out * math.cos(a0), cy + r_out * math.sin(a0)),
            (cx + r_out * math.cos(a1), cy + r_out * math.sin(a1)),
            (cx + r_in * math.cos(a1), cy + r_in * math.sin(a1)),
        ]
        pieces.append((normalize_poly(quad), mat_name))
    return pieces


def tube_pieces(p0, p1, width, mat_name):
    x0, y0 = p0
    x1, y1 = p1
    dx, dy = x1 - x0, y1 - y0
    l = math.hypot(dx, dy)
    if l < 1e-6:
        return []
    nx, ny = -dy / l * width * 0.5, dx / l * width * 0.5
    return [(normalize_poly([
        (x0 + nx, y0 + ny),
        (x1 + nx, y1 + ny),
        (x1 - nx, y1 - ny),
        (x0 - nx, y0 - ny),
    ]), mat_name)]


def point_in_tri(p, a, b, c):
    def cross(o, q, r):
        return (q[0] - o[0]) * (r[1] - o[1]) - (q[1] - o[1]) * (r[0] - o[0])
    d1 = cross(a, b, p)
    d2 = cross(b, c, p)
    d3 = cross(c, a, p)
    eps = 1e-9
    return d1 >= -eps and d2 >= -eps and d3 >= -eps


def triangulate_ccw(poly):
    """Ear-clipping triangulation for a simple CCW polygon."""
    n = len(poly)
    if n < 3:
        return []
    if n == 3:
        return [(0, 1, 2)]
    idxs = list(range(n))
    tris = []
    guard = 0
    while len(idxs) > 3 and guard < 20000:
        guard += 1
        found = False
        m = len(idxs)
        for k in range(m):
            ia, ib, ic = idxs[(k - 1) % m], idxs[k], idxs[(k + 1) % m]
            a, b, c = poly[ia], poly[ib], poly[ic]
            cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if cross <= 1e-10:
                continue
            blocked = False
            for j in idxs:
                if j in (ia, ib, ic):
                    continue
                if point_in_tri(poly[j], a, b, c):
                    blocked = True
                    break
            if blocked:
                continue
            tris.append((ia, ib, ic))
            idxs.pop(k)
            found = True
            break
        if not found:
            # Degenerate safety fallback: fan from first remaining vertex.
            for k in range(1, len(idxs) - 1):
                tris.append((idxs[0], idxs[k], idxs[k + 1]))
            idxs = []
            break
    if len(idxs) == 3:
        tris.append((idxs[0], idxs[1], idxs[2]))
    return tris


# ---------------------------------------------------------------------------
# Pop-up mesh builder
# ---------------------------------------------------------------------------

class AssetBuilder:
    """
    Accumulates paper prisms. Each group of polygons is authored in local
    panel coordinates (u, v) and placed twice:
      * Basis  (flat net on Blender XY plane, Z = 0)
      * Popped (folded 3D origami sculpture)
    Both share topology; they become the two shape keys of one mesh.
    """

    def __init__(self, materials, flat_center=(0.0, 0.0), flat_scale=1.0):
        self.materials = materials
        self.flat_center = flat_center
        self.flat_scale = flat_scale
        self.basis = []
        self.popped = []
        self.uvs = []
        self.faces = []
        self.face_mats = []
        self.mat_order = []

    def _mat_index(self, name):
        if name not in self.mat_order:
            self.mat_order.append(name)
        return self.mat_order.index(name)

    def add_group(
        self,
        pieces,
        flat_origin,
        flat_rot_deg,
        popped_origin,
        popped_u,
        popped_v,
        thickness=0.035,
        popped_w_offset=0.0,
    ):
        O3 = Vector(popped_origin)
        U3 = Vector(popped_u).normalized()
        V3 = Vector(popped_v).normalized()
        W3 = U3.cross(V3)
        if W3.length < 1e-8:
            raise ValueError("Degenerate panel basis")
        W3.normalize()
        if popped_w_offset:
            O3 = O3 + W3 * popped_w_offset

        fx, fy = flat_origin
        cr, sr = math.cos(math.radians(flat_rot_deg)), math.sin(math.radians(flat_rot_deg))
        cx, cy = self.flat_center
        s = self.flat_scale
        half_t = thickness * 0.5

        for poly, mat_name in pieces:
            pts = normalize_poly(poly)
            if len(pts) < 3:
                continue
            m_idx = self._mat_index(mat_name)
            top_idx = []
            bot_idx = []
            for (u, v) in pts:
                # Top layer (local w = +half_t), bottom layer (w = -half_t)
                for w, bucket in ((half_t, top_idx), (-half_t, bot_idx)):
                    # Basis: flat on Z = 0. A small in-plane thickness offset
                    # keeps both layers non-degenerate while exactly planar.
                    lv = v + w * 0.45
                    nx = fx + u * cr - lv * sr
                    ny = fy + u * sr + lv * cr
                    bx = cx + s * (nx - cx)
                    by = cy + s * (ny - cy)
                    bucket.append(len(self.basis))
                    self.basis.append((bx, by, 0.0))
                    self.uvs.append((u * 0.6, (v + w) * 0.6))
                    p3 = O3 + U3 * u + V3 * v + W3 * w
                    self.popped.append((p3.x, p3.y, p3.z))

            tris = triangulate_ccw(pts)
            for (a, b, c) in tris:
                self.faces.append((top_idx[a], top_idx[b], top_idx[c]))
                self.face_mats.append(m_idx)
                self.faces.append((bot_idx[c], bot_idx[b], bot_idx[a]))
                self.face_mats.append(m_idx)
            n = len(pts)
            for i in range(n):
                j = (i + 1) % n
                self.faces.append((bot_idx[i], bot_idx[j], top_idx[j], top_idx[i]))
                self.face_mats.append(m_idx)

    def add_surface_polygon(self, points3, flat_origin, flat_rot_deg, mat_name, thickness=0.035):
        """Free-form planar paper facet given 3D Popped points."""
        pts = [Vector(p) for p in points3]
        p0 = pts[0]
        u = (pts[1] - p0).normalized()
        n = (pts[1] - p0).cross(pts[2] - p0)
        if n.length < 1e-9:
            raise ValueError("Degenerate facet")
        n.normalize()
        v = n.cross(u)
        poly_uv = []
        for p in pts:
            d = p - p0
            poly_uv.append((d.dot(u), d.dot(v)))
        self.add_group(
            [(poly_uv, mat_name)],
            flat_origin=flat_origin,
            flat_rot_deg=flat_rot_deg,
            popped_origin=p0,
            popped_u=u,
            popped_v=v,
            thickness=thickness,
        )

    def finalize(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.basis, [], self.faces)
        mesh.update()
        for m_name in self.mat_order:
            mesh.materials.append(self.materials[m_name])
        for poly, mi in zip(mesh.polygons, self.face_mats):
            poly.material_index = mi
            poly.use_smooth = False

        # Planar panel UVs so the exported glTF carries TEXCOORD_0 for the
        # procedural washi paper grain.
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = mesh.loops[li].vertex_index
                uv_layer.data[li].uv = self.uvs[vi]

        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)

        obj.shape_key_add(name="Basis", from_mix=False)
        popped_key = obj.shape_key_add(name="Popped", from_mix=False)
        for i, co in enumerate(self.popped):
            popped_key.data[i].co = co
        popped_key.value = 0.0
        popped_key.slider_min = 0.0
        popped_key.slider_max = 1.0
        mesh.update()
        return obj


# ---------------------------------------------------------------------------
# Shared transforms
# ---------------------------------------------------------------------------

def facade_transform(x, y, z=0.0):
    """Vertical paper panel facing the viewer (-Y in Blender = +Z in three)."""
    return {
        "popped_origin": (x, y, z),
        "popped_u": (1.0, 0.0, 0.0),
        "popped_v": (0.0, 0.0, 1.0),
    }


# ---------------------------------------------------------------------------
# Asset 1 — Stone Arch Bridge (Chapter 1)
# ---------------------------------------------------------------------------

def build_bridge(mats):
    b = AssetBuilder(mats, flat_center=(0.0, -1.1), flat_scale=0.5)
    y_front, y_back = -0.42, 0.42

    # Front arch facade
    arch = []
    N = 14
    for i in range(N + 1):
        a = math.pi * (1.0 - i / N)
        arch.append((0.70 * math.cos(a), 0.78 * math.sin(a)))
    arch += [(0.70, 0.98), (-0.70, 0.98)]

    front_pieces = [
        (rect_poly(-1.58, 0.0, -0.70, 0.98), "washi_stone"),
        (rect_poly(0.70, 0.0, 1.58, 0.98), "washi_stone"),
        (normalize_poly(arch), "washi_stone"),
        (rect_poly(-1.62, 0.98, 1.62, 1.08), "washi_cream"),
        (rect_poly(-1.30, 1.08, -1.12, 1.26), "washi_glow"),
        (rect_poly(1.12, 1.08, 1.30, 1.26), "washi_glow"),
        # corner crenellations
        (rect_poly(-1.62, 1.08, -1.50, 1.19), "washi_stone"),
        (rect_poly(1.50, 1.08, 1.62, 1.19), "washi_stone"),
    ]
    b.add_group(front_pieces, (0, y_front), 180, thickness=0.04,
                **facade_transform(0, y_front))

    # Back arch facade
    back_pieces = [
        (rect_poly(-1.58, 0.0, -0.70, 0.98), "washi_stone"),
        (rect_poly(0.70, 0.0, 1.58, 0.98), "washi_stone"),
        (normalize_poly(arch), "washi_stone"),
        (rect_poly(-1.60, 0.98, 1.60, 1.06), "washi_cream"),
    ]
    b.add_group(back_pieces, (0, y_back), 0, thickness=0.04,
                **facade_transform(0, y_back))

    # Cream arch trim ring over the front facade
    trim_pieces = []
    segs = 12
    for i in range(segs):
        a0 = math.pi * i / segs
        a1 = math.pi * (i + 1) / segs
        q = [
            (0.68 * math.cos(a0), 0.76 * math.sin(a0)),
            (0.84 * math.cos(a0), 0.92 * math.sin(a0)),
            (0.84 * math.cos(a1), 0.92 * math.sin(a1)),
            (0.68 * math.cos(a1), 0.76 * math.sin(a1)),
        ]
        trim_pieces.append((normalize_poly(q), "washi_cream"))
    # keystone
    trim_pieces.append((rect_poly(-0.075, 0.84, 0.075, 0.99), "washi_gold"))
    b.add_group(trim_pieces, (0, -1.82), 180, thickness=0.035,
                popped_origin=(0, y_front - 0.05, 0),
                popped_u=(1, 0, 0), popped_v=(0, 0, 1))

    # Side abutment walls
    b.add_group(
        [(rect_poly(-0.42, 0.0, 0.42, 0.86), "washi_cream")],
        (1.70, 0.0), -90,
        popped_origin=(1.58, 0.0, 0.0),
        popped_u=(0, 1, 0), popped_v=(0, 0, 1),
        thickness=0.04,
    )
    b.add_group(
        [(rect_poly(-0.42, 0.0, 0.42, 0.86), "washi_cream")],
        (-1.70, 0.0), 90,
        popped_origin=(-1.58, 0.0, 0.0),
        popped_u=(0, 1, 0), popped_v=(0, 0, 1),
        thickness=0.04,
    )

    # Bridge deck slab
    b.add_group(
        [(rect_poly(-1.52, -0.40, 1.52, 0.40), "washi_gold")],
        (0.0, -3.30), 0,
        popped_origin=(0.0, 0.0, 0.91),
        popped_u=(1, 0, 0), popped_v=(0, -1, 0),
        thickness=0.05,
    )
    return b.finalize("memory_props_bridge")


# ---------------------------------------------------------------------------
# Asset 2 — Vintage Bicycle (Chapter 2)
# ---------------------------------------------------------------------------

def build_bicycle(mats):
    b = AssetBuilder(mats, flat_center=(0.0, 0.15), flat_scale=0.7)
    y_main = -0.10

    pieces = []
    # Wheels (tire ring, gold rim, spokes, hub)
    for cx in (-0.62, 0.62):
        cy = 0.38
        pieces += ring_pieces(cx, cy, 0.30, 0.37, 26, "washi_deep")
        pieces += ring_pieces(cx, cy, 0.255, 0.30, 22, "washi_gold")
        pieces.append((circle_poly(cx, cy, 0.06, 14), "washi_gold"))
        for k in range(8):
            ang = 2.0 * math.pi * k / 8 + 0.2
            pieces += tube_pieces(
                (cx + 0.05 * math.cos(ang), cy + 0.05 * math.sin(ang)),
                (cx + 0.26 * math.cos(ang), cy + 0.26 * math.sin(ang)),
                0.018, "washi_ivory",
            )

    # Frame geometry
    B = (-0.02, 0.38)
    S = (-0.22, 0.92)
    H = (0.42, 0.98)
    H2 = (0.50, 0.80)
    R = (-0.62, 0.38)
    F = (0.62, 0.38)
    frame_tubes = [
        (R, B, 0.046), (R, S, 0.046), (B, S, 0.048),
        (S, H, 0.05), (B, H2, 0.05), (H2, H, 0.055), (H2, F, 0.05),
    ]
    for p0, p1, w in frame_tubes:
        pieces += tube_pieces(p0, p1, w, "washi_dusk")

    # Seat post + saddle
    pieces += tube_pieces(S, (-0.24, 1.0), 0.04, "washi_deep")
    pieces.append((normalize_poly([
        (-0.38, 0.99), (-0.08, 0.98), (-0.03, 1.03), (-0.32, 1.06),
    ]), "washi_ivory"))

    # Handlebar stem + swept bar + grips + bell
    pieces += tube_pieces(H, (0.40, 1.14), 0.046, "washi_deep")
    pieces += tube_pieces((0.24, 1.15), (0.58, 1.15), 0.046, "washi_deep")
    pieces += tube_pieces((0.58, 1.15), (0.62, 1.10), 0.06, "washi_ivory")
    pieces += tube_pieces((0.24, 1.15), (0.20, 1.10), 0.06, "washi_ivory")
    pieces.append((circle_poly(0.36, 1.19, 0.055, 14), "washi_gold"))
    pieces.append((circle_poly(0.36, 1.19, 0.02, 10), "washi_deep"))

    # Chainring + crank + pedal
    pieces += ring_pieces(B[0], B[1], 0.075, 0.12, 18, "washi_gold")
    pieces.append((circle_poly(B[0], B[1], 0.04, 12), "washi_deep"))
    pieces += tube_pieces(B, (0.10, 0.24), 0.032, "washi_deep")
    pieces.append((rect_poly(0.05, 0.21, 0.16, 0.25), "washi_ivory"))
    pieces += tube_pieces(B, (-0.11, 0.50), 0.032, "washi_deep")
    pieces.append((rect_poly(-0.16, 0.48, -0.05, 0.52), "washi_ivory"))

    # Rear luggage rack
    pieces += tube_pieces((-0.22, 0.92), (-0.88, 0.84), 0.036, "washi_gold")
    pieces += tube_pieces((-0.88, 0.84), (-0.68, 0.38), 0.036, "washi_gold")
    pieces += tube_pieces((-0.88, 0.84), (-0.84, 0.74), 0.036, "washi_gold")
    pieces.append((rect_poly(-0.90, 0.86, -0.60, 0.90), "washi_gold"))

    # Front basket
    pieces.append((rect_poly(0.58, 0.90, 0.88, 1.10), "washi_gold"))
    for u in (0.64, 0.70, 0.76, 0.82):
        pieces.append((rect_poly(u, 0.92, u + 0.028, 1.08), "washi_plum"))
    pieces += tube_pieces((0.50, 0.86), (0.60, 0.95), 0.032, "washi_deep")

    b.add_group(pieces, (0, y_main), 180, thickness=0.035,
                **facade_transform(0, y_main))

    # Night medallion behind the bicycle
    medallion = [(circle_poly(0, 0.66, 0.60, 30), "washi_indigo")]
    medallion += ring_pieces(0, 0.66, 0.60, 0.65, 30, "washi_gold")
    b.add_group(medallion, (0, 0.16), 0, thickness=0.03,
                **facade_transform(0, 0.14))

    # Ground pad
    b.add_group(
        [(rect_poly(-0.98, -0.22, 0.98, 0.22), "washi_deep")],
        (0.0, 1.55), 0,
        popped_origin=(0.0, 0.55, 0.012),
        popped_u=(1, 0, 0), popped_v=(0, 1, 0),
        thickness=0.025,
    )
    return b.finalize("memory_props_bicycle")


# ---------------------------------------------------------------------------
# Asset 3 — Courtyard Eaves (Chapter 3)
# ---------------------------------------------------------------------------

def build_eaves(mats):
    b = AssetBuilder(mats, flat_center=(0.0, 0.05), flat_scale=0.45)
    y_wall = 0.15

    # Warm courtyard facade with a door opening
    wall_pieces = [
        (rect_poly(-1.32, 0.0, -0.50, 1.32), "washi_cream"),
        (rect_poly(0.50, 0.0, 1.32, 1.32), "washi_cream"),
        (rect_poly(-0.50, 0.94, 0.50, 1.32), "washi_cream"),
        # stone footing bands
        (rect_poly(-1.36, 0.0, -0.52, 0.16), "washi_stone"),
        (rect_poly(0.52, 0.0, 1.36, 0.16), "washi_stone"),
    ]
    b.add_group(wall_pieces, (0, y_wall), 180, thickness=0.04,
                **facade_transform(0, y_wall))

    # Warm interior glow: door + two lattice windows + attic round window
    y_glow = 0.115
    glow_pieces = [
        (rect_poly(-0.50, 0.0, 0.50, 0.94), "washi_glow"),
        (rect_poly(-1.04, 0.48, -0.64, 0.92), "washi_glow"),
        (rect_poly(0.64, 0.48, 1.04, 0.92), "washi_glow"),
        (circle_poly(0.0, 1.16, 0.12, 18), "washi_glow"),
    ]
    b.add_group(glow_pieces, (0, -1.26), 180, thickness=0.03,
                **facade_transform(0, y_glow))

    # Lattice mullions, door split, window frames (in front of the glow)
    y_trim = 0.085
    trim_pieces = []
    # door center split + lower panel rail + frame
    trim_pieces.append((rect_poly(-0.025, 0.0, 0.025, 0.94), "washi_plum_dark"))
    trim_pieces.append((rect_poly(-0.50, 0.35, 0.50, 0.40), "washi_plum_dark"))
    trim_pieces.append((rect_poly(-0.56, 0.0, -0.49, 0.98), "washi_gold"))
    trim_pieces.append((rect_poly(0.49, 0.0, 0.56, 0.98), "washi_gold"))
    trim_pieces.append((rect_poly(-0.64, 0.93, 0.64, 1.02), "washi_gold"))
    # door ring handles
    trim_pieces += ring_pieces(-0.10, 0.60, 0.045, 0.065, 12, "washi_gold")
    trim_pieces += ring_pieces(0.10, 0.60, 0.045, 0.065, 12, "washi_gold")
    # windows lattice
    for cx in (-0.84, 0.84):
        trim_pieces.append((rect_poly(cx - 0.022, 0.48, cx + 0.022, 0.92), "washi_plum_dark"))
        trim_pieces.append((rect_poly(cx - 0.20, 0.68, cx + 0.20, 0.722), "washi_plum_dark"))
        trim_pieces.append((rect_poly(cx - 0.24, 0.44, cx + 0.24, 0.485), "washi_gold"))
    # attic window cross
    trim_pieces.append((rect_poly(-0.115, 1.148, 0.115, 1.172), "washi_plum_dark"))
    trim_pieces.append((rect_poly(-0.012, 1.04, 0.012, 1.28), "washi_plum_dark"))
    trim_pieces += ring_pieces(0.0, 1.16, 0.12, 0.155, 20, "washi_gold")

    b.add_group(trim_pieces, (0, -2.30), 180, thickness=0.028,
                popped_origin=(0, y_trim, 0),
                popped_u=(1, 0, 0), popped_v=(0, 0, 1))

    # Sloped tiled roof with softly upturned eave corners
    eave = Vector((0.0, -0.62, 1.25))
    ridge_y, ridge_z = 0.36, 1.76
    dy, dz = ridge_y - (-0.62), ridge_z - 1.25
    L = math.hypot(dy, dz)
    U3, V3 = Vector((1, 0, 0)), Vector((0, dy / L, dz / L))
    roof_poly = normalize_poly([
        (-1.78, 0.08), (-1.55, -0.03), (0.0, -0.06), (1.55, -0.03), (1.78, 0.08),
        (1.44, 1.10), (-1.44, 1.10),
    ])
    b.add_group([(roof_poly, "washi_plum")], (0, 1.62), 0, thickness=0.05,
                popped_origin=eave, popped_u=U3, popped_v=V3)

    # Paper tile ribs on top of the roof plane
    ribs = []
    for i in range(-4, 5):
        u = i * 0.32
        ribs.append((rect_poly(u - 0.045, 0.0, u + 0.045, 1.06), "washi_plum_dark"))
    b.add_group(ribs, (0, 2.85), 0, thickness=0.022,
                popped_origin=eave, popped_u=U3, popped_v=V3, popped_w_offset=0.055)
    # gilded ridge beam
    b.add_group(
        [(rect_poly(-1.55, -0.06, 1.55, 0.06), "washi_gold")],
        (0, 4.05), 0, thickness=0.04,
        popped_origin=eave + V3 * 1.06, popped_u=U3, popped_v=V3, popped_w_offset=0.06,
    )

    # Under-eave beam + two hanging lanterns
    y_eave_trim = 0.075
    beam_pieces = [(rect_poly(-1.46, 0.0, 1.46, 0.11), "washi_gold")]
    for cx in (-1.08, 1.08):
        beam_pieces.append((circle_poly(cx, -0.16, 0.13, 18), "washi_glow"))
        beam_pieces.append((rect_poly(cx - 0.07, -0.03, cx + 0.07, 0.025), "washi_deep"))
        beam_pieces.append((rect_poly(cx - 0.016, -0.37, cx + 0.016, -0.29), "washi_gold"))
        beam_pieces += tube_pieces((cx, 0.0), (cx, -0.03), 0.025, "washi_deep")
    b.add_group(beam_pieces, (0, -3.70), 180, thickness=0.03,
                popped_origin=(0, y_eave_trim, 1.12),
                popped_u=(1, 0, 0), popped_v=(0, 0, 1))

    # Courtyard side wings
    wing_poly = rect_poly(-0.30, 0.0, 0.30, 0.98)
    b.add_group([(wing_poly, "washi_cream")], (1.44, 0.0), -90, thickness=0.04,
                popped_origin=(1.30, -0.30, 0.0),
                popped_u=(0, 1, 0), popped_v=(0, 0, 1))
    b.add_group([(wing_poly, "washi_cream")], (-1.44, 0.0), 90, thickness=0.04,
                popped_origin=(-1.30, -0.30, 0.0),
                popped_u=(0, 1, 0), popped_v=(0, 0, 1))

    # Stone plinth / porch
    b.add_group(
        [(rect_poly(-1.50, -0.20, 1.50, 0.75), "washi_stone")],
        (0.0, 0.70), 0,
        popped_origin=(0.0, -0.35, 0.035),
        popped_u=(1, 0, 0), popped_v=(0, 1, 0),
        thickness=0.05,
    )
    return b.finalize("memory_props_eaves")


# ---------------------------------------------------------------------------
# Asset 4 — Old Railway Station (Chapter 4)
# ---------------------------------------------------------------------------

def arch_window_poly(cx, half_w, v_bottom, v_spring, arc_segs=12):
    pts = [(cx - half_w, v_bottom), (cx + half_w, v_bottom), (cx + half_w, v_spring)]
    for i in range(1, arc_segs):
        a = math.pi * i / arc_segs
        pts.append((cx + half_w * math.cos(a), v_spring + half_w * math.sin(a)))
    pts.append((cx - half_w, v_spring))
    return normalize_poly(pts)


def build_station(mats):
    b = AssetBuilder(mats, flat_center=(-0.5, 0.0), flat_scale=0.38)
    y_wall = 0.28

    # Main station hall facade
    facade_pieces = [
        (rect_poly(-1.50, 0.28, 1.50, 1.38), "washi_cream"),
        (rect_poly(-1.50, 0.0, 1.50, 0.28), "washi_stone"),
        (rect_poly(-1.54, 1.34, 1.54, 1.42), "washi_gold"),
        (rect_poly(-1.54, 0.28, -1.44, 1.42), "washi_stone"),
        (rect_poly(1.44, 0.28, 1.54, 1.42), "washi_stone"),
    ]
    b.add_group(facade_pieces, (0, y_wall), 180, thickness=0.045,
                **facade_transform(0, y_wall))

    # Warm arched windows + waiting-room door glow
    y_glow = 0.24
    glow_pieces = [
        (arch_window_poly(-0.95, 0.19, 0.40, 0.98), "washi_glow"),
        (arch_window_poly(0.95, 0.19, 0.40, 0.98), "washi_glow"),
        (arch_window_poly(0.0, 0.30, 0.0, 0.88), "washi_glow"),
    ]
    b.add_group(glow_pieces, (0, -1.20), 180, thickness=0.03,
                **facade_transform(0, y_glow))

    # Window mullions, sills, door frames
    y_frames = 0.212
    frame_pieces = []
    for cx in (-0.95, 0.95):
        frame_pieces.append((rect_poly(cx - 0.022, 0.40, cx + 0.022, 1.17), "washi_plum_dark"))
        frame_pieces.append((rect_poly(cx - 0.19, 0.72, cx + 0.19, 0.765), "washi_plum_dark"))
        frame_pieces.append((rect_poly(cx - 0.25, 0.355, cx + 0.25, 0.41), "washi_gold"))
    frame_pieces += [
        (rect_poly(-0.36, 0.0, -0.30, 0.93), "washi_gold"),
        (rect_poly(0.30, 0.0, 0.36, 0.93), "washi_gold"),
        (rect_poly(-0.02, 0.0, 0.02, 0.88), "washi_plum_dark"),
        (rect_poly(-0.42, 0.90, 0.42, 0.978), "washi_gold"),
        (circle_poly(-0.11, 0.46, 0.028, 10), "washi_gold"),
        (circle_poly(0.11, 0.46, 0.028, 10), "washi_gold"),
    ]
    b.add_group(frame_pieces, (0, -2.55), 180, thickness=0.028,
                popped_origin=(0, y_frames, 0),
                popped_u=(1, 0, 0), popped_v=(0, 0, 1))

    # Gabled roof over the hall
    eave = Vector((0.0, -0.06, 1.38))
    ridge_y, ridge_z = 0.54, 1.78
    dy, dz = ridge_y - (-0.06), ridge_z - 1.38
    Lr = math.hypot(dy, dz)
    Ur, Vr = Vector((1, 0, 0)), Vector((0, dy / Lr, dz / Lr))
    roof_poly = normalize_poly([
        (-1.80, 0.07), (-1.55, -0.03), (0.0, -0.06), (1.55, -0.03), (1.80, 0.07),
        (1.46, 0.74), (-1.46, 0.74),
    ])
    b.add_group([(roof_poly, "washi_plum")], (0, 1.50), 0, thickness=0.05,
                popped_origin=eave, popped_u=Ur, popped_v=Vr)
    rib_pieces = []
    for i in range(-4, 5):
        u = i * 0.36
        rib_pieces.append((rect_poly(u - 0.045, 0.0, u + 0.045, 0.72), "washi_plum_dark"))
    b.add_group(rib_pieces, (2.15, 1.62), 0, thickness=0.022,
                popped_origin=eave, popped_u=Ur, popped_v=Vr, popped_w_offset=0.055)

    # Clock tower rising from the roof
    y_tower = 0.36
    tower_poly = normalize_poly([
        (-0.46, 0.0), (0.46, 0.0), (0.46, 0.88), (0.58, 0.88),
        (0.0, 1.42), (-0.58, 0.88), (-0.46, 0.88),
    ])
    b.add_group([(tower_poly, "washi_indigo")], (0, 2.34), 0, thickness=0.055,
                popped_origin=(0, y_tower, 1.35),
                popped_u=(1, 0, 0), popped_v=(0, 0, 1))

    # Clock face, hands, finial
    clock_pieces = [
        (circle_poly(0.0, 0.52, 0.27, 28), "washi_ivory"),
    ]
    clock_pieces += ring_pieces(0.0, 0.52, 0.27, 0.325, 28, "washi_gold")
    clock_pieces += tube_pieces((0.0, 0.52), (0.0, 0.70), 0.045, "washi_deep")
    clock_pieces += tube_pieces((0.0, 0.52), (0.15, 0.56), 0.042, "washi_deep")
    clock_pieces.append((circle_poly(0.0, 0.52, 0.045, 12), "washi_gold"))
    for k in range(12):
        ang = 2.0 * math.pi * k / 12
        ux, uy = 0.225 * math.cos(ang), 0.52 + 0.225 * math.sin(ang)
        if k % 3 == 0:
            clock_pieces.append((rect_poly(ux - 0.025, uy - 0.025, ux + 0.025, uy + 0.025), "washi_plum_dark"))
    clock_pieces.append((circle_poly(0.0, 1.45, 0.075, 14), "washi_gold"))

    b.add_group(clock_pieces, (2.40, 0.30), 0, thickness=0.035,
                popped_origin=(0, y_tower - 0.035, 1.35),
                popped_u=(1, 0, 0), popped_v=(0, 0, 1))

    # Platform canopy roof
    canopy_eave = Vector((0.0, -0.90, 1.04))
    cdy, cdz = 0.05 - (-0.90), 1.34 - 1.04
    cL = math.hypot(cdy, cdz)
    Uc, Vc = Vector((1, 0, 0)), Vector((0, cdy / cL, cdz / cL))
    canopy_pieces = [
        (rect_poly(-1.35, 0.06, 1.35, 0.995), "washi_plum"),
        (rect_poly(-1.35, 0.0, 1.35, 0.06), "washi_gold"),
    ]
    b.add_group(canopy_pieces, (-3.40, 1.20), 0, thickness=0.04,
                popped_origin=canopy_eave, popped_u=Uc, popped_v=Vc)

    # Canopy posts (two crossed panels per post for a 3D column)
    for idx, px in enumerate((-1.20, 1.20)):
        b.add_group(
            [(rect_poly(-0.055, 0.0, 0.055, 1.04), "washi_deep")],
            (2.02 + idx * 0.18, -0.05), 180, thickness=0.05,
            popped_origin=(px, -0.86, 0.0),
            popped_u=(1, 0, 0), popped_v=(0, 0, 1),
        )
        b.add_group(
            [(rect_poly(-0.055, 0.0, 0.055, 1.04), "washi_deep")],
            (2.40 + idx * 0.18, -0.05), 180, thickness=0.05,
            popped_origin=(px, -0.86, 0.0),
            popped_u=(0, 1, 0), popped_v=(0, 0, 1),
        )

    # Platform slab
    b.add_group(
        [(rect_poly(-1.42, 0.0, 1.42, 1.10), "washi_stone")],
        (0.0, 0.32), 0,
        popped_origin=(0.0, -0.95, 0.055),
        popped_u=(1, 0, 0), popped_v=(0, 1, 0),
        thickness=0.05,
    )

    # Foreground rails and sleepers
    track_pieces = [
        (rect_poly(-1.72, -0.16, 1.72, -0.115), "washi_deep"),
        (rect_poly(-1.72, 0.115, 1.72, 0.16), "washi_deep"),
    ]
    for i in range(9):
        u0 = -1.62 + i * 0.405
        track_pieces.append((rect_poly(u0, -0.26, u0 + 0.085, 0.26), "washi_plum_dark"))
    b.add_group(track_pieces, (0, -4.0), 0, thickness=0.024,
                popped_origin=(0.0, -1.42, 0.012),
                popped_u=(1, 0, 0), popped_v=(0, 1, 0))
    return b.finalize("memory_props_station")


# ---------------------------------------------------------------------------
# Asset 5 — Origami Paper Boat (player vessel)
# ---------------------------------------------------------------------------

def build_boat(mats):
    b = AssetBuilder(mats, flat_center=(0.0, 0.0), flat_scale=0.62)

    hull_poly = normalize_poly([
        (-0.95, 0.0), (0.95, 0.0), (0.99, 0.48), (0.78, 0.44),
        (0.35, 0.34), (-0.35, 0.34), (-0.78, 0.44), (-0.99, 0.48),
    ])
    tilt = math.radians(48.0)
    sn, cs = math.sin(tilt), math.cos(tilt)

    # Right hull side — hinged along the keel line, leaning outward
    b.add_group(
        [(hull_poly, "washi_ivory")],
        (0.60, 0.0), -90,
        popped_origin=(0.0, 0.0, 0.0),
        popped_u=(0, 1, 0), popped_v=(sn, 0, cs),
        thickness=0.04,
    )
    # Left hull side
    b.add_group(
        [(hull_poly, "washi_ivory")],
        (-0.60, 0.0), 90,
        popped_origin=(0.0, 0.0, 0.0),
        popped_u=(0, 1, 0), popped_v=(-sn, 0, cs),
        thickness=0.04,
    )

    # Gold gunwale trim strips riding on top of each hull edge
    trim_poly = normalize_poly([
        (-1.0, 0.445), (1.0, 0.445), (1.0, 0.50), (-1.0, 0.50),
    ])
    b.add_group(
        [(trim_poly, "washi_gold")],
        (0.30, 0.72), -90,
        popped_origin=(0.0, 0.0, 0.0),
        popped_u=(0, 1, 0), popped_v=(sn, 0, cs),
        thickness=0.025, popped_w_offset=0.045,
    )
    b.add_group(
        [(trim_poly, "washi_gold")],
        (-0.30, 0.72), 90,
        popped_origin=(0.0, 0.0, 0.0),
        popped_u=(0, 1, 0), popped_v=(-sn, 0, cs),
        thickness=0.025, popped_w_offset=0.045,
    )

    # Inner deck floor (paper liner)
    deck_poly = normalize_poly([
        (0.0, -0.72), (0.30, 0.05), (0.0, 0.74), (-0.30, 0.05),
    ])
    b.add_group(
        [(deck_poly, "washi_cream")],
        (0.0, 0.0), 0,
        popped_origin=(0.0, 0.02, 0.265),
        popped_u=(1, 0, 0), popped_v=(0, 1, 0),
        thickness=0.035,
    )

    # Pyramid-fold central sail (four origami triangles meeting at a peak)
    apex = Vector((0.0, 0.0, 1.04))
    F = Vector((0.0, 0.45, 0.27))
    R = Vector((0.25, 0.03, 0.27))
    Bk = Vector((0.0, -0.41, 0.27))
    Lp = Vector((-0.25, 0.03, 0.27))
    sail_specs = [
        ([F, R, apex], (1.62, 0.86), 0, "washi_ivory"),
        ([R, Bk, apex], (1.62, 0.02), 0, "washi_cream"),
        ([Bk, Lp, apex], (-1.62, 0.86), 0, "washi_cream"),
        ([Lp, F, apex], (-1.62, 0.02), 0, "washi_ivory"),
    ]
    for pts3, fo, fr, mat in sail_specs:
        b.add_surface_polygon(pts3, fo, fr, mat, thickness=0.032)

    # A small gold sail crest along the front ridge
    b.add_surface_polygon(
        [Vector((0.0, 0.16, 0.42)), Vector((0.0, 0.07, 0.80)), Vector((0.0, 0.30, 0.50))],
        (0.0, 1.22), 0, "washi_gold", thickness=0.022,
    )
    b.add_surface_polygon(
        [Vector((0.0, -0.16, 0.42)), Vector((0.0, -0.07, 0.80)), Vector((0.0, -0.30, 0.50))],
        (0.0, -1.22), 0, "washi_gold", thickness=0.022,
    )
    return b.finalize("origami_boat")


# ---------------------------------------------------------------------------
# Scene cleanup, export & verification summary
# ---------------------------------------------------------------------------

def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)


def export_glb(obj, filepath):
    filepath = str(filepath)
    win = bpy.context.window_manager.windows[0]
    screen = win.screen
    area = next((a for a in screen.areas if a.type == "VIEW_3D"), screen.areas[0])
    region = next((r for r in area.regions if r.type == "WINDOW"), None)
    override = dict(window=win, screen=screen, area=area, scene=bpy.context.scene)
    if region is not None:
        override["region"] = region
    with bpy.context.temp_override(**override):
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.export_scene.gltf(
            filepath=filepath,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_morph=True,
            export_morph_normal=True,
            export_morph_tangent=False,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_draco_position_quantization=14,
            export_draco_normal_quantization=10,
            export_draco_texcoord_quantization=12,
            export_apply=False,
            export_normals=True,
            export_tangents=False,
            export_materials="EXPORT",
            export_cameras=False,
            export_lights=False,
            export_animations=False,
        )
        bpy.ops.object.select_all(action="DESELECT")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    clear_scene()
    mats = build_washi_materials()

    builders = [
        ("origami_boat.glb", build_boat),
        ("memory_props_bridge.glb", build_bridge),
        ("memory_props_bicycle.glb", build_bicycle),
        ("memory_props_eaves.glb", build_eaves),
        ("memory_props_station.glb", build_station),
    ]

    summary = []
    for filename, fn in builders:
        obj = fn(mats)
        key = obj.data.shape_keys.key_blocks.get("Popped") if obj.data.shape_keys else None
        # Show the folded sculpture in the viewport for inspection
        if key:
            key.value = 1.0
        export_glb(obj, OUT_DIR / filename)
        path = OUT_DIR / filename
        summary.append(
            f"{filename}: verts={len(obj.data.vertices)} faces={len(obj.data.polygons)} "
            f"mats={[m.name for m in obj.data.materials]} bytes={path.stat().st_size} "
            f"shape_keys={[k.name for k in obj.data.shape_keys.key_blocks] if obj.data.shape_keys else []}"
        )
        # Reset the slider to flat basis after exporting (targets are preserved in the GLB)
        if key:
            key.value = 0.0

    # Arrange all five prop sculptures in a showcase row for viewport inspection
    scene = bpy.context.scene
    row = [o for o in scene.collection.objects if o.type == "MESH"]
    order = {"origami_boat": 0, "memory_props_bridge": 1, "memory_props_bicycle": 2,
             "memory_props_eaves": 3, "memory_props_station": 4}
    row.sort(key=lambda o: order.get(o.name, 9))
    spacing = {"origami_boat": 2.6, "memory_props_bridge": 3.6, "memory_props_bicycle": 3.4,
               "memory_props_eaves": 3.4, "memory_props_station": 3.4}
    cursor_x = -6.4
    for o in row:
        o.location.x = cursor_x + spacing.get(o.name, 3.2) * 0.5
        cursor_x += spacing.get(o.name, 3.2)
        sk = o.data.shape_keys.key_blocks.get("Popped") if o.data.shape_keys else None
        if sk:
            sk.value = 1.0

    # Warm 2700K key light for inspection
    light_data = bpy.data.lights.new("PreviewWarmKey", type="POINT")
    light_data.energy = 900.0
    light_data.color = hex_to_linear_rgba("#F5B041")[:3]
    light = bpy.data.objects.new("PreviewWarmKey", light_data)
    light.location = (0.0, -5.0, 6.0)
    scene.collection.objects.link(light)

    cam_data = bpy.data.cameras.new("PreviewCamera")
    cam_data.lens = 40.0
    cam = bpy.data.objects.new("PreviewCamera", cam_data)
    cam.location = (0.0, -15.0, 6.0)
    cam.rotation_euler = (math.radians(72.0), 0.0, 0.0)
    scene.collection.objects.link(cam)
    scene.camera = cam

    print("=== FERRYMAN PHASE 2 ORIGAMI BUILD ===")
    for line in summary:
        print(line)
    print("=== END BUILD ===")


if __name__ == "__main__":
    main()
