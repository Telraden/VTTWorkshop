// Боковой быстрый лист (Ctrl+B, quick.js): блоки, которые нужны во время игры. Ресурсы и свои счетчики, состояния, бой (маневр,
// защиты, атаки с уроном), атрибуты и чувства, навыки с поиском и закреплением, заклинания, снаряжение (деньги, нагрузка, заряды),
// последние броски персонажа, заметки и переходы (полный лист, книга заклинаний, профессии, журнал).
// Блоки сворачиваются; набор и порядок блоков настраиваются кнопкой «Блоки» и помнятся (localStorage, общий для всех персонажей).
// Все кнопки — те же, что в окне персонажа и на листе (data-qg, data-qhp, data-qres, data-qeq, data-wroll, data-cnd, data-sbook):
// их разбирают прежние обработчики. Новых правил здесь нет: числа берутся из движка системы (GURPS4, DND, PF2).
// Обновление после правки — по блокам: перерисовываются только блоки, разметка которых изменилась (patch), блок с полем ввода в фокусе
// не трогается. VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc, icon } from './util.js';
import { sysCap, gurpsy } from './sys-ui.js';
import { wvMoney, wvLoad } from './sheet-gurps-inv.js';

const KEY = 'vtt:qside';
// порядок по умолчанию: то, что нужно каждый ход, — сверху
const BLOCKS = [
  ['res', 'Ресурсы'],
  ['cnd', 'Состояния'],
  ['fight', 'Бой'],
  ['attr', 'Атрибуты и чувства'],
  ['skills', 'Навыки'],
  ['spells', 'Заклинания'],
  ['gear', 'Снаряжение'],
  ['log', 'Последние броски'],
  ['notes', 'Заметки'],
  ['links', 'Переходы'],
];
const NAME = Object.fromEntries(BLOCKS);
const ld = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null') || {};
  } catch (e) {
    return {};
  }
};
let cfg = ld();
const sv = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg));
  } catch (e) {
    /* без хранилища настройка живет до перезапуска */
  }
};
// порядок: сохраненный, затем новые блоки (появились в новой версии) на свои места по умолчанию
const order = () => {
  const L = (cfg.order || []).filter(k => NAME[k]);
  for (const [k] of BLOCKS)
    if (!L.includes(k))
      L.splice(
        Math.min(
          L.length,
          BLOCKS.findIndex(b => b[0] === k)
        ),
        0,
        k
      );
  return L;
};
const isOff = k => (cfg.off || []).includes(k);
const isShut = k => (cfg.shut || []).includes(k);
const flip = (f, k) => {
  const L = new Set(cfg[f] || []);
  L.has(k) ? L.delete(k) : L.add(k);
  cfg[f] = [...L];
  sv();
};

// ---------- последние броски: по имени персонажа (событие vtt-roll из util-dice.js) ----------
const LOG = new Map();
let onLog = null;
document.addEventListener('vtt-roll', e => {
  const d = e.detail || {};
  if (!d.who) return;
  const L = LOG.get(d.who) || [];
  const now = new Date();
  L.unshift({
    t: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'),
    title: String(d.title || '').replace(d.who + ': ', ''),
    total: d.total,
    v: d.verdict || '',
  });
  L.length = Math.min(L.length, 8);
  LOG.set(d.who, L);
  if (onLog) onLog(d.who);
});

// ---------- заметки: текст «Заметки» в «Текстах» персонажа (тот же, что в полном листе) ----------
const NOTE = 'Заметки';
const noteRec = c => (c.texts || []).find(t => (t.title || '').trim() === NOTE);
// простой текст правится прямо здесь; с оформлением (списки, жирный, картинки) — только просмотр, правка в «Текстах»
const plain = html => !/<(?!\/?(p|br|div)\b)[a-z]/i.test(html || '');
const toText = html =>
  String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div)>\s*/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n+$/, '');
const toHtml = t =>
  String(t || '')
    .split('\n')
    .map(l => `<p>${esc(l) || '<br>'}</p>`)
    .join('');

// ---------- разбор вида движка (D&D, PF2e): разделы <h4> раскладываются по блокам ----------
function engSections(X) {
  const E = X.E;
  if (!E || !E.quick) return [];
  const box = document.createElement('div');
  box.innerHTML = E.quick(X.S, X.c, '');
  const body = box.querySelector('.q-body') || box,
    out = [];
  let cur = null;
  for (const n of [...body.children]) {
    if (n.tagName === 'H4') {
      cur = { t: n.textContent.trim(), h: '' };
      out.push(cur);
    } else if (cur && !n.querySelector('[data-qopen]')) cur.h += n.outerHTML;
  }
  return out;
}
const sec = (L, re) => L.filter(s => re.test(s.t));
const secHtml = (L, sub) => L.map(s => (sub ? `<h5>${esc(s.t)}</h5>` : '') + s.h).join('');

// ---------- блоки ----------
// X: { S, c, E, atk() — атаки окна персонажа (quick.js atkHTML), loc — часть тела для атак }
const gurpsRoll = (D, t, n0, k = '', a = '') => {
  const n = n0 + (G$.Conds ? G$.Conds.gurps(D, k, a) : 0);
  return `<button type="button" data-qg="${esc(t)}|${n}" ${n !== n0 ? ` data-tip="было ${n0}: ${esc(G$.Conds.gurpsWhy(D, k, a))}"` : ''}><span>${esc(t)}</span><b>${n}</b></button>`;
};
const step = (lbl, cur, max, minus, plus) =>
  `<div class="q-tr"><span>${lbl}</span><span class="stepper"><button type="button" ${minus} aria-label="${lbl}: меньше">−</button><b>${cur}</b>${
    max != null && max !== '' ? `<small>/ ${max}</small>` : ''
  }<button type="button" ${plus} aria-label="${lbl}: больше">+</button></span></div>`;

const R = {
  res(X) {
    const D = X.c.data || {};
    if (X.g) {
      const K = X.K;
      return (
        step('ЕЖ', K.hp - (D.hpLost || 0), K.hp, 'data-qhp="hpLost|1"', 'data-qhp="hpLost|-1"') +
        step('ЕУ', K.fp - (D.fpLost || 0), K.fp, 'data-qhp="fpLost|1"', 'data-qhp="fpLost|-1"') +
        // запасы сил и свои счетчики (Сила Света, мана, заряды амулета…) — лист → «Ресурсы»
        (D.res || [])
          .map((r, i) =>
            step(
              esc(r.name || 'Ресурс'),
              Number(r.v) || 0,
              r.max,
              `data-qres="${esc(X.c.id)}|${i}|-1"`,
              `data-qres="${esc(X.c.id)}|${i}|1"`
            )
          )
          .join('')
      );
    }
    return secHtml(sec(X.secs, /^(Хиты|ОЗ)$/i));
  },
  cnd(X) {
    const C = G$.Conds;
    if (!C) return '';
    return `<div class="qw-cnd">${C.chips(C.eng(X.c.system), X.c.data, { rounds: true })}</div>`;
  },
  fight(X) {
    let h = '';
    if (X.g) {
      const D = X.c.data,
        K = X.K;
      let def = {};
      try {
        def = X.E.defOf(X.S, D) || {};
      } catch (e) {
        def = {};
      }
      const man = G$.ManPick ? G$.ManPick.html(X.c.id, '', 'sm') : '';
      h +=
        (man ? `<div class="qs-man">${man}</div>` : '') +
        `<div class="q-sk">${gurpsRoll(D, 'Уклонение', K.dodge, 'def')}${def.parry != null && def.parry !== '' ? gurpsRoll(D, 'Парирование', Number(def.parry), 'def') : ''}${
          def.block != null && def.block !== '' ? gurpsRoll(D, 'Блок', Number(def.block), 'def') : ''
        }</div>`;
    }
    const a = X.atk();
    // у D&D и PF2e без списка ударов — атаки из вида движка
    return h + (a || (X.g ? '' : secHtml(sec(X.secs, /Атак|Удар/i))));
  },
  attr(X) {
    if (X.g) {
      const D = X.c.data,
        K = X.K,
        bn = k => Number((K.B.attr || {})[k]) || 0;
      return `<div class="q-sk">${gurpsRoll(D, 'СЛ', K.st, 'attr', 'st')}${gurpsRoll(D, 'ЛВ', K.dx, 'attr', 'dx')}${gurpsRoll(D, 'ИН', K.iq, 'attr', 'iq')}${gurpsRoll(
        D,
        'ЗД',
        K.ht,
        'attr',
        'ht'
      )}${gurpsRoll(D, 'Воля', K.will)}${gurpsRoll(D, 'Восприятие', K.per)}${gurpsRoll(D, 'Зрение', K.per + bn('vision'), 'attr', 'per')}${gurpsRoll(
        D,
        'Слух',
        K.per + bn('hearing'),
        'attr',
        'per'
      )}${gurpsRoll(D, 'Вкус и запах', K.per + bn('taste_smell'), 'attr', 'per')}${gurpsRoll(D, 'Осязание', K.per + bn('touch'), 'attr', 'per')}</div>`;
    }
    const L = X.secs.filter(s => !/^(Хиты|ОЗ)$/i.test(s.t) && !/Атак|Удар|Навык/i.test(s.t));
    X.attrT = L.map(s => s.t).join(', ');
    return secHtml(L, L.length > 1);
  },
  skills(X) {
    const fav = G$.Fav ? G$.Fav.quickHtml(X.c.id) : '';
    if (!X.g) return fav + secHtml(sec(X.secs, /Навык/i));
    const G = X.E,
      D = X.c.data,
      K = X.K,
      pins = (cfg.pins || {})[X.c.id] || [];
    const L = (D.skills || [])
      .filter(s => !s.tech)
      .map(s => {
        let r = null;
        try {
          r = G.skillLevel(D, s, K);
        } catch (e) {
          r = null;
        }
        if (!r || r.lvl == null) return null;
        const nm = (G.ruName ? s.ru || G.ruName(X.S, 's', G.sName(s)) : '') || G.sName(s) || s.en || 'Навык';
        return { nm, lvl: r.lvl, attr: String(r.attr || 'dx').toLowerCase(), pin: pins.includes(nm) };
      })
      .filter(Boolean)
      .sort((a, b) => b.pin - a.pin || b.lvl - a.lvl || a.nm.localeCompare(b.nm, 'ru'));
    if (!L.length) return fav + '<p class="muted small">Навыков нет.</p>';
    const row = x =>
      `<div class="qm-sk qs-sk${x.pin ? ' pin' : ''}" data-qmn="${esc(x.nm.toLowerCase())}"><button type="button" class="qs-pin" data-qspin="${esc(x.nm)}" data-tip="${
        x.pin ? 'Открепить' : 'Закрепить сверху'
      }" aria-label="${x.pin ? 'Открепить' : 'Закрепить'}: ${esc(x.nm)}" aria-pressed="${x.pin}">★</button>${gurpsRoll(D, x.nm, x.lvl, 'skill', x.attr)}</div>`;
    return `${fav}<input type="search" class="qm-find" data-qmfind placeholder="Найти навык (${L.length})" aria-label="Найти навык"><div class="qs-skl">${L.map(row).join('')}</div>`;
  },
  spells(X) {
    const w = (X.g ? G$.SpellCast && G$.SpellCast.winHtml(X.S, X.c) : G$.SpellCast5 && G$.SpellCast5.winHtml(X.S, X.c)) || '';
    if (!w) return '';
    // своя шапка блока уже есть: внешний <details> окна персонажа снимается
    const box = document.createElement('div');
    box.innerHTML = w;
    const d = box.querySelector(':scope > details');
    if (!d) return w;
    d.querySelector(':scope > summary')?.remove();
    return d.innerHTML;
  },
  gear(X) {
    if (!X.g) return '';
    const G = X.E,
      D = X.c.data,
      K = X.K,
      P = G$.QuickMore ? G$.QuickMore.parts(X.S, X.c, { head: true }) : null;
    return `<div class="qs-gear"><span class="wv-tb" data-tip="Деньги">${icon('u-coins')}<b>${esc(wvMoney(G, X.S, D))}</b></span>${wvLoad(G, X.S, D, K)}</div>${
      P && P.eq ? `<h5>Заряды и количество</h5>${P.eq}` : ''
    }`;
  },
  log(X) {
    const L = LOG.get(X.c.name || '') || [];
    if (!L.length) return '<p class="muted small">Бросков этого персонажа еще не было.</p>';
    return `<ol class="qs-log">${L.map(
      r =>
        `<li><small>${r.t}</small><span>${esc(r.title)}</span><b>${esc(String(r.total ?? ''))}</b>${r.v ? `<em class="${/провал/i.test(r.v) ? 'bad' : /успех/i.test(r.v) ? 'ok' : ''}">${esc(r.v)}</em>` : ''}</li>`
    ).join('')}</ol>`;
  },
  notes(X) {
    const t = noteRec(X.c);
    if (t && !plain(t.html))
      return `<div class="qs-note-ro">${t.html}</div><p class="muted small">Текст с оформлением правится в разделе «Backstory» полного листа.</p>`;
    return `<textarea class="qs-note" data-qsnote="1" rows="4" placeholder="Что важно помнить на игре" aria-label="Заметки">${esc(toText(t && t.html))}</textarea>`;
  },
  links(X) {
    // «Книга заклинаний» есть в блоке «Заклинания»; здесь — когда тот блок выключен или свернут
    const sp = X.g && (X.c.data.spells || []).length && (isOff('spells') || isShut('spells')),
      cr = sysCap(X.S, 'crafts') && G$.ProfWin;
    return `<div class="row gap qs-links"><button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button>${
      sp ? `<button type="button" class="btn ghost sm" data-sbook="${esc(X.c.id)}">${icon('u-spellbook')}Книга заклинаний</button>` : ''
    }${cr ? `<button type="button" class="btn ghost sm" data-qsprof="1">${icon('u-alchemy')}Профессии</button>` : ''}<button type="button" class="btn ghost sm" data-qsjour="1">${icon('journal')}Журнал</button></div>`;
  },
};

// данные для блоков: считаются один раз на перерисовку
function prep(X) {
  X.g = !!(X.E && X.E === G$.GURPS4 && gurpsy(X.c.system));
  X.K = X.g ? X.E.calc(X.c.data) : null;
  X.secs = [];
  if (!X.g)
    try {
      X.secs = engSections(X);
    } catch (e) {
      console.warn('быстрый лист: вид движка', e);
    }
  return X;
}
function blockHtml(X, k) {
  let h = '';
  try {
    h = R[k](X) || '';
  } catch (e) {
    console.warn('быстрый лист: блок', k, e);
    h = '<p class="muted small">Не удалось показать этот блок.</p>';
  }
  return h;
}
const shell = (k, h, X) => {
  const shut = isShut(k),
    // у D&D и PF2e у характеристик — названия разделов вида движка («Характеристики и спасброски», «Проверки»)
    t = k === 'attr' && X && !X.g && X.attrT ? X.attrT : NAME[k];
  return `<section class="qs-b${shut ? ' shut' : ''}" data-qsb="${k}"><h4><button type="button" class="qs-t" data-qstog="${k}" aria-expanded="${!shut}">${icon('u-chevron-down')}<span>${esc(t)}</span></button></h4><div class="qs-bd"${shut ? ' hidden' : ''}>${h}</div></section>`;
};
function cfgHtml() {
  const L = order();
  return `<div class="qs-cfg" role="group" aria-label="Блоки быстрого листа"><p class="small muted">Какие блоки показывать и в каком порядке.</p>${L.map(
    (k, i) =>
      `<div class="qs-cr"><label class="chk"><input type="checkbox" data-qson="${k}"${isOff(k) ? '' : ' checked'}><span>${esc(NAME[k])}</span></label><button type="button" class="x" data-qsmv="${k}|-1"${
        i ? '' : ' disabled'
      } data-tip="Выше" aria-label="${esc(NAME[k])}: выше">↑</button><button type="button" class="x" data-qsmv="${k}|1"${
        i < L.length - 1 ? '' : ' disabled'
      } data-tip="Ниже" aria-label="${esc(NAME[k])}: ниже">↓</button></div>`
  ).join(
    ''
  )}<div class="row gap"><button type="button" class="btn ghost sm" data-qsreset="1">Как было</button><button type="button" class="btn sm" data-qscfg="1">Готово</button></div></div>`;
}
let cfgOpen = false;
// весь быстрый лист (под шапкой с выбором персонажа)
function html(X) {
  prep(X);
  const blocks = order()
    .filter(k => !isOff(k))
    .map(k => [k, blockHtml(X, k)])
    .filter(([, h]) => h)
    .map(([k, h]) => shell(k, h, X))
    .join('');
  return `<div class="qs-bar"><b class="q-n">${esc(X.c.name || 'Без имени')}</b>${X.g ? `<small class="muted">Ход ${esc(String(X.K.move))}</small>` : ''}<button type="button" class="x qs-cfgb${
    cfgOpen ? ' on' : ''
  }" data-qscfg="1" data-tip="Блоки: какие показывать и в каком порядке" aria-label="Блоки: какие показывать и в каком порядке" aria-expanded="${cfgOpen}">${icon('u-settings')}</button></div>${cfgOpen ? cfgHtml() : ''}<div class="qs-list">${blocks}</div>`;
}
// после правки: заменить только изменившиеся блоки; false — нужен полный html (изменился набор блоков)
function patch(root, X) {
  prep(X);
  const list = root.querySelector('.qs-list');
  if (!list) return false;
  const want = order()
    .filter(k => !isOff(k))
    .map(k => [k, blockHtml(X, k)])
    .filter(([, h]) => h);
  const have = [...list.children].map(n => n.dataset.qsb);
  if (want.map(w => w[0]).join() !== have.join()) return false;
  const bar = root.querySelector('.qs-bar .muted');
  if (bar && X.g) bar.textContent = 'Ход ' + X.K.move;
  for (const [k, h] of want) {
    const bd = list.querySelector(`[data-qsb="${k}"] > .qs-bd`);
    if (!bd || bd._qh === h) continue;
    // поле в фокусе (заметки, поиск навыка) не перерисовывается под руками
    if (bd.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) continue;
    bd.innerHTML = h;
    bd._qh = h;
  }
  return true;
}
// запомнить разметку блоков после полного html (чтобы patch сравнивал)
function mark(root, X) {
  root.querySelectorAll('.qs-list > [data-qsb]').forEach(s => {
    const bd = s.querySelector(':scope > .qs-bd');
    if (bd) bd._qh = bd.innerHTML;
  });
}
// нажатия быстрого листа: 'full' — перерисовать все, 'save' — сохранить персонажа и обновить блоки, true — разобрано, false — не наше
function click(b, X) {
  const d = b.dataset;
  if (d.qstog) {
    flip('shut', d.qstog);
    const s = b.closest('.qs-b'),
      bd = s && s.querySelector(':scope > .qs-bd');
    if (s && bd) {
      const shut = isShut(d.qstog);
      s.classList.toggle('shut', shut);
      bd.hidden = shut;
      b.setAttribute('aria-expanded', String(!shut));
    }
    // «Переходы» зависят от того, свернуты ли «Заклинания»
    return 'patch';
  }
  if (d.qscfg) {
    cfgOpen = !cfgOpen;
    return 'full';
  }
  if (d.qsmv) {
    const [k, n] = d.qsmv.split('|'),
      L = order(),
      i = L.indexOf(k),
      j = i + Number(n);
    if (i < 0 || j < 0 || j >= L.length) return true;
    [L[i], L[j]] = [L[j], L[i]];
    cfg.order = L;
    sv();
    return 'full';
  }
  if (d.qsreset) {
    cfg = { pins: cfg.pins };
    sv();
    cfgOpen = false;
    return 'full';
  }
  if (d.qspin) {
    const P = (cfg.pins = cfg.pins || {}),
      L = new Set(P[X.c.id] || []);
    L.has(d.qspin) ? L.delete(d.qspin) : L.add(d.qspin);
    P[X.c.id] = [...L];
    sv();
    return 'patch';
  }
  if (d.qsprof) {
    if (G$.ProfWin) G$.ProfWin.open({ dataset: { cid: X.c.id } });
    return true;
  }
  if (d.qsjour) {
    // раздел «Журнал» полного листа (у макета без такого раздела — просто лист)
    const go = async () => {
      if (G$.Tabs && G$.Tabs.openBg && G$.state && G$.state.view === 'table')
        return G$.Tabs.openBg({ view: 'char', charId: X.c.id, tab: 'sheet' });
      await G$.go('char', { charId: X.c.id, tab: 'sheet', char: null });
      for (let i = 0; i < 20; i++) {
        const t = [...document.querySelectorAll('[data-ptab]')].find(x => x.textContent.trim() === 'Журнал');
        if (t) return t.classList.contains('on') ? null : t.click();
        await new Promise(r => setTimeout(r, 50));
      }
    };
    go();
    return 'close';
  }
  if ((d.cnd || d.cndadd !== undefined) && G$.Conds) {
    G$.Conds.click(b, G$.Conds.eng(X.c.system), X.c.data, () => X.save());
    return true;
  }
  return false;
}
function change(t, X) {
  if (t.dataset.qson) {
    flip('off', t.dataset.qson);
    return 'full';
  }
  return false;
}
// заметки: сохранение после паузы в наборе
let noteT = 0;
function input(t, X) {
  if (!t.dataset.qsnote) return false;
  clearTimeout(noteT);
  const c = X.c,
    v = t.value;
  noteT = setTimeout(() => {
    c.texts = c.texts || [];
    let r = noteRec(c);
    if (!r) {
      r = { id: 'qn' + Date.now().toString(36), title: NOTE, html: '' };
      c.texts.push(r);
    }
    r.html = toHtml(v);
    X.save();
  }, 600);
  return true;
}
// одиночные буквы в полях быстрого листа — текст, а не сочетания клавиш экрана
document.addEventListener(
  'keydown',
  e => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('.quick') || !/^(INPUT|TEXTAREA)$/.test(t.tagName)) return;
    if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key && e.key.length === 1) e.stopPropagation();
  },
  true
);
const QSide = { html, patch, mark, click, change, input, setLogHook: f => (onLog = f), BLOCKS };
reg({ QSide: () => QSide });
export { QSide };
