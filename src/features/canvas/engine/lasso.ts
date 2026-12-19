import type { Point, SketchElement } from "../../../types/element";
import { elementCenter } from "../geometry/bounds";
import { pointInPolygon } from "../geometry/hitTest";

export function idsInsideLasso(
  polygon: Point[],
  elements: Iterable<SketchElement>,
): string[] {
  if (polygon.length < 3) return [];
  const ids: string[] = [];
  for (const el of elements) {
    if (pointInPolygon(elementCenter(el), polygon)) ids.push(el.id);
  }
  return ids;
}
