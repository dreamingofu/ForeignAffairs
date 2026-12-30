/** Largest round number of kilometres that fits in maxPixels. */
export function niceScale(metresPerPixel, maxPixels) {
  const km = (metresPerPixel * maxPixels) / 1000;
  const power = 10 ** Math.floor(Math.log10(km));
  return [5, 2, 1].map((n) => n * power).find((n) => n <= km);
}

/** Point at fraction t (0..1) of a polyline's length. */
export function pointAlong(line, t) {
  const lengths = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  let left = lengths.reduce((a, b) => a + b, 0) * t;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const f = lengths[i] ? left / lengths[i] : 0;
      return [0, 1].map((k) => line[i][k] + (line[i + 1][k] - line[i][k]) * f);
    }
    left -= lengths[i];
  }
  return line.at(-1);
}

/** Shifts a polyline sideways by distance, using the average direction at each point. */
export function offsetPath(line, distance) {
  return line.map(([x, y], i) => {
    const a = line[Math.max(i - 1, 0)];
    const b = line[Math.min(i + 1, line.length - 1)];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / length) * distance + 0, y + ((b[0] - a[0]) / length) * distance];
  });
}

/** Catmull-Rom smoothing through every given point. */
export function smooth(points, steps = 12) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
        + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
        + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3)));
    }
  }
  return [...out, points.at(-1)];
}
