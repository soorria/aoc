function part1(input: string) {
  return Object.entries(
    input
      .split("\n")
      .map((line) => line.trim())
      .reduce(
        (acc, id) => {
          acc[id] ||= 0;
          acc[id] += 1;
          return acc;
        },
        {} as Record<string, number>,
      ),
  )
    .sort(([_, a], [__, b]) => b - a)
    .slice(0, 3)
    .map(([id]) => parseInt(id))
    .reduce((a, b) => a * b, 1);
}

function part2(input: string) {
  return Object.entries(
    input
      .split("\n")
      .map((line) => line.trim())
      .reduce(
        (acc, id) => {
          acc[id] ||= 0;
          acc[id] += 1;
          return acc;
        },
        {} as Record<string, number>,
      ),
  )
    .sort(([_, a], [__, b]) => a - b)
    .slice(0, 3)
    .map(([id]) => parseInt(id))
    .reduce((a, b) => a * b, 1);
}

// Usage: bun main.ts [part] [sample|input]
const [partArg, inputType = "input"] = Bun.argv.slice(2);
const input = (
  await Bun.file(`${import.meta.dir}/${inputType}`).text()
).trimEnd();

const parts = { 1: part1, 2: part2 };
const selected = partArg ? [Number(partArg) as 1 | 2] : ([1, 2] as const);

for (const part of selected) {
  const start = performance.now();
  const result = parts[part](input);
  const ms = (performance.now() - start).toFixed(2);
  console.log(`part ${part} (${inputType}, ${ms}ms):`, result);
}
