# Exam timetable planner

[![tests](https://github.com/SHAMBHURADITYA-5/exam-timetable/actions/workflows/tests.yml/badge.svg)](https://github.com/SHAMBHURADITYA-5/exam-timetable/actions/workflows/tests.yml)

**[Try it in your browser](https://shambhuraditya-5.github.io/exam-timetable/)**

Give it a list of who sits which exam. It makes a timetable where nobody has two exams at once, and it spreads each student's exams out as far as the dates allow.

![A finished timetable with one exam selected](reports/timetable.jpg)

## Using it

You need a CSV file with a `student` column and an `exam` column, one row for each exam a student sits. No file handy? There's a made-up college with 876 students built in.

Set the first date, the number of exam days, sessions a day, seats and holidays. Ten seconds later you'll have a timetable. Pick any exam to see which others share its students, then move it if you like. The page says what a move would break before you make it.

An exam you move is pinned. So is any exam you pin yourself, say because a visiting examiner can only come on Tuesday. Run it again and the planner arranges everything else around the pinned exams. A pin belongs to a date and session, so it stays put if you add a holiday. Pins last until you unpin them, load another list or reload the page.

Have more than one exam room? Add a second CSV file with `room` and `seats` columns. The seats in a session become all the rooms added together, and the timetable and both downloads say where each exam is. Exams can share a room. Each one gets a single room if it fits, and is split only if it doesn't, with students seated in roll-number order. Rooms are filled one exam at a time, largest first, so it isn't guaranteed to be the fewest splits possible.

When you're happy, download the timetable or each student's own dates.

**Your student list never leaves your computer.** There's no server. The page also tells the browser to block it from sending data anywhere.

## How good are the timetables?

I ran it on the Toronto benchmark: exam data from twelve real institutions that researchers have been competing on since 1996. Lower is better. The score counts how closely each student's exams are packed together.

| Institution data | Exams | Students | Slots | This planner | Best published | Behind by |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sta-f-83 | 139 | 611 | 13 | 157.06 | 157.03 | 0.0% |
| ute-s-92 | 184 | 2,749 | 10 | 24.84 | 24.77 | 0.3% |
| kfu-s-93 | 461 | 5,349 | 20 | 12.86 | 12.80 | 0.5% |
| hec-s-92 | 81 | 2,823 | 18 | 10.14 | 10.03 | 1.0% |
| ear-f-83 | 190 | 1,125 | 24 | 32.86 | 32.42 | 1.4% |
| yor-f-83 | 181 | 941 | 21 | 35.12 | 34.40 | 2.1% |
| rye-s-93 | 486 | 11,483 | 23 | 8.07 | 7.84 | 2.9% |
| lse-f-91 | 381 | 2,726 | 18 | 10.29 | 9.77 | 5.3% |
| tre-s-92 | 261 | 4,360 | 23 | 8.01 | 7.59 | 5.5% |
| uta-s-92 | 622 | 21,266 | 35 | 3.21 | 2.95 | 8.9% |
| car-f-92 | 543 | 18,419 | 32 | 3.99 | 3.64 | 9.6% |
| car-s-91 | 682 | 16,925 | 35 | 4.70 | 4.24 | 10.9% |

All twelve came out with no clashes. Each had two minutes on one core of an 8 GB laptop.

It doesn't beat any record. On the five biggest gaps it trails by 5% to 11%, and most of those are larger data sets. I'd guess they need longer than two minutes, though I haven't tested that. The published figures are [the best known as of April 2022](https://doi.org/10.1007/s10951-024-00805-0), found with far more computing time. The same paper proved that 157.03 on sta-f-83 can't be improved.

The page itself only runs for ten seconds, so expect a little worse than the table on a large college.

## How it works

1. **A first draft.** It takes the exam with the fewest free slots left and puts it in the first one that fits.
2. **Simulated annealing.** It then makes thousands of small changes. Good ones stay. Some bad ones stay too, less often as time runs out, which stops it getting stuck early.
3. **Kempe chains.** Moving one exam can cause a clash, so it swaps the whole linked group between two slots. No new clash can appear that way.

Two exams in neighbouring slots cost 16 points per student, then 8, 4, 2 and 1 as the gap grows. This is the measure from Carter, Laporte and Lee, which is why the numbers can be compared. On the page, a night counts as one empty slot and a day off counts as more, so Monday evening to Tuesday morning isn't treated like two sessions on the same day.

## What it doesn't do yet

- It doesn't know which rooms suit which exam, such as a computer lab.
- It doesn't know about invigilators or about exams of different lengths.

## Run it yourself

It's plain JavaScript with no dependencies and no build step.

```bash
npm test
```

```bash
npx http-server -p 8000
```

To repeat the benchmark, get the Toronto files from [the University of Nottingham page](https://people.cs.nott.ac.uk/pszrq/data.htm). I haven't copied them here.

```bash
node src/bench.js path/to/Toronto 120
```

| File | What it does |
| --- | --- |
| [solver.js](src/solver.js) | Finds the timetable |
| [calendar.js](src/calendar.js) | Turns dates and holidays into exam sessions |
| [files.js](src/files.js) | Reads and writes the CSV files |
| [rooms.js](src/rooms.js) | Says which room each exam is in |
| [app.js](src/app.js) | The page |

MIT licence. I built this with AI coding tools.
