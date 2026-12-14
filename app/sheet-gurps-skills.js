import { HTM, esc, icon } from './util.js';
import { G$ } from './reg.js';
import './gurps-tech-auto.js';
// Лист GURPS и АвПП, блоки «Навыки» и «Техники»: группы навыков по видам, уровни, техники от навыка
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGSkills(X) {
  const blkSkills = () => {
    if (X.blank)
      return HTM`<section class="blk"><h3>Навыки</h3><table class="g-sk"><tr><th>Навык</th><th data-tip="Уровень навыка" aria-label="Уровень навыка">Ур.</th><th data-tip="Уровень относительно атрибута" aria-label="Уровень относительно атрибута">Отн.</th><th data-tip="Вложено очков" aria-label="Вложено очков">Оч.</th>\
        </tr>${Array.from(
          { length: 22 },
          (_, i) =>
            HTM`<tr><td>${X.line('sk_' + i)}</td><td>${X.line('skl_' + i, 'num')}</td><td>${X.line('skr_' + i, 'num')}</td><td>${X.line('skp_' + i, 'num')}</td>\
              </tr>`
        ).join('')}\
        </table>\
        </section>`;
    const c = X.calc(),
      // название для показа: у записи из переведенного файла gmentor специализация уже стоит в названии — не повторяем
      shown = s => (/[а-яё]/i.test(s.name) && /\)\s*$/.test(s.name) ? s.name : X.G.sName(s)),
      L = (X.D.skills || [])
        .filter(s => !s.tech)
        .map(s => ({ s, r: X.G.skillLevel(X.D, s, c) }))
        .sort((a, b) => (X.G.ruName(X.S, 's', a.s) || shown(a.s)).localeCompare(X.G.ruName(X.S, 's', b.s) || shown(b.s), 'ru'));
    // группы навыков: по видам (из меток библиотеки GCS), по атрибутам или одним списком; своя группа записи (grp) важнее
    const mode = ['cat', 'attr', 'none'].includes(X.D.skView) ? X.D.skView : 'cat',
      grpOf = s => (s.grp ? s.grp : mode === 'attr' ? X.G.ANAME[X.G.attrOf(s)] || X.G.attrOf(s).toUpperCase() : X.skCat(s)),
      order = mode === 'cat' ? X.SK_CATS.map(x => x[0]) : mode === 'attr' ? ['ЛВ', 'ИН', 'ЗД', 'СЛ', 'Восприятие', 'Воля'].map(x => x) : [],
      G2 =
        mode === 'none'
          ? [['', L]]
          : [...new Set(L.map(x => grpOf(x.s)))]
              .sort(
                (x, y) =>
                  // «Прочее» — всегда последней, после своих групп игрока
                  (x === 'Прочее' ? 100 : order.indexOf(x) < 0 ? 99 : order.indexOf(x)) -
                    (y === 'Прочее' ? 100 : order.indexOf(y) < 0 ? 99 : order.indexOf(y)) || x.localeCompare(y, 'ru')
              )
              .map(g => [g, L.filter(x => grpOf(x.s) === g)]);
    // уровень относительно атрибута; на узком экране он показывается под названием, а не своим столбцом
    const relTxt = r => (X.G.ANAME[r.attr] || r.attr) + (r.rel >= 0 ? '+' : '') + r.rel;
    const tr = ({ s, r }) =>
      HTM`<tr data-grec="s|${X.D.skills.indexOf(s)}"><td data-tip="${esc(X.tipOf(s))}"${X.bkTip('s', s)}><div class="g-skn">${X.G.iconOf(X.S, 's', s) || '<span></span>'}<div>${X.G.nameHtml(X.S, 's', s, shown(s))}${X.wildHtml(s)}${
        r.rel == null ? '' : `<small class="g-skr muted">${esc(relTxt(r))}</small>`
      }</div></div></td><td class="muted g-skrc">${r.rel == null ? '' : relTxt(r)}</td>\
        <td class="muted">${
          X.ED()
            ? HTM`<span class="stepper"><button type="button" data-ges="${X.D.skills.indexOf(s)}|-1">−</button><b>${s.points || 0}</b>\
              <button type="button" data-ges="${X.D.skills.indexOf(s)}|1">+</button></span>`
            : s.points || 0
        }\
        </td>\
        <td class="g-skl">${r.lvl == null ? '—' : X.R(X.G.sName(s), r.lvl, 'skill', String(r.attr || '').toLowerCase())}<button type="button" class="ib x g-del" data-gedel="skills|${X.D.skills.indexOf(s)}" data-tip="Убрать навык" aria-label="Убрать навык">×</button>\
        </td>\
        </tr>`;
    return HTM`<section class="blk"><h3>Навыки</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-gdefroll="1" data-tip="Бросок навыка, которого нет на листе: уровень по умолчанию от атрибута или другого навыка">${icon('dice')}По умолчанию…</button>${X.G.customBtn ? X.G.customBtn('s') : ''}<button type="button" class="btn ghost sm" data-gadd="skill">${icon('plus')}Добавить \
      навык</button><span class="seg g-skv">${[
        ['cat', 'По видам'],
        ['attr', 'По атрибутам'],
        ['none', 'Списком'],
      ]
        .map(([k, n]) => `<button type="button" class="${mode === k ? 'on' : ''}" data-gskv="${k}">${n}</button>`)
        .join('')}</span>\
      </div>${
        L.length
          ? HTM`<table class="g-sk g-skt${L.length > 9 ? ' g-sk2' : ''}"><thead>${`<tr><th>Навык</th><th data-tip="Уровень относительно атрибута" aria-label="Уровень относительно атрибута">Отн.</th><th data-tip="Вложено очков" aria-label="Вложено очков">Оч.</th><th data-tip="Уровень навыка" aria-label="Уровень навыка">Ур.</th></tr>`.repeat(L.length > 9 ? 2 : 1)}</thead>${G2.map(
              ([g, rows]) =>
                // группа сворачивается щелчком по заголовку; что свернуто — помнит это приложение (для всех персонажей)
                `<tbody${g && X.skFold().has(g) ? ' class="fold"' : ''}>${
                  g
                    ? `<tr class="g-grp-h"><th colspan="4"><button type="button" class="g-grp-t" data-gskfold="${esc(g)}" aria-expanded="${!X.skFold().has(g)}" data-tip="Свернуть или развернуть группу">${icon('u-chevron-down')}${esc(g)} <small>${rows.length}</small></button></th></tr>`
                    : ''
                }${g && X.skFold().has(g) ? '' : rows.map(tr).join('')}</tbody>`
            ).join('')}\
            </table>`
          : '<p class="muted">Нет навыков. Добавь во вкладке «Создание».</p>'
      }\
      </section>`;
  };
  // hideEmpty (свойство блока в макете): пока у персонажа нет техник или заклинаний, блок пуст и сетка его убирает
  // доступные техники (gurps-tech-auto.js): от навыков персонажа, 0 очков, уровень по умолчанию; не записываются в персонажа
  const autoOf = c => (X.blank || !G$.TechAuto ? [] : G$.TechAuto.list(X.S, X.D, c));
  const blkTechniques = it => {
    const c = X.blank ? null : X.calc(),
      A = autoOf(c),
      // общие приемы с подстановкой навыка (Финт от любого навыка ближнего боя): одна строка на технику, уровни от подходящих навыков
      GN = X.blank || !G$.TechAuto ? [] : G$.TechAuto.general(X.S, X.D, c);
    if (!X.blank && ((it && it.p) || {}).hideEmpty && !(X.D.skills || []).some(s => s.tech) && !A.length && !GN.length) return '';
    // по алфавиту, как навыки (аудит 4, п. 30); номер записи для кнопок — по-прежнему indexOf в D.skills
    const L = X.blank
      ? []
      : (X.D.skills || []).filter(s => s.tech).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
    const sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0');
    // кнопка броска техники: купленной и доступной одинаково (техника заклинания — с ценой и ресурсом)
    const rollBtn = (s, r, i) =>
      r.lvl == null
        ? '—'
        : X.R(s.name, r.lvl, 'skill', String(r.attr || 'iq').toLowerCase(), '', '', {
            ...(X.spFx(s) || {}),
            spell: 1,
            sk: s.name,
            tech: 1,
            pay: {
              res: (s.spend || {}).res || 'fp',
              fixed: null,
              n: (s.spend || {}).n != null ? Number(s.spend.n) : G$.SpellCast.techCost(X.D, s),
              full: (s.spend || {}).n != null ? Number(s.spend.n) : G$.SpellCast.techCost(X.D, s) || 0,
            },
          }) +
          (i == null
            ? ''
            : `<button type="button" class="ib sp-res${s.spend ? ' on' : ''}" data-gspend="t|${i}" data-cid="${esc(X.C.id)}" data-tip="Ресурс: что тратить при успехе" aria-label="Ресурс: что тратить при успехе">⚡</button>`);
    // «+» у техники на 0 очков (доступной или добавленной общей): требования не выполнены — выключена, видно чего нет
    const buyBtn = (pre, attr, ru) => {
      const miss = G$.TechAuto ? G$.TechAuto.prereqMiss(X.S, X.D, pre) : [];
      return miss.length
        ? `<button type="button" class="ib g-tqbuy" disabled aria-label="Вложить очки нельзя: нужно ${esc(miss.join(', '))}" data-tip="Вложить очки нельзя: нужно ${esc(miss.join(', '))}">${icon('plus')}</button>`
        : `<button type="button" class="ib g-tqbuy" ${attr} aria-label="Вложить очки: ${esc(ru)}" data-tip="Вложить очки: техника станет купленной">${icon('plus')}</button>`;
    };
    const ownRows = L.map(s => {
      const r = X.G.skillLevel(X.D, s, c),
        i = X.D.skills.indexOf(s),
        df = s.default || {};
      const miss = !(Number(s.points) > 0) && G$.TechAuto ? G$.TechAuto.prereqMiss(X.S, X.D, s.prereqs) : [];
      return HTM`<tr data-grec="s|${i}"><td data-tip="${esc(X.tipOf(s))}">${X.G.nameHtml(X.S, 's', s)}</td><td class="muted">${esc((df.name && X.G.ruName(X.S, df.of === 'spell' ? 'p' : 's', df.name)) || df.name || '')}${
        df.modifier ? ' ' + sg(Number(df.modifier)) : ''
      }${miss.length ? `<small class="g-tq-miss"> · для очков нужно: ${esc(miss.join(', '))}</small>` : ''}</td><td class="muted">${
        X.ED()
          ? HTM`<span class="stepper"><button type="button" data-ges="${i}|-1" aria-label="Меньше очков">−</button><b>${s.points || 0}</b><button type="button" data-ges="${i}|1" aria-label="Больше очков">+</button></span>`
          : (s.points || 0) +
            (Number(s.points) > 0 || X.blank ? '' : buyBtn(s.prereqs, `data-ges="${i}|1"`, X.G.ruName(X.S, 's', s) || s.name))
      }</td><td class="g-skl">${rollBtn(s, r, i)}</td></tr>`;
    }).join('');
    // доступные — группами по навыку (атрибуту, заклинанию); группа свернута, пока ее не раскрыли (помнит приложение)
    const P = [...new Set(A.map(a => a.parRu))],
      open = g => X.skFold().has('tq:' + g),
      autoRows = P.map(g => {
        const R = A.filter(a => a.parRu === g);
        return `<tbody class="g-tq${open(g) ? '' : ' fold'}"><tr class="g-grp-h"><th colspan="4"><button type="button" class="g-grp-t" data-gskfold="${esc('tq:' + g)}" aria-expanded="${open(g)}">${icon('u-chevron-down')}Доступно от «${esc(g)}» <small>${R.length}</small></button></th></tr>${
          open(g)
            ? R.map(
                a =>
                  HTM`<tr class="g-tq-r" data-tqkey="${esc(a.key)}"><td data-tip="${esc(X.tipOf(a.rec))}">${X.G.nameHtml(X.S, 's', a.rec)}</td><td class="muted g-tq-w">${esc(a.parRu)} ${sg(a.mod)}${
                    a.limit != null ? `<small> · не выше ${esc(a.parRu)} ${sg(a.limit)}</small>` : ''
                  }${
                    // требования техники не выполнены: пользоваться можно по умолчанию, вложить очки — нет (решение автора 14.12.2026)
                    a.miss.length ? `<small class="g-tq-miss"> · для очков нужно: ${esc(a.miss.join(', '))}</small>` : ''
                  }</td><td class="muted">0${X.blank ? '' : buyBtn(a.lib.prereqs, `data-gtqbuy="${esc(a.key)}"`, a.ru)}</td><td class="g-skl">${rollBtn(a.rec, { lvl: a.lvl, attr: a.attr ? a.rec.default.type : a.par.name })}</td></tr>`
              ).join('')
            : ''
        }</tbody>`;
      }).join('');
    const go = 'tq:*общие',
      genRows = GN.length
        ? `<tbody class="g-tq g-tq-gen${X.skFold().has(go) ? '' : ' fold'}"><tr class="g-grp-h"><th colspan="4"><button type="button" class="g-grp-t" data-gskfold="${go}" aria-expanded="${X.skFold().has(go)}">${icon('u-chevron-down')}Общие приемы <small>${GN.length}</small></button></th></tr>${
            X.skFold().has(go)
              ? GN.map(
                  g =>
                    HTM`<tr class="g-tq-r g-tq-g" data-tqgen="${esc(g.id)}"><td data-tip="${esc(X.tipOf(g.rec))}">${X.G.nameHtml(X.S, 's', g.rec)}</td><td class="muted g-tq-w">${esc(g.phRu)} ${sg(g.mod)}${
                      g.limit != null ? `<small> · не выше навыка ${sg(g.limit)}</small>` : ''
                    }</td><td class="muted">0<button type="button" class="ib g-tqbuy" data-gtqgen="${esc(g.id)}" aria-label="Вложить очки: ${esc(g.ru)} — выбрать навык" data-tip="Вложить очки: выбрать навык">${icon('plus')}</button></td><td class="g-skl g-tq-lv">${g.items
                      .map(
                        a =>
                          `<span class="g-tq-one"><small>${esc(a.parRu)}</small>${rollBtn({ ...a.rec, name: a.rec.name + ' (' + a.parRu + ')' }, { lvl: a.lvl, attr: a.par.name })}</span>`
                      )
                      .join('')}</td></tr>`
                ).join('')
              : ''
          }</tbody>`
        : '';
    const head = `<thead><tr><th>Техника</th><th>От чего</th><th data-tip="Вложено очков" aria-label="Вложено очков">Оч.</th><th data-tip="Уровень техники" aria-label="Уровень техники">Ур.</th></tr></thead>`;
    return HTM`<section class="blk g-tech${!X.blank && !L.length && !A.length && !GN.length ? ' g-tech-empty' : ''}"><h3>Техники</h3>${''}${
      X.blank
        ? Array.from(
            { length: X.rowsOf(it, 6) },
            (_, i) => `<div class="row between">${X.line('te_' + i)}${X.line('tel_' + i, 'num')}</div>`
          ).join('')
        : L.length || A.length || GN.length
          ? `<table class="g-sk g-tq-t">${head}${L.length ? `<tbody>${ownRows}</tbody>` : ''}${autoRows}${genRows}</table>${
              A.length || GN.length
                ? '<p class="muted small g-tq-n">Доступные без очков — по умолчанию от навыка, штраф виден рядом.</p>'
                : ''
            }`
          : '<p class="muted empty">Техник пока нет. <button type="button" class="btn ghost sm" data-wzgo="skills">Добавить в «Создании»</button></p>'
    }\
      </section>`;
  };
  return { blkSkills, blkTechniques };
}
export { makeGSkills };
