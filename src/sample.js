// A made-up college to try the planner on: four departments, three years, some repeat exams.

import { random } from "./solver.js";

const DEPARTMENTS = { CS: "Computing", MA: "Mathematics", CO: "Commerce", PH: "Physics" };

export function sampleEntries(seed = 7) {
  const rand = random(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const codes = Object.keys(DEPARTMENTS);
  const pairs = [];
  let roll = 1;
  for (const dept of codes) {
    for (const year of [1, 2, 3]) {
      const strength = 45 + Math.floor(rand() * 60);
      for (let i = 0; i < strength; i++) {
        const name = `S${String(roll++).padStart(4, "0")}`;
        for (let k = 1; k <= 3; k++) pairs.push([name, `${dept}${year}0${k}`]); // everyone in the class
        pairs.push([name, `${dept}${year}1${1 + Math.floor(rand() * 2)}`]); // one of two options
        const other = pick(codes.filter((c) => c !== dept));
        pairs.push([name, `${other}${year}50`]); // one open to other departments
        if (year > 1 && rand() < 0.12) pairs.push([name, `${dept}${year - 1}0${1 + Math.floor(rand() * 3)}`]); // a repeat
      }
    }
  }
  return pairs;
}
