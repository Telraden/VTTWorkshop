import { G$ } from './reg.js';
import { Chars } from './data-io.js';
import { HTM, esc, icon } from './util.js';
import { COL_RU, spRu } from './spell-cols.js';
// Лист GURPS и АвПП, блок «Заклинания»: списки, школы, ресурсы, сотворение
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGMagic(X) {
  const blkSpells = it => {
    if (!X.blank && ((it && it.p) || {}).hideEmpty && !(X.D.spells || []).length) return '';
    const c = X.blank ? null : X.calc(),
      SC = G$.SpellCast,
      SF = (X.G.spellFilter = X.G.spellFilter || { q: '', col: '' });
    // заклинания, добавленные кнопкой «Добавить сюда» у списка, попадают в этот список
    if (!X.blank && X.D.pendPool && (X.D.spells || []).length > (Number(X.D.pendCount) || 0)) {
      for (let k = Number(X.D.pendCount) || 0; k < X.D.spells.length; k++) X.D.spells[k].pool = X.D.pendPool;
      delete X.D.pendPool;
      delete X.D.pendCount;
      Chars.save(X.C);
    }
    const L0 = X.blank ? [] : X.D.spells || [],
      pools = X.blank ? [] : X.D.pools || [],
      sq = String(SF.q || '').toLowerCase(),
      // поиск и вкладка школы листа: по названию и школе, без перерисовки при вводе (см. обработчик ввода)
      L = L0.filter(
        s =>
          (!SF.col || (s.college || []).map(String).includes(SF.col)) &&
          (!sq || (X.G.ruName(X.S, 'p', s) + ' ' + s.name + ' ' + (s.college || []).join(' ')).toLowerCase().includes(sq))
      ),
      spRow = s => {
        const r = X.G.skillLevel(X.D, { ...s, _spell: true }, c),
          ix = X.D.spells.indexOf(s);
        return HTM`<tr data-grec="p|${ix}"><td data-tip="${esc(X.tipOf(s))}"${X.bkTip('p', s)}>${X.G.iconOf(X.S, 'p', s)}${X.G.nameHtml(X.S, 'p', s)}${SC ? SC.poolSel(X.C, s, ix) : ''}</td><td class="muted">${esc((s.college || []).map(c => COL_RU[c] || c).join(', '))}</td><td class="muted">${esc(spRu(s.casting_cost))}</td>\
          <td class="muted">${esc(spRu(s.casting_time))}</td><td class="muted">${esc(spRu(s.duration))}</td><td class="sp-fx">${fxChip(s)}</td><td class="muted sp-pts">${
            X.ED()
              ? HTM`<span class="stepper"><button type="button" data-gps="${ix}|-1">−</button><b>${s.points || 0}</b><button type="button" data-gps="${ix}|1">+</button></span>`
              : s.points || 0
          }</td><td>${
            r.lvl == null ? '—' : SC ? SC.controls(X.S, X.C, s, ix) : X.R(s.name, r.lvl, 'skill', String(r.attr || 'iq').toLowerCase())
          }<button type="button" class="ib x g-del" data-gedel="spells|${ix}" title="Убрать заклинание">×</button></td>\
          </tr>`;
      },
      TNm = Object.fromEntries(Object.entries(X.G.DMG_RU).map(([k, v]) => [k, v[1]])),
      fxChip = s => {
        const SD = G$.SpellDmg,
          f = SD && SD.spellDmg(s);
        return f ? `<span class="sb-chip fx" title="Урон за единицу энергии">${esc(f.d)} ${esc(TNm[f.t] || '')}</span>` : '';
      },
      tbl = arr =>
        arr.length
          ? HTM`<table class="g-sk"><tr><th>Заклинание</th><th>Школа</th><th>Цена</th><th>Время</th><th title="Длительность">Длит.</th><th>Эффект</th><th title="Очки, вложенные в заклинание">Очки</th><th title="Бросок сотворения, энергия и атака">Бросок</th>\
            </tr>${arr.map(spRow).join('')}\
            </table>`
          : '<p class="muted empty small">В списке пока ничего нет.</p>';
    // один общий список, пока своих нет; со своими — отдельный блок на каждый: название, ресурс, остаток, «Добавить сюда»
    const body = X.blank
      ? Array.from(
          { length: X.rowsOf(it, 10) },
          (_, i) => `<div class="row between">${X.line('sp_' + i)}${X.line('spl_' + i, 'num')}</div>`
        ).join('')
      : !pools.length
        ? L.length
          ? HTM`${(X.D.res || []).some(r => r.rsv) && SC ? HTM`<div class="sp-solo">${SC.groupHead(X.C, { id: '', name: 'Заклинания' }, c)}</div>` : ''}${tbl(L)}`
          : '<p class="muted empty">Заклинаний пока нет. Нажми «Добавить заклинание».</p>'
        : [{ id: '', name: 'Общий список' }, ...pools]
            .map(
              pl =>
                HTM`<div class="sp-grp">${SC ? SC.groupHead(X.C, pl, c) : ''}${tbl(L.filter(s => (s.pool || '') === pl.id || (pl.id && s.pool === pl.id) || (!pl.id && !pools.some(q => q.id === s.pool))))}</div>`
            )
            .join('');
    const schools = {};
    L0.forEach(s => (s.college || []).forEach(k => (schools[k] = (schools[k] || 0) + 1)));
    // счетчики запасов сил (мана и др.) — над списками заклинаний, рядом с ЕУ, чтобы видеть, чем платятся заклинания
    const spRes = (X.blank ? [] : X.D.res || [])
      .map((r, i) => [r, i])
      .filter(([r]) => r.rsv)
      .map(
        ([r, i]) =>
          `<div class="g-trk g-trk-res" style="--rc:${X.G.resColor ? X.G.resColor(r.name) : '#7aa7ff'}" title="Запас сил «${esc(r.name)}»: отдельный счетчик, в ЕУ не входит (Basic Set, с. 326)"><small>${esc(r.name)}</small><span class="stepper"><button type="button" data-gres="${i}|-1">−</button><b>${Number(r.v) || 0}</b><small>/ ${esc(String(r.max))}</small><button type="button" data-gres="${i}|1">+</button></span></div>`
      )
      .join('');
    const spFp =
      X.blank || !spRes
        ? ''
        : (() => {
            const mx = c.fp,
              now = mx - (Number(X.D.fpLost) || 0);
            return `<div class="g-trk" title="Обычные ЕУ: отдельно от запасов сил"><small>ЕУ</small><span class="stepper"><button type="button" data-glost="fpLost|1">−</button><b class="${now <= 0 ? 'bad' : ''}">${now}</b><small>/ ${mx}</small><button type="button" data-glost="fpLost|-1">+</button></span></div>`;
          })();

    const bar =
      X.blank || L0.length < 6
        ? ''
        : HTM`<div class="sp-bar"><input type="search" data-spq value="${esc(SF.q || '')}" placeholder="Найти заклинание у персонажа" aria-label="Поиск среди заклинаний персонажа"><div class="sp-chips">${
            `<button type="button" class="sb-t${SF.col ? '' : ' on'}" data-spc="">Все <small>${L0.length}</small></button>` +
            Object.keys(schools)
              .sort((a, b) => (COL_RU[a] || a).localeCompare(COL_RU[b] || b, 'ru'))
              .map(
                k =>
                  `<button type="button" class="sb-t${SF.col === k ? ' on' : ''}" data-spc="${esc(k)}">${esc(COL_RU[k] || k)} <small>${schools[k]}</small></button>`
              )
              .join('')
          }</div></div>`;
    return HTM`<section class="blk"><h3>Заклинания</h3>${spRes ? `<div class="g-trks g-sp-res">${spFp}${spRes}</div>` : ''}${bar}${
      X.blank
        ? ''
        : HTM`<div class="row gap g-addrow">${X.G.customBtn ? X.G.customBtn('p') : ''}<button type="button" class="btn ghost sm" data-gadd="spell">${icon('plus')}Добавить заклинание</button><button type="button" class="btn ghost sm" data-gpnew="1" data-cid="${esc(X.C.id)}" title="Отдельный список заклинаний со своим ресурсом: мана, ЕУ, Сила Света…">${icon('plus')}Новый список</button>${L0.length ? HTM`<button type="button" class="btn ghost sm" data-sbook="${X.C.id}" title="Книга заклинаний: школы закладками, значки по страницам, поиск и сотворение">${icon('u-spellbook')}Книга заклинаний</button>` : ''}\
          </div>`
    }\
      ${body}\
      </section>`;
  };
  return { blkSpells };
}
export { makeGMagic };
