// Runs the solver away from the page, so the page never freezes.
import { solve } from "./solver.js";

self.onmessage = ({ data: { problem, options } }) => {
  try {
    const result = solve(problem, { ...options, onProgress: (p) => self.postMessage({ progress: p.done }) });
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
