import { Array, Effect, HashMap, Iterable, Number, pipe, Record } from "effect";
import { runDay } from "../harness.ts";
import { countBy } from "effect/Iterable";

const positions = "roygbv";
const charToPosition = pipe(
  positions,
  Iterable.map((c, i) => [c, i] as const),
  Record.fromEntries,
);

const part1 = Effect.fn("part1")(function* (input: string) {
  return pipe(
    input,
    Iterable.reduce(0, (distance, c) => {
      do {
        distance += 1;
      } while (positions[distance % positions.length] !== c);

      return distance;
    }),
  );
});

function transitionDistance(nextChar: string, currDistance: number) {
  const cPos = charToPosition[nextChar];
  const pPos = charToPosition[positions[currDistance % positions.length]];

  const diff = cPos - pPos;

  if (diff > 0) {
    return diff;
  }

  return diff + positions.length;
}

const part2 = Effect.fn("part2")(function* (input: string) {
  const availableInstructions = pipe(
    Object.groupBy(input, (c) => c),
    Record.map((a) => a?.length ?? 0),
  );

  const order = [positions[0], ...positions.slice(1).split("").reverse()];

  return pipe(
    order,
    Array.reduce(0, (distance, c) => {
      const available = availableInstructions[c];

      if (!available) {
        return distance;
      }

      const newDistance = transitionDistance(c, distance) + (available - 1) * 6;

      return distance + newDistance;
    }),
  );
});

runDay(
  import.meta.dir,
  {
    part1,
    part2,
  },
  {
    samples: {
      1: "rybryb",
    },
  },
);
