import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCheckHistory,
  buildReplacementRoll,
  canApplyManekiValue,
  canGenerateManekiValue,
  hasCheckHistory,
  nextLuckyNumber,
} from '../scripts/domain.mjs';

class FakeDiceTerm {
  constructor({ number, faces, options = {} }) {
    this.total = number;
    this.faces = faces;
    this.options = options;
  }
  clone() { return new FakeDiceTerm({ number: this.total, faces: this.faces, options: this.options }); }
}

class FakeNumericTerm {
  constructor({ number, options = {} }) {
    this.total = number;
    this.options = options;
  }
  clone() { return new FakeNumericTerm({ number: this.total, options: this.options }); }
}

class FakeRoll {
  constructor(terms) { this.terms = terms; }
  clone() { return new FakeRoll(this.terms.map((term) => term.clone())); }
}

function makeCheckRoll() {
  return new FakeRoll([
    new FakeDiceTerm({ number: 4, faces: 12, options: { flavor: 'primary' } }),
    { total: 3, clone() { return { ...this }; } },
    new FakeDiceTerm({ number: 8, faces: 10, options: { flavor: 'secondary' } }),
  ]);
}

test('Lucky Seven exchanges the previous die value into the pocket', () => {
  assert.equal(nextLuckyNumber(3, 7), 3);
  assert.equal(nextLuckyNumber(12, 4), 12);
  assert.equal(nextLuckyNumber(0, 7), 7);
  assert.equal(nextLuckyNumber(13, 7), 7);
});

test('replacement freezes both check dice and changes only the chosen primary die', () => {
  const original = makeCheckRoll();
  const result = buildReplacementRoll(original, 0, 7, {
    DiceTerm: FakeDiceTerm,
    NumericTerm: FakeNumericTerm,
  });

  assert.ok(result);
  assert.equal(result.oldValue, 4);
  assert.ok(result.roll.terms[0] instanceof FakeNumericTerm);
  assert.ok(result.roll.terms[2] instanceof FakeNumericTerm);
  assert.equal(result.roll.terms[0].total, 7);
  assert.equal(result.roll.terms[2].total, 8);
  assert.equal(original.terms[0].total, 4, 'the source roll is not mutated');
  assert.equal(original.terms[2].total, 8, 'the unselected source die is not mutated');
  assert.equal(result.roll.terms[0].options.faces, 12);
});

test('replacement freezes both check dice and changes only the chosen secondary die', () => {
  const original = makeCheckRoll();
  const result = buildReplacementRoll(original, 2, 6, {
    DiceTerm: FakeDiceTerm,
    NumericTerm: FakeNumericTerm,
  });

  assert.ok(result);
  assert.equal(result.oldValue, 8);
  assert.equal(result.roll.terms[0].total, 4);
  assert.equal(result.roll.terms[2].total, 6);
  assert.ok(result.roll.terms[0] instanceof FakeNumericTerm);
  assert.ok(result.roll.terms[2] instanceof FakeNumericTerm);
});

test('replacement rejects invalid die positions, values, and malformed check dice', () => {
  const original = makeCheckRoll();
  const deps = { DiceTerm: FakeDiceTerm, NumericTerm: FakeNumericTerm };
  assert.equal(buildReplacementRoll(original, 1, 7, deps), null);
  assert.equal(buildReplacementRoll(original, 0, 0, deps), null);
  const malformed = makeCheckRoll();
  malformed.terms[2] = { total: 8 };
  assert.equal(buildReplacementRoll(malformed, 0, 7, deps), null);
});

test('Maneki Neko can save only unused Magic and Accuracy checks while its arcanum is active', () => {
  const base = {
    actorOwned: true,
    arcanumActive: true,
    logicalCheckId: 'check-1',
    usedCheckIds: [],
  };
  assert.equal(canGenerateManekiValue({ ...base, checkType: 'magic' }), true);
  assert.equal(canGenerateManekiValue({ ...base, checkType: 'accuracy' }), true);
  assert.equal(canGenerateManekiValue({ ...base, checkType: 'attack' }), false);
  assert.equal(canGenerateManekiValue({ ...base, actorOwned: false, checkType: 'magic' }), false);
  assert.equal(canGenerateManekiValue({ ...base, arcanumActive: false, checkType: 'magic' }), false);
  assert.equal(canGenerateManekiValue({ ...base, checkType: 'magic', usedCheckIds: ['check-1'] }), false);
});

test('Maneki Neko cannot be spent on its own generating check', () => {
  const base = {
    actorType: 'character',
    actorOwned: true,
    arcanumActive: true,
    storedValue: 5,
    logicalCheckId: 'check-1',
    generatedCheckIds: ['check-1'],
  };
  assert.equal(canApplyManekiValue(base), false);
  assert.equal(canApplyManekiValue({ ...base, generatedCheckIds: ['another-check'] }), true);
  assert.equal(canApplyManekiValue({ ...base, actorType: 'npc' }), false);
  assert.equal(canApplyManekiValue({ ...base, actorOwned: false }), false);
  assert.equal(canApplyManekiValue({ ...base, arcanumActive: false }), false);
  assert.equal(canApplyManekiValue({ ...base, storedValue: null }), false);
});

test('Maneki Neko check history is de-duplicated and bounded to the latest five IDs', () => {
  let history = ['a', 'b', 'c', 'd', 'e'];
  history = appendCheckHistory(history, 'c', 5);
  assert.deepEqual(history, ['a', 'b', 'd', 'e', 'c']);
  history = appendCheckHistory(history, 'f', 5);
  assert.deepEqual(history, ['b', 'd', 'e', 'c', 'f']);
  assert.equal(hasCheckHistory(history, 'f', 5), true);
  assert.equal(hasCheckHistory(history, 'a', 5), false);
  assert.deepEqual(appendCheckHistory(null, 'first', 5), ['first']);
});