/** Minimises a smooth function with the L-BFGS method (two-loop recursion, backtracking line search). */
export function lbfgs(f: (x: Float64Array) => { value: number; gradient: Float64Array }, start: ArrayLike<number>, options: { iterations?: number; memory?: number; tolerance?: number } = {}) {
  const { iterations = 200, memory = 10, tolerance = 1e-6 } = options;
  let x = Float64Array.from(start);
  let { value, gradient } = f(x);
  const s: Float64Array[] = [];
  const y: Float64Array[] = [];
  const dot = (a: Float64Array, b: Float64Array) => a.reduce((t, v, i) => t + v * b[i], 0);
  let k = 0;
  for (; k < iterations; k++) {
    if (Math.sqrt(dot(gradient, gradient)) <= tolerance * Math.max(1, Math.sqrt(dot(x, x)))) break;
    const q = Float64Array.from(gradient);
    const alpha: number[] = [];
    for (let i = s.length - 1; i >= 0; i--) {
      alpha[i] = dot(s[i], q) / dot(s[i], y[i]);
      for (let j = 0; j < q.length; j++) q[j] -= alpha[i] * y[i][j];
    }
    const last = s.length - 1;
    const scale = last >= 0 ? dot(s[last], y[last]) / dot(y[last], y[last]) : 1 / Math.max(1, Math.sqrt(dot(gradient, gradient)));
    for (let j = 0; j < q.length; j++) q[j] *= scale;
    for (let i = 0; i < s.length; i++) {
      const beta = dot(y[i], q) / dot(s[i], y[i]);
      for (let j = 0; j < q.length; j++) q[j] += s[i][j] * (alpha[i] - beta);
    }
    const slope = -dot(gradient, q);
    let step = 1;
    let next: { value: number; gradient: Float64Array } | null = null;
    let trial = x;
    for (let tries = 0; tries < 30; tries++, step /= 2) {
      trial = x.map((v, j) => v - step * q[j]);
      const r = f(trial);
      if (Number.isFinite(r.value) && r.value <= value + 1e-4 * step * slope) {
        next = r;
        break;
      }
    }
    if (!next) break;
    const ds = trial.map((v, j) => v - x[j]);
    const dy = next.gradient.map((v, j) => v - gradient[j]);
    if (dot(ds, dy) > 1e-12) {
      s.push(ds);
      y.push(dy);
      if (s.length > memory) {
        s.shift();
        y.shift();
      }
    }
    const gain = value - next.value;
    x = trial;
    ({ value, gradient } = next);
    if (gain < 1e-10 * Math.abs(value)) break;
  }
  return { x, value, iterations: k };
}
