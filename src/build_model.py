"""Generate the reusable open-book base as a small, Y-up GLB.

Run with the 3D runtime:
  /usr/local/bin/3dpy src/build_model.py

The web page adds the five papercraft spreads and their interactions. Units are
scene units (1 unit = 10 cm in the intended physical interpretation).
"""
from pathlib import Path
import trimesh
from trimesh.visual.material import PBRMaterial

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "model.glb"

scene = trimesh.Scene()


def material(hex_color: str, roughness: float = 0.86) -> PBRMaterial:
    value = hex_color.lstrip("#")
    rgba = [int(value[i:i + 2], 16) for i in (0, 2, 4)] + [255]
    return PBRMaterial(baseColorFactor=rgba, roughnessFactor=roughness, metallicFactor=0.0)


def box(name, center, size, color):
    mesh = trimesh.creation.box(extents=size)
    mesh.apply_translation(center)
    mesh.visual.material = material(color)
    scene.add_geometry(mesh, node_name=name, geom_name=name)


# Blue cloth cover: two boards and a flexible central hinge.
box("cover_left", (-2.88, 0.00, 0.00), (5.78, 0.16, 7.34), "#60768A")
box("cover_right", (2.88, 0.00, 0.00), (5.78, 0.16, 7.34), "#60768A")
box("cloth_spine", (0.00, 0.015, 0.00), (0.25, 0.19, 7.34), "#4B6175")

# Layered page stock. Fine strata remain visible from the front edge.
page_colors = ["#E9DDBD", "#F3E8C9", "#FAEFD0"]
for side, x in (("left", -2.76), ("right", 2.76)):
    for layer in range(3):
        box(
            f"page_{side}_{layer}",
            (x, 0.105 + layer * 0.055, 0.00),
            (5.43, 0.058, 7.02 - layer * 0.018),
            page_colors[layer],
        )

# A narrow, darker gutter makes the center fold legible at thumbnail size.
box("center_gutter", (0.00, 0.235, 0.00), (0.055, 0.018, 7.00), "#B7A98B")

OUT.parent.mkdir(parents=True, exist_ok=True)
scene.export(OUT)
print(f"saved: {OUT}")
print(f"mesh_count: {len(scene.geometry)}")
print(f"bytes: {OUT.stat().st_size}")
