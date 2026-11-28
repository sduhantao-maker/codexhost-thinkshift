"""Rebuild the extension icon: python3 scripts/draw-icon.py [path-to-chrome].

Writes the editable source assets/icon.svg, renders it with headless Chrome at 512 px and
stores a 256 px assets/icon.png. The motif is the picker itself: the rainbow dot wave that
widens toward the thumb, on a violet tile.
"""
import math
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CHROME = sys.argv[1] if len(sys.argv) > 1 else "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
S = 512
X0, X1, CY, TRACK = 40, 472, 256, 168
THUMB, THUMB_X = 116, 334
WAVE_START, WAVE_END = X0 + 40, THUMB_X + 34
STEP, DOT_R = 9.6, 2.9


def envelope(t: float) -> float:
    """Half-height of the dot band: thin on the left, undulating, full near the thumb."""
    s = t * t * (3 - 2 * t)
    return 3 + 64 * s * (0.72 + 0.28 * math.sin(2 * math.pi * 1.5 * t - 0.4))


def dots() -> str:
    out, col, x = [], 0, WAVE_START
    while x <= WAVE_END:
        t = (x - WAVE_START) / (WAVE_END - WAVE_START)
        h = envelope(t)
        offset = STEP / 2 if col % 2 else 0
        y = -math.floor((h + offset) / STEP) * STEP + offset
        while y <= h + 0.01:
            if abs(y) <= h:
                fade = 1 - 0.6 * (abs(y) / max(h, 1)) ** 2
                r = DOT_R * (0.7 + 0.3 * fade) * (0.8 + 0.2 * t)
                a = 0.3 + 0.7 * fade * (0.5 + 0.5 * t)
                out.append(f'<circle cx="{x:.1f}" cy="{CY + y:.1f}" r="{r:.2f}" fill-opacity="{a:.2f}"/>')
            y += STEP
        x += STEP * 0.88
        col += 1
    return "".join(out)


def svg() -> str:
    band = dots()
    top, tx, ty = CY - TRACK / 2, THUMB_X, CY - THUMB / 2
    mid = tx + THUMB / 2
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{S}" height="{S}" viewBox="0 0 {S} {S}">
  <defs>
    <linearGradient id="bg" x1="0.1" y1="0" x2="0.45" y2="1">
      <stop offset="0" stop-color="#4A33B0"/><stop offset="0.5" stop-color="#2A1C66"/><stop offset="1" stop-color="#120C2C"/>
    </linearGradient>
    <radialGradient id="halo" cx="0.3" cy="0.12" r="0.8">
      <stop offset="0" stop-color="#B3A4FF" stop-opacity="0.45"/><stop offset="1" stop-color="#B3A4FF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow" cx="{mid / S:.3f}" cy="{CY / S:.3f}" r="0.42">
      <stop offset="0" stop-color="#FF7AC6" stop-opacity="0.34"/><stop offset="1" stop-color="#FF7AC6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rainbow" gradientUnits="userSpaceOnUse" x1="{WAVE_START}" y1="0" x2="{WAVE_END}" y2="0">
      <stop offset="0" stop-color="#7FA6FF"/><stop offset="0.24" stop-color="#AE8CFF"/><stop offset="0.46" stop-color="#FF6FB8"/>
      <stop offset="0.66" stop-color="#FF9B4F"/><stop offset="0.83" stop-color="#FFDA4D"/><stop offset="1" stop-color="#5DE6A6"/>
    </linearGradient>
    <linearGradient id="track" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#08061A" stop-opacity="0.82"/><stop offset="1" stop-color="#1B1344" stop-opacity="0.66"/>
    </linearGradient>
    <linearGradient id="thumb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EAE5FF"/>
    </linearGradient>
    <filter id="blur" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="8"/></filter>
    <filter id="shadow" x="-40%" y="-40%" width="180%" height="190%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#05030F" flood-opacity="0.6"/>
    </filter>
    <clipPath id="trackClip"><rect x="{X0}" y="{top}" width="{X1 - X0}" height="{TRACK}" rx="{TRACK / 2}"/></clipPath>
  </defs>
  <rect x="8" y="8" width="496" height="496" rx="116" fill="url(#bg)"/>
  <rect x="8" y="8" width="496" height="496" rx="116" fill="url(#halo)"/>
  <rect x="8" y="8" width="496" height="496" rx="116" fill="url(#glow)"/>
  <rect x="9" y="9" width="494" height="494" rx="115" fill="none" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="2"/>
  <rect x="{X0}" y="{top}" width="{X1 - X0}" height="{TRACK}" rx="{TRACK / 2}" fill="url(#track)"/>
  <rect x="{X0 + 1}" y="{top + 1}" width="{X1 - X0 - 2}" height="{TRACK - 2}" rx="{TRACK / 2 - 1}" fill="none" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="2"/>
  <g clip-path="url(#trackClip)">
    <g fill="url(#rainbow)" filter="url(#blur)" opacity="0.6">{band}</g>
    <g fill="url(#rainbow)">{band}</g>
  </g>
  <circle cx="{X1 - 34}" cy="{CY}" r="4.5" fill="#FFFFFF" fill-opacity="0.32"/>
  <g filter="url(#shadow)"><rect x="{tx}" y="{ty}" width="{THUMB}" height="{THUMB}" rx="34" fill="url(#thumb)"/></g>
  <g fill="#6B6690">
    <circle cx="{mid - 20}" cy="{CY}" r="6.6"/><circle cx="{mid}" cy="{CY}" r="6.6"/><circle cx="{mid + 20}" cy="{CY}" r="6.6"/>
  </g>
</svg>
'''


def main() -> None:
    source = ROOT / "assets" / "icon.svg"
    source.write_text(svg(), encoding="utf-8")
    with tempfile.TemporaryDirectory() as tmp:
        large = Path(tmp) / "icon-512.png"
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                        "--default-background-color=00000000", f"--window-size={S},{S}",
                        f"--screenshot={large}", source.as_uri()], check=True, capture_output=True)
        image = Image.open(large).convert("RGBA").resize((256, 256), Image.LANCZOS)
    out = ROOT / "assets" / "icon.png"
    image.save(out, optimize=True)
    print(out.relative_to(ROOT), out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
