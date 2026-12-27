// GURPS и АвПП: СП против видов урона и его показ — одна раскладка для части тела, карточки вещи, лавки и библиотеки
// (замечание автора 27.12.2026: сплошной абзац «Дает: …» не читается). Обычное СП, рядом — виды урона, против которых оно
// другое, ниже — таблица «что дает». Числа только из расчета (drGcs) и записей вещей.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { HTM, Inv, esc } from './util.js';
import { DMG_RU } from './gurps-names.js';
import { locRu } from './gurps-wv-sum.js';

const DRSPEC = { crushing: ['cr'], 'burning or corrosion': ['burn', 'cor'] };
// СП против отдельных видов урона: специализация свойства GCS — склеенные коды (picut — pi и cut, crimpburn — cr, imp, burn)
// или слова из DRSPEC. Такая СП не входит в обычную ('' — против всего) и считается только против своих видов.
export const specTypes = sp =>
  DRSPEC[sp] ||
  String(sp)
    .toLowerCase()
    .match(/burn|cor|cr|cut|imp|pi|tox|fat/g) ||
  [];
export const specOk = (sp, type) => {
  if (!sp) return true;
  const t = String(type || '').replace(/^pi.*/, 'pi');
  return !!t && specTypes(sp).includes(t);
};
const TY = ['cr', 'cut', 'imp', 'pi', 'burn', 'cor', 'tox', 'fat'],
  // не вид урона, а откуда удар (Basic Set, с. 283–284: пластина — только спереди, сандалии — только подошва)
  PLACE = { frontal: 'спереди', underside: 'подошва' };
const isPlace = sp => !!sp && !specTypes(sp).length;
// источники [{ name, parts: [{ n, spec }] }] → столбцы, где СП не такое, как обычное: [{ n — подпись, t — виды, v — по источникам }]
function split(src) {
  const sum = (s, ok) => s.parts.filter(z => ok(z.spec)).reduce((n, z) => n + (Number(z.n) || 0), 0),
    base = src.map(s => sum(s, sp => !sp)),
    by = new Map();
  for (const t of TY) {
    const v = src.map(s => sum(s, sp => specOk(sp, t))),
      k = v.join();
    if (k === base.join()) continue;
    if (!by.has(k)) by.set(k, { L: [], t: [], v });
    by.get(k).L.push(DMG_RU[t][0]);
    by.get(k).t.push(t);
  }
  const cols = [...by.values()].map(c => ({ n: c.L.join(', '), t: c.t, v: c.v }));
  for (const sp of new Set(src.flatMap(s => s.parts.map(z => z.spec).filter(isPlace))))
    cols.push({ n: PLACE[sp] || sp, t: [], v: src.map(s => sum(s, x => !x || x === sp)) });
  return { base, cols };
}
const add = v => v.reduce((a, b) => a + b, 0);

// вещь: части тела с одинаковым СП — одной строкой
function itemRows(dr) {
  const L = (dr || []).filter(z => (z.loc || []).length),
    names = [...new Set(L.flatMap(z => z.loc))],
    src = names.map(l => ({ name: l, parts: L.filter(z => z.loc.includes(l)) })),
    { base, cols } = split(src),
    R = new Map();
  names.forEach((l, i) => {
    const v = [base[i], ...cols.map(c => c.v[i])],
      k = v.join();
    if (!R.has(k)) R.set(k, { locs: [], v });
    R.get(k).locs.push(locRu(l));
  });
  return { cols, rows: [...R.values()].map(r => ({ n: [...new Set(r.locs)].join(', '), v: r.v })) };
}
const table = (head, rows, foot) =>
  HTM`<div class="dr-tw"><table class="dr-t"><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows
    .map(r => `<tr><td>${esc(r.n)}</td>${r.v.map(x => `<td>${x}</td>`).join('')}</tr>`)
    .join('')}${foot ? `<tr class="dr-f"><td>Всего</td>${foot.map(x => `<td>${x}</td>`).join('')}</tr>` : ''}</table></div>`;
// СП вещи в карточке: одно число — строкой, разное против видов урона или у разных частей — таблицей
export function drItem(dr) {
  const { cols, rows } = itemRows(dr);
  if (!rows.length) return '';
  if (!cols.length && rows.length === 1) return `<div class="wv-kv"><small>СП</small><span>${esc(rows[0].n)} ${rows[0].v[0]}</span></div>`;
  return `<div class="dr-i">${table(['СП', 'обычное', ...cols.map(c => c.n)], rows)}</div>`;
}
// коротко, как в таблицах книги: «8/2», «50/30»
export const drShort = dr => {
  const V = [...new Set(itemRows(dr).rows.flatMap(r => r.v))].sort((a, b) => b - a);
  return V.length ? 'СП ' + V.join('/') : '';
};
// таблица записи библиотеки (gurps-book.js)
export const drBook = dr => {
  const { cols, rows } = itemRows(dr);
  return {
    title: 'Сопротивление повреждениям',
    head: ['Части тела', 'СП', ...cols.map(c => c.n)],
    rows: rows.map(r => [r.n.toLowerCase(), ...r.v]),
  };
};

// часть тела: что дает СП — вещи и черты, с итогом из расчета. nm — название вещи
export function drPart(G, S, D, gl, nm) {
  const L = D.equip || [],
    skull = gl === 'skull' ? 2 : 0,
    num = f => (Number(f.amount) || 0) * (f.per_level ? G.lv(f.t) : 1),
    src = [
      ...L.filter(x => !x.disabled && !x.destroyed && G.eqx(x).dr && Inv.carried(L, x, 'equipped') && Inv.worn(L, x)).map(x => {
        const Z = G.eqx(x).dr.filter(z => G.locAny(z.loc, gl));
        return { name: nm(x) + (Z[0] ? G.locSideTxt(Z[0].loc, gl) : ''), parts: Z };
      }),
      ...(D.traits || []).map(t => {
        const F = (t.features || []).filter(f => f.type === 'dr_bonus'),
          loc = f => f.locations || (f.location ? [f.location] : []);
        return {
          name: G.ruName(S, 't', t) || t.name,
          parts: F.length
            ? F.filter(f => G.locAny(loc(f), gl) || loc(f).includes('all')).map(f => ({ n: num({ ...f, t }), spec: f.specialization }))
            : (t.en || t.name) === 'Damage Resistance'
              ? [{ n: G.lv(t) }]
              : [],
        };
      }),
      ...(skull ? [{ name: 'Череп', parts: [{ n: 2 }] }] : []),
    ].filter(s => s.parts.length),
    { base, cols } = split(src),
    v = G.drGcs(D, gl, '') + skull;
  return {
    v,
    side: G.drSidesTxt ? G.drSidesTxt(D, gl, '') : '',
    cols: cols.map(c => ({ ...c, sum: c.t.length ? G.drGcs(D, gl, c.t[0]) + skull : v + add(c.v) - add(base) })),
    rows: src.map((s, i) => ({ n: s.name, v: [base[i], ...cols.map(c => c.v[i])] })),
  };
}
// окно части тела: обычное СП, под ним — против видов урона, ниже таблица источников. title — название части, если их в окне несколько
export function drPartHtml(p, title) {
  return HTM`<div class="wv-drd"><div class="wv-drh"><span>${title ? esc(title) + ', обычное СП' : 'Обычное СП'}</span><b>${p.v}</b></div>${p.cols
    .map(c => `<div class="wv-drh"><span>против: ${esc(c.n)}</span><b>${c.sum}</b></div>`)
    .join('')}${p.side ? `<small>${esc(p.side)}</small>` : ''}${
    p.rows.length
      ? table(['Что дает', 'СП', ...p.cols.map(c => c.n)], p.rows, p.rows.length > 1 ? [p.v, ...p.cols.map(c => c.sum)] : null)
      : '<small>Ничего не защищает</small>'
  }</div>`;
}

// главное о вещи в окне покупки: СП, урон, ТУ, вес и что меняют качество с материалом (замечание автора 27.12.2026:
// «не указаны сп и эффекты»). it — уже с выбранным качеством и материалом, raw — запись библиотеки
export function itemKey(S, it, raw = it) {
  const G = G$.GURPS4,
    row = (k, v) => (v ? `<div class="wv-kv"><small>${k}</small><span>${v}</span></div>` : ''),
    f = G.Grade ? G.Grade.effect(S, raw, (it.grade || {}).q || '', (it.grade || {}).m || '') : null,
    W = (it.weapons || []).map(w =>
      row(
        esc(G.usageRu(w.usage, S) || 'Урон'),
        `<b>${esc(G.dmgShow(w.damage))}</b>${esc(
          [
            w.reach && 'дос. ' + w.reach,
            w.parry && 'пар. ' + w.parry,
            w.accuracy && 'точн. ' + w.accuracy,
            w.range && 'дальн. ' + G.rangeRu(w.range),
            w.strength && 'СЛ ' + w.strength,
          ]
            .filter(Boolean)
            .map(x => ' · ' + x)
            .join('')
        )}`
      )
    ),
    // заметка самой вещи — без чисел, которые уже стоят строками выше (в заметках АвПП они за обычную версию)
    note = String(G.codesRu(raw.notes || ''))
      .split(/;\s*/)
      .filter(x => !(/^(Урон|Вес|Досягаемость|Парирование|Блок|СЛ|Точность|Дальность) /.test(x) || (it.dr && /^СП /.test(x))))
      .join('; '),
    eff = f ? f.notes.filter(x => !/^\S+ качество$/.test(x)) : [],
    h = [
      drItem(it.dr),
      W.join(''),
      row('Бонус защиты щита', it.db ? '+' + it.db : ''),
      row('ТУ', it.tl ? esc(it.tl) : ''),
      row('Вес', it.weight ? esc(weightTxt(S, null, it.weight)) : ''),
      row('Качество и материал', esc(eff.join('; '))),
      row('Особенности', /[а-я]/i.test(note) ? esc(note) : ''),
    ].join('');
  if (!h) return null;
  return {
    html: `<div class="cp-key">${h}</div>`,
    rest: v => [
      (v.props || []).filter(x => !/^(Вес|Технологический уровень|Бонус защиты щита|Примечание)$/.test(x[0])),
      (v.tables || []).filter(x => !/^Сопротивление/.test(x.title)),
    ],
  };
}
// вес 0 в библиотеке — «neg.» в таблицах книги (Basic Set, с. 283–284): так мал, что не считается
export const weightTxt = (S, D, w) => (G$.GURPS4.lbs(w) > 0 ? G$.GURPS4.wf(S, D, w) : 'не учитывается');
