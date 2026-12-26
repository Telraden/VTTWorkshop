import { HTM, esc, icon, sign } from './util.js';
import { BookView } from './book-view.js';
import { G$ } from './reg.js';
import { Tpl } from './sheet-layout.js';
import { GURPS4 } from './engine-gurps.js';
// Лист GURPS: реакции, модификаторы броска, блоки черт
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGTraits(X) {
  function appearReact(t) {
    const on = (t.mods || []).filter(m => m.on).map(m => String(m.name || '')),
      lv = on.map(nm => X.APPEAR.find(a => a[0].test(nm))).find(Boolean);
    if (!lv) return [0, 0];
    const flat = on.some(nm => /Androgynous|Impressive|Universal/.test(nm)) && lv[2] ? lv[2] : null;
    return flat != null ? [flat, flat] : lv[1];
  }
  // раны и усталость: пороги в потерянных очках, пройденные отмечены, текущий — выделен (Basic Set, с. 419, 426).
  // Таблица свернута (решение автора 26.12.2026): в заголовке — что действует сейчас и сколько осталось до следующего порога
  function woundsHtml(c) {
    if (!X.G.thresholds) return '';
    const TH = X.G.thresholds(c),
      lost = { hp: Number(X.D.hpLost) || 0, fp: Number(X.D.fpLost) || 0 },
      curOf = k => TH[k].reduce((i, r, j) => (lost[k] >= r[0] ? j : i), -1),
      rows = k => {
        const cur = curOf(k);
        return TH[k]
          .map(([n, t], j) => `<tr class="${j === cur ? 'cur' : j < cur ? 'past' : ''}"><td>${n}</td><td>${esc(t)}</td></tr>`)
          .join('');
      },
      now = ['hp', 'fp'].filter(k => curOf(k) >= 0).map(k => TH[k][curOf(k)][1]),
      left = [
        ['hp', 'ЕЖ'],
        ['fp', 'ЕУ'],
      ]
        .map(([k, n]) => [n, TH[k][curOf(k) + 1], lost[k]])
        .filter(x => x[1])
        .map(([n, r, l]) => `${n} ${r[0] - l}`);
    return HTM`<details class="g-wnd" data-gwnd="1"><summary>Раны и усталость${now.map(t => `<small class="g-wnd-now">${esc(t)}</small>`).join('')}${
      left.length ? `<small class="muted">${now.length ? 'до следующего' : 'до'} штрафа: ${left.join(', ')}</small>` : ''
    }</summary><div class="g-wnd-t"><table class="g-sk"><tr><th>Потеряно ЕЖ</th><th>Что происходит</th></tr>${rows('hp')}</table>\
      <table class="g-sk"><tr><th>Потеряно ЕУ</th><th>Что происходит</th></tr>${rows('fp')}</table></div></details>`;
  }
  // «Модификатор реакции: +1 от Appearance, −2 от Social Stigma = −1» — как на листе GCS: сумма поправок реакции из черт (reaction_bonus)
  function reactLine() {
    const L = [];
    (X.D.traits || []).forEach(t => {
      if (t.disabled) return;
      let n = 0,
        hi = 0;
      (t.features || []).forEach(f => {
        if (f.type === 'reaction_bonus') n += (Number(f.amount) || 0) * (f.per_level ? X.G.lv(t) : 1);
      });
      hi = n;
      if (t.name === 'Appearance') {
        const ap = appearReact(t);
        n = ap[0];
        hi = ap[1];
      }
      if (n || hi) L.push([X.G.ruName(X.S, 't', t) || t.name, n, hi]);
    });
    if (!L.length) return '';
    const tot = L.reduce((m, x) => m + x[1], 0),
      top = L.reduce((m, x) => m + x[2], 0);
    return HTM`<p class="g-react small" data-tip="Поправки к броску реакции из черт (Basic Set, с. 560); условные — в блоке «Условные модификаторы и реакции»">Модификатор реакции: ${L.map(([nm, n, hi]) => `${sign(n)}${hi !== n ? ' (до ' + sign(hi) + ')' : ''} от ${esc(nm)}`).join(', ')} <b>= ${sign(tot)}${top !== tot ? ' (до ' + sign(top) + ')' : ''}</b></p>`;
  }
  // условные модификаторы и реакции из черт (данные GCS): клик кладет поправку в корзину к следующему броску
  function cmods() {
    const L = [];
    (X.D.traits || []).forEach(t =>
      (t.features || []).forEach(f => {
        if (f.type !== 'conditional_modifier' && f.type !== 'reaction_bonus') return;
        const n = (Number(f.amount) || 0) * (f.per_level ? Number(t.levels) || 1 : 1);
        if (n) L.push({ n, text: f.situation || '', from: t.name, re: f.type === 'reaction_bonus' });
      })
    );
    if (!L.length) return '';
    return HTM`<section class="blk"><h3>Условные модификаторы и реакции</h3><ul class="cmods">${L.map(
      x =>
        HTM`<li><button type="button" class="btn ghost sm" data-bskadd="${esc(x.from)}|${x.n}" data-tip="Добавить к следующему броску">${sign(x.n)}</button>\
          <span>${x.re ? '<small class="muted">реакция · </small>' : ''}${esc(x.text)} <small class="muted">(${esc(x.from)})</small>\
          </span></li>`
    ).join('')}\
      </ul>\
      </section>`;
  }
  // черта шаблона расы или класса сеттинга (АвПП): убрать нельзя, только прокачать; нижний предел уровня — выданный шаблоном (lv0)
  const tplFixed = t => !!(X.G.tplLocked && X.G.tplLocked(X.S, t));
  const tplFloor = t => (t.lv0 !== undefined ? Number(t.lv0) || 0 : X.G.lv(t));
  const LOCK_T = 'Черта расы или класса: убрать нельзя, можно только повысить уровень';
  const LOCK_SVG =
    '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z"/></svg>';
  function traitBlock(title, pred) {
    // свой список групп у каждого блока черт: id на странице не повторяется (два блока — преимущества и недостатки)
    const dl = 'gtgl-' + [...String(title)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36);
    if (X.blank)
      return HTM`<section class="blk"><h3>${title}</h3>${Array.from(
        { length: 10 },
        (_, i) => `<div class="row between">${X.line(title[0] + '_' + i)}${X.line(title[0] + 'c_' + i, 'num')}</div>`
      ).join('')}\
        </section>`;
    const L = (X.D.traits || []).filter(pred),
      // расовые черты — под заголовком расы (как контейнер расы в gmentor), классовые — под заголовком класса; своя группа черты важнее.
      // Порядок: раса, класс, группы игрока по алфавиту, «Свои черты» и записи без группы
      hasTpl = (X.D.traits || []).some(t => t.tpl === 'race' || t.tpl === 'class'),
      clsName = t => ((t.tags || []).find(x => /^Класс: /.test(x)) || '').replace(/^Класс: /, ''),
      gk = t =>
        t.group ||
        (t.tpl === 'race'
          ? 'Раса' + (X.D.raceName ? ': ' + X.D.raceName : '')
          : t.tpl === 'class'
            ? 'Класс' + (clsName(t) ? ': ' + clsName(t) : '')
            : hasTpl
              ? 'Свои черты'
              : ''),
      rank = g => (/^Раса(:|$)/.test(g) ? 0 : /^Класс(:|$)/.test(g) ? 1 : g === 'Свои черты' ? 3 : g === '' ? 4 : 2),
      groups = [...new Set(L.map(gk))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ru'));
    const li = t => {
      const i = X.D.traits.indexOf(t),
        lvd = t.can_level || t.points_per_level,
        // черта шаблона расы или класса сеттинга: не убирается, уровень — не ниже выданного шаблоном (решение автора 12.12.2026)
        fix = tplFixed(t),
        low = fix && X.G.lv(t) <= tplFloor(t),
        // заметки сеттинга и свои — одним кратким текстом; описание библиотеки и статья книги — в «описание ▾»
        full = [t.notes, t.local_notes].filter(Boolean).join(' · '),
        sum = X.cutSum(full),
        dsc = X.G.descOf(X.S, t),
        refs = BookView.refsOf(t.reference).length;
      return HTM`<li data-grec="t|${i}">${
        X.ED()
          ? HTM`<span class="row"><button type="button" class="x" data-gtmv="${i}|-1" data-tip="Выше" aria-label="Выше">▲</button><button type="button" class="x" data-gtmv="${i}|1" data-tip="Ниже" aria-label="Ниже">▼</button></span>`
          : ''
      }\
        <span data-tip="${esc(X.tipOf(t))}"${X.bkTip('t', t)}>${X.G.iconOf(X.S, 't', t)}${X.G.nameHtml(X.S, 't', t)}${
          lvd
            ? HTM` <span class="stepper sm"><button type="button" data-gtl="${i}|-1" data-tip="${
                low ? 'Ниже уровня, выданного расой или классом, нельзя' : 'Уровень ниже'
              }" aria-label="${
                low ? 'Ниже уровня, выданного расой или классом, нельзя' : 'Уровень ниже'
              }"${low ? ' disabled' : ''}>−</button><b>${X.G.lv(t)}</b>\
              <button type="button" data-gtl="${i}|1" data-tip="Уровень выше" aria-label="Уровень выше">+</button></span>`
            : ''
        }\
        ${t.cr ? ` ${X.R('Самоконтроль: ' + X.G.nice(t.name), Number(t.cr), '', '')}` : ''}${
          (t.mods || []).filter(m => m.on).length
            ? `<small class="muted"> · ${t.mods
                .filter(m => m.on)
                .map(m => esc(m.name))
                .join(', ')}</small>`
            : ''
        }\
        ${sum.t || dsc || refs ? '<i class="g-tbr" aria-hidden="true"></i>' : ''}${
          sum.t ? `<small class="muted g-tsum"${sum.cut ? ' data-cut="1"' : ''}> · ${esc(sum.t)}</small>` : ''
        }\
        ${X.ED() ? ` <input class="small g-tg" data-gtg="${i}" value="${esc(t.group || '')}" placeholder="группа" list="${dl}">` : ''}${
          sum.cut || dsc || refs
            ? `<details class="g-td"><summary>описание</summary>${sum.cut && X.sumNorm(full) !== X.sumNorm(dsc) ? `<p class="g-tfull">${esc(full)}</p>` : ''}${
                dsc || refs
                  ? BookView.block({ ref: t.reference, en: t.name, ru: X.G.ruName(X.S, 't', t) }, dsc ? `<p>${esc(dsc)}</p>` : '')
                  : ''
              }</details>`
            : ''
        }</span>\
        <b class="${X.G.traitCost(t) < 0 ? 'bad' : ''}">${X.G.traitCost(t)}</b>${
          fix
            ? `<i class="ib g-lock" role="img" aria-label="${LOCK_T}" data-tip="${LOCK_T}">${LOCK_SVG}</i>`
            : `<button type="button" class="ib x g-del" data-gedel="traits|${i}" data-tip="Убрать черту" aria-label="Убрать черту">×</button>`
        }</li>`;
    };
    // группа черт сворачивается щелчком по заголовку; что свернуто — помнится для этого персонажа (kv «ui-view», файл не меняется)
    const UIv = G$.UI || {},
      shut = (UIv.fold || {})[(UIv.cid || '') + ':tg'] || [],
      grp = (g, T) => {
        const ul = `<ul class="g-tr">${T.map(li).join('')}</ul>`;
        if (!g) return ul;
        const key = title + '|' + g,
          sum = T.reduce((n, t) => n + (Number(X.G.traitCost(t)) || 0), 0);
        return `<details class="g-grpd" data-tgfold="${esc(key)}"${shut.includes(key) ? '' : ' open'}><summary><h4 class="g-grp">${esc(g)}</h4><small class="muted">${T.length} · ${sum} оч.</small></summary>${ul}</details>`;
      };
    return HTM`<section class="blk"><h3>${title}</h3><div class="row gap g-addrow">${X.G.customBtn ? X.G.customBtn('t') : ''}<button type="button" class="btn ghost sm" data-gadd="trait">${icon('plus')}Добавить \
      черту</button>\
      </div><datalist id="${dl}">${[...new Set((X.D.traits || []).map(t => t.group).filter(Boolean))]
        .map(g => `<option value="${esc(g)}">`)
        .join('')}\
      </datalist>${
        L.length
          ? groups
              .map(g =>
                grp(
                  g,
                  L.filter(t => gk(t) === g)
                )
              )
              .join('')
          : '<p class="muted empty">Здесь появятся черты. Нажми «Добавить черту».</p>'
      }\
      </section>`;
  }
  const sys = 'gurps4';
  // свойства блоков в редакторе макета: скрытие пустого списка на листе, строк в пустом бланке
  const HIDE = { k: 'hideEmpty', l: 'Не показывать, пока список пуст', t: 'check', d: false },
    ROWS = d => ({ k: 'rows', l: 'Строк в пустом бланке', t: 'number', d }),
    PROPS = { spells: [HIDE, ROWS(10)], techniques: [HIDE, ROWS(6)], equip: [ROWS(16)] };
  [
    ['hero', 'Шапка с портретом', 12, 6, 190, 40],
    ['attrs', 'Атрибуты', 12, 3, 100, 24],
    ['derived', 'Вторичные, ЕЖ и ЕУ', 12, 5, 190, 40],
    ['points', 'Очки', 6, 6, 86, 44],
    ['adv', 'Преимущества', 6, 5, 94, 40],
    ['dis', 'Недостатки', 6, 5, 94, 40],
    ['cmods', 'Условные модификаторы', 6, 4, 94, 30],
    ['skills', 'Навыки', 12, 8, 124, 100],
    ['techniques', 'Техники', 12, 4, 124, 40],
    ['spells', 'Заклинания', 12, 6, 190, 80],
    ['defense', 'Защита и атаки', 12, 6, 190, 50],
    ['enc', 'Нагрузка', 6, 5, 90, 44],
    ['equip', 'Снаряжение', 12, 7, 190, 90],
    ['texts', 'Все тексты', 12, 6, 190, 120],
  ].forEach(([id, name, w, h, cw, ch]) =>
    Tpl.reg('gurps.' + id, {
      system: sys,
      group: 'Блоки',
      name,
      size: { w, h },
      csize: { w: cw, h: ch },
      frame: false,
      ...(PROPS[id] ? { props: PROPS[id] } : {}),
      render: it => X.B[id](it),
    })
  );
  // Калькулятор урона (GURPS Basic Set: множители типа урона — с. B379; части тела — B398–399; шок и тяжелая рана — B419–420)
  // множители раны B379; названия — общий словарь GURPS4.DMG_RU
  const DT = Object.fromEntries(
    Object.entries({ cr: 1, cut: 1.5, imp: 2, 'pi-': 0.5, pi: 1, 'pi+': 1.5, 'pi++': 2, burn: 1, cor: 1, tox: 1, fat: 1 }).map(([k, m]) => [
      k,
      [`${GURPS4.DMG_RU[k][1]} (${k})`, m],
    ])
  );
  const LOC = {
    torso: 'Торс',
    vitals: 'Жизненно важные органы',
    skull: 'Череп',
    eye: 'Глаз',
    face: 'Лицо',
    neck: 'Шея',
    limb: 'Рука или нога',
    ext: 'Кисть или стопа',
    groin: 'Пах',
  };
  return { woundsHtml, reactLine, cmods, tplFixed, tplFloor, traitBlock, DT, LOC };
}
export { makeGTraits };
