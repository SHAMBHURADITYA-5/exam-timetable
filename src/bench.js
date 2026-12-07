// Run the solver on the Toronto benchmark and compare it with the best published results.
//   node src/bench.js path/to/Toronto [seconds] [names...]

import { readFileSync } from "node:fs";
import { buildProblem, solve } from "./solver.js";

// name: [slots, best published cost per student], from table 1 of
// https://doi.org/10.1007/s10951-024-00805-0
const SETS = {
  "car-f-92": [32, 3.6421],
  "car-s-91": [35, 4.2379],
  "ear-f-83": [24, 32.4204],
  "hec-s-92": [18, 10.0337],
  "kfu-s-93": [20, 12.799],
  "lse-f-91": [18, 9.7737],
  "rye-s-93": [23, 7.8376],
  "sta-f-83": [13, 157.0327],
  "tre-s-92": [23, 7.5904],
  "uta-s-92": [35, 2.9472],
  "ute-s-92": [10, 24.769],
  "yor-f-83": [21, 34.4049],
};

const [folder, secondsText, ...only] = process.argv.slice(2);
const seconds = Number(secondsText ?? 60);
for (const [name, [slots, published]] of Object.entries(SETS)) {
  if (only.length && !only.includes(name)) continue;
  const pairs = readFileSync(`${folder}/${name}.stu`, "latin1")
    .split("\n")
    .flatMap((line, i) => line.trim().split(/\s+/).filter(Boolean).map((exam) => [i, exam]));
  const problem = buildProblem(pairs);
  const r = solve(problem, { slots, seconds, seed: 1 });
  console.log(
    JSON.stringify({
      name, exams: problem.exams.length, students: problem.students.length, slots,
      clashes: r.clashes, first: +r.first.perStudent.toFixed(2), cost: +r.perStudent.toFixed(2), published,
      behind: +((r.perStudent / published - 1) * 100).toFixed(1),
    }),
  );
}
