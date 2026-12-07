// Finds an exam timetable with no clashes and as much rest between exams as possible.
// Plain JavaScript with no dependencies, so the same file runs in the browser and in Node.

// Cost per student for two exams 1, 2, 3, 4 or 5 slots apart. This is the standard from
// Carter, Laporte and Lee (1996), which lets the results be compared with published ones.
const GAP_COST = [0, 16, 8, 4, 2, 1];
const CLASH = 5000; // per student with two exams at once
const OVERFULL = 1000; // per seat short

/** Repeatable random numbers from 0 to 1. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turn [student, exam] pairs into the numbers the solver needs. Repeated pairs count once. */
export function buildProblem(pairs) {
  const examId = new Map();
  const byStudent = new Map();
  for (const [student, exam] of pairs) {
    if (!examId.has(exam)) examId.set(exam, examId.size);
    if (!byStudent.has(student)) byStudent.set(student, new Set());
    byStudent.get(student).add(examId.get(exam));
  }
  const n = examId.size;
  const size = new Int32Array(n);
  const shared = Array.from({ length: n }, () => new Map());
  const students = [];
  for (const [name, set] of byStudent) {
    const exams = [...set];
    students.push({ name, exams });
    for (const a of exams) {
      size[a]++;
      for (const b of exams) if (a !== b) shared[a].set(b, (shared[a].get(b) ?? 0) + 1);
    }
  }
  return {
    exams: [...examId.keys()],
    size,
    students,
    near: shared.map((m) => Int32Array.from(m.keys())), // exams that share a student
    count: shared.map((m) => Int32Array.from(m.values())), // and how many they share
  };
}

/** The fewest slots that could possibly work, and why. */
export function slotsNeeded(problem, seats = Infinity) {
  const busiest = problem.students.reduce((m, s) => Math.max(m, s.exams.length), 0);
  const total = problem.size.reduce((a, b) => a + b, 0);
  const forSeats = Number.isFinite(seats) ? Math.ceil(total / seats) : 0;

  // Exams that all clash with each other each need their own slot.
  const links = problem.near.map((x) => new Set(x));
  let group = 0;
  problem.near.forEach((list, start) => {
    const members = [start];
    for (const e of [...list].sort((a, b) => links[b].size - links[a].size)) {
      if (members.every((m) => links[m].has(e))) members.push(e);
    }
    group = Math.max(group, members.length);
  });
  return { slots: Math.max(busiest, group, forSeats, problem.exams.length ? 1 : 0), busiest, group, forSeats };
}

/**
 * Total cost, and clashes counted as students with two exams at once, pair by pair.
 * `times` says when each slot happens, so a night or a Sunday can count as a longer gap.
 */
export function score(problem, slotOf, times = null) {
  const at = (e) => (times ? times[slotOf[e]] : slotOf[e]);
  let spread = 0;
  let clashes = 0;
  problem.near.forEach((list, e) => {
    list.forEach((other, i) => {
      if (other < e) return;
      const gap = Math.abs(at(e) - at(other));
      if (gap === 0) clashes += problem.count[e][i];
      else spread += (GAP_COST[gap] ?? 0) * problem.count[e][i];
    });
  });
  return { spread, clashes, perStudent: spread / Math.max(1, problem.students.length) };
}

/** What an exam office asks about a timetable, counted in students. `dayOf` gives each slot's day. */
export function report(problem, slotOf, dayOf) {
  const out = { clash: 0, sameDay: 0, nextDay: 0 };
  for (const { exams } of problem.students) {
    const slots = exams.map((e) => slotOf[e]).sort((a, b) => a - b);
    let clash = false;
    let same = false;
    let next = false;
    for (let i = 1; i < slots.length; i++) {
      const days = dayOf[slots[i]] - dayOf[slots[i - 1]];
      if (slots[i] === slots[i - 1]) clash = true;
      if (days === 0) same = true;
      if (days === 1) next = true;
    }
    out.clash += clash;
    out.sameDay += same;
    out.nextDay += next;
  }
  return out;
}

/** What would go wrong if one exam moved: students who would clash, and seats short. */
export function moveCheck(problem, slotOf, exam, to, seats = Infinity) {
  let clash = 0;
  for (const { exams } of problem.students) {
    if (exams.includes(exam) && exams.some((o) => o !== exam && slotOf[o] === to)) clash++;
  }
  let used = problem.size[exam];
  slotOf.forEach((s, e) => {
    if (s === to && e !== exam) used += problem.size[e];
  });
  return { clash, short: Math.max(0, used - seats) };
}

/**
 * A quick first draft: place the hardest exam next, in the first slot that fits.
 * `pins` are [exam, slot] pairs that are placed first and never reconsidered.
 */
export function draft(problem, slots, seats = Infinity, pins = []) {
  const n = problem.exams.length;
  const slotOf = new Int32Array(n).fill(-1);
  const used = new Float64Array(slots);
  const blocked = Array.from({ length: n }, () => new Set());
  function place(e, s) {
    slotOf[e] = s;
    used[s] += problem.size[e];
    for (const o of problem.near[e]) blocked[o].add(s);
  }
  for (const [e, s] of pins) place(e, s);
  for (let step = pins.length; step < n; step++) {
    let pick = -1;
    for (let e = 0; e < n; e++) {
      if (slotOf[e] >= 0) continue;
      if (pick < 0) pick = e;
      const more = blocked[e].size - blocked[pick].size || problem.near[e].length - problem.near[pick].length;
      if (more > 0) pick = e;
    }
    let best = 0;
    let bestBad = Infinity;
    for (let s = 0; s < slots && bestBad > 0; s++) {
      let bad = Math.max(0, used[s] + problem.size[pick] - seats) * OVERFULL;
      if (blocked[pick].has(s)) {
        problem.near[pick].forEach((o, i) => {
          if (slotOf[o] === s) bad += CLASH * problem.count[pick][i];
        });
      }
      if (bad < bestBad) [best, bestBad] = [s, bad];
    }
    place(pick, best);
  }
  return slotOf;
}

/**
 * Improve a draft by simulated annealing. Stops after `seconds`, or after `steps` if given,
 * which makes the result repeatable. Exams in `pins`, as [exam, slot] pairs, never move.
 */
export function solve(problem, { slots, seats = Infinity, times = null, pins = [], seconds = 10, steps = 0, seed = 1, onProgress } = {}) {
  const n = problem.exams.length;
  if (!Number.isInteger(slots) || slots < 1) throw new Error("The number of slots must be 1 or more.");
  const tooBig = problem.size.findIndex((s) => s > seats);
  if (tooBig >= 0) {
    throw new Error(`${problem.exams[tooBig]} has ${problem.size[tooBig]} students, more than the ${seats} seats.`);
  }
  const fixed = new Uint8Array(n);
  for (const [e, s] of pins) {
    if (!(e >= 0 && e < n && s >= 0 && s < slots)) throw new Error("An exam is pinned to a session that does not exist.");
    fixed[e] = 1;
  }
  const stuck = ([x]) => fixed[x];
  const rand = random(seed);
  const slotOf = draft(problem, slots, seats, pins);
  const clock = Int32Array.from({ length: slots }, (_, s) => (times ? times[s] : s));
  const weight = new Float64Array(clock[slots - 1] - clock[0] + 1);
  for (let g = 0; g < weight.length; g++) weight[g] = g === 0 ? CLASH : (GAP_COST[g] ?? 0);

  const used = new Float64Array(slots);
  const members = Array.from({ length: slots }, () => new Set());
  for (let e = 0; e < n; e++) {
    used[slotOf[e]] += problem.size[e];
    members[slotOf[e]].add(e);
  }
  const over = (s) => Math.max(0, used[s] - seats) * OVERFULL;

  /** Move one exam and return the change in cost. */
  function move(e, to) {
    const from = slotOf[e];
    if (from === to) return 0;
    let delta = -over(from) - over(to);
    const near = problem.near[e];
    const count = problem.count[e];
    for (let i = 0; i < near.length; i++) {
      const t = clock[slotOf[near[i]]];
      delta += count[i] * (weight[Math.abs(clock[to] - t)] - weight[Math.abs(clock[from] - t)]);
    }
    members[from].delete(e);
    members[to].add(e);
    used[from] -= problem.size[e];
    used[to] += problem.size[e];
    slotOf[e] = to;
    return delta + over(from) + over(to);
  }

  /** A linked group: every exam that must also swap for `e` to change slot without a clash. */
  function chain(e, to) {
    const from = slotOf[e];
    const group = new Set([e]);
    for (const x of group) {
      const there = slotOf[x] === from ? to : from;
      for (const o of problem.near[x]) if (slotOf[o] === there) group.add(o);
    }
    return [...group].map((x) => [x, slotOf[x] === from ? to : from, slotOf[x]]);
  }

  const now = score(problem, slotOf, clock);
  let cost = now.spread + CLASH * now.clashes;
  for (let s = 0; s < slots; s++) cost += over(s);
  let best = cost;
  let bestSlots = slotOf.slice();
  const first = { slotOf: slotOf.slice(), ...now };

  if (n > 1 && slots > 1) {
    // Start hot enough to accept most changes of an ordinary size, and end almost frozen.
    let rises = 0;
    let total = 0;
    for (let i = 0; i < 200; i++) {
      const moves = chain(Math.floor(rand() * n), Math.floor(rand() * slots));
      if (moves.some(stuck)) continue;
      let d = 0;
      for (const [x, to] of moves) d += move(x, to);
      for (const [x, , back] of moves.reverse()) move(x, back);
      if (d > 0 && d < CLASH) {
        rises++;
        total += d;
      }
    }
    const hot = rises ? (total / rises) * 0.3 : 10;
    const cold = hot / 2000;
    const start = Date.now();
    const limit = seconds * 1000;
    let temp = hot;
    let told = start;

    for (let step = 0; ; step++) {
      if ((step & 127) === 0) {
        const t = Date.now();
        const done = steps ? step / steps : (t - start) / limit;
        if (done >= 1) break;
        temp = hot * (cold / hot) ** done;
        if (onProgress && t - told > 200) {
          told = t;
          onProgress({ done, best });
        }
      }
      const e = Math.floor(rand() * n);
      const to = Math.floor(rand() * slots);
      if (to === slotOf[e]) continue;
      let moves;
      if (rand() < 0.02) {
        const from = slotOf[e]; // swap two whole slots
        moves = [
          ...[...members[from]].map((x) => [x, to, from]),
          ...[...members[to]].map((x) => [x, from, to]),
        ];
      } else {
        moves = chain(e, to);
      }
      if (moves.some(stuck)) {
        if (fixed[e]) continue;
        moves = [[e, to, slotOf[e]]]; // a pin breaks the group, so try this exam on its own
      }
      let d = 0;
      for (const [x, dest] of moves) d += move(x, dest);
      if (d <= 0 || rand() < Math.exp(-d / temp)) {
        cost += d;
        if (cost < best - 1e-9) {
          best = cost;
          bestSlots = slotOf.slice();
        }
      } else {
        for (let i = moves.length - 1; i >= 0; i--) move(moves[i][0], moves[i][2]);
      }
    }
  }
  
  const filled = new Float64Array(slots);
  bestSlots.forEach((s, e) => (filled[s] += problem.size[e]));
  const short = filled.reduce((sum, f) => sum + Math.max(0, f - seats), 0);
  return { slotOf: bestSlots, ...score(problem, bestSlots, clock), short, first, cost: best };
}
