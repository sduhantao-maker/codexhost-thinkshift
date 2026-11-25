"""Rebuild the extension icon with Python and Pillow: python3 scripts/draw-icon.py."""
from pathlib import Path

from PIL import Image, ImageDraw

size, scale = 256, 4
icon = Image.new("RGBA", (size * scale, size * scale))
draw = ImageDraw.Draw(icon)


def rect(bounds, radius, color):
    draw.rounded_rectangle(tuple(x * scale for x in bounds), radius * scale, fill=color)


rect((3, 3, 253, 253), 55, "#45414d")
rect((5, 5, 251, 251), 53, "#29262f")

# A rising four-bar signal, above the picker's track.
for x, height, color in [
    (56, 31, "#c7a8ba"), (95, 52, "#dba3b7"),
    (134, 73, "#ed99ac"), (173, 94, "#ff849c"),
]:
    rect((x, 145 - height, x + 26, 145), 8, color)

rect((36, 165, 220, 205), 20, "#16141a")
rect((44, 180, 167, 190), 5, "#b87993")
rect((151, 168, 188, 202), 10, "#ffdae2")
rect((163, 179, 176, 192), 4, "#a7647d")

out = Path(__file__).resolve().parents[1] / "assets" / "icon.png"
out.parent.mkdir(exist_ok=True)
icon.resize((size, size), Image.Resampling.LANCZOS).save(out, optimize=True)
