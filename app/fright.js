// Проверка страха GURPS и АвПП (Basic Set, с. 360–361; как /frightcheck в GURPS Game Aid): бросок Воли с поправками,
// воля выше 13 считается за 13 («правило 14»), «Невозмутимый» проверку не делает. Провал: 3d + запас провала → итог
// по таблице (пересказ своими словами); оглушение и потеря сознания ставятся состояниями сами.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { HTM, esc, rollAny, toast } from './util.js';

// итог по таблице: [от, до, что происходит, действие]
const TABLE = [
  [4, 5, 'Оглушен на секунду, потом приходит в себя сам.', 'stun'],
  [6, 7, 'Оглушен на секунду; дальше каждую секунду — бросок чистой Воли, чтобы прийти в себя.', 'stun'],
  [8, 9, 'Оглушен на секунду; дальше каждую секунду — бросок Воли с теми же поправками, что и у проверки.', 'stun'],
  [10, 10, 'Оглушен на 1d секунд, дальше — бросок Воли с поправками каждую секунду.', 'stun'],
  [11, 11, 'Оглушен на 2d секунд, дальше — бросок Воли с поправками каждую секунду.', 'stun'],
  [12, 12, 'Тошнит: рвота (25 − ЗД) секунд, потом каждую секунду — бросок ЗД.', 'retching'],
  [13, 13, 'Новая психическая причуда, связанная с пережитым.', ''],
  [14, 15, 'Теряет 1d ЕУ и оглушен на 1d секунд.', 'stun'],
  [16, 16, 'Оглушен на 1d секунд и получает новую причуду.', 'stun'],
  [17, 17, 'Обморок на 1d минут, потом каждую минуту — бросок ЗД.', 'unconscious'],
  [18, 18, 'Обморок; сразу бросок ЗД, при провале — 1 ЕЖ от падения.', 'unconscious'],
  [19, 19, 'Глубокий обморок на 2d минут, 1 ЕЖ от падения.', 'unconscious'],
  [20, 20, 'Обморок на грани шока на 4d минут и потеря 1d ЕУ.', 'unconscious'],
  [21, 21, 'Паника на 1d минут: бессмысленные действия, потом раз в минуту — бросок чистой Воли.', ''],
  [22, 22, 'Новый бред (−10 очков).', ''],
  [23, 23, 'Новая фобия или иной психический недостаток (−10 очков).', ''],
  [24, 24, 'Заметный телесный след по решению ведущего (−15 очков физических недостатков).', ''],
  [25, 25, 'Связанный психический недостаток ухудшается на ступень самоконтроля, иначе — новый на −10.', ''],
  [26, 26, 'Обморок на 1d минут и новый бред (−10).', 'unconscious'],
  [27, 27, 'Обморок на 1d минут и новый психический недостаток (−10).', 'unconscious'],
  [28, 28, 'Легкая кома: без сознания, раз в 30 минут — бросок ЗД; 6 часов после — −2 ко всем броскам.', 'unconscious'],
  [29, 29, 'Кома на 1d часов, потом бросок ЗД; при провале — еще 1d часов.', 'unconscious'],
  [30, 30, 'Кататония на 1d дней, потом бросок ЗД; без ухода теряет ЕЖ.', 'unconscious'],
  [31, 31, 'Припадок на 1d минут, −1d ЕУ, бросок ЗД — при провале 1d ЕЖ.', 'unconscious'],
  [32, 32, 'Удар: падает, 2d ЕЖ травмы (сердце или инсульт).', 'unconscious'],
  [33, 33, 'Полная паника: может сделать что угодно; бросок Воли, чтобы прийти в себя.', ''],
  [34, 34, 'Новый бред (−15).', ''],
  [35, 35, 'Новая фобия или психический недостаток (−15).', ''],
  [36, 36, 'Тяжелый телесный след (−20 очков).', ''],
  [37, 37, 'Тяжелый телесный след (−30 очков).', ''],
  [38, 38, 'Кома (как 29) и бред (−15).', 'unconscious'],
  [39, 99, 'Кома (как 29) и психический недостаток (−15); от 40 — еще и −1 ИН навсегда.', 'unconscious'],
];
const row = n => TABLE.find(([a, b]) => n >= a && n <= b) || TABLE[0];
// поправки от черт персонажа (с. 360): Бесстрашие, Пугливость, Боевые рефлексы, Боевой паралич; Невозмутимый — без проверки
function traitMods(d) {
  const lv = n => (G$.GURPS4 && G$.GURPS4.traitLv ? G$.GURPS4.traitLv(d, n) : 0),
    out = [];
  if (lv('Fearlessness')) out.push(['Бесстрашие', lv('Fearlessness')]);
  if (lv('Fearfulness')) out.push(['Пугливость', -lv('Fearfulness')]);
  if (lv('Combat Reflexes')) out.push(['Боевые рефлексы', 2]);
  if (lv('Combat Paralysis')) out.push(['Боевой паралич', -2]);
  return { mods: out, immune: lv('Unfazeable') > 0 };
}
// проверка: ch — персонаж GURPS, extra — поправка от обстоятельств (чудовище −1…−10, бой +5 и т. п.)
function check(ch, extra = 0, why = '') {
  const G = G$.GURPS4,
    d = ch.data,
    K = G.calc(d),
    T = traitMods(d);
  if (T.immune) return toast(`${ch.name}: Невозмутимый — проверка страха не нужна`);
  const mods = [...T.mods.map(([n, v]) => ({ n, v })), ...(extra ? [{ n: why || 'обстоятельства', v: extra }] : [])],
    sum = mods.reduce((s, x) => s + x.v, 0),
    capped = Math.min(13, K.will + sum);
  const tot = rollAny({
    kind: 'gurps',
    title: `${ch.name}: проверка страха`,
    target: capped,
    who: ch.name,
    noBasket: true,
    detail: `Воля ${K.will}${sum ? ' ' + (sum > 0 ? '+' : '') + sum : ''}${K.will + sum > 13 ? '; выше 13 — считается 13 (правило 14)' : ''}`,
  });
  const roll = parseInt(String(tot), 10);
  if (!Number.isFinite(roll)) return;
  const ok = roll <= 4 || (roll <= capped && roll < 14);
  if (ok) return;
  const r3 = 3 + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6),
    n = r3 + Math.max(1, roll - capped),
    [, , txt, act] = row(n),
    C = G$.Conds;
  if (act && C && !C.has(d, act)) C.add('gurps4', d, act);
  api.charSave(ch);
  if (G$.Chat)
    G$.Chat.add({
      kind: 'sys',
      who: ch.name,
      text: `Провал проверки страха: 3d = ${r3} + запас провала ${Math.max(1, roll - capped)} = ${n}. ${txt}`,
      vis: 'open',
    });
}
// окно: поправка от обстоятельств и бросок; для выбранных токенов-персонажей стола или открытого листа
function open(chars) {
  const R = G$.Rules;
  if (!R || !R.modal || !chars.length) return toast('Выбери персонажа GURPS или АвПП', 'bad');
  const box = R.modal(
    HTM`<h2>Проверка страха</h2><p class="small muted">Бросок Воли (выше 13 — считается 13). Черты учитываются сами: Бесстрашие, Пугливость, Боевые рефлексы, Боевой паралич, Невозмутимый.</p>\
      <label class="f">Обстоятельства<select data-frm>${[
        [0, 'без поправки'],
        [5, 'в разгаре боя +5'],
        [-1, 'чудовище −1'],
        [-3, 'чудовище −3'],
        [-5, 'чудовище −5'],
        [-10, 'чудовище −10'],
        [-1, 'ночь или темнота −1'],
        [-2, 'один −2'],
        [2, 'мертвое тело без следов насилия +2'],
      ]
        .map(([v, n], i) => `<option value="${v}|${esc(n)}"${i ? '' : ' selected'}>${esc(n)}</option>`)
        .join('')}</select></label><label class="f">Еще поправка<input type="number" data-frx value="0"></label>\
      <p>${chars.map(c => esc(c.name)).join(', ')}</p><div class="row gap"><button type="button" class="btn" data-frgo>Бросить</button></div>`
  );
  box.addEventListener('click', e => {
    if (!e.target.closest('[data-frgo]')) return;
    const [v, n] = String(box.querySelector('[data-frm]').value).split('|'),
      x = Number(box.querySelector('[data-frx]').value) || 0;
    for (const c of chars) check(c, Number(v) + x, [Number(v) ? n : '', x ? 'еще ' + x : ''].filter(Boolean).join(', '));
    const m = box.closest('#mdl');
    if (m) m.remove();
  });
}
const Fright = { check, open, TABLE, row };
reg({ Fright: () => Fright });
export { Fright };
