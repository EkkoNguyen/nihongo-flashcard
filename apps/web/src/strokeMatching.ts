export type StrokePoint = { x: number; y: number };

const distance = (a: StrokePoint, b: StrokePoint) =>
  Math.hypot(a.x - b.x, a.y - b.y);

function resample(points: StrokePoint[], count: number) {
  const distances = [0];
  for (let i = 1; i < points.length; i++)
    distances.push(distances[i - 1] + distance(points[i - 1], points[i]));
  const total = distances.at(-1) ?? 0;
  if (!total)
    return {
      length: 0,
      points: Array.from({ length: count }, () => points[0]),
    };
  let segment = 1;
  const samples = Array.from({ length: count }, (_, index) => {
    const target = (total * index) / (count - 1);
    while (segment < distances.length - 1 && distances[segment] < target)
      segment++;
    const start = points[segment - 1];
    const end = points[segment];
    const delta = distances[segment] - distances[segment - 1];
    const fraction = delta ? (target - distances[segment - 1]) / delta : 0;
    return {
      x: start.x + (end.x - start.x) * fraction,
      y: start.y + (end.y - start.y) * fraction,
    };
  });
  return { length: total, points: samples };
}

// Points share a 300×300 canvas. Requiring matching endpoints preserves direction
// and evaluating only the next reference stroke enforces order.
export function strokeMatches(
  drawn: StrokePoint[],
  reference: StrokePoint[],
): boolean {
  if (!drawn.length || reference.length < 2) return false;
  const actual = resample(drawn, 24);
  const expected = resample(reference, 24);
  const tolerance = Math.max(20, Math.min(38, expected.length * 0.45));
  if (
    distance(actual.points[0], expected.points[0]) > tolerance ||
    distance(actual.points.at(-1)!, expected.points.at(-1)!) > tolerance
  )
    return false;
  if (
    expected.length > 15 &&
    (actual.length < expected.length * 0.4 ||
      actual.length > expected.length * 2.25)
  )
    return false;
  const average =
    actual.points.reduce(
      (sum, point, index) => sum + distance(point, expected.points[index]),
      0,
    ) / actual.points.length;
  return average <= tolerance * 0.8;
}
