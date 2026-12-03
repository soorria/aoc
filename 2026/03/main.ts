import { Effect } from "effect";
import { runDay } from "../harness.ts";

type Point = { x: number; y: number };

function parse(input: string): Point[][] {
  return input
    .split("\n")
    .map((line, y) =>
      line
        .split("")
        .flatMap((c, x) => (c === "#" ? ({ x, y } as Point) : ([] as const))),
    );
}

function* enumerate<T>(iter: Iterable<T>) {
  let i = 0;
  for (const it of iter) {
    yield [it, i++] as const;
  }
}

class PointSet {
  private set: Set<string>;
  constructor(points: Point[]) {
    this.set = new Set(points.map((p) => this.hash(p)));
  }

  public hash(point: Point) {
    return [point.x, point.y].join("--");
  }

  public has(point: Point) {
    return this.set.has(this.hash(point));
  }
}

function otherSquareCorners(a: Point, b: Point): [Point, Point] {
  const xDiff = b.x - a.x;

  return [
    {
      ...a,
      y: a.y + xDiff,
    },
    {
      ...b,
      y: b.y + xDiff,
    },
  ];
}

const part1 = Effect.fn("part1")(function* (input: string) {
  const points = parse(input);
  const set = new PointSet(points.flat());

  let count = 0;
  for (const row of points) {
    for (const [a, i] of enumerate(row)) {
      for (const b of row.slice(i + 1)) {
        const others = otherSquareCorners(a, b);
        if (others.every((point) => set.has(point))) {
          count++;
        }
      }
    }
  }

  return count;
});

function otherRotatedSquareCorners(a: Point, b: Point): [Point, Point] {
  const xDiff = b.x - a.x;
  const yDiff = b.y - a.y;

  return [
    {
      x: a.x - yDiff,
      y: a.y + xDiff,
    },
    {
      x: b.x - yDiff,
      y: b.y + xDiff,
    },
  ];
}

const part2 = Effect.fn("part2")(function* (input: string) {
  const points = parse(input).flat();
  const set = new PointSet(points);

  let count = 0;
  for (const [a, i] of enumerate(points)) {
    for (const b of points.slice(i + 1)) {
      const others = otherRotatedSquareCorners(a, b);
      if (others.every((point) => set.has(point))) {
        count++;
      }
    }
  }

  return count / 2;
});

runDay(import.meta.dir, { part1, part2 });
