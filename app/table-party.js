import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { Party } from './party.js';
import { HTM, esc, sign, toast } from './util.js';
import { Act } from './actions.js';
import { need } from './lazy.js';
// Стол: «Сводка отряда» — персонажи на сцене одной таблицей: хиты, вторая полоска (ЕУ или мана), защита, восприятие,
// языки, деньги, свет. Все значения берутся у движка системы (defOf, bars, checks, деньги магазина); чего движок не дает — «—».
// T — доступ к состоянию и функциям стола.
const NONE = '—';
// база партии (camp-base.js, ленивый): время прошло — сроки стройки и занятий; модуль грузится, только если база есть
let baseT = 0;
bus.on('timePass', async e => {
  if (TS.player || !Number(e && e.min)) return;
  const camp = (TS.store && TS.store.camp) || '';
  await Party.load();
  const B = Party.of(camp).base;
  if (!B) return;
  // у стола без кампании календаря нет: счет прошедших дней
  if (!camp) B.clock = (Number(B.clock) || 0) + Number(e.min) / 1440;
  clearTimeout(baseT);
  baseT = setTimeout(() => need('campBase').then(m => m.CampBase.sync()), 600);
});
function makeParty(T) {
  // вызов движка, который может упасть на недогруженной библиотеке: тогда значения нет
  const safe = (f, d = null) => {
    try {
      return f();
    } catch (e) {
      return d;
    }
  };
  const frac = b => (b && b.max ? `${b.v} / ${b.max}` : NONE);
  // защита: класс доспеха (D&D, PF2e) или активные защиты GURPS
  function defText(D) {
    if (!D) return NONE;
    if (D.ac != null) return `КД ${D.ac}`;
    const L = [
      ['Укл', D.dodge],
      ['Пар', D.parry],
      ['Блок', D.block],
    ].filter(x => x[1] != null);
    return L.length ? L.map(x => `${x[0]} ${x[1]}`).join(', ') : NONE;
  }
  // восприятие — проверка с таким названием (в FoM2 — навык «Внимательность»)
  function perText(L) {
    const c = (L || []).find(x => x.name === 'Восприятие') || (L || []).find(x => x.name === 'Внимательность');
    return c ? (c.kind === 'gurps' ? String(c.v) : sign(c.v)) : NONE;
  }
  // языки — записи черт вида «Language: …» в данных персонажа (так хранит GURPS и GCS)
  function langText(d) {
    const L = (d.traits || [])
      .map(x => String((x && x.name) || ''))
      .filter(n => /^Language\b/i.test(n))
      .map(n => n.replace(/^Language\s*[:(]?\s*/i, '').replace(/\)$/, '') || n);
    return L.length ? L.join(', ') : NONE;
  }
  function lightText(t) {
    const L = T.tokLight(t),
      r = Math.max(L.bright, L.dim);
    return r ? `${r} кл.` : NONE;
  }
  // одна строка сводки
  function row(t) {
    const ch = TS.chars[t.charId],
      S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S),
      d = ch.data || {},
      D = E && E.defOf ? safe(() => E.defOf(S, d)) : null,
      B = (E && E.bars && safe(() => E.bars(S, d), [])) || [],
      L = E && E.checks ? safe(() => E.checks(S, d), []) : [];
    return {
      id: ch.id,
      name: ch.name || t.name || 'Персонаж',
      hp: D && D.hpMax ? `${D.hp} / ${D.hpMax}` : frac(B[0]),
      b2: frac(B[1]),
      rsv:
        (d.res || [])
          .filter(r => r.rsv)
          .map(r => `${r.name} ${Number(r.v) || 0}/${r.max}`)
          .join('; ') || NONE,
      def: defText(D),
      per: perText(L),
      lang: langText(d),
      money: S && G$.Shop.can(S) ? safe(() => G$.Shop.wallet(S, d), NONE) : NONE,
      light: lightText(t),
    };
  }
  // строки по персонажам сцены (персонаж с двумя токенами — один раз)
  function rows() {
    const seen = new Set();
    return TS.sc.tokens.filter(t => t.charId && TS.chars[t.charId] && !seen.has(t.charId) && seen.add(t.charId)).map(row);
  }
  async function partyOverview() {
    // листы и библиотеки систем догружаются до расчета: иначе движок дал бы пустые значения
    await T.need();
    const ids = new Set(TS.sc.tokens.map(t => t.charId && TS.chars[t.charId] && TS.chars[t.charId].system).filter(Boolean));
    await Promise.all([...ids].map(id => G$.Sys.get(id)));
    const R = rows();
    if (!R.length) return toast('На сцене нет персонажей', 'bad');
    const H = [
      ['name', 'Персонаж'],
      ['hp', 'Хиты / стресс'],
      ['b2', 'ЕУ / мана'],
      ['rsv', 'Запасы сил'],
      ['def', 'Защита'],
      ['per', 'Восприятие'],
      ['lang', 'Языки'],
      ['money', 'Деньги'],
      ['light', 'Свет'],
    ].filter(h => h[0] !== 'rsv' || R.some(r => r.rsv !== NONE));
    G$.Modal.open(
      HTM`<h2>Сводка отряда</h2><div class="tb-ov"><table class="g-sk"><tr>${H.map(h => `<th>${h[1]}</th>`).join('')}</tr>${R.map(
        r => `<tr data-tov="${esc(r.id)}">${H.map(h => `<td>${esc(r[h[0]])}</td>`).join('')}</tr>`
      ).join('')}</table></div>\
        <p class="small muted">Значения берутся из листов. «—» — система такого значения не дает или оно не задано.</p>`,
      'wide'
    );
  }
  Act.add('campBase', {
    name: 'База партии: лагерь или крепость',
    kind: 'Стол',
    when: () => !!(TS.root && TS.root.isConnected && !TS.player),
    run: () => need('campBase').then(m => m.CampBase.open()),
  });
  return { partyOverview, rows };
}
export { makeParty };
