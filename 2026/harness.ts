import { BunRuntime, BunServices } from "@effect/platform-bun";
import {
  Cause,
  Console,
  Data,
  Duration,
  Effect,
  Exit,
  FileSystem,
  Predicate,
  Path,
} from "effect";
import { Argument, CliError, Command } from "effect/cli";

/**
 * A solution for one part: takes the puzzle text and returns an Effect of the
 * answer. It may fail with any error and use any of the Bun platform services
 * (FileSystem, Path, Terminal, ...).
 */
export type Part = (
  input: string,
) => Effect.Effect<unknown, unknown, BunServices.BunServices>;

/** The day's `input` or `sample` file doesn't exist. */
class InputNotFound extends Data.TaggedError("InputNotFound")<{
  readonly path: string;
}> {}

/** One or more parts failed; each failure has already been printed. */
class PartsFailed extends Data.TaggedError("PartsFailed")<{
  readonly parts: ReadonlyArray<string>;
}> {}

const readInput = Effect.fn("readInput")(function* (dir: string, file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const filePath = path.join(dir, file);

  const text = yield* fs
    .readFileString(filePath)
    .pipe(
      Effect.catchReason("PlatformError", "NotFound", () =>
        Effect.fail(new InputNotFound({ path: filePath })),
      ),
    );

  if (text.trim() === "") {
    yield* Console.warn(`warning: ${filePath} is empty`);
  }
  return text.trimEnd();
});

/**
 * Formats an expected error: `NoAnswer { row: 3 }` for a tagged error.
 *
 * Bun makes `line`, `column`, `sourceURL`, `originalLine` and `originalColumn`
 * hidden properties on every Error, so tagged error fields with those names
 * work in code but don't show here. Name them something else, like `row`.
 */
const formatError = (error: unknown): string => {
  if (Predicate.hasProperty(error, "_tag") && typeof error._tag === "string") {
    const { _tag, ...fields } = { ...error } as Record<string, unknown>;
    return Object.keys(fields).length === 0
      ? error._tag
      : `${error._tag} ${Bun.inspect(fields, { compact: true })}`;
  }
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return Bun.inspect(error, { compact: true });
};

/**
 * Describes why a part didn't finish. A cause holds one or more reasons:
 * - Fail: an expected error, from `Effect.fail` or `yield* new MyError()`.
 * - Die: a defect (a panic): a thrown exception or `Effect.die`.
 * - Interrupt: the fiber was cancelled, such as by Ctrl+C.
 */
const describeCause = (cause: Cause.Cause<unknown>): string =>
  cause.reasons
    .map((reason) => {
      if (Cause.isFailReason(reason)) {
        return `failed with ${formatError(reason.error)}`;
      }
      if (Cause.isDieReason(reason)) {
        return `panicked (defect):\n${Cause.pretty(Cause.die(reason.defect))}`;
      }
      return "was interrupted";
    })
    .join("\n");

/** Prints errors the harness hasn't already reported. */
const reportFailure = (cause: Cause.Cause<unknown>) => {
  if (Cause.hasInterruptsOnly(cause)) return Effect.void;

  const error = Cause.squash(cause);
  if (error instanceof InputNotFound) {
    return Console.error(
      `error: no input file at ${error.path}\nPaste your puzzle input there and run again.`,
    );
  }
  // Command.run prints argument errors itself, and runDay prints part failures.
  if (error instanceof PartsFailed || CliError.isCliError(error)) {
    return Effect.void;
  }
  return Console.error(Cause.pretty(cause));
};

/**
 * Runs a day's solutions from the command line.
 *
 * Usage: bun main.ts [1] [2] [sample] [input], in any order
 *
 * Each part runs even if the other fails, and the process exits non-zero if
 * anything failed.
 */
export const runDay = (
  dir: string,
  parts: { part1: Part; part2: Part },
) => {
  const command = Command.make(
    "aoc",
    {
      selection: Argument.Literals("1|2|sample|input", [
        "1",
        "2",
        "sample",
        "input",
      ]).pipe(
        Argument.withDescription(
          "Parts and input files to run, in any order (default: both parts on input)",
        ),
        Argument.variadic(),
      ),
    },
    Effect.fn("runDay")(function* ({ selection }) {
      const pick = <const T extends (typeof selection)[number]>(
        all: ReadonlyArray<T>,
        fallback: ReadonlyArray<T>,
      ) => {
        const chosen = all.filter((x) => selection.includes(x));
        return chosen.length > 0 ? chosen : fallback;
      };
      const selectedParts = pick(["1", "2"], ["1", "2"]);
      const selectedInputs = pick(["sample", "input"], ["input"]);

      const failed: Array<string> = [];
      for (const input of selectedInputs) {
        const text = yield* readInput(dir, input);

        for (const n of selectedParts) {
          const solve = n === "1" ? parts.part1(text) : parts.part2(text);
          // Effect.exit turns errors and defects into a value, so one broken
          // part doesn't stop the others from running.
          const exit = yield* Effect.exit(Effect.timed(solve));

          if (Exit.isSuccess(exit)) {
            const [duration, result] = exit.value;
            const ms = Duration.toMillis(duration).toFixed(2);
            yield* Console.log(`part ${n} (${input}, ${ms}ms):`, result);
          } else {
            failed.push(`part ${n} (${input})`);
            yield* Console.error(
              `part ${n} (${input}) ${describeCause(exit.cause)}`,
            );
          }
        }
      }

      if (failed.length > 0) {
        return yield* new PartsFailed({ parts: failed });
      }
    }),
  );

  Command.run(command, { version: "2026" }).pipe(
    Effect.tapCause(reportFailure),
    Effect.provide(BunServices.layer),
    // reportFailure has already printed anything worth printing.
    BunRuntime.runMain({ disableErrorReporting: true }),
  );
};
