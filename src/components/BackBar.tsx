/** The shelves behind the molecule on the first screen: bottles and glasses in flat colour, the same on every visit. */
import { useMemo } from "react";
import { mulberry, shelf, silhouette } from "../lib/backdrop";

const WIDTH = 640;
const HEIGHT = 520;
/** where the boards stand, px from the top, and how tall a usual bottle on them is */
const BOARDS = [
  { y: 262, unit: 118 },
  { y: 420, unit: 118 },
];

export function BackBar() {
  const shelves = useMemo(() => {
    const random = mulberry(11);
    return BOARDS.map((board) => ({ ...board, vessels: shelf(random, WIDTH, board.unit) }));
  }, []);
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 size-full">
      {shelves.map(({ y, vessels }) => (
        <g key={y}>
          {vessels.map((vessel, i) => (
            <polygon
              key={i}
              points={silhouette(vessel).map(([dx, dy]) => `${(vessel.x + dx).toFixed(1)},${(y - dy).toFixed(1)}`).join(" ")}
              className={i % 3 === 1 ? "fill-raised" : "fill-side"}
            />
          ))}
          <rect x={0} y={y} width={WIDTH} height={3} className="fill-line" />
        </g>
      ))}
    </svg>
  );
}
