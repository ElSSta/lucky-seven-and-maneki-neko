import {
  MODULE_ID,
  SYSTEM_ID,
  CHECK_FLAG,
  CHECK_ORIGIN_FLAG,
  FLAGS,
  CHECK_DIE_INDICES,
} from './constants.mjs';
import { buildReplacementRoll } from './domain.mjs';
import {
  mergeChatCardDecorations,
  queueChatCardDecorations,
} from './chat-card-decorations.mjs';

const { DiceTerm, NumericTerm } = foundry.dice.terms;

export function getControlledTokens() {
  return globalThis.canvas?.tokens?.controlled ?? [];
}

export function getMessageById(messageId) {
  if (!messageId) return null;
  return game.messages?.get(messageId) ?? null;
}

export function getCheck(message) {
  if (!(message instanceof ChatMessage)) return null;
  return message.getFlag(SYSTEM_ID, CHECK_FLAG) ?? null;
}

export function getLogicalCheckId(message, check) {
  return message?.getFlag(MODULE_ID, CHECK_ORIGIN_FLAG) ?? check?.id ?? null;
}

export function resolveActor(uuid) {
  if (!uuid) return null;
  try {
    const document = fromUuidSync(uuid);
    if (document instanceof Actor) return document;
  } catch (error) {
    console.warn(`[${MODULE_ID}] Could not resolve check actor UUID`, uuid, error);
  }
  if (uuid.startsWith('Actor.')) return game.actors?.get(uuid.slice('Actor.'.length)) ?? null;
  return null;
}

export function getCheckRoll(check) {
  if (!check?.roll) return null;
  return check.roll instanceof Roll ? check.roll : Roll.fromData(check.roll);
}

export function getCheckDice(check) {
  const roll = getCheckRoll(check);
  if (!roll) return [];

  const build = (index, labelKey, attribute, selected) => {
    const term = roll.terms?.[index];
    if (!(term instanceof DiceTerm) && !(term instanceof NumericTerm)) return null;
    return {
      index,
      label: game.i18n.localize(labelKey),
      value: term.total,
      faces: term.faces ?? term.options?.faces ?? null,
      attribute: attribute ?? '',
      selected,
    };
  };

  return [
    build(CHECK_DIE_INDICES[0], 'LSMN.DicePrimary', check.primary?.attribute, true),
    build(CHECK_DIE_INDICES[1], 'LSMN.DiceSecondary', check.secondary?.attribute, false),
  ].filter(Boolean);
}

export async function replaceCheckDie(check, messageId, index, value, decoration = null) {
  const checksApi = game.projectfu?.Checks;
  if (typeof checksApi?.modifyCheck !== 'function') {
    throw new Error('Project FU API game.projectfu.Checks.modifyCheck is unavailable');
  }

  const original = getMessageById(messageId);
  const logicalCheckId = getLogicalCheckId(original, check);
  const decorations = mergeChatCardDecorations(
    original?.getFlag(MODULE_ID, FLAGS.CHAT_CARD_DECORATIONS),
    decoration ? [decoration] : []
  );

  let createdMessage = null;
  const captureId = Hooks.on('createChatMessage', (message) => {
    if (createdMessage) return;
    const createdCheck = message.getFlag(SYSTEM_ID, CHECK_FLAG);
    if (!createdCheck) return;
    if (createdCheck.actorUuid !== check.actorUuid) return;
    if (createdCheck.type !== check.type) return;
    if (check.itemUuid && createdCheck.itemUuid !== check.itemUuid) return;
    if ((message.author?.id ?? message.user?.id) !== game.user.id) return;

    createdMessage = message;
    if (decorations.length) queueChatCardDecorations(message, decorations);
  });

  let oldValue = null;
  let applied = false;

  try {
    await checksApi.modifyCheck(check.id, (result) => {
      const oldRoll = result.roll instanceof Roll ? result.roll : Roll.fromData(result.roll);
      const replacement = buildReplacementRoll(oldRoll, index, value, { DiceTerm, NumericTerm });
      if (!replacement) return false;
      oldValue = replacement.oldValue;
      applied = true;
      return { roll: replacement.roll };
    });
  } finally {
    Hooks.off('createChatMessage', captureId);
  }

  if (!applied) return { applied: false, oldValue, inPlace: false };

  if (createdMessage) {
    if (logicalCheckId) {
      await createdMessage.setFlag(MODULE_ID, CHECK_ORIGIN_FLAG, logicalCheckId);
    }
    if (decorations.length) {
      try {
        await createdMessage.setFlag(MODULE_ID, FLAGS.CHAT_CARD_DECORATIONS, decorations);
      } catch (error) {
        console.error(`[${MODULE_ID}] Could not save chat-card decoration metadata`, error);
      }
    }
  } else if (decorations.length) {
    console.warn(`[${MODULE_ID}] Modified check was created without a captured ChatMessage; its decoration could not be saved.`);
  }

  return { applied: true, oldValue, inPlace: false };
}

export async function promptDieSelection({ title, dice, noteLabel, noteValue }) {
  if (!dice.length) return null;

  const templatePath = `modules/${MODULE_ID}/templates/dialog/select-die.hbs`;
  const content = await foundry.applications.handlebars.renderTemplate(templatePath, {
    chooseLabel: game.i18n.localize('LSMN.DialogChooseDie'),
    noteLabel,
    noteValue,
    dice,
  });

  const dialogV2 = foundry.applications?.api?.DialogV2;
  if (typeof dialogV2?.prompt !== 'function') {
    throw new Error('Foundry V14 DialogV2.prompt is unavailable');
  }

  const selected = await dialogV2.prompt({
    window: { title },
    label: game.i18n.localize('LSMN.ButtonOK'),
    content,
    classes: ['projectfu', 'unique-dialog', 'backgroundstyle', 'lsmn-die-dialog'],
    ok: {
      callback: (_event, _button, dialog) => {
        const input = dialog.element.querySelector('input[name="dieIndex"]:checked');
        return input ? Number(input.value) : false;
      },
    },
    rejectClose: false,
  });

  return typeof selected === 'number' ? selected : null;
}