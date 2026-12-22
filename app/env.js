// Автопроверка (браузер под управлением Playwright, navigator.webdriver). Все, что программа под ней делает иначе,
// названо здесь одним списком; в коде — Env.off('имя') или Env.test, а не своя проверка navigator.webdriver (аудит 8, С2).
// Проверка включает нужное обратно ключом, указанным в строке.
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';
const test = typeof navigator !== 'undefined' && !!navigator.webdriver;
const ls = k => {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
};
const OFF = {
  // звуки приложения: щелчки, звуки бросков, звон начала хода
  sound: () => true,
  // тур, «Что нового», автокопия при запуске; включает localStorage vtt:qolAuto = 1
  tour: () => ls('vtt:qolAuto') !== '1',
  // 3D-кубы поверх экрана; включает localStorage vtt:d3test = 1
  dice3d: () => ls('vtt:d3test') !== '1',
  // затухание окна броска, когда открыт чат
  diceFade: () => true,
  // справочники миров в лоре при первом запуске (проверки начинают с пустого лора); включает localStorage vtt-test-std
  stdLore: () => !ls('vtt:test-std'),
  // свое окно подтверждения askOk: под проверкой — системный confirm (его ловит p.on('dialog')); включает window.__ownDialogs
  ownDialogs: () => typeof window === 'undefined' || !window.__ownDialogs,
  // вопрос «Закончить бой?» и окно «После боя» на столе
  battleAsk: () => true,
};
const Env = {
  test,
  // под автопроверкой это выключено?
  off: k => test && OFF[k](),
  list: () => Object.keys(OFF),
};
// длинным модулям (table.js, util-dice.js) — через реестр: G$.Env
reg({ Env: () => Env });
export { Env };
