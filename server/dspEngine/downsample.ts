export interface TimeValuePoint {
  t: number;
  v: number;
}

/**
 * Largest-Triangle-Three-Buckets (LTTB) downsampling for preserving visual peaks/troughs
 * while capping point counts for fast charting and bounded Firestore storage.
 */
export function downsampleLTTB<T extends Record<string, number>>(
  data: T[],
  xKey: keyof T,
  yKey: keyof T,
  threshold: number
): T[] {
  const n = data.length;
  if (threshold >= n || threshold <= 2) {
    return data.slice();
  }

  const sampled: T[] = [];
  const every = (n - 2) / (threshold - 2);
  let a = 0;
  sampled.push(data[a]);

  for (let i = 0; i < threshold - 2; i++) {
    const avgRangeStart = Math.floor((i + 1) * every) + 1;
    let avgRangeEnd = Math.floor((i + 2) * every) + 1;
    avgRangeEnd = avgRangeEnd < n ? avgRangeEnd : n;

    const avgRangeLength = avgRangeEnd - avgRangeStart;
    let avgX = 0;
    let avgY = 0;
    for (let j = avgRangeStart; j < avgRangeEnd; j++) {
      avgX += data[j][xKey];
      avgY += data[j][yKey];
    }
    avgX /= avgRangeLength || 1;
    avgY /= avgRangeLength || 1;

    const rangeOffs = Math.floor(i * every) + 1;
    const rangeTo = Math.floor((i + 1) * every) + 1;

    const pointAX = data[a][xKey];
    const pointAY = data[a][yKey];

    let maxArea = -1;
    let nextA = rangeOffs;

    for (let j = rangeOffs; j < rangeTo && j < n; j++) {
      const area =
        Math.abs(
          (pointAX - avgX) * (data[j][yKey] - pointAY) -
            (pointAX - data[j][xKey]) * (avgY - pointAY)
        ) * 0.5;
      if (area > maxArea) {
        maxArea = area;
        nextA = j;
      }
    }

    sampled.push(data[nextA]);
    a = nextA;
  }

  sampled.push(data[n - 1]);
  return sampled;
}
