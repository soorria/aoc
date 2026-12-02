import { BunServices } from "@effect/platform-bun";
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
  Runtime,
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

  return { path: filePath, text: text.trimEnd() };
});

type NamedInput = { readonly label: string; readonly text: string };

/** Reads a required input file, warning if it's empty. */
const loadFile = Effect.fn("loadFile")(function* (
  dir: string,
  which: "sample" | "input",
) {
  const file = yield* readInput(dir, which);
  if (file.text.trim() === "") {
    yield* Console.warn(`warning: ${file.path} is empty`);
  }
  return { label: which, text: file.text };
});

/**
 * Loads the inputs the command line selected, in this order: the `sample`
 * file, named samples, then `input`.
 *
 * - `sample` selects the `sample` file and every named sample. With named
 *   samples, a missing or empty `sample` file is skipped instead of failing.
 * - `sample:<name>` selects just that named sample.
 * - `input` selects the input file, which is also the default when no input
 *   is selected.
 */
const loadInputs = Effect.fn("loadInputs")(function* (
  dir: string,
  selection: ReadonlyArray<string>,
  samples: Readonly<Record<string, string>>,
) {
  const named = Object.entries(samples);
  const allSamples = selection.includes("sample");
  const pickedNamed = named.filter(
    ([name]) => allSamples || selection.includes(`sample:${name}`),
  );
  const wantInput =
    selection.includes("input") || (!allSamples && pickedNamed.length === 0);

  const inputs: Array<NamedInput> = [];

  if (allSamples && named.length === 0) {
    inputs.push(yield* loadFile(dir, "sample"));
  } else if (allSamples) {
    const file = yield* readInput(dir, "sample").pipe(
      Effect.catchTag("InputNotFound", () => Effect.succeed({ text: "" })),
    );
    if (file.text.trim() !== "") {
      inputs.push({ label: "sample", text: file.text });
    }
  }

  for (const [name, text] of pickedNamed) {
    // Drop the newline straight after an opening backtick: `\n1\n2\n` -> "1\n2"
    inputs.push({
      label: `sample:${name}`,
      text: text.replace(/^\n/, "").trimEnd(),
    });
  }

  if (wantInput) inputs.push(yield* loadFile(dir, "input"));
  return inputs;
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
 * BunRuntime.runMain without its SIGINT/SIGTERM listeners.
 *
 * runMain catches Ctrl+C to interrupt the program gracefully, but a listener
 * only runs when the event loop gets a turn, so Ctrl+C was ignored while a
 * part was in a busy loop, which is most slow AoC solutions. With no listener,
 * Ctrl+C kills the process straight away, at the cost of skipping finalizers
 * (Effect.ensuring, scoped resources), which these scripts don't rely on.
 */
const runMain = Runtime.makeRunMain(({ fiber, teardown }) => {
  fiber.addObserver((exit) => {
    teardown(exit, (code) => {
      if (code !== 0) process.exit(code);
    });
  });
});

/**
 * Runs a day's solutions from the command line.
 *
 * Usage: bun main.ts [1] [2] [sample] [input], in any order
 *
 * Each part runs even if the other fails, and the process exits non-zero if
 * anything failed.
 *
 * Pass `samples` to run more examples in sample mode, alongside the `sample`
 * file:
 *
 *   runDay(import.meta.dir, { part1, part2 }, {
 *     samples: { "part 2 example": `
 *   1
 *   2
 *   ` },
 *   });
 */
export const runDay = (
  dir: string,
  parts: { part1: Part; part2: Part },
  options: { samples?: Readonly<Record<string, string>> } = {},
) => {
  const samples = options.samples ?? {};
  const choices = [
    "1",
    "2",
    "sample",
    "input",
    ...Object.keys(samples).map((name) => `sample:${name}`),
  ];

  const command = Command.make(
    "aoc",
    {
      selection: Argument.Literals("1|2|sample|input", choices).pipe(
        Argument.withDescription(
          "Parts and inputs to run, in any order (default: both parts on input). sample runs every sample; sample:<name> runs one named sample",
        ),
        Argument.variadic(),
      ),
    },
    Effect.fn("runDay")(function* ({ selection }) {
      const chosenParts = (["1", "2"] as const).filter((n) =>
        selection.includes(n),
      );
      const selectedParts =
        chosenParts.length > 0 ? chosenParts : (["1", "2"] as const);

      const inputs = yield* loadInputs(dir, selection, samples);

      const failed: Array<string> = [];
      for (const { label: input, text } of inputs) {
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
    runMain({ disableErrorReporting: true }),
  );
};
