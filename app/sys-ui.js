// Реестр экранов систем (аудит 4, п. 3): правила (движок GURPS4, DND, PF2, FOM2) отдельно, окна и листы — здесь.
// Модуль экрана регистрирует себя сам: SysUi.register('gurps4', { sheet, wizard, recEdit, … });
// приложение берет нужное по движку системы: SysUi.of(S).sheet, SysUi.of(S).wizard. АвПП — движок gurps4.
// VTT Workshop © Sardor Isakhodjaev
import { reg, G$ } from './reg.js';

const R = {};
export const SysUi = {
  register(engine, parts) {
    Object.assign((R[engine] = R[engine] || {}), parts);
  },
  get: engine => R[engine] || (R[engine] = {}),
  of: S => (S && S.engine ? SysUi.get(S.engine) : {}),
};
// Признаки возможностей системы из system.json → caps (вместо сравнения id с 'avpp'):
// coins — монеты сеттинга и перенос старых цен, classes — классы и расы сеттинга, schools — школы урона,
// crafts — ремесло по профессиям, renames — переименования вещей у прежних персонажей
export const sysCap = (S, k) => !!(S && Array.isArray(S.caps) && S.caps.includes(k));
// Синхронный список систем (id → движок, основа, признаки): заполняется при запуске из api.sysList() (SysMeta.set),
// чтобы по ch.system и по системе сцены можно было спросить «это GURPS?» и «есть ли школы урона?», не дожидаясь
// загрузки библиотеки системы. Новая надстройка над GURPS (как АвПП) получает все это из своего system.json.
// Признаки caps: coins, classes, schools, crafts, renames (см. выше) и res — ресурсы класса (мана, ярость, энергия),
// их запас и восстановление на отдыхе по месту.
const META = {};
export const SysMeta = {
  set(list) {
    for (const s of list || [])
      if (s && s.id)
        META[s.id] = {
          engine: s.engine || '',
          base: s.base || '',
          caps: Array.isArray(s.caps) ? s.caps : [],
          // книги лора сеттинга (id стандартных книг) и книга «Справочника мира» на столе
          lore: Array.isArray(s.lore) ? s.lore : [],
          loreRef: s.loreRef || '',
          name: s.name || s.id,
        };
  },
  // запасной путь — уже загруженная система (если список еще не пришел)
  get(id) {
    if (!id) return null;
    if (META[id]) return META[id];
    const S = G$.Sys && G$.Sys.peek && G$.Sys.peek(id);
    return S
      ? { engine: S.engine || '', base: S.base || '', caps: S.caps || [], lore: S.lore || [], loreRef: S.loreRef || '', name: S.name || id }
      : null;
  },
  list: () => Object.keys(META).map(id => ({ id, ...META[id] })),
};
// движок системы по id: 'gurps4' и у АвПП
export const sysEngine = id => (SysMeta.get(id) || {}).engine || '';
// система на правилах GURPS (сам GURPS и надстройки над ним)
export const gurpsy = id => sysEngine(id) === 'gurps4';
// признак системы по id
export const capOf = (id, k) => {
  const m = SysMeta.get(id);
  return !!(m && m.caps.includes(k));
};
// то же по персонажу
export const chGurps = ch => !!(ch && gurpsy(ch.system));
// вид листа GURPS и АвПП «Новый» (манекен, слоты, сетка вещей) — по умолчанию у всех (решение автора 20.12.2026);
// «Старый» (лист с вкладками) — только выбранный явно: C.view = 'tabs'. Прежнее C.view = 'witcher' — тоже «Новый»
export const sheetNew = c => !!c && c.view !== 'tabs';
// выбрать вид листа GURPS и АвПП в данных персонажа: v — «Новый» (вкладка «Инвентарь» первой), пусто — «Старый».
// Без загруженного листа (sheet-gurps.js грузится при первом открытии листа GURPS): меню, сумки и клавиши меняют вид сами
export function sheetView(c, v) {
  if (!c) return;
  if (v) {
    delete c.view;
    c.lastTab = '__inv'; // WV_INV в sheet-gurps-inv.js
  } else {
    c.view = 'tabs';
    if (c.lastTab === '__inv') delete c.lastTab;
  }
  if (sheetView.after) sheetView.after(c); // открытый лист GURPS запоминает вкладку (sheet-gurps.js)
}
export const chCap = (ch, k) => !!(ch && capOf(ch.system, k));
// система стандартной книги лора (wow → avpp)
export const sysOfLore = std => (SysMeta.list().find(m => m.lore.includes(std)) || {}).id || '';
// системы на правилах GURPS
export const gurpsSystems = () =>
  SysMeta.list()
    .filter(m => m.engine === 'gurps4')
    .map(m => m.id);
// первая система с признаком (книга сеттинга: данные АвПП, лор АвПП)
export const sysWith = k => (SysMeta.list().find(m => m.caps.includes(k)) || {}).id || '';
reg({
  SysUi: () => SysUi,
  sysCap: () => sysCap,
  SysMeta: () => SysMeta,
  sysEngine: () => sysEngine,
  gurpsy: () => gurpsy,
  capOf: () => capOf,
  chGurps: () => chGurps,
  chCap: () => chCap,
  sysWith: () => sysWith,
  sysOfLore: () => sysOfLore,
  gurpsSystems: () => gurpsSystems,
});
