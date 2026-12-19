import type { CollaborationPresence, SceneBounds } from "./presence";
import {
  fitSceneBoundsToViewport,
  wouldCreateFollowCycle,
} from "./followMode";

const presence = (
  userId: string,
  followingUserId: string | null,
): CollaborationPresence => ({
  connectionId: `connection-${userId}`,
  userId,
  name: userId,
  image: null,
  cursor: null,
  selectedIds: [],
  followingUserId,
  bounds: null,
});

describe("follow mode", () => {
  it("fits the complete scene bounds within a viewport with padding", () => {
    const bounds: SceneBounds = { x1: 0, y1: 0, x2: 1000, y2: 500 };
    const camera = fitSceneBoundsToViewport(bounds, {
      width: 400,
      height: 300,
    });

    expect(camera).toEqual({ x: 500, y: 250, zoom: 0.304 });
    expect((bounds.x2 - bounds.x1) * camera!.zoom).toBeLessThanOrEqual(304);
    expect((bounds.y2 - bounds.y1) * camera!.zoom).toBeLessThanOrEqual(204);
  });

  it("rejects invalid scene bounds and unusably small viewports", () => {
    expect(
      fitSceneBoundsToViewport(
        { x1: 5, y1: 0, x2: 5, y2: 20 },
        { width: 800, height: 600 },
      ),
    ).toBeNull();
    expect(
      fitSceneBoundsToViewport(
        { x1: 0, y1: 0, x2: 100, y2: 100 },
        { width: 80, height: 80 },
      ),
    ).toBeNull();
  });

  it("can fit a wide leader viewport below the usual 10% zoom level", () => {
    const camera = fitSceneBoundsToViewport(
      { x1: 0, y1: 0, x2: 20_000, y2: 10_000 },
      { width: 400, height: 300 },
    );

    expect(camera?.zoom).toBeCloseTo(0.0152);
    expect(20_000 * camera!.zoom).toBeLessThanOrEqual(304);
    expect(10_000 * camera!.zoom).toBeLessThanOrEqual(204);
  });

  it("rejects direct and chained follow cycles", () => {
    expect(wouldCreateFollowCycle("a", "a", [])).toBe(true);
    expect(
      wouldCreateFollowCycle("a", "c", [
        presence("c", "b"),
        presence("b", "a"),
      ]),
    ).toBe(true);
    expect(
      wouldCreateFollowCycle("a", "c", [
        presence("c", "b"),
        presence("b", null),
      ]),
    ).toBe(false);
  });
});
