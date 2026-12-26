// Сводка персонажа GURPS и АвПП: деньги, вес с уровнем нагрузки и названия частей тела. Общая для вида листа «Инвентарь»
// (sheet-gurps-inv.js), окна профессий, сумок, бокового быстрого листа и сводки в меню (app-menu.js): маленький модуль,
// чтобы меню и сумки не тянули при запуске весь вид «Инвентарь» (аудит 7, 20.12.2026).
// VTT Workshop © Sardor Isakhodjaev
import { esc, icon } from './util.js';
import { PARTS } from './gurps-gear-kind.js';

// уровни нагрузки — по русскому изданию «GURPS 4е», с. 17 (таблица «Базового груза и Нагрузки»; «Сверхтяжелая» — как в тексте, с. 355)
export const ENC_RU = ['нет', 'легкая', 'средняя', 'тяжелая', 'сверхтяжелая'];
// названия частей тела в подсказке — как у фильтров лавки (gurps-gear-kind.js PARTS)
export const locRu = l => (PARTS.find(([, , L]) => L.includes(l)) || [])[1] || l;
// деньги и вес с уровнем нагрузки — верхняя строка вида «Инвентарь» и окна профессий (prof-win.js)
export const wvMoney = (G, S, D) =>
  G.mrule(S)
    ? G.coins(Number(D.money) || 0)
    : '$' + (Math.round(((Number(D.money) || 0) + (G.Purse ? G.Purse.sum(D) : 0)) * 100) / 100).toLocaleString('ru-RU');
export function wvLoad(G, S, D, c) {
  const lim = c.bl * [1, 2, 3, 6, 10][Math.min(4, c.enc)];
  return `<span class="wv-tb${c.enc >= 3 ? ' bad' : ''}" data-tip="Вес с собой и предел текущей нагрузки (Basic Set, с. 17): базовый груз ${esc(
    G.wf(S, D, c.bl)
  )} × 1, 2, 3, 6, 10">${icon('u-weight')}<b>${esc(G.wf(S, D, c.wt ?? 0))}</b><small>/ ${esc(G.wf(S, D, lim))}</small><small>нагрузка: ${ENC_RU[c.enc]} (${c.enc})${
    c.enc ? `, ход ×${String([1, 0.8, 0.6, 0.4, 0.2][c.enc]).replace('.', ',')}` : ''
  }</small></span>`;
}
// вид «Инвентарь»: сумма-кнопка в верхней строке и панель денег под ней; закрывают панель крестик, Esc и сама сумма
export const wvMoneyBtn = (G, S, D, open) =>
  `<button type="button" class="wv-tb" data-wvmoney="1" aria-expanded="${open}" data-tip="Деньги: нажми, чтобы ${open ? 'закрыть' : 'изменить'}">${icon('u-coins')}<b>${esc(wvMoney(G, S, D))}</b></button>`;
export const wvMoneyBox = (G, S, D) =>
  `<div class="wv-money">${G.moneyHtml(S, D, 'Деньги')}<button type="button" class="wv-cx" data-wvmoney="1" data-tip="Закрыть (Esc)" aria-label="Закрыть деньги">×</button></div>`;
