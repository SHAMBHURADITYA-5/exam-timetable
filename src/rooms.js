// Says which room each exam is in, once the timetable is made.

/**
 * Seat every exam, session by session: a list of { name, count } for each exam. Exams may share a
 * room. The largest exam goes first, into the tightest room that holds all of it. If none does, it
 * fills the emptiest room and carries on with the rest. As long as a session has no more students
 * than seats, all of them are placed.
 */
export function planRooms(problem, slotOf, rooms) {
  const free = new Map(); // session -> seats left in each room
  const placed = Array.from(problem.size, () => []);
  const order = [...placed.keys()].sort((a, b) => problem.size[b] - problem.size[a]);
  for (const e of order) {
    if (!free.has(slotOf[e])) free.set(slotOf[e], rooms.map((r) => r.seats));
    const left = free.get(slotOf[e]);
    for (let waiting = problem.size[e]; waiting > 0; ) {
      let pick = 0;
      for (let r = 1; r < left.length; r++) {
        const better = left[pick] >= waiting ? left[r] >= waiting && left[r] < left[pick] : left[r] > left[pick];
        if (better) pick = r;
      }
      const count = Math.min(waiting, left[pick]);
      if (!count) break; // the session is over its seats
      placed[e].push({ name: rooms[pick].name, count });
      left[pick] -= count;
      waiting -= count;
    }
  }
  return placed;
}

/** For each exam, which room each of its students sits in. Seats are handed out in roll-number order. */
export function roomOfStudent(problem, placed) {
  const sitting = placed.map(() => []);
  for (const { name, exams } of problem.students) for (const e of exams) sitting[e].push(name);
  return sitting.map((names, e) => {
    names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const seats = placed[e].flatMap((room) => Array(room.count).fill(room.name));
    return new Map(names.map((name, i) => [name, seats[i] ?? ""]));
  });
}
