// GURPS и АвПП: «Подходящие навыки» оружия — каким навыком им бьют и что взять, если навыка нет (замечание автора 27.12.2026:
// списком «навык — формула» вместо фразы «Годится для навыков…»). Все — из записи вещи (weapons → defaults), своих чисел нет.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { HTM, esc } from './util.js';

const sgn = n => (n ? (n > 0 ? ' +' : ' −') + Math.abs(n) : ''),
  full = d => d.name + (d.specialization ? ` (${d.specialization})` : '');
// [{ n — навык, f — формула без него }]; навыки с одинаковой формулой в разных ударах — одной строкой
export function fitRows(S, it) {
  const G = G$.GURPS4,
    ru = d => G.ruName(S, 's', full(d)) || full(d),
    R = new Map();
  for (const w of it.weapons || []) {
    // универсальные «Gun!», «Sword!» (кинематографические) в список не идут
    const D = (w.defaults || []).filter(d => d && (d.type !== 'skill' || (d.name && !/!$/.test(d.name)))),
      sk0 = D.filter(d => d.type === 'skill'),
      // в библиотеке GCS у укола короткой дубинки навык записан как «parry»: без него удар остался бы без своего навыка
      sk = sk0.length && sk0.every(d => d.modifier) ? [...sk0, ...D.filter(d => d.type === 'parry' && d.name)] : sk0,
      top = Math.max(...sk.map(d => Number(d.modifier) || 0)),
      own = sk.filter(d => (Number(d.modifier) || 0) === top),
      oth = sk.filter(d => !own.includes(d));
    for (const d of own) {
      // другие специализации того же навыка — вместе: «другая специализация −2…−4»
      const same = oth.filter(o => o.name === d.name).map(o => Number(o.modifier) || 0),
        by = new Map();
      for (const o of oth.filter(o => o.name !== d.name)) {
        const m = Number(o.modifier) || 0;
        by.set(m, [...(by.get(m) || []), ru(o)]);
      }
      const hi = Math.max(...same),
        lo = Math.min(...same),
        f = [
          ...D.filter(o => o.type !== 'skill' && G.ANAME[o.type]).map(o => G.ANAME[o.type] + sgn(Number(o.modifier) || 0)),
          ...(same.length ? ['другая специализация' + sgn(hi) + (lo < hi ? '…' + sgn(lo).trim() : '')] : []),
          ...[...by].sort((a, b) => b[0] - a[0]).map(([m, L]) => L.sort((a, b) => a.localeCompare(b, 'ru')).join(', ') + sgn(m)),
        ].join('; '),
        n = ru(d) + sgn(top);
      if (!R.has(n)) R.set(n, new Set());
      if (f) R.get(n).add(f);
    }
  }
  // тот же навык со штрафом в другом режиме удара («Драка» и «Драка −2») — одной строкой
  return [...R].filter(([n]) => !/ −\d+$/.test(n) || !R.has(n.replace(/ −\d+$/, ''))).map(([n, f]) => ({ n, f: [...f].join(' / ') }));
}
export function fitHtml(S, it) {
  const L = fitRows(S, it);
  return L.length
    ? HTM`<div class="wv-fit"><small class="wv-wh" data-tip="После названия — чем бить без навыка: берется лучшее">Подходящие навыки</small>${L.map(
        r => `<div class="wv-fr"><b>${esc(r.n)}</b>${r.f ? `<span>${esc(r.f)}</span>` : ''}</div>`
      ).join('')}</div>`
    : '';
}
// заметка вещи без того, что уже стоит строками карточки: урон, СП, вес, место на теле, строка книги (в заметках АвПП)
export const noteOf = (it, txt) =>
  String(txt || '')
    .split(/;\s*/)
    .filter(
      x =>
        !(
          ((it.weapons || []).length && /^(Урон|Досягаемость|Парирование|Блок|СЛ|Точность|Дальность) |^[^.:]{2,40}, B\d+$/.test(x)) ||
          (it.weight && /^Вес [\d,.]+ кг$/.test(x)) ||
          ((it.dr || []).length && /^(СП \d|Защищает )/.test(x)) ||
          /^Металл$/.test(x)
        )
    )
    .join('; ');
