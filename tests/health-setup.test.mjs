import test from 'node:test';
import assert from 'node:assert/strict';
import { needsHealthSetup } from '../src/lib/health-period-rules.ts';

const base = { hasArchivedPage: true, setupPending: undefined, goalsReset: false, calorieReset: false, hasTargetWeight: false, hasCalorieGoal: false };

test('no archived health page: never asks', () => {
  assert.equal(needsHealthSetup({ ...base, hasArchivedPage: false, setupPending: true }), false);
});

test('explicit flag wins', () => {
  assert.equal(needsHealthSetup({ ...base, setupPending: true, hasTargetWeight: true, hasCalorieGoal: true }), true);
  assert.equal(needsHealthSetup({ ...base, setupPending: false, goalsReset: true }), false);
});

test('older page with weight goal reset: asks until a target weight exists', () => {
  assert.equal(needsHealthSetup({ ...base, goalsReset: true }), true);
  assert.equal(needsHealthSetup({ ...base, goalsReset: true, hasTargetWeight: true }), false);
});

test('older page with calorie goal reset: asks until a calorie goal exists', () => {
  assert.equal(needsHealthSetup({ ...base, calorieReset: true }), true);
  assert.equal(needsHealthSetup({ ...base, calorieReset: true, hasCalorieGoal: true }), false);
});

test('older page that kept everything: does not ask', () => {
  assert.equal(needsHealthSetup(base), false);
});
