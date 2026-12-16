import { G$ } from './reg.js';
import { esc, icon } from './util.js';
// Общее для мастеров «Создания» всех систем (0.043): итог проверки и отметки шагов.
// - Проверки движков (validate) пишут условие в утвердительной форме («У персонажа есть имя»). Для невыполненного
//   условия здесь — понятная формулировка («Нет имени»), чтобы рядом с красным крестиком не стояло «есть».
// - «Потрачено 0 из 150», «0 из 27» при незаполненном шаге — не «готово», а «еще не начато» (серый кружок).
// - Невыполненный пункт итога — кнопка: переход к шагу, где это исправляется.
// - Шаг отмечается зеленым, только если на нем уже побывали (у каждого персонажа — свой список, до закрытия приложения).
// VTT Workshop © Sardor Isakhodjaev

// утвердительная форма → что не так
const NEG = [
  [/^У персонажа есть имя$/, 'Нет имени'],
  [/^Выбрана раса$/, 'Раса не выбрана'],
  [/^Выбран класс$/, 'Класс не выбран'],
  [/^Выбран вид$/, 'Вид не выбран'],
  [/^Выбрана предыстория$/, 'Предыстория не выбрана'],
  [/^Выбрано наследие$/, 'Наследие не выбрано'],
  [/^Выбран народ$/, 'Народ не выбран'],
  [/^Выбран знак( рождения)?$/, 'Знак рождения не выбран'],
  [/^Выбор класса сделан$/, 'Выбор класса не сделан'],
  [/^Названия черт уточнены$/, 'Названия черт не уточнены'],
  [/^Специализации указаны$/, 'Специализации не указаны'],
];
function failText(x) {
  const t = String((x && x.text) || '');
  if (!x || x.ok) return t;
  // общий перевод проверок (rules.js problemText), затем свои формулировки мастеров
  const pt = G$.Rules && G$.Rules.problemText ? G$.Rules.problemText(t) : t;
  if (pt !== t) return pt;
  for (const [re, s] of NEG) if (re.test(t)) return s;
  // «Класс «…» доступен расе «…»» → «недоступен»
  return t.replace(/ доступен /, ' недоступен ');
}
// выполнено, но еще ничего не сделано: «потрачено 0 из 150», «0 из 27»
const pending = x => !!(x && x.ok && /(^|[\s:])(потрачено )?0 из \d+/.test(String(x.text || '')));
// пункт итога: ok — галочка, pending — кружок «не начато», bad — кнопка перехода к шагу
function sumItem(x, goStep) {
  if (pending(x))
    return `<li class="todo">${icon('u-info')} ${esc(String(x.text).replace(/^Очки в пределах: /, 'Очки еще не распределены: '))}</li>`;
  if (x.ok) return `<li class="ok">${icon('check')} ${esc(x.text)}</li>`;
  const st = goStep ? goStep(x.step) : x.step;
  return st
    ? `<li class="bad"><button type="button" class="wz-fix" data-step="${esc(st)}" data-tip="Перейти к шагу и исправить">${icon('close')} ${esc(failText(x))}<span class="wz-fix-go" aria-hidden="true">→</span></button></li>`
    : `<li class="bad">${icon('close')} ${esc(failText(x))}</li>`;
}
// список итога: сначала то, что надо исправить, затем «не начато», затем выполненное
function sumList(checks, goStep, cls = 'wz-list') {
  const rank = x => (x.ok ? (pending(x) ? 1 : 2) : 0),
    L = checks.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]);
  return `<ul class="${cls}">${L.map(([x]) => sumItem(x, goStep)).join('')}</ul>`;
}
// посещенные шаги: зеленая отметка только у них
const SEEN = new Map();
function seen(c, step) {
  const k = (c && c.id) || '';
  if (!SEEN.has(k)) SEEN.set(k, new Set());
  const s = SEEN.get(k);
  if (step) s.add(step);
  return s;
}
// класс отметки шага: ok — побывали и все верно; todo — еще не открывали
function stepCls(c, id, ok) {
  if (id === 'done') return '';
  const was = seen(c).has(id);
  return ok && was ? ' ok' : was ? '' : ' unseen';
}
// поиск в мастере (поле .gq): перерисовать и вернуть курсор в новое поле поиска (общее для D&D и PF2e)
// перерисовка асинхронная: ждем новое поле (до 90 кадров) — лист может перерисоваться не один раз; если фокус ушел со страницы — вернуть в поле поиска
const keepQ = (root, t, wst, rerender) => {
  const p0 = t.selectionStart,
    atEnd = p0 === t.value.length;
  rerender();
  let n = 0;
  const back = () => {
    const g = (root.isConnected ? root : document).querySelector('.gq'),
      a = document.activeElement;
    if (g && g.isConnected && a !== g && (!a || a === document.body || !a.isConnected || a === t)) {
      if (g.value !== wst.q) g.value = wst.q;
      const p = atEnd ? g.value.length : Math.min(p0, g.value.length);
      g.focus();
      g.setSelectionRange(p, p);
    }
    if (n++ < 90) requestAnimationFrame(back);
  };
  requestAnimationFrame(back);
};
export { failText, pending, sumItem, sumList, seen, stepCls, keepQ };
