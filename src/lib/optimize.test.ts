import { describe, expect, it } from "vitest";
import { lbfgs } from "./optimize";

/** A function and its gradient, in the shape lbfgs wants. */
type Objective = (x: Float64Array) => { value: number; gradient: Float64Array };

/** (x0 - 3)^2 + 10 (x1 + 1)^2: a bowl with its lowest point at (3, -1) and a value of 0 there. */
const bowl: Objective = (x) => ({
  value: (x[0] - 3) ** 2 + 10 * (x[1] + 1) ** 2,
  gradient: Float64Array.from([2 * (x[0] - 3), 20 * (x[1] + 1)]),
});

/** Rosenbrock: (1 - x0)^2 + 100 (x1 - x0^2)^2, lowest at (1, 1) along a narrow curved valley. */
const rosenbrock: Objective = (x) => ({
  value: (1 - x[0]) ** 2 + 100 * (x[1] - x[0] ** 2) ** 2,
  gradient: Float64Array.from([-2 * (1 - x[0]) - 400 * x[0] * (x[1] - x[0] ** 2), 200 * (x[1] - x[0] ** 2)]),
});

describe("lbfgs", () => {
  it("finds the lowest point of a bowl whose answer is known", () => {
    const { x, value, iterations } = lbfgs(bowl, [-20, 7]);
    expect(x.length).toBe(2);
    expect(x[0]).toBeCloseTo(3, 6);
    expect(x[1]).toBeCloseTo(-1, 6);
    expect(value).toBeLessThan(1e-10);
    expect(iterations).toBeGreaterThan(0);
  });

  it("walks the Rosenbrock valley to (1, 1)", () => {
    const { x, value } = lbfgs(rosenbrock, [-1.2, 1], { iterations: 500 });
    expect(x[0]).toBeCloseTo(1, 4);
    expect(x[1]).toBeCloseTo(1, 4);
    expect(value).toBeLessThan(1e-8);
  });

  it("stops at once when it starts at the answer, and leaves the start alone", () => {
    const start = Float64Array.from([3, -1]);
    const { x, value, iterations } = lbfgs(bowl, start);
    expect(iterations).toBe(0);
    expect(value).toBe(0);
    expect([...x]).toEqual([3, -1]);
    expect([...start]).toEqual([3, -1]);
  });

  it("stops rather than wandering when the function cannot be made smaller", () => {
    // a plateau: no step ever lowers the value, so the line search fails on the first try
    let calls = 0;
    const flat: Objective = () => {
      calls++;
      return { value: 5, gradient: Float64Array.from([1, 1]) };
    };
    const { value, iterations } = lbfgs(flat, [0, 0], { iterations: 1000 });
    expect(value).toBe(5);
    expect(iterations).toBe(0);
    expect(calls).toBeLessThan(40);
  });

  it("keeps to the number of iterations it is given", () => {
    const slow = lbfgs(rosenbrock, [-1.2, 1], { iterations: 2 });
    expect(slow.iterations).toBe(2);
    expect(slow.value).toBeGreaterThan(1e-8);
  });
});
