// The page: choose a list, set the dates, then check and adjust the timetable.

import { pinSlots, readDates, sessions, showDate } from "./calendar.js";
import { readEntries, readRooms, toCsv } from "./files.js";
import { planRooms, roomOfStudent } from "./rooms.js";
import { sampleEntries } from "./sample.js";
import { buildProblem, moveCheck, report, slotsNeeded } from "./solver.js";

const SECONDS = 10;
const $ = (id) => document.getElementById(id);
const many = (n, one, more = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : more}`;

let problem = null;
let plan = null; // { slots, seats, rooms, slotOf }
let picked = -1;
let worker = null;
let rooms = null; // [{ name, seats }], or null when only a total is given
const pins = new Map(); // exam -> { date, name }, kept from one run to the next

function note(id, text, bad = false) {
  $(id).textContent = text;
  $(id).classList.toggle("bad", bad);
}

function make(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Step 1

function load(pairs, from) {
  stop();
  problem = buildProblem(pairs);
  plan = null;
  pins.clear();
  $("result").hidden = true;
  $("when").hidden = false;
  note("list-note", `${from}: ${many(problem.students.length, "student")} and ${many(problem.exams.length, "exam")}.`);
  note("when-note", "");
}

$("file").addEventListener("change", async () => {
  const [file] = $("file").files;
  if (!file) return;
  try {
    load(readEntries(await file.text()), file.name);
  } catch (error) {
    stop();
    $("when").hidden = $("result").hidden = true;
    note("list-note", error.message, true);
  }
  $("file").value = ""; // so choosing the same file again after fixing it works
});

$("sample").addEventListener("click", () => load(sampleEntries(), "Made-up college"));

// Step 2

/** With a list of rooms, the seats in a session are all its rooms added together. */
function useRooms(list, text = "", bad = false) {
  rooms = list;
  $("seats").disabled = Boolean(list);
  $("seats").value = list ? list.reduce((sum, r) => sum + r.seats, 0) : "";
  $("no-rooms").hidden = !list;
  note("rooms-note", text, bad);
}

$("rooms").addEventListener("change", async () => {
  const [file] = $("rooms").files;
  if (!file) return;
  stop();
  try {
    const list = readRooms(await file.text());
    useRooms(list, `${file.name}: ${many(list.length, "room")}. Press Make the timetable to use them.`);
  } catch (error) {
    useRooms(null, error.message, true);
  }
  $("rooms").value = "";
});

$("no-rooms").addEventListener("click", () => {
  stop();
  useRooms(null, "Rooms removed. Press Make the timetable to run it without them.");
});

const inTwoWeeks = new Date(Date.now() + 14 * 86400000);
$("start").value = [
  inTwoWeeks.getFullYear(),
  String(inTwoWeeks.getMonth() + 1).padStart(2, "0"),
  String(inTwoWeeks.getDate()).padStart(2, "0"),
].join("-");

function stop() {
  worker?.terminate();
  worker = null;
  $("progress").hidden = true;
  $("go").textContent = "Make the timetable";
}

/** Read the form, or throw an error that says what to change. */
function readForm() {
  const seatsText = $("seats").value.trim();
  const seats = $("seats").validity.badInput ? NaN : seatsText === "" ? Infinity : Number(seatsText);
  if (!(seats >= 1)) throw new Error("Seats per session must be a number, or empty for no limit.");
  const slots = sessions({
    start: $("start").value,
    days: Number($("days").value),
    perDay: Number($("per-day").value),
    skip: $("skip").value.split(",").filter(Boolean).map(Number),
    closed: readDates($("closed").value),
  });
  const big = problem.size.findIndex((s) => s > seats);
  if (big >= 0) {
    throw new Error(`${problem.exams[big]} has ${many(problem.size[big], "student")}, more than your ${many(seats, "seat")}.`);
  }
  const need = slotsNeeded(problem, seats);
  if (slots.length < need.slots) {
    const why =
      need.slots === need.busiest ? `one student has ${many(need.busiest, "exam")}`
      : need.slots === need.group ? `${need.group} of the exams all share students with each other`
      : "there are not enough seats";
    throw new Error(`You have ${many(slots.length, "session")} and need at least ${need.slots}, because ${why}. Add exam days.`);
  }
  return { slots, seats, rooms, fixed: pinSlots(slots, pins, problem.exams) };
}

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (worker) {
    stop();
    note("when-note", "Stopped.");
    return;
  }
  let form;
  try {
    form = readForm();
  } catch (error) {
    note("when-note", error.message, true);
    return;
  }
  note("when-note", `Trying timetables for ${SECONDS} seconds.`);
  $("go").textContent = "Stop";
  $("progress").value = 0;
  $("progress").hidden = false;
  worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  worker.onerror = () => {
    stop();
    note("when-note", "The planner could not start in this browser. Try a current Chrome, Firefox or Safari.", true);
  };
  worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) {
      $("progress").value = data.progress;
      return;
    }
    stop();
    if (data.error) {
      note("when-note", data.error, true);
      return;
    }
    plan = { slots: form.slots, seats: form.seats, rooms: form.rooms, slotOf: data.result.slotOf };
    picked = -1;
    note("when-note", "");
    $("result").hidden = false;
    show();
    $("result").scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };
  worker.postMessage({
    problem,
    options: {
      slots: form.slots.length,
      seats: form.seats,
      times: form.slots.map((s) => s.time),
      pins: form.fixed,
      seconds: SECONDS,
    },
  });
});

// Step 3

/** A run that is still going knows nothing about a change made by hand, so end it. */
function stopForChange() {
  if (!worker) return;
  stop();
  note("when-note", "Stopped, because you changed the timetable. Press Make the timetable to run it again.");
}

function pin(exam) {
  const { date, name } = plan.slots[plan.slotOf[exam]];
  pins.set(exam, { date, name });
}

$("pin").addEventListener("click", () => {
  stopForChange();
  if (pins.has(picked)) pins.delete(picked);
  else pin(picked);
  show();
});

$("unpin-all").addEventListener("click", () => {
  stopForChange();
  pins.clear();
  show();
});

function seatsShort() {
  const used = new Array(plan.slots.length).fill(0);
  plan.slotOf.forEach((s, e) => (used[s] += problem.size[e]));
  return used.reduce((sum, u) => sum + Math.max(0, u - plan.seats), 0);
}

function showSummary() {
  const r = report(problem, plan.slotOf, plan.slots.map((s) => s.day));
  const total = problem.students.length;
  const short = seatsShort();
  const parts = [
    r.clash ? `${many(r.clash, "student has", "students have")} two exams at once.` : "No student has two exams at once.",
  ];
  if (short) parts.push(`${many(short, "more seat is", "more seats are")} needed.`);
  if (r.clash || short) parts.push(`Add exam days, or ${pins.size ? "move or unpin" : "move"} exams below.`);
  parts.push(
    `Out of ${many(total, "student")}, ${many(r.sameDay, "has", "have")} two exams in one day and ` +
      `${many(r.nextDay, "has", "have")} exams two days running.`,
  );
  $("summary").textContent = parts.join(" ");
}

function moveButton(slot) {
  const check = moveCheck(problem, plan.slotOf, picked, slot, plan.seats);
  const trouble = [];
  if (check.clash) trouble.push(`${check.clash} clash`);
  if (check.short) trouble.push(many(check.short, "seat") + " short");
  const where = `${showDate(plan.slots[slot].date)}, ${plan.slots[slot].name}`;
  const button = make("button", {
    type: "button",
    className: trouble.length ? "move bad" : "move",
    textContent: trouble.length ? `Move here (${trouble.join(", ")})` : "Move here",
    onclick: () => {
      stopForChange();
      plan.slotOf[picked] = slot;
      pin(picked);
      show();
    },
  });
  button.setAttribute("aria-label", `Move ${problem.exams[picked]} to ${where}. ${trouble.join(", ")}`);
  return button;
}

function show() {
  showSummary();
  const focusOn = picked;
  const shares = new Set(picked >= 0 ? problem.near[picked] : []);
  note(
    "picked",
    picked >= 0
      ? `${problem.exams[picked]} shares students with ${many(shares.size, "other exam")}, marked in yellow.`
      : "Choose an exam to see which others share its students, or to move it. An exam you move is pinned, " +
          "so it stays there when you make the timetable again.",
  );
  $("pin").hidden = picked < 0;
  if (picked >= 0) $("pin").textContent = `${pins.has(picked) ? "Unpin" : "Pin"} ${problem.exams[picked]}`;
  $("unpin-all").hidden = !pins.size;
  if (pins.size) $("unpin-all").textContent = `Unpin all (${pins.size})`;
  const placed = plan.rooms && planRooms(problem, plan.slotOf, plan.rooms);
  const here = plan.slots.map(() => []);
  plan.slotOf.forEach((s, e) => here[s].push(e));

  const names = [...new Set(plan.slots.map((s) => s.name))];
  const head = make("thead", {}, make("tr", {}, make("th", { scope: "col", textContent: "Date" }),
    ...names.map((n) => make("th", { scope: "col", textContent: n }))));
  const body = make("tbody");
  plan.slots.forEach((slot, i) => {
    if (i % names.length === 0) {
      body.append(make("tr", {}, make("th", { scope: "row", textContent: showDate(slot.date) })));
    }
    const list = make("div", { className: "exams" });
    for (const e of here[i].sort((a, b) => problem.size[b] - problem.size[a])) {
      const pinned = pins.has(e);
      const details = [problem.size[e], pinned && "pinned", placed && roomNames(placed[e])];
      const button = make("button", {
        type: "button",
        id: `exam-${e}`,
        className: ["exam", shares.has(e) && "shares", pinned && "pinned"].filter(Boolean).join(" "),
        title: many(problem.size[e], "student"),
        onclick: () => {
          picked = picked === e ? -1 : e;
          show();
          $(`exam-${e}`).focus();
        },
      }, problem.exams[e], make("small", { textContent: details.filter(Boolean).join(", ") }));
      button.setAttribute("aria-pressed", String(e === picked));
      list.append(button);
    }
    const cell = make("td", {}, list);
    if (picked >= 0 && plan.slotOf[picked] !== i) cell.append(moveButton(i));
    body.lastChild.append(cell);
  });
  $("table").replaceChildren(head, body);
  if (focusOn >= 0) $(`exam-${focusOn}`).focus({ preventScroll: true });
}

/** "R1 + R2", for an exam that is split over two rooms. */
function roomNames(list) {
  return list.map((r) => r.name).join(" + ") || "no room";
}

function save(name, table) {
  const url = URL.createObjectURL(new Blob(["﻿", toCsv(table)], { type: "text/csv" }));
  make("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("save-exams").addEventListener("click", () => {
  const order = [...problem.exams.keys()].sort((a, b) => plan.slotOf[a] - plan.slotOf[b]);
  const placed = plan.rooms && planRooms(problem, plan.slotOf, plan.rooms);
  save("exam-timetable.csv", [
    ["exam", "date", "session", "students", ...(placed ? ["rooms"] : [])],
    ...order.map((e) => {
      const s = plan.slots[plan.slotOf[e]];
      const where = placed ? [placed[e].map((r) => `${r.name} (${r.count})`).join(" + ") || "no room"] : [];
      return [problem.exams[e], s.date, s.name, problem.size[e], ...where];
    }),
  ]);
});

$("save-students").addEventListener("click", () => {
  const seats = plan.rooms && roomOfStudent(problem, planRooms(problem, plan.slotOf, plan.rooms));
  const table = [["student", "exam", "date", "session", ...(seats ? ["room"] : [])]];
  for (const { name, exams } of problem.students) {
    for (const e of [...exams].sort((a, b) => plan.slotOf[a] - plan.slotOf[b])) {
      const s = plan.slots[plan.slotOf[e]];
      table.push([name, problem.exams[e], s.date, s.name, ...(seats ? [seats[e].get(name) || "no room"] : [])]);
    }
  }
  save("student-exam-dates.csv", table);
});

$("print").addEventListener("click", () => {
  picked = -1;
  show();
  window.print();
});
