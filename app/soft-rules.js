import { G$, reg } from './reg.js';
import { askOk, toast } from './util.js';
// «Правила предупреждают, но ничего не запрещают»: любое поле, запись, уровень, очки, количество и производное правятся свободно
// в любой момент (создание и игра). Нарушение правил — мягкое предупреждение, а не отказ и не откат введенного.
// Строгость (настройка «Строгость правил» в «Удобствах» и у каждого персонажа в окне «Проверка правил»):
//   soft   — по умолчанию: сделал, показал короткое сообщение «не по правилам, но так можно», в листе — бейдж с замечаниями;
//   strict — перед нарушением спрашивает «Все равно?» (кнопка действия), отказ — просто не делать;
//   off    — ничего не проверять и не говорить (замечаний нет ни в бейдже, ни в окне).
// Замки шаблона расы и класса и пределы (недостатки, причуды, потолок очков в навыке) — только подсказка, с кнопкой «Все равно»
// или «Отвязать от шаблона», никогда не глухой запрет.
// VTT Workshop © Sardor Isakhodjaev
const MODES = {
  soft: 'Мягко',
  strict: 'Строго',
  off: 'Выкл',
};
const mode = c => {
  const own = c && c.data && c.data.rulesMode;
  if (own && MODES[own]) return own;
  const g = G$.Qol && G$.Qol.get && G$.Qol.get('rulesMode');
  return MODES[g] ? g : 'soft';
};
// c — персонаж (запись), text — что не по правилам; true — делать. «Мягко» не спрашивает, только говорит
// тексты проверок движков утвердительные («У персонажа есть имя») — в сообщении формулировка проблемы
const pt = t => (G$.Rules && G$.Rules.problemText ? G$.Rules.problemText(t) : String(t));
async function ok(c, text, okText = 'Продолжить') {
  const m = mode(c);
  text = pt(text);
  if (m === 'off') return true;
  if (m === 'strict') return askOk(`${String(text).replace(/[.\s]+$/, '')}. Продолжить?`, okText);
  toast(`${text} Не по правилам.`);
  return true;
}
// то же без вопроса (синхронные места): строго — тоже только сообщение, мягко — сообщение, выкл — молчит
function note(c, text) {
  if (mode(c) !== 'off') toast(`${pt(text)} Не по правилам.`);
}
// замечания проверки правил для бейджа и окна: выкл — пусто
const filter = (c, fails) => (mode(c) === 'off' ? [] : fails);
const set = (c, m) => {
  if (!c || !c.data) return;
  if (m && MODES[m]) c.data.rulesMode = m;
  else delete c.data.rulesMode;
};
// «Отвязать от шаблона»: запись остается с теми же данными, но не заменяется и не удаляется при смене расы и класса
function unlink(rec) {
  if (!rec || !rec.tpl) return false;
  rec.tplOwn = true;
  return true;
}
// подписи вариантов — как в настройках («Листы и броски» → «Правила»): что именно происходит
const LONG = {
  soft: 'Мягко — сделать и сказать',
  strict: 'Строго — сначала спросить',
  off: 'Выкл — не проверять',
};
const select = (c, attr = 'data-rmode') =>
  `<label class="f" data-tip="Мягко: изменение проходит, приложение сообщает «не по правилам». Строго: сначала спрашивает «Продолжить?». Выкл: не проверяет">Проверка правил<select ${attr}="1">${Object.keys(
    MODES
  )
    .map(k => `<option value="${k}"${mode(c) === k ? ' selected' : ''}>${LONG[k]}</option>`)
    .join('')}</select></label>`;
const Soft = { MODES, mode, ok, note, filter, set, unlink, select };
reg({ Soft: () => Soft });
export { Soft };
