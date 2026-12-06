import {
  MODULE_ID,
  SETTINGS,
  MANEKI_NEKO_FUID,
  MANEKI_NEKO_PROGRESS_ID,
  FLAGS,
  DECORATIONS,
} from '../constants.mjs';
import { canGenerateManekiValue, canApplyManekiValue, appendCheckHistory, isValidGameNumber } from '../domain.mjs';
import {
  getCheck,
  getCheckDice,
  getLogicalCheckId,
  getMessageById,
  getControlledTokens,
  promptDieSelection,
  replaceCheckDie,
  resolveActor,
} from '../check-helpers.mjs';

export const ManekiNeko = {
  isEnabled() {
    return game.settings.get(MODULE_ID, SETTINGS.ENABLED) !== false &&
      game.settings.get(MODULE_ID, SETTINGS.MANEKI_NEKO_ENABLED) !== false;
  },

  _findArcanum(actor) {
    if (!actor) return null;
    try {
      if (typeof actor.getItemsByFuid === 'function') {
        const found = actor.getItemsByFuid(MANEKI_NEKO_FUID, 'classFeature')
          .find((item) => item.system?.fuid === MANEKI_NEKO_FUID);
        if (found) return found;
      }
    } catch (error) {
      console.warn(`[${MODULE_ID}][Maneki Neko] getItemsByFuid lookup failed; using allItems fallback`, error);
    }

    const items = typeof actor.allItems === 'function'
      ? [...actor.allItems()]
      : Array.from(actor.items?.contents ?? actor.items ?? []);
    return items.find((item) => item.system?.fuid === MANEKI_NEKO_FUID) ?? null;
  },

  _getProgress(actor) {
    const progress = this._findArcanum(actor)?.getProgress?.();
    return progress?.id === MANEKI_NEKO_PROGRESS_ID ? progress : null;
  },

  _isArcanumActive(actor) {
    const arcanum = this._findArcanum(actor);
    return Boolean(arcanum && actor.system?.equipped?.arcanum === arcanum.id);
  },

  getStored(actor) {
    const current = this._getProgress(actor)?.current;
    return isValidGameNumber(current) ? current : null;
  },

  async setStored(actor, value) {
    if (!Number.isInteger(value) || value < 0 || value > 12) {
      throw new Error('Meowgic Number must be an integer from 0 to 12');
    }
    const progress = this._getProgress(actor);
    const progressDocument = progress?.parent?.parent;
    if (!progress || !progressDocument || typeof progressDocument.update !== 'function') {
      throw new Error('Could not resolve Maneki Neko progress document');
    }

    // Project FU 5.x exposes Actor.updateProgress. Prefer the system API so
    // the arcanum track follows the system's own update/clamping behaviour.
    if (typeof actor.updateProgress === 'function') {
      const step = Number(progress.step ?? 1);
      const delta = value - progress.current;
      if (!Number.isFinite(step) || step <= 0 || !Number.isInteger(delta / step)) {
        throw new Error('Maneki Neko progress cannot be changed by an exact number of system steps');
      }
      await actor.updateProgress(MANEKI_NEKO_PROGRESS_ID, delta / step);
    } else {
      // Compatibility fallback for Project FU builds that expose the track
      // but do not implement Actor.updateProgress.
      await progressDocument.update({ 'system.rules.progress.current': value });
    }

    const updated = this._getProgress(actor)?.current;
    if (updated !== value) {
      throw new Error(`Maneki Neko progress update did not persist (expected ${value}, received ${updated})`);
    }
  },

  _getCheckHistory(actor, flag) {
    if (typeof actor?.getFlag !== 'function') return [];
    const history = actor.getFlag(MODULE_ID, flag);
    return Array.isArray(history) ? history.slice(-5) : [];
  },

  async _rememberCheck(actor, flag, checkId) {
    if (!checkId) return;
    const rawHistory = actor.getFlag(MODULE_ID, flag);
    const nextHistory = appendCheckHistory(rawHistory, checkId, 5);
    const previous = Array.isArray(rawHistory) ? rawHistory : [];
    if (previous.length === nextHistory.length && previous.every((id, index) => id === nextHistory[index])) return;
    await actor.setFlag(MODULE_ID, flag, nextHistory);
  },

  _hasUsableStoredValue(actor) {
    return Boolean(
      actor?.type === 'character' &&
      actor.isOwner &&
      this._isArcanumActive(actor) &&
      this.getStored(actor) !== null
    );
  },

  _getSelectedActor() {
    const controlledTokens = getControlledTokens();
    if (controlledTokens.length !== 1) return null;
    const actor = controlledTokens[0]?.actor;
    return actor?.type === 'character' && actor.isOwner ? actor : null;
  },

  _canGenerateFromCheck(actor, check, message) {
    const logicalCheckId = getLogicalCheckId(message, check);
    return canGenerateManekiValue({
      actorOwned: Boolean(actor?.isOwner),
      arcanumActive: this._isArcanumActive(actor),
      checkType: check?.type,
      logicalCheckId,
      usedCheckIds: this._getCheckHistory(actor, FLAGS.MANEKI_NEKO_USED_CHECKS),
    });
  },

  _canApplyToCheck(owner, check, message) {
    const logicalCheckId = getLogicalCheckId(message, check);
    return canApplyManekiValue({
      actorType: owner?.type,
      actorOwned: Boolean(owner?.isOwner),
      arcanumActive: this._isArcanumActive(owner),
      storedValue: this.getStored(owner),
      logicalCheckId,
      generatedCheckIds: this._getCheckHistory(owner, FLAGS.MANEKI_NEKO_GENERATED_CHECKS),
    });
  },

  _resolveContext(target) {
    const card = target?.closest?.('[data-message-id]') ?? target;
    const messageId = card?.dataset?.messageId;
    if (!messageId) return {};
    const message = getMessageById(messageId);
    if (!message) return {};
    const check = getCheck(message);
    if (!check) return { message };
    return { message, check, checkActor: resolveActor(check.actorUuid) };
  },

  _addContextMenuEntries(_application, menuItems) {
    menuItems.unshift({
      label: game.i18n.localize('LSMN.ContextMenuManekiSave'),
      icon: '<i class="fa-solid fa-cat"></i>',
      group: MODULE_ID,
      visible: (target) => {
        const { message, check, checkActor } = this._resolveContext(target);
        const selectedActor = this._getSelectedActor();
        return Boolean(
          this.isEnabled() &&
          message?.isRoll &&
          check?.roll &&
          selectedActor?.uuid === checkActor?.uuid &&
          this._canGenerateFromCheck(selectedActor, check, message)
        );
      },
      onClick: (_event, target) => this._onSave(target),
    });

    menuItems.unshift({
      label: game.i18n.localize('LSMN.ContextMenuManekiApply'),
      icon: '<i class="fa-solid fa-paw"></i>',
      group: MODULE_ID,
      visible: (target) => {
        const { message, check } = this._resolveContext(target);
        if (!this.isEnabled() || !message?.isRoll || !check?.roll) return false;
        return this._canApplyToCheck(this._getSelectedActor(), check, message);
      },
      onClick: (_event, target) => this._onApply(target),
    });
  },

  async _onSave(target) {
    if (!this.isEnabled()) return;
    const { message, check, checkActor } = this._resolveContext(target);
    const selectedActor = this._getSelectedActor();
    if (
      !check ||
      selectedActor?.uuid !== checkActor?.uuid ||
      !this._canGenerateFromCheck(selectedActor, check, message)
    ) return;

    const dice = getCheckDice(check);
    if (!dice.length) {
      ui.notifications.warn(game.i18n.localize('LSMN.WarningNoDice'));
      return;
    }

    let index;
    try {
      index = await promptDieSelection({
        title: game.i18n.localize('LSMN.DialogManekiSaveTitle'),
        dice,
      });
    } catch (error) {
      console.error(`[${MODULE_ID}] Could not open Maneki Neko save dialog`, error);
      ui.notifications.error(game.i18n.localize('LSMN.ErrorDialog'));
      return;
    }
    if (index === null || !this.isEnabled()) return;

    const currentSelectedActor = this._getSelectedActor();
    if (
      currentSelectedActor?.uuid !== selectedActor.uuid ||
      !this._canGenerateFromCheck(currentSelectedActor, check, message)
    ) return;

    const die = dice.find((entry) => entry.index === index);
    if (!die) return;
    const logicalCheckId = getLogicalCheckId(message, check);

    try {
      await this.setStored(currentSelectedActor, die.value);
      await this._rememberCheck(currentSelectedActor, FLAGS.MANEKI_NEKO_GENERATED_CHECKS, logicalCheckId);
    } catch (error) {
      console.error(`[${MODULE_ID}] Maneki Neko save failed`, error);
      ui.notifications.error(game.i18n.localize('LSMN.ErrorSave'));
      return;
    }

    ui.notifications.info(game.i18n.format('LSMN.NotificationSaved', { value: die.value }));
  },

  async _onApply(target) {
    if (!this.isEnabled()) return;
    const { message, check } = this._resolveContext(target);
    if (!message?.isRoll || !check) return;

    const owner = this._getSelectedActor();
    if (!this._canApplyToCheck(owner, check, message)) {
      ui.notifications.warn(game.i18n.localize('LSMN.WarningCannotApplyToGeneratedCheck'));
      return;
    }

    const storedValue = this.getStored(owner);
    const logicalCheckId = getLogicalCheckId(message, check);
    const dice = getCheckDice(check);
    if (!dice.length) {
      ui.notifications.warn(game.i18n.localize('LSMN.WarningNoDice'));
      return;
    }

    let index;
    try {
      index = await promptDieSelection({
        title: game.i18n.localize('LSMN.DialogManekiApplyTitle'),
        dice,
        noteLabel: game.i18n.localize('LSMN.StoredValueLabel'),
        noteValue: storedValue,
      });
    } catch (error) {
      console.error(`[${MODULE_ID}] Could not open Maneki Neko apply dialog`, error);
      ui.notifications.error(game.i18n.localize('LSMN.ErrorDialog'));
      return;
    }
    if (index === null || !this.isEnabled()) return;

    const currentOwner = this._getSelectedActor();
    if (currentOwner?.uuid !== owner.uuid || !this._canApplyToCheck(currentOwner, check, message)) {
      ui.notifications.warn(game.i18n.localize('LSMN.WarningCannotApplyToGeneratedCheck'));
      return;
    }

    const currentStoredValue = this.getStored(currentOwner);
    if (currentStoredValue === null) return;

    let result;
    try {
      result = await replaceCheckDie(check, message.id, index, currentStoredValue, DECORATIONS.MANEKI_NEKO);
    } catch (error) {
      console.error(`[${MODULE_ID}] Maneki Neko apply failed`, error);
      ui.notifications.error(game.i18n.localize('LSMN.ErrorApply'));
      return;
    }
    if (!result.applied) {
      ui.notifications.warn(game.i18n.localize('LSMN.WarningNoDice'));
      return;
    }

    try {
      await this.setStored(currentOwner, 0);
      await this._rememberCheck(currentOwner, FLAGS.MANEKI_NEKO_USED_CHECKS, logicalCheckId);
    } catch (error) {
      console.error(`[${MODULE_ID}] Maneki Neko resource update failed`, error);
      ui.notifications.error(game.i18n.localize('LSMN.ErrorSave'));
      return;
    }

    ui.notifications.info(game.i18n.format('LSMN.NotificationManekiApplied', {
      old: result.oldValue,
      value: currentStoredValue,
    }));
    if (!result.inPlace) ui.notifications.warn(game.i18n.localize('LSMN.NotificationNewMessage'));
  },
};