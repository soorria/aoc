import {
  Effect,
  String,
  Record,
  Array,
  pipe,
  Order,
  Number,
  Option,
  identity,
} from "effect";
import { runDay } from "../harness.ts";

const doWork = Effect.fn("doWork")(function* (input: string, asc: boolean) {
  const counts = pipe(
    input,
    String.split("\n"),
    Array.map((line) => line.trim()),
    Array.reduce({} as Record<string, number>, (acc, id) => {
      acc[id] = (acc[id] ?? 0) + 1;
      return acc;
    }),
  );

  return pipe(
    counts,
    Record.toEntries,
    Array.sortBy(
      pipe(
        Order.mapInput(Order.Number, ([_, count]) => count),
        asc ? Order.flip : identity,
      ),
    ),
    Array.take(3),
    Array.map(([id]) => Number.parse(id)),
    Option.all,
    Option.map(Array.reduce(1, (a, b) => a * b)),
  ).valueOrUndefined;
});

const part1 = Effect.fn("part1")(function* (input: string) {
  return yield* doWork(input, false);
});

const part2 = Effect.fn("part2")(function* (input: string) {
  return yield* doWork(input, true);
});

runDay(import.meta.dir, { part1, part2 });
