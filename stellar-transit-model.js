/* A dimensionless central transit through a radially symmetric stellar disc.
 * No catalogue reads, fitted parameters or measured fluxes enter this lesson.
 * Radii are in stellar radii; position is signed projected separation.
 * Linear limb darkening: I(mu) = 1 - u(1 - mu), mu = sqrt(1 - r²).
 */

const { acos, abs, sqrt, PI, max, min } = Math;
const clamp = x => min(1, max(-1, x));

// Intersection of two circles, as two segments. Check disjoint/contained
// first: both include tangencies and avoid a division by zero at mid-transit.
function overlap(d, r, k) {
  if (d >= r + k) return 0;
  if (d <= abs(r - k)) return PI * min(r, k) ** 2;
  const a = r * r;
  const b = k * k;
  const c = d * d;
  const fourTriangle = sqrt(max(0, (r + k - d) * (d + r - k) * (d - r + k) * (d + r + k)));
  return a * acos(clamp((c + a - b) / (2 * d * r)))
       + b * acos(clamp((c + b - a) / (2 * d * k)))
       - fourTriangle * .5;
}

export function transitModel(k, u = .6, rings = 144) {
  if (!Number.isFinite(k) || k <= 0 || k >= 1 ||
      !Number.isFinite(u) || u < 0 || u > 1 ||
      !Number.isInteger(rings) || rings < 1 || rings > 4096) {
    throw new RangeError('Use 0 < radius ratio < 1, 0 ≤ limb darkening ≤ 1 and 1–4096 annuli.');
  }
  const area = PI * (1 - u/3);
  const annuli = [];
  for (let n = 1; n <= rings; ++n) {
    // Equally spaced in polar angle. Dense near the limb, where brightness
    // changes fastest. Integral mean of mu over the *area* of each annulus.
    const a = Math.cos((n - 1) * PI / (2 * rings));
    const b = Math.cos(n * PI / (2 * rings));
    const mu = 2 * (a*a + a*b + b*b) / (3 * (a + b));
    annuli.push({radius: n === rings ? 1 : Math.sin(n * PI / (2 * rings)), intensity: 1 - u + u * mu});
  }
  return function lostFraction(x) {
    const d = abs(x);
    if (!Number.isFinite(x)) throw new RangeError('Expected a finite position.');
    if (d >= 1 + k) return 0;
    if (u === 0) return overlap(d, 1, k) / PI;
    let blocked = 0, last = 0;
    for (const {radius, intensity} of annuli) {
      if (radius <= d - k) continue;
      const covered = overlap(d, radius, k);
      blocked += (covered - last) * intensity;
      last = covered;
      if (radius >= d + k) break;
    }
    return min(1, max(0, blocked / area));
  };
}
