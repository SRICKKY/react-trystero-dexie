import { useMemo } from "react";
import { encode } from "uqr";

/** A QR code drawn as SVG cells, with the usual blank margin around it. */
export function QrCode({
  value,
  size = 168,
  label,
}: {
  value: string;
  size?: number;
  label: string;
}) {
  const { cells, count } = useMemo(() => {
    const { data } = encode(value, { border: 2 });
    const filled: Array<[number, number]> = [];
    data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) filled.push([x, y]);
      }),
    );
    return { cells: filled, count: data.length };
  }, [value]);
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${count} ${count}`}
      shapeRendering="crispEdges"
    >
      <rect width={count} height={count} fill="#ffffff" />
      {cells.map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width={1}
          height={1}
          fill="#0f172a"
        />
      ))}
    </svg>
  );
}
