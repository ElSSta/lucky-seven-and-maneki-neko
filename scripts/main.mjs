import { MODULE_ID, SETTINGS } from './constants.mjs';
import { LuckySeven } from './mechanics/lucky-seven.mjs';
import { ManekiNeko } from './mechanics/maneki-neko.mjs';
import { renderChatCardDecorations } from './chat-card-decorations.mjs';

function registerSettings() {
  const settings = [
    {
      key: SETTINGS.ENABLED,
      name: 'LSMN.Settings.EnabledName',
      hint: 'LSMN.Settings.EnabledHint',
      default: true,
    },
    {
      key: SETTINGS.LUCKY_SEVEN_ENABLED,
      name: 'LSMN.Settings.LuckySevenName',
      hint: 'LSMN.Settings.LuckySevenHint',
      default: true,
    },
    {
      key: SETTINGS.MANEKI_NEKO_ENABLED,
      name: 'LSMN.Settings.ManekiNekoName',
      hint: 'LSMN.Settings.ManekiNekoHint',
      default: true,
    },
  ];

  for (const setting of settings) {
    game.settings.register(MODULE_ID, setting.key, {
      name: setting.name,
      hint: setting.hint,
      scope: 'world',
      config: true,
      type: Boolean,
      default: setting.default,
    });
  }
}

Hooks.once('init', () => {
  registerSettings();
  Hooks.on('getChatMessageContextOptions', (application, menuItems) => {
    if (!Array.isArray(menuItems)) return;
    LuckySeven._addContextMenuEntry(application, menuItems);
    ManekiNeko._addContextMenuEntries(application, menuItems);
  });
  Hooks.on('renderChatMessageHTML', renderChatCardDecorations);
  console.info(`[${MODULE_ID}] Initialized for Foundry V14 / Project FU 5.x`);
});

Hooks.once('ready', () => {
  if (game.system?.id !== 'projectfu') {
    console.error(`[${MODULE_ID}] Project FU is required. The module will remain inactive.`);
    ui.notifications?.error(game.i18n.localize('LSMN.ErrorWrongSystem'));
    return;
  }
  if (typeof game.projectfu?.Checks?.modifyCheck !== 'function') {
    console.error(`[${MODULE_ID}] Project FU Checks.modifyCheck API is unavailable.`);
    ui.notifications?.error(game.i18n.localize('LSMN.ErrorCheckApi'));
    return;
  }
  console.info(`[${MODULE_ID}] Ready`);
});