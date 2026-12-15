// Окно персонажа на столе (мини-лист) для GURPS и АвПП: больше, чем атаки и состояния — броски атрибутов и защит,
// все навыки с поиском, свои ресурсы со счетчиками, снаряжение с количеством и зарядами. Те же правила и броски,
// что в листе (кнопки data-wroll). Заклинания и техники — spell-cast.js.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc } from './util.js';
import { BookView } from './book-view.js';
import { gurpsy } from './sys-ui.js';

const roll = (c, title, target, tags = ['skill'], extra = {}) =>
  `<button type="button" class="roll" data-wroll='${esc(JSON.stringify({ kind: 'gurps', title: `${title}`, target, tags, cid: c.id, who: c.name, ...extra }))}' aria-label="${esc(title)}: бросок 3d6 под ${target}">${target}</button>`;
// название предмета в строке: русское по словарю, иначе свое; у записей без name (из gmentor, слитые стопки) — запасные поля, но не пустая строка
const itemName = (G, S, it) =>
  (G.ruName && S ? G.ruName(S, 'e', it) : '') ||
  it.name ||
  it.description ||
  it.ru ||
  it.en ||
  (it.gcs && (it.gcs.name || it.gcs.description)) ||
  'Предмет без названия';
const cell = (n, b) => `<span class="qm-c"><small>${esc(n)}</small>${b}</span>`;
// части окна по отдельности (быстрый лист quick-side.js раскладывает их по своим блокам)
function parts(S, c, O = {}) {
  const G = G$.GURPS4,
    D = c && c.data;
  if (!G || !D || !gurpsy(c.system)) return null;
  const K = G.calc(D),
    cm = (k, a) => (G$.Conds ? G$.Conds.gurps(D, k, a) : 0);
  let def = {};
  try {
    def = G.defOf(S, D) || {};
  } catch (e) {
    def = {};
  }
  // то, чего нет в верхнем блоке окна (атрибуты и уклонение уже там): чувства, парирование и блок.
  // В мини-листе стола (O.head) чувства уже стоят кнопками в шапке (quick.js head) — второй раз не показываются
  const bn = k => Number((K.B.attr || {})[k]) || 0,
    A = O.head
      ? ''
      : [
          ['Зрение', K.per + bn('vision'), 'per'],
          ['Слух', K.per + bn('hearing'), 'per'],
          ['Вкус и запах', K.per + bn('taste_smell'), 'per'],
          ['Осязание', K.per + bn('touch'), 'per'],
        ]
          .map(([n, v, k]) => cell(n, roll(c, n, v + cm('attr', k), ['attr', k])))
          .join(''),
    Df = [
      ['Парирование', def.parry],
      ['Блок', def.block],
    ]
      .filter(x => x[1] != null && x[1] !== '')
      .map(([n, v]) => cell(n, roll(c, n, Number(v) + cm('def', ''), ['def'])))
      .join('');
  const sk = (D.skills || [])
      .filter(s => !s.tech)
      .map(s => {
        let r = null;
        try {
          r = G.skillLevel(D, s, K);
        } catch (e) {
          r = null;
        }
        return r && r.lvl != null ? { s, lvl: r.lvl, attr: String(r.attr || 'dx').toLowerCase() } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.lvl - a.lvl),
    skRows = sk
      .map(
        ({ s, lvl, attr }) =>
          `<div class="qm-sk" data-qmn="${esc(((G.ruName && S ? s.ru || G.ruName(S, 's', G.sName(s)) : '') || s.name || s.en || 'Навык').toLowerCase())}"><span data-tip="${esc((G.descOf && S && G.descOf(S, s)) || '')}"${BookView.tipAttr({ ref: s.reference, en: s.name, ru: G.ruName && S ? s.ru || G.ruName(S, 's', G.sName(s)) : '' })}>${esc((G.ruName && S ? s.ru || G.ruName(S, 's', G.sName(s)) : '') || s.name || s.en || 'Навык')}</span>${roll(c, (G.ruName && S ? s.ru || G.ruName(S, 's', G.sName(s)) : '') || s.name || s.en || 'Навык', lvl + cm('skill', attr), ['skill', attr])}</div>`
      )
      .join(''),
    res = (D.res || [])
      .map(
        (r, i) =>
          `<div class="qm-res"><b>${esc(r.name)}</b><span class="stepper"><button type="button" data-qres="${esc(c.id)}|${i}|-1" aria-label="${esc(r.name)}: меньше">−</button><b>${Number(r.v) || 0}</b>${r.max != null && r.max !== '' ? `<small>/ ${esc(String(r.max))}</small>` : ''}<button type="button" data-qres="${esc(c.id)}|${i}|1" aria-label="${esc(r.name)}: больше">+</button></span></div>`
      )
      .join(''),
    eq = (D.equip || [])
      .map((it, i) => ({ it, i }))
      // заряды, количество и расходуемое; одиночное оружие и доспех (Палаш, кольчуга) — нет. Прочие вещи по одной остаются:
      // стопка, дошедшая до 1 (последняя стрела), не пропадает из окна вместе с кнопками «+» и «−»
      .filter(({ it }) => {
        const n = it.qty ?? it.quantity,
          X = G.eqx ? G.eqx(it) : it,
          solo = Number(n) <= 1 && ((it.weapons || []).length || X.dr || X.db);
        return it.uses != null || (n != null && !solo) || (G$.ItemUse ? G$.ItemUse.usable(S, it) : false);
      })
      .slice(0, 40)
      .map(({ it, i }) => {
        const k = it.uses != null ? 'uses' : it.qty != null ? 'qty' : 'quantity';
        return `<div class="qm-eq"><span>${esc(itemName(G, S, it))}${G$.ItemUse ? ' ' + G$.ItemUse.btn(S, it, i, c.id) : ''}</span><span class="stepper"><button type="button" data-qeq="${esc(c.id)}|${i}|${k}|-1">−</button><b>${Number(it[k]) || 0}</b><button type="button" data-qeq="${esc(c.id)}|${i}|${k}|1">+</button></span></div>`;
      })
      .join('');
  return { A, Df, sk, skRows, res, eq };
}
function html(S, c, O = {}) {
  const P = parts(S, c, O);
  if (!P) return '';
  const { A, Df, sk, skRows, res, eq } = P;
  return `${A || Df ? `<details class="qw-more" open><summary><b>${A ? 'Чувства и защиты' : 'Защиты'}</b></summary><div class="qm-grid">${A}${Df}</div></details>` : ''}${
    sk.length
      ? `<details class="qw-more"><summary><b>Навыки</b><small class="muted"> · ${sk.length}</small></summary><input type="search" class="qm-find" data-qmfind placeholder="Найти навык" aria-label="Найти навык"><div class="qm-skl">${skRows}</div></details>`
      : ''
  }${res ? `<details class="qw-more" open><summary><b>Ресурсы</b></summary>${res}</details>` : ''}${eq ? `<details class="qw-more"><summary><b>Заряды и количество</b></summary>${eq}</details>` : ''}`;
}
const find = async cid => (G$.Basket && G$.Basket.charFor(cid)) || (G$.Quick && G$.Quick.charOf(cid)) || api.charLoad(cid);
document.addEventListener(
  'click',
  async e => {
    const r = e.target.closest('[data-qres]'),
      q = e.target.closest('[data-qeq]');
    if (!r && !q) return;
    e.preventDefault();
    e.stopPropagation();
    const [cid, i, k, d] = (r || q).dataset[r ? 'qres' : 'qeq'].split('|'),
      ch = await find(cid);
    if (!ch) return;
    if (r) {
      const x = (ch.data.res || [])[Number(i)];
      if (!x) return;
      x.v = Math.max(0, (Number(x.v) || 0) + Number(k));
      if (x.max !== '' && x.max != null) x.v = Math.min(Number(x.max), x.v);
    } else {
      const it = (ch.data.equip || [])[Number(i)];
      if (!it) return;
      it[k] = Math.max(0, (Number(it[k]) || 0) + Number(d));
    }
    if (G$.SpellCast) G$.SpellCast.persist(ch);
  },
  true
);
document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('[data-qmfind]');
  if (!f) return;
  const q = f.value.trim().toLowerCase();
  f.parentElement.querySelectorAll('.qm-sk').forEach(r => (r.hidden = !!q && !r.dataset.qmn.includes(q)));
});
// ---------- открытые разделы и поиск переживают перерисовку окна ----------
// мини-лист перерисовывается целиком при каждом щелчке «+», «−», броске, правке: раздел с <details> без open закрывался, поле поиска
// терялось вместе с введенным текстом и фокусом. Состояние хранится по персонажу и названию раздела; после вставки узлов применяется.
const OPEN = new Map(),
  FIND = new Map();
let wantFind = false;
const secKey = d => {
  const w = d.closest('[data-qcid]');
  const t = d.querySelector(':scope > summary b');
  return w && t ? w.dataset.qcid + '|' + t.textContent.trim() : '';
};
const SEC = 'details.qw-more, details.qw-sp';
document.addEventListener(
  'toggle',
  e => {
    const d = e.target;
    if (!d || !d.matches || !d.matches(SEC)) return;
    const k = secKey(d);
    if (k) OPEN.set(k, d.open);
  },
  true
);
const cidOf = n => (n.closest('[data-qcid]') || {}).dataset?.qcid || '';
const filterRows = f => {
  const q = f.value.trim().toLowerCase();
  f.parentElement.querySelectorAll('.qm-sk').forEach(r => (r.hidden = !!q && !r.dataset.qmn.includes(q)));
};
const restore = root => {
  if (!root || root.nodeType !== 1) return;
  const L = root.matches && root.matches(SEC) ? [root] : [];
  L.push(...(root.querySelectorAll ? root.querySelectorAll(SEC) : []));
  for (const d of L) {
    const k = secKey(d);
    if (k && OPEN.has(k) && d.open !== OPEN.get(k)) d.open = OPEN.get(k);
  }
  const F =
    root.matches && root.matches('[data-qmfind]') ? [root] : [...(root.querySelectorAll ? root.querySelectorAll('[data-qmfind]') : [])];
  for (const f of F) {
    const k = cidOf(f);
    if (k && FIND.has(k) && f.value !== FIND.get(k)) {
      f.value = FIND.get(k);
      filterRows(f);
    }
    if (wantFind && document.activeElement !== f) {
      f.focus();
      try {
        f.setSelectionRange(f.value.length, f.value.length);
      } catch (e) {
        /* поле без выделения */
      }
    }
  }
};
if (typeof MutationObserver !== 'undefined')
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(restore))).observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });
document.addEventListener('input', e => {
  const f = e.target.closest && e.target.closest('[data-qmfind]');
  if (f) {
    wantFind = true;
    const k = cidOf(f);
    if (k) FIND.set(k, f.value);
  }
});
document.addEventListener('focusin', e => {
  // фокус ушел в другое поле или кнопку — поиск больше не возвращает его себе
  if (!(e.target.closest && e.target.closest('[data-qmfind]'))) wantFind = false;
});
const QuickMore = { html, parts, itemName, OPEN, FIND };
reg({ QuickMore: () => QuickMore });
export { QuickMore };
