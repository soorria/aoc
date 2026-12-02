import { Effect } from "effect";
import { runDay } from "../harness.ts";

const part1 = Effect.fn("part1")(function* (input: string) {
  return input;
});

const part2 = Effect.fn("part2")(function* (input: string) {
  return input;
});

runDay(import.meta.dir, { part1, part2 });
