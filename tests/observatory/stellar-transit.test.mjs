import assert from 'node:assert/strict';
import test from 'node:test';
import { transitModel } from '../../stellar-transit-model.js';

test('symmetric, finite, darker centre to brighter limb in relative received light', () => {
  for (const k of [.05,.1,.2]) {
    const loss = transitModel(k);
    assert.equal(loss(1 + k), 0);
    let previous = Infinity;
    for (let i = 0; i <= 1000; i++) {
      const x = i/800, value = loss(x);
      assert.ok(value >= 0 && value < 1 && value <= previous + 2e-13, 'flux must recover monotonically');
      assert.equal(value, loss(-x));
      previous = value;
    }
  }
});
test('uniform star has a flat-bottomed, depth = k² transit', () => {
  for (const k of [.05,.1,.2]) {
    const loss = transitModel(k,0);
    assert.ok(Math.abs(loss(0) - k*k) < 1e-14);
    assert.equal(loss(0), loss(1-k));
    assert.ok(loss(1) > 0 && loss(1) < loss(0));
  }
});
test('central depth agrees with the analytical radial integral, to within 5 ppm', () => {
  for (const k of [.05,.1,.2]) {
    for (const u of [.25,.6,.95]) {
      const exact = ((1-u)*k*k + 2*u/3 * (1 - (1-k*k)**1.5)) / (1-u/3);
      assert.ok(Math.abs(transitModel(k,u)(0) - exact) < 5e-6);
    }
  }
});
test('the sampled curve agrees with fine quadrature to within 10 ppm', () => {
  for (const k of [.05,.1,.2]) {
    const loss = transitModel(k);
    const precise = transitModel(k,.6,2048);
    for (let i=0;i<=100;i++) {
      const x = 1.35 * i / 100;
      assert.ok(Math.abs(loss(x) - precise(x)) < 1e-5);
    }
  }
});
test('malformed geometry is not reported as a physical flux', () => {
  for (const k of [NaN,0,-1,1,Infinity]) assert.throws(() => transitModel(k), RangeError);
  for (const u of [NaN,-1,1.001,Infinity]) assert.throws(() => transitModel(.1,u), RangeError);
  for (const n of [1.5,0,4097]) assert.throws(() => transitModel(.1,.6,n), RangeError);
  assert.throws(() => transitModel(.1)(NaN), RangeError);
});
