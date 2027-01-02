import { penOutline, sampleSmoothPolyline, withPressures } from "./penStroke";

const points = [
  { x: 0, y: 0 },
  { x: 40, y: 10 },
  { x: 80, y: 0 },
  { x: 120, y: 20 },
];

describe("pen pressure", () => {
  it("attaches pressures only when they match the points", () => {
    expect(withPressures(points, [0.1, 0.5, 0.9, 0.4])[2]).toEqual({
      x: 80,
      y: 0,
      pressure: 0.9,
    });
    expect(withPressures(points, [0.1, 0.5])).toBe(points);
    expect(withPressures(points, undefined)).toBe(points);
  });

  it("keeps pressure through smoothing", () => {
    const sampled = sampleSmoothPolyline(withPressures(points, [0.1, 0.5, 0.9, 0.4]));
    expect(sampled.length).toBeGreaterThan(points.length);
    for (const point of sampled) {
      expect(point.pressure).toBeGreaterThanOrEqual(0.1);
      expect(point.pressure).toBeLessThanOrEqual(0.9);
    }
  });

  it("draws real pressure differently from simulated pressure", () => {
    const simulated = penOutline(sampleSmoothPolyline(points), 4, "stroke");
    const light = penOutline(
      sampleSmoothPolyline(withPressures(points, [0.1, 0.1, 0.1, 0.1])),
      4,
      "stroke",
    );
    const heavy = penOutline(
      sampleSmoothPolyline(withPressures(points, [1, 1, 1, 1])),
      4,
      "stroke",
    );
    expect(light).not.toEqual(simulated);
    const height = (outline: Array<[number, number]>) =>
      Math.max(...outline.map(([, y]) => y)) - Math.min(...outline.map(([, y]) => y));
    expect(height(heavy)).toBeGreaterThan(height(light));
  });
});
