import { CHECK_DIE_INDICES, MAX_CHECK_HISTORY } from './constants.mjs';

export function isValidGameNumber(value) {
  return Number.isInteger(value) && value >= 1 && value <= 12;
}

export function nextLuckyNumber(replacedDieValue, currentLuckyNumber) {
  return isValidGameNumber(replacedDieValue) ? replacedDieValue : currentLuckyNumber;
}

export function normalizeCheckHistory(history, maximum = MAX_CHECK_HISTORY) {
  if (!Array.isArray(history) || maximum < 1) return [];
  return history.slice(-maximum);
}

export function appendCheckHistory(history, checkId, maximum = MAX_CHECK_HISTORY) {
  const recent = normalizeCheckHistory(history, maximum);
  if (!checkId) return recent;
  return [...recent.filter((storedId) => storedId !== checkId), checkId].slice(-maximum);
}

export function hasCheckHistory(history, checkId, maximum = MAX_CHECK_HISTORY) {
  return Boolean(checkId) && normalizeCheckHistory(history, maximum).includes(checkId);
}

export function canGenerateManekiValue({ actorOwned, arcanumActive, checkType, logicalCheckId, usedCheckIds }) {
  return Boolean(
    actorOwned &&
    arcanumActive &&
    ['magic', 'accuracy'].includes(checkType) &&
    !hasCheckHistory(usedCheckIds, logicalCheckId)
  );
}

export function canApplyManekiValue({ actorType, actorOwned, arcanumActive, storedValue, logicalCheckId, generatedCheckIds }) {
  return Boolean(
    actorType === 'character' &&
    actorOwned &&
    arcanumActive &&
    isValidGameNumber(storedValue) &&
    !hasCheckHistory(generatedCheckIds, logicalCheckId)
  );
}

/**
 * Freeze both Project FU check dice and replace only the chosen one.
 * This is intentionally pure apart from Roll.clone() and the injected term classes.
 */
export function buildReplacementRoll(oldRoll, selectedIndex, replacementValue, { DiceTerm, NumericTerm }) {
  if (!oldRoll || !CHECK_DIE_INDICES.includes(selectedIndex) || !isValidGameNumber(replacementValue)) {
    return null;
  }

  for (const dieIndex of CHECK_DIE_INDICES) {
    const sourceTerm = oldRoll.terms?.[dieIndex];
    if (!(sourceTerm instanceof DiceTerm) && !(sourceTerm instanceof NumericTerm)) return null;
  }

  const roll = oldRoll.clone();
  let oldValue = null;

  for (const dieIndex of CHECK_DIE_INDICES) {
    const sourceTerm = oldRoll.terms[dieIndex];
    const fixedValue = dieIndex === selectedIndex ? replacementValue : sourceTerm.total;
    const options = { ...(sourceTerm.options ?? {}) };
    if (sourceTerm instanceof DiceTerm) options.faces = sourceTerm.faces;
    roll.terms[dieIndex] = new NumericTerm({ number: fixedValue, options });
    if (dieIndex === selectedIndex) oldValue = sourceTerm.total;
  }

  if (!Number.isInteger(oldValue)) return null;
  return { roll, oldValue };
}