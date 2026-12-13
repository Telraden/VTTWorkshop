import { HTM, esc, icon } from './util.js';
import { G$ } from './reg.js';
// Лист GURPS и АвПП, блоки «Навыки» и «Техники»: группы навыков по видам, уровни, техники от навыка
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGSkills(X) {
  const blkSkills = () => {
    if (X.blank)
      return HTM`<section class="blk"><h3>Навыки</h3><table class="g-sk"><tr><th>Навык</th><th title="Уровень навыка">Ур.</th><th title="Уровень относительно атрибута">Отн.</th><th title="Вложено очков">Оч.</th>\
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
        <td class="g-skl">${r.lvl == null ? '—' : X.R(X.G.sName(s), r.lvl, 'skill', String(r.attr || '').toLowerCase())}<button type="button" class="ib x g-del" data-gedel="skills|${X.D.skills.indexOf(s)}" title="Убрать навык">×</button>\
        </td>\
        </tr>`;
    return HTM`<section class="blk"><h3>Навыки</h3><div class="row gap g-addrow"><button type="button" class="btn ghost sm" data-gdefroll="1" title="Бросок навыка, которого нет на листе: уровень по умолчанию от атрибута или другого навыка">${icon('dice')}По умолчанию…</button>${X.G.customBtn ? X.G.customBtn('s') : ''}<button type="button" class="btn ghost sm" data-gadd="skill">${icon('plus')}Добавить \
      навык</button><span class="seg g-skv" title="Как группировать навыки">${[
        ['cat', 'По видам'],
        ['attr', 'По атрибутам'],
        ['none', 'Списком'],
      ]
        .map(([k, n]) => `<button type="button" class="${mode === k ? 'on' : ''}" data-gskv="${k}">${n}</button>`)
        .join('')}</span>\
      </div>${
        L.length
          ? HTM`<table class="g-sk g-skt${L.length > 9 ? ' g-sk2' : ''}"><thead>${`<tr><th>Навык</th><th title="Уровень относительно атрибута">Отн.</th><th title="Вложено очков">Оч.</th><th title="Уровень навыка">Ур.</th></tr>`.repeat(L.length > 9 ? 2 : 1)}</thead>${G2.map(
              ([g, rows]) =>
                // группа сворачивается щелчком по заголовку; что свернуто — помнит это приложение (для всех персонажей)
                `<tbody${g && X.skFold().has(g) ? ' class="fold"' : ''}>${
                  g
                    ? `<tr class="g-grp-h"><th colspan="4"><button type="button" class="g-grp-t" data-gskfold="${esc(g)}" aria-expanded="${!X.skFold().has(g)}" title="Свернуть или развернуть группу">${icon('u-chevron-down')}${esc(g)} <small>${rows.length}</small></button></th></tr>`
                    : ''
                }${g && X.skFold().has(g) ? '' : rows.map(tr).join('')}</tbody>`
            ).join('')}\
            </table>`
          : '<p class="muted">Нет навыков. Добавь во вкладке «Создание».</p>'
      }\
      </section>`;
  };
  // hideEmpty (свойство блока в макете): пока у персонажа нет техник или заклинаний, блок пуст и сетка его убирает
  const blkTechniques = it => {
    if (!X.blank && ((it && it.p) || {}).hideEmpty && !(X.D.skills || []).some(s => s.tech)) return '';
    const c = X.blank ? null : X.calc(),
      // по алфавиту, как навыки (аудит 4, п. 30); номер записи для кнопок — по-прежнему indexOf в D.skills
      L = X.blank
        ? []
        : (X.D.skills || []).filter(s => s.tech).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
    return HTM`<section class="blk g-tech${!X.blank && !L.length ? ' g-tech-empty' : ''}"><h3>Техники</h3>${
      X.blank
        ? Array.from(
            { length: X.rowsOf(it, 6) },
            (_, i) => `<div class="row between">${X.line('te_' + i)}${X.line('tel_' + i, 'num')}</div>`
          ).join('')
        : L.length
          ? HTM`<table class="g-sk">${L.map(s => {
              const r = X.G.skillLevel(X.D, s, c);
              return HTM`<tr><td>${esc(s.name)}</td><td class="muted">${esc((s.default || {}).name || '')}</td><td>${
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
                    `<button type="button" class="ib sp-res${s.spend ? ' on' : ''}" data-gspend="t|${X.D.skills.indexOf(s)}" data-cid="${esc(X.C.id)}" title="Ресурс: что тратить при успехе">⚡</button>`
              }</td>\
                </tr>`;
            }).join('')}\
            </table>`
          : '<p class="muted empty">Техник пока нет. <button type="button" class="btn ghost sm" data-wzgo="skills">Добавить в «Создании»</button></p>'
    }\
      </section>`;
  };
  return { blkSkills, blkTechniques };
}
export { makeGSkills };
