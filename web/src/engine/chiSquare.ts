// Chi-square goodness of fit for a die: the statistic, its p-value, and how many rolls a test needs to see a loaded die.

/** ln Γ(x) by the Lanczos approximation (g = 7, n = 9), accurate to ~1e-15 for x > 0. */
export function logGamma(x: number): number {
  const coefficients = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5)
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1;
  let sum = coefficients[0];
  for (let index = 1; index < coefficients.length; index++)
    sum += coefficients[index] / (z + index);
  const t = z + 7.5;
  return (
    0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(sum)
  );
}

/** The regularized lower incomplete gamma function P(a, x), by series below a + 1 and continued fraction above. */
export function regularizedGammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n < 1000; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-15) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  return 1 - regularizedGammaQContinuedFraction(a, x);
}

function regularizedGammaQContinuedFraction(a: number, x: number): number {
  // Lentz's method; with x ≥ a + 1 the terms never come near zero, so the usual underflow guards are not needed.
  let b = x + 1 - a;
  let c = Number.MAX_VALUE;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b);
    c = b + an / c;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

/** P(χ²ₖ ≤ x). */
export function chiSquareCdf(x: number, degreesOfFreedom: number): number {
  return regularizedGammaP(degreesOfFreedom / 2, x / 2);
}

/** The x with P(χ²ₖ ≤ x) = p, by bisection: plenty fast for the one critical value a test needs. */
export function chiSquareQuantile(p: number, degreesOfFreedom: number): number {
  let low = 0;
  let high = Math.max(1, degreesOfFreedom);
  while (chiSquareCdf(high, degreesOfFreedom) < p) high *= 2;
  for (let step = 0; step < 200; step++) {
    const middle = (low + high) / 2;
    if (chiSquareCdf(middle, degreesOfFreedom) < p) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** P(χ²ₖ(λ) > x) for the noncentral distribution: a Poisson(λ/2) mixture of central chi-squares. */
export function noncentralChiSquareSurvival(
  x: number,
  degreesOfFreedom: number,
  noncentrality: number,
): number {
  if (noncentrality <= 0) return 1 - chiSquareCdf(x, degreesOfFreedom);
  const half = noncentrality / 2;
  let total = 0;
  for (let j = 0; j < 5000; j++) {
    const poisson = Math.exp(-half + j * Math.log(half) - logGamma(j + 1));
    total += poisson * (1 - chiSquareCdf(x, degreesOfFreedom + 2 * j));
    if (j > half && poisson < 1e-12) break;
  }
  return Math.min(1, Math.max(0, total));
}

export interface GoodnessOfFit {
  readonly rolls: number;
  readonly statistic: number;
  readonly degreesOfFreedom: number;
  readonly pValue: number;
  readonly expected: readonly number[];
  /** (observed − expected) / √(expected·(1 − p)) per face: how far each face is off, in standard deviations. */
  readonly residuals: readonly number[];
  /** The face index whose residual is largest in size. */
  readonly mostDeviating: number;
}

/** Pearson's chi-square test of observed face counts against equally likely faces (or the given probabilities). */
export function goodnessOfFit(
  observed: readonly number[],
  probabilities?: readonly number[],
): GoodnessOfFit {
  const faces = observed.length;
  if (faces < 2) throw new RangeError('a test needs at least two faces');
  const expectedShare = probabilities ?? observed.map(() => 1 / faces);
  const rolls = observed.reduce((sum, count) => sum + count, 0);
  const expected = expectedShare.map((share) => share * rolls);
  const statistic =
    rolls === 0
      ? 0
      : observed.reduce(
          (sum, count, index) =>
            sum + (count - expected[index]) ** 2 / expected[index],
          0,
        );
  const degreesOfFreedom = faces - 1;
  const residuals = observed.map((count, index) =>
    rolls === 0
      ? 0
      : (count - expected[index]) /
        Math.sqrt(expected[index] * (1 - expectedShare[index])),
  );
  const mostDeviating = residuals.reduce(
    (best, residual, index) =>
      Math.abs(residual) > Math.abs(residuals[best]) ? index : best,
    0,
  );
  return {
    rolls,
    statistic,
    degreesOfFreedom,
    pValue: rolls === 0 ? 1 : 1 - chiSquareCdf(statistic, degreesOfFreedom),
    expected,
    residuals,
    mostDeviating,
  };
}

export const SIGNIFICANCE = 0.05;
export const TARGET_POWER = 0.8;
/** The loaded die the required number of rolls is planned for: one face comes up this many times as often. */
export const DETECTABLE_FACTOR = 1.5;

/** Cohen's w² for a die where one face comes up `factor` times as often and the others share the rest equally. */
export function effectSize(faces: number, factor = DETECTABLE_FACTOR): number {
  const fair = 1 / faces;
  const loaded = Math.min(1, factor * fair);
  const others = (1 - loaded) / (faces - 1);
  return (
    (loaded - fair) ** 2 / fair + (faces - 1) * ((others - fair) ** 2 / fair)
  );
}

/** The power of the test after `rolls` rolls: the chance it flags a die loaded by `factor`. */
export function power(
  rolls: number,
  faces: number,
  factor = DETECTABLE_FACTOR,
  alpha = SIGNIFICANCE,
): number {
  const critical = chiSquareQuantile(1 - alpha, faces - 1);
  return noncentralChiSquareSurvival(
    critical,
    faces - 1,
    rolls * effectSize(faces, factor),
  );
}

/** The fewest rolls for the test to reach the target power, found by doubling and then bisection. */
export function requiredRolls(
  faces: number,
  factor = DETECTABLE_FACTOR,
  alpha = SIGNIFICANCE,
  target = TARGET_POWER,
): number {
  const critical = chiSquareQuantile(1 - alpha, faces - 1);
  const w2 = effectSize(faces, factor);
  const reaches = (rolls: number) =>
    noncentralChiSquareSurvival(critical, faces - 1, rolls * w2) >= target;
  let high = faces;
  while (!reaches(high)) high *= 2;
  let low = Math.floor(high / 2);
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (reaches(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/** Fewer expected rolls per face than this and the chi-square approximation is not to be trusted. */
export const MIN_EXPECTED_PER_FACE = 5;

export function minimumRolls(faces: number): number {
  return faces * MIN_EXPECTED_PER_FACE;
}

export type Verdict =
  | { readonly kind: 'notEnough'; readonly needed: number }
  | { readonly kind: 'fair' }
  | {
      readonly kind: 'suspicious';
      readonly face: number;
      readonly direction: 'often' | 'rarely';
    };

/** The verdict in words: not enough rolls yet, probably fair, or which face is off and in which direction. */
export function verdict(fit: GoodnessOfFit, alpha = SIGNIFICANCE): Verdict {
  const faces = fit.expected.length;
  if (fit.rolls < minimumRolls(faces))
    return { kind: 'notEnough', needed: minimumRolls(faces) - fit.rolls };
  if (fit.pValue >= alpha) return { kind: 'fair' };
  return {
    kind: 'suspicious',
    face: fit.mostDeviating,
    direction: fit.residuals[fit.mostDeviating] > 0 ? 'often' : 'rarely',
  };
}
