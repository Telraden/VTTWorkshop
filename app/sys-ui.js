// Реестр экранов систем (аудит 4, п. 3): правила (движок GURPS4, DND, PF2, FOM2) отдельно, окна и листы — здесь.
// Модуль экрана регистрирует себя сам: SysUi.register('gurps4', { sheet, wizard, recEdit, … });
// приложение берет нужное по движку системы: SysUi.of(S).sheet, SysUi.of(S).wizard. АвПП — движок gurps4.
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';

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
reg({ SysUi: () => SysUi, sysCap: () => sysCap });
