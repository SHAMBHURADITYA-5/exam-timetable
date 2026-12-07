import assert from "node:assert/strict";
import test from "node:test";
import { readDates, sessions } from "../src/calendar.js";
import { readEntries, rows, toCsv } from "../src/files.js";
import { sampleEntries } from "../src/sample.js";
import { buildProblem, moveCheck, random, report, score, slotsNeeded, solve } from "../src/solver.js";

const pairs = (text) => text.trim().split("\n").flatMap((line) => {
  const [student, ...exams] = line.trim().split(" ");
  return exams.map((e) => [student, e]);
});

test("the cost of a small timetable matches one worked out by hand", () => {
  const p = buildProblem(pairs("ann A B\nbob A B C"));
  // A-B shared by 2 students and one slot apart: 2 x 16. A-C two apart: 8. B-C one apart: 16.
  assert.deepEqual(score(p, [0, 1, 2]), { spread: 56, clashes: 0, perStudent: 28 });
  assert.equal(score(p, [0, 0, 2]).clashes, 2);
});

test("a night makes the gap longer", () => {
  const p = buildProblem(pairs("ann A B"));
  assert.equal(score(p, [1, 2]).spread, 16);
  assert.equal(score(p, [1, 2], [0, 1, 3, 4]).spread, 8);
});

test("a repeated row counts once", () => {
  const p = buildProblem([["ann", "A"], ["ann", "A"], ["ann", "B"]]);
  assert.deepEqual([...p.size], [1, 1]);
  assert.deepEqual([...p.count[0]], [1]);
});

test("the solver finds the best answer that trying every timetable finds", () => {
  for (let seed = 1; seed <= 8; seed++) {
    const rand = random(seed);
    const list = [];
    for (let s = 0; s < 12; s++) for (let e = 0; e < 6; e++) if (rand() < 0.4) list.push([`s${s}`, `e${e}`]);
    const p = buildProblem(list);
    const n = p.exams.length;
    const slots = 7;
    let best = Infinity;
    for (let code = 0; code < slots ** n; code++) {
      const t = Array.from({ length: n }, (_, i) => Math.floor(code / slots ** i) % slots);
      const r = score(p, t);
      if (r.clashes === 0) best = Math.min(best, r.spread);
    }
    const r = solve(p, { slots, steps: 20000, seed });
    assert.equal(r.clashes, 0);
    assert.equal(r.spread, best, `seed ${seed}`);
  }
});

test("the running cost agrees with a fresh count, with seats and nights", () => {
  const p = buildProblem(sampleEntries());
  const plan = sessions({ start: "2027-01-04", days: 12, perDay: 2 });
  const times = plan.map((s) => s.time);
  const r = solve(p, { slots: 24, seats: 260, times, steps: 20000 });
  const again = score(p, r.slotOf, times);
  assert.equal(r.cost, again.spread + 5000 * again.clashes + 1000 * r.short);
  assert.equal(r.clashes, 0);
  assert.equal(r.short, 0);
});

test("annealing beats the first draft and repeats exactly", () => {
  const p = buildProblem(sampleEntries());
  const a = solve(p, { slots: 24, steps: 10000, seed: 3 });
  const b = solve(p, { slots: 24, steps: 10000, seed: 3 });
  assert.ok(a.spread < a.first.spread);
  assert.deepEqual(a.slotOf, b.slotOf);
});

test("too few slots is reported, not hidden", () => {
  const p = buildProblem(pairs("ann A B C"));
  assert.equal(slotsNeeded(p).slots, 3);
  assert.ok(solve(p, { slots: 2, steps: 500 }).clashes > 0);
  assert.ok(solve(p, { slots: 1, steps: 500 }).clashes > 0);
});

test("slots needed sees a group of exams that all clash, and seats", () => {
  const p = buildProblem(pairs("ann A B\nbob B C\ncat A C"));
  assert.deepEqual(slotsNeeded(p), { slots: 3, busiest: 2, group: 3, forSeats: 0 });
  assert.equal(slotsNeeded(p, 1).slots, 6);
});

test("an exam bigger than the hall is an error that names it", () => {
  const p = buildProblem(pairs("ann A\nbob A"));
  assert.throws(() => solve(p, { slots: 3, seats: 1, steps: 10 }), /A has 2 students/);
});

test("seats are respected when the exams do not clash at all", () => {
  const p = buildProblem(pairs("ann A\nbob B\ncat C\ndan D"));
  const r = solve(p, { slots: 2, seats: 2, steps: 2000 });
  assert.deepEqual([...r.slotOf].sort(), [0, 0, 1, 1]);
});

test("the report counts students, not exams", () => {
  const p = buildProblem(pairs("ann A B C\nbob A C\ncat D"));
  // A and B on day 0, C on day 1, D with A.
  assert.deepEqual(report(p, [0, 1, 2, 0], [0, 0, 1, 1]), { clash: 0, sameDay: 1, nextDay: 2 });
  assert.equal(report(p, [0, 0, 2, 0], [0, 0, 1, 1]).clash, 1);
});

test("checking a move counts each student once", () => {
  const p = buildProblem(pairs("ann A B C\nbob A B"));
  assert.deepEqual(moveCheck(p, [0, 1, 1], 0, 1), { clash: 2, short: 0 });
  assert.deepEqual(moveCheck(p, [0, 1, 1], 0, 1, 4), { clash: 2, short: 1 });
  assert.deepEqual(moveCheck(p, [0, 1, 1], 0, 2, 4), { clash: 0, short: 0 });
});

test("a file can have headings in any order, extra columns, or none", () => {
  const want = [["ann", "A"], ["bob", "B"]];
  assert.deepEqual(readEntries("student,exam\nann,A\nbob,B\n"), want);
  assert.deepEqual(readEntries("﻿Course Code;Term;Roll No\r\nA;1;ann\r\nB;1;bob"), want);
  assert.deepEqual(readEntries("ann,A\nbob,B"), want);
});

test("quoted cells keep their commas and quote marks", () => {
  assert.deepEqual(rows('a,"x, ""y"""\n'), [["a", 'x, "y"']]);
});

test("a bad file says what is wrong", () => {
  assert.throws(() => readEntries(""), /empty/);
  assert.throws(() => readEntries("student,exam\n"), /no rows/);
  assert.throws(() => readEntries("student,marks\nann,3"), /"exam" column/);
  assert.throws(() => readEntries("student,exam\nann,A\nbob,"), /Row 3/);
  assert.throws(() => readEntries('student,exam\n"ann,A'), /never closed/);
});

test("a downloaded file cannot run a formula, and reads back the same", () => {
  assert.equal(toCsv([["=1+1", "-3", "a,b"]]), "'=1+1,-3,\"a,b\"\r\n");
  assert.deepEqual(readEntries(toCsv([["student", "exam"], ['O"Neil', "A, B"]])), [['O"Neil', "A, B"]]);
});

test("sessions skip Sundays and know how far apart they are", () => {
  const s = sessions({ start: "2027-01-02", days: 2, perDay: 2 }); // a Saturday
  assert.deepEqual(s.map((x) => x.date), ["2027-01-02", "2027-01-02", "2027-01-04", "2027-01-04"]);
  assert.deepEqual(s.map((x) => x.time), [0, 1, 6, 7]);
  assert.deepEqual(s.map((x) => x.day), [0, 0, 2, 2]);
});

test("holidays are skipped and count as rest", () => {
  const s = sessions({ start: "2026-12-24", days: 2, perDay: 1, closed: readDates("2026-12-25, 2027-01-01") });
  assert.deepEqual(s.map((x) => x.date), ["2026-12-24", "2026-12-26"]);
  assert.deepEqual(s.map((x) => x.day), [0, 2]);
});

test("a holiday that is not a date is an error", () => {
  assert.deepEqual(readDates(""), []);
  assert.throws(() => readDates("25/12/2026"), /25\/12\/2026/);
  assert.throws(() => readDates("2026-02-30"), /2026-02-30/);
});

test("sessions refuse nonsense", () => {
  const ok = { start: "2027-01-02", days: 2, perDay: 2 };
  assert.throws(() => sessions({ ...ok, start: "" }), /date/);
  assert.throws(() => sessions({ ...ok, days: 0 }), /days/);
  assert.throws(() => sessions({ ...ok, days: 2.5 }), /days/);
  assert.throws(() => sessions({ ...ok, skip: [0, 1, 2, 3, 4, 5, 6] }), /open/);
});
