// Build-time only. The two masks share a fixed dot grid and the original 0.1.2 outline.
type Point = readonly [number, number];
type Cubic = readonly [Point, Point, Point, Point];

function readEdges(path: string) {
  const upper: Cubic[] = [], lower: Cubic[] = [];
  let edge = upper;
  let last: Point = [0, 0], handle: Point = last;
  for (const match of path.matchAll(/([MLCSZ])([^MLCSZ]*)/g)) {
    const values = match[2]!.trim().split(/\s+/).map(Number);
    const point = (i: number): Point => [values[i]!, values[i + 1]!];
    switch (match[1]) {
      case "M":
        last = handle = point(0);
        break;
      case "L":
        edge = lower;
        last = handle = point(0);
        break;
      case "C":
        edge.push([last, point(0), point(2), point(4)]);
        handle = point(2);
        last = point(4);
        break;
      case "S":
        edge.push([last, [2 * last[0] - handle[0], 2 * last[1] - handle[1]], point(0), point(2)]);
        handle = point(0);
        last = point(2);
        break;
    }
  }
  return [upper, lower.reverse().map(([a, b, c, d]): Cubic => [d, c, b, a])] as const;
}

function heightAt(curves: Cubic[], x: number) {
  const curve = curves.find(c => c[3][0] >= x);
  if (!curve) throw new Error("The wave outline does not span its viewBox");
  const [a, b, c, d] = curve;
  function at(t: number, axis: 0 | 1) {
    const u = 1 - t;
    return u ** 3 * a[axis] + 3 * u ** 2 * t * b[axis] + 3 * u * t ** 2 * c[axis] + t ** 3 * d[axis];
  }
  // The original cubic segments are monotone in x. Invert x(t) to recover their height.
  let low = 0, high = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    if (at(mid, 0) < x) low = mid; else high = mid;
  }
  return at((low + high) / 2, 1);
}

export function withWaveMotion(css: string) {
  const source = /--mtp-wave: url\("data:image\/svg\+xml,([^"]+)"\);/.exec(css);
  if (!source) throw new Error("Missing static wave mask");
  const svg = decodeURIComponent(source[1]!);
  const outline = /<path d='([^']+)'\s*\/>/.exec(svg);
  if (!outline) throw new Error("Missing original wave outline");
  const [upper, lower] = readEdges(outline[1]!);
  const columns = Array.from({ length: 41 }, (_, i) => {
    const x = i * 4;
    return { x, top: heightAt(upper, x), bottom: heightAt(lower, x) };
  });
  const frames = Array.from({ length: 13 }, (_, i) => {
    const top: string[] = [], bottom: string[] = [];
    for (const column of columns) {
      const { x } = column;
      const angle = 2 * Math.PI * x / 115;
      const base = Math.sin(angle);
      // Translate both edges equally at each x. Limit the excursion before either edge could clip.
      const room = Math.min(3.5, column.top - .25, 28 - column.bottom - .25);
      const dy = room * (Math.sin(angle - 2 * Math.PI * (i % 12) / 12) - base) / (1 + Math.abs(base));
      top.push(x + " " + (column.top + dy).toFixed(2));
      bottom.push(x + " " + (column.bottom + dy).toFixed(2));
    }
    return "M" + top.join(" ") + "L" + bottom.reverse().join(" ") + "Z";
  });
  const animated = svg.replace(outline[0], `<path d="${frames[0]}"><animate attributeName="d" dur="2.8s" repeatCount="indefinite" values="${frames.join(";")}"/></path>`);
  const edges = columns.map(({top, bottom}) => top.toFixed(2) + " " + bottom.toFixed(2)).join(" ");
  return css + `\n@media (prefers-reduced-motion: no-preference) {\n  .mtp-slider { --mtp-wave: url("data:image/svg+xml,${encodeURIComponent(animated)}"); --mtp-wave-columns: ${edges}; }\n}\n`;
}
