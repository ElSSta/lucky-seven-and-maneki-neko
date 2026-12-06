import {
  MODULE_ID,
  SETTINGS,
  LUCKY_SEVEN_FUID,
  LUCKY_SEVEN_DEFAULT_POCKET,
  DECORATIONS,
} from '../constants.mjs';
import { isValidGameNumber, nextLuckyNumber } from '../domain.mjs';
import {
  getCheck,
  getCheckDice,
  getMessageById,
  getControlledTokens,
  promptDieSelection,
  replaceCheckDie,
} from '../check-helpers.mjs';

export const LuckySeven = {
  isEnabled() {
    return game.settings.get(MODULE_ID, SETTINGS.ENABLED) !== false &&
      game.settings.get(MODULE_ID, SETTINGS.LUCKY_SEVEN_ENABLED) !== false;
  },

  _getSkill(actor) {
    if (!actor) return null;

    let candidates = [];
    try {
      if (typeof actor.getItemsByFuid === 'function') {
        candidates = actor.getItemsByFuid(LUCKY_SEVEN_FUID) ?? [];
      }
    } catch (error) {
      console.warn(`[${MODULE_ID}][Lucky Seven] getItemsByFuid lookup failed`, error);
    }

    if (!candidates.length) {
      const allItems = typeof actor.allItems === 'function'
        ? Array.from(actor.allItems())
        : Array.from(actor.items?.contents ?? actor.items ?? []);
      candidates = allItems.filter((item) => item?.system?.fuid === LUCKY_SEVEN_FUID);
    }

    return candidates.find((item) => {
      const level = Number(item.system?.level?.value ?? item.system?.level ?? 0);
      return item.system?.fuid === LUCKY_SEVEN_FUID && level >= 1;
    }) ?? null;
  },

  _hasSkill(actor) {
    return Boolean(this._getSkill(actor));
  },

  _getSelectedActor() {
    const controlledTokens = getControlledTokens();
    if (controlledTokens.length !== 1) return null;
    const actor = controlledTokens[0]?.actor;
    return actor?.isOwner ? actor : null;
  },

  getPocket(actor) {
    const current = this._getSkill(actor)?.system?.rp?.current;
    return isValidGameNumber(current) ? current : LUCKY_SEVEN_DEFAULT_POCKET;
  },

  async setPocket(actor, value) {
    if (!isValidGameNumber(value)) throw new Error('Lucky Number must be an integer from 1 to 12');
    const skill = this._getSkill(actor);
    if (!skill) throw new Error('Actor does not have Lucky Seven at level 1');
    await skill.update({ 'system.rp.current': value });
  },

  _resolveContext(target) {
    const card = target?.closest?.('[data-message-id]') ?? target;
    const messageId = card?.dataset?.messageId;
    if (!messageId) return {};
    const message = getMessageById(messageId);
    if (!message) return {};
    const check = getCheck(message);
    return check ? { message, check } : { message };
  },

  _addContextMenuEntry(_application, menuItems) {
    menuItems.unshift({
      label: game.i18n.localize('LSMN.ContextMenuLuckySeven'),
      icon: '<i class="fa-solid fa-dice"></i>',
      group: MODULE_ID,
      visible: (target) => {
        const { message, check } = this._resolveContext(target);
        const selectedActor = this._getSelectedActor();
        return this.isEnabled() && Boolean(message?.isRoll && check?.roll && selectedActor && this._hasSkill(selectedActor));
      },
      onClick: (_event, target) => this._onUseLuckySeven(target),
    });
  },

  async _onUseLuckySeven(target) {
    if (!this.isEnabled()) return;
    const { message, check } = this._resolveContext(target);
    const owner = this._getSelectedActor();
    if (!message?.isRoll || !check || !owner || !this._hasSkill(owner)) return;

    const pocket = this.getPocket(owner);
    const dice = getCheckDice(check);
    if (!dice.length) {
      ui.notifications.warn(game.i18n.localize('LSMN.WarningNoDice'));
      return;
    }

    let index;
    try {
      index = await promptDieSelection({
        title: game.i18n.localize('LSMN.DialogLuckySevenTitle'),
        dice,
        noteLabel: game.i18n.localize('LSMN.PocketLabel'),
        noteValue: pocket,
      });
    } catch (error) {
      console.error(`[${MODULE_ID}] Could not open Lucky Seven die selection`, error);
      ui.notifications.error(game.i18n.localize('LSMN.ErrorDialog'));
      return;
    }
    if (index === null || !this.isEnabled()) return;

    const currentOwner = this._getSelectedActor();
    if (currentOwner?.uuid !== owner.uuid || !this._hasSkill(currentOwner)) return;
    const currentPocket = this.getPocket(currentOwner);

    let result;
    try {
      result = await replaceCheckDie(check, message.id, index, currentPocket, DECORATIONS.LUCKY_SEVEN);
    } catch (error) {
      console.error(`[${MODULE_ID}] Lucky Seven failed`, error);
      ui.notifications.error(game.i18n.localize('LSMN.ErrorApply'));
      return;
    }
    if (!result.applied) {
      ui.notifications.warn(game.i18n.localize('LSMN.WarningNoDice'));
      return;
    }

    const nextValue = nextLuckyNumber(result.oldValue, currentPocket);
    if (nextValue !== currentPocket) {
      try {
        await this.setPocket(currentOwner, nextValue);
      } catch (error) {
        console.error(`[${MODULE_ID}] Lucky Seven resource update failed`, error);
        ui.notifications.error(game.i18n.localize('LSMN.ErrorSave'));
        return;
      }
    }

    ui.notifications.info(game.i18n.format('LSMN.NotificationLuckySevenApplied', {
      old: result.oldValue,
      new: currentPocket,
    }));
    if (!result.inPlace) ui.notifications.warn(game.i18n.localize('LSMN.NotificationNewMessage'));
  },
};