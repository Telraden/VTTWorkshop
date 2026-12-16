import { HTM, Inv, esc, icon } from './util.js';
import { G$ } from './reg.js';
import { icoSrc } from './icons.js';
import { Wear } from './gurps-wear.js';
import { sysCap } from './sys-ui.js';
// Лист GURPS и АвПП, блок «Снаряжение»: вкладки и автовкладки, контейнеры, деньги, вес, оружие и патроны
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGEquip(X) {
  const blkEquip = it => {
    if (X.blank)
      return `<section class="blk"><h3>Снаряжение</h3>${Array.from(
        { length: X.rowsOf(it, 16) },
        (_, i) => `<div class="row gap">${X.line('eq_' + i)}${X.line('eqw_' + i, 'num')}</div>`
      ).join('')}</section>`;
    const L = X.D.equip || [],
      c = X.calc(),
      wOf = e => X.G.lbs(e.weight) * Inv.qty(e),
      wIn = b => Inv.kids(L, b).reduce((n, k) => n + wOf(k) + wIn(k), 0);
    // вид инвентаря персонажа: вкладка, поиск, размер надписей, число столбцов, свернутые разделы
    const V = X.invView(),
      ruE = x => X.G.ruName(X.S, 'e', x) || x.name,
      money = v => (X.G.mrule(X.S) ? X.G.coins(v) : '$' + Math.round(v * 100) / 100);
    // вкладки: категории создаются сами по свойствам предметов, свои — вид на тот же инвентарь (предмет не копируется,
    // один предмет может быть в нескольких вкладках)
    const cats = X.invCats(L),
      utabs = X.D.invTabs || [],
      q = String(V.q || '')
        .trim()
        .toLowerCase(),
      inTab = e =>
        !V.tab || (V.tab.startsWith('auto:') ? X.invCatOf(e).includes(V.tab.slice(5)) : (e.tabs || (e.tab ? [e.tab] : [])).includes(V.tab)),
      inQ = e => !q || (ruE(e) + ' ' + (e.name || '') + ' ' + (e.notes || '')).toLowerCase().includes(q),
      on = !!(V.tab || q),
      hit = e => inTab(e) && inQ(e),
      // видно: подходит само или в нем есть подходящее (фильтр и поиск работают и внутри контейнеров)
      vis = (e, n = 0) => !on || hit(e) || (n < 8 && Inv.kids(L, e).some(k => vis(k, n + 1)));
    // действия строки видны всегда: продать за полцены и убрать; во своей вкладке — еще «убрать из вкладки»
    const acts = (e, i) =>
      HTM`<td class="inv-act">${
        V.tab && !V.tab.startsWith('auto:')
          ? `<button type="button" class="ib" data-geuntab="${i}" data-tip="Убрать из вкладки «${esc(V.tab)}» (предмет останется в инвентаре)" aria-label="Убрать из вкладки «${esc(V.tab)}» (предмет останется в инвентаре)">−</button>`
          : ''
      }${G$.ItemUse ? G$.ItemUse.btn(X.S, e, i) : ''}${G$.ItemGive ? G$.ItemGive.btn(i) : ''}<button type="button" class="ib" data-gesell="${i}" data-tip="Продать одну штуку за полцены: ${esc(money(X.G.mrule(X.S) ? Math.floor(X.G.priceOf(X.S, e) * 50 + 1e-6) / 100 : X.G.priceOf(X.S, e) * 0.5))}" aria-label="Продать одну штуку за полцены: ${esc(money(X.G.mrule(X.S) ? Math.floor(X.G.priceOf(X.S, e) * 50 + 1e-6) / 100 : X.G.priceOf(X.S, e) * 0.5))}">½</button><button type="button" class="ib x" data-gedel="equip|${i}" data-tip="Убрать предмет" aria-label="Убрать предмет">×</button></td>`;
    const att = (e, dep = 0) => {
      const i = L.indexOf(e);
      return HTM`<tr class="inv-att" style="--dep:${dep}" draggable="true" data-gedrag="${i}" data-grec="e|${i}" data-tip="Обвес: прикреплен к предмету выше"><td><span class="muted">↳</span> ${X.G.iconOf(X.S, 'e', e)}<span data-tip="${esc(X.G.codesRu(e.notes))}">${X.G.nameHtml(X.S, 'e', e)}</span>${
        fxOf(e).length || e.notes
          ? `<div class="inv-fx">${fxOf(e)
              .map(x => `<span>${esc(x)}</span>`)
              .join('')}${e.notes ? `<small class="muted">${esc(X.G.codesRu(e.notes).slice(0, 90))}</small>` : ''}</div>`
          : ''
      }</td>\
        <td class="inv-qty" data-l="Кол.">${Inv.qty(e)}</td><td class="muted inv-w" data-l="Вес">${X.G.wf(X.S, X.D, e.weight)}</td><td class="muted inv-pr" data-l="Цена">${X.G.pf(X.S, e)}</td><td class="inv-on"></td><td class="inv-on"></td>${acts(e, i).replace('<td class="inv-act">', `<td class="inv-act"><button type="button" class="ib" data-gedet="${i}" data-tip="Снять с оружия: обвес останется в инвентаре рядом; надеть обратно — перетащить на оружие" aria-label="Снять с оружия: обвес останется в инвентаре рядом; надеть обратно — перетащить на оружие">⤴</button>`)}</tr>`;
    };
    // вложенный контейнер (обойма в разгрузке) — строкой в разделе родителя, его содержимое — строками с отступом
    const nested = e => Inv.inBox(L, e) && Inv.isBox(L, e);
    // вложенный контейнер, где лежит один вид предметов: показывается одной строкой, содержимое — бейджем в ней
    const flatKid = e => {
      if (!nested(e)) return null;
      const K = Inv.kids(L, e).filter(k => !k.att);
      return K.length === 1 && !Inv.isBox(L, K[0]) ? K[0] : null;
    };
    // одинаковые строки подряд (7 одинаковых обойм) — одной строкой «×7», раскрываются по нажатию
    const sig = e => {
      const k = flatKid(e);
      return [
        e.name,
        e.ru || '',
        Inv.qty(e),
        e.weight,
        e.value,
        e.notes || '',
        nested(e) && !k ? Math.random() : '',
        k ? [k.name, Inv.qty(k)].join('|') : '',
        Inv.atts(L, e).length,
      ].join('¦');
    };
    const grouped = items => {
      const out = [];
      for (const e of items) {
        const g = out[out.length - 1];
        if (g && sig(g[0]) === sig(e)) g.push(e);
        else out.push([e]);
      }
      return out;
    };
    V.exp = V.exp || [];
    // характеристики оружия под предметом (как в gmentor): по режимам — урон, навык, досягаемость, парирование,
    // точность, дальность, скорострельность, выстрелы, громоздкость, отдача, СЛ
    const WC = X.G.weapons(X.D, c);
    const wstats = e =>
      (e.weapons || [])
        .map(w => {
          const m = WC.find(y => y.item === e.name && (y.usage || '') === (w.usage || '')),
            F = [
              ['', X.G.dmgRu(m ? m.damage : w.damage)],
              ['навык', m && m.skill != null ? m.skill : ''],
              ['дос.', w.reach],
              ['пар.', m && m.parry != null ? m.parry + (m.parryTag || '') : w.parry],
              ['блок', m && m.block != null ? m.block : ''],
              ['точн.', w.accuracy],
              ['дальн.', w.range],
              ['скор.', w.rate_of_fire],
              ['выстр.', w.shots],
              ['громоздк.', w.bulk],
              ['отдача', w.recoil],
              ['СЛ', w.strength],
            ].filter(([, v]) => v !== undefined && v !== null && v !== '' && !/^no$/i.test(String(v)));
          return `<div class="inv-ws">${w.usage ? `<i data-tip="${esc(w.usage)}">${esc(X.G.usageRu(w.usage, X.S))}</i> ` : ''}${F.map(([k, v]) => (k ? `<span><small>${k}</small> ${esc(v)}</span>` : `<b>${esc(v)}</b>`)).join('')}</div>`;
        })
        .join('');
    // что дает обвес: из модификатора gmentor (fx) или из заметки
    const fxOf = e => [...((e.gcs || {}).fx || e.fx || [])];
    // качество: обвес «Отличное качество…» или своя отметка качества предмета
    const qualOf = e =>
      Inv.atts(L, e)
        .filter(a => /качеств|quality/i.test(a.name + ' ' + (a.tags || []).join(' ')))
        .map(a =>
          /отличн|fine/i.test(a.name)
            ? /very|превосх/i.test(a.name)
              ? 'превосходное'
              : 'отличное'
            : /дешев|cheap/i.test(a.name)
              ? 'дешевое'
              : 'хорошее'
        );
    const row = (e, dep = 0) => {
      const i = L.indexOf(e),
        hasW =
          (e.weapons || []).length ||
          /armor|shield|доспех|щит|броня/i.test((e.tags || []).join(' ') + ' ' + (e.grp || '') + ' ' + (e.kind || '')) ||
          (X.G.eqx(e).dr || []).length > 0;
      return (
        HTM`<tr draggable="true" data-gedrag="${i}" data-grec="e|${i}"${nested(e) ? ' class="inv-nest"' : ''} style="--dep:${dep}" data-tip="Перетащи, чтобы переставить или положить в контейнер. Правая кнопка — меню"><td>${e.icon && !/\.svg$/i.test(e.icon) ? `<img class="ico" src="${icoSrc(e.icon)}" alt="">` : X.G.iconOf(X.S, 'e', e)}<span data-tip="${esc(X.G.descOf(X.S, e) || X.G.codesRu(e.notes))}">${X.G.nameHtml(X.S, 'e', e)}</span>${X.G.Grade.tag(X.S, e)}${
          flatKid(e)
            ? (k =>
                ` <span class="inv-in" data-grec="e|${L.indexOf(k)}" data-tip="Внутри: ${esc(ruE(k))}. Правая кнопка — меню патронов">${X.G.iconOf(X.S, 'e', k)}${Inv.qty(k)} × ${esc(ruE(k))}${(k.gcs || {}).fx || k.fx ? `<i>${esc([...((k.gcs || {}).fx || k.fx)].filter(x => x !== 'боеприпас').join(', '))}</i>` : ''}</span>`)(
                flatKid(e)
              )
            : nested(e)
              ? ` <small class="muted">внутри ${X.G.wf(X.S, X.D, wIn(e))}</small>`
              : ''
        }${qualOf(e).length ? ` <span class="inv-q8" data-tip="Качество оружия (Basic Set, с. 274, 280)">${esc(qualOf(e)[0])}</span>` : ''}${
          fxOf(e).length && !Inv.isAtt(L, e)
            ? `<span class="inv-fx in">${fxOf(e)
                .map(x => `<span>${esc(x)}</span>`)
                .join('')}</span>`
            : ''
        }${(() => {
          const st = X.G.objState ? X.G.objState(e) : { k: 'ok' };
          return st.k === 'ok'
            ? ''
            : ` <span class="inv-dur ${st.k}" data-tip="${esc(st.txt)} (Basic Set, с. 483); правая кнопка → «Редактировать» — урон, бросок ЗД, починка">${st.k === 'off' || st.k === 'gone' ? esc(st.txt) : `ЕЖ ${st.cur}/${st.H}`}</span>`;
        })()}${e.notes ? `<small class="muted inv-note"> · ${esc(X.G.codesRu(e.notes).slice(0, 60))}</small>` : ''}${
          X.ED()
            ? HTM` ${Inv.select(L, e, `data-gein="${i}"`, ruE)} <label class="chk small">\
              <input type="checkbox" data-gebox="${i}"${Inv.isBox(L, e) ? ' checked' : ''}><span>контейнер</span></label>`
            : ''
        }${(e.weapons || []).length ? wstats(e) : ''}\
          </td>
      \
          <td class="inv-qty" data-l="Кол.">${
            X.ED()
              ? HTM`<span class="stepper"><button type="button" data-geq="${i}|-1">−</button><b>${Inv.qty(e)}</b><button type="button" data-geq="${i}|1">+</button>\
                </span>`
              : Inv.qty(e)
          }\
          </td>\
          <td class="muted inv-w" data-l="Вес">${X.G.wf(X.S, X.D, e.weight)}</td><td class="muted inv-pr" data-l="Цена">${X.G.pf(X.S, e)}</td>
      <td class="inv-on"${hasW ? ' data-l="Надето"' : ''}>${
        hasW
          ? `<input type="checkbox" data-gworn="${i}"${Inv.worn(L, e) ? ' checked' : ''} data-tip="Надето или в руках: только такое оружие идет в атаки" aria-label="Надето или в руках: только такое оружие идет в атаки">`
          : ''
      }\
          </td>\
          <td class="inv-on"${Inv.inBox(L, e) ? '' : ' data-l="С собой"'}>${
            Inv.inBox(L, e)
              ? ''
              : `<input type="checkbox" data-geon="${i}"${e.equipped !== false ? ' checked' : ''} data-tip="С собой: идет в нагрузку" aria-label="С собой: идет в нагрузку">`
          }\
          </td>${acts(e, i)}\
          </tr>` +
        Inv.atts(L, e)
          .map(a => att(a, dep))
          .join('') +
        (nested(e) && !flatKid(e) && dep < 6
          ? Inv.kids(L, e)
              .filter(k => !k.att && vis(k))
              .map(k => row(k, dep + 1))
              .join('')
          : '')
      );
    };
    const head =
      '<tr><th>Предмет</th><th data-tip="Количество" aria-label="Количество">Кол.</th><th>Вес</th><th>Цена</th><th data-tip="Надето или в руках: только такое оружие идет в атаки">Надето</th><th data-tip="С собой: идет в нагрузку">С собой</th><th></th></tr>';
    let headDone = false;
    const tbl = items => {
      const h = headDone ? '' : head;
      headDone = true;
      return `<table class="g-sk g-inv-t">${h}${grouped(items)
        .map(g => {
          if (g.length === 1) return row(g[0]);
          const key = Inv.id(g[0]),
            open = V.exp.includes(key),
            k = flatKid(g[0]),
            tot = k ? g.length * (Number(k.qty) || 1) : 0;
          return (
            row(g[0]).replace(
              /(<td>)/,
              `$1<button type="button" class="inv-grp${open ? ' on' : ''}" data-gegrp="${esc(key)}" data-tip="${open ? 'Свернуть' : 'Показать каждый'}: одинаковых ${g.length}">×${g.length}${tot ? ` <small>всего ${tot}</small>` : ''}</button>`
            ) +
            (open
              ? g
                  .slice(1)
                  .map(e => row(e).replace('<tr ', '<tr data-grp-sub="1" '))
                  .join('')
              : '')
          );
        })
        .join('')}</table>`;
    };
    const tabBtn = (key, name, n, own) =>
      `<button type="button" role="tab" class="inv-tab${V.tab === key ? ' on' : ''}${own ? ' own' : ''}" aria-selected="${V.tab === key}" data-getab="${esc(key)}" data-getabdrop="${esc(key)}"${
        own
          ? ' data-tip="Своя вкладка: перетащи сюда предмет, чтобы добавить его (предмет не копируется)"'
          : ' data-tip="Категория: собирается сама по свойствам предметов"'
      }>${esc(name)}${n != null ? `<small>${n}</small>` : ''}${
        own && V.tab === key
          ? `<span class="x" data-getabdel="${esc(key)}" data-tip="Убрать вкладку (предметы останутся в инвентаре)" aria-label="Убрать вкладку (предметы останутся в инвентаре)">×</span>`
          : ''
      }</button>`;
    const tabBar = HTM`<div class="inv-tabs" role="tablist" aria-label="Вкладки инвентаря">${tabBtn('', 'Все', L.length)}${cats
      .map(([k, n]) => tabBtn('auto:' + k, k, n))
      .join('')}${utabs
      .map(t => tabBtn(t, t, L.filter(e => (e.tabs || (e.tab ? [e.tab] : [])).includes(t)).length, true))
      .join(
        ''
      )}<button type="button" class="inv-tab add" data-getabadd="1" data-tip="Своя вкладка" aria-label="Своя вкладка">+</button></div>`;
    const view = HTM`<div class="inv-view"><input type="search" class="inv-q" data-gefind="1" value="${esc(V.q || '')}" placeholder="Найти предмет" aria-label="Найти предмет">\
      <span class="seg">${[
        ['s', 'А', 'Мелко'],
        ['m', 'А', 'Обычно'],
        ['l', 'А', 'Крупно'],
      ]
        .map(
          ([k, n, t]) => `<button type="button" class="fs-${k}${V.fs === k ? ' on' : ''}" data-gefs="${k}" data-tip="${t}">${n}</button>`
        )
        .join('')}</span><span class="seg">${[1, 2, 3]
        .map(
          n =>
            `<button type="button" class="${V.cols === n ? 'on' : ''}" data-gecols="${n}" data-tip="${n} ${n === 1 ? 'столбец' : 'столбца'}">${'▮'.repeat(n)}</button>`
        )
        .join('')}</span></div>`;
    // броня по частям тела: итоговое СП, против отдельных видов урона и что его дает (надетые предметы и черты)
    const armorCard = () => {
      // АвПП: руки, кисти, ноги и ступни — по сторонам, как в виде «Инвентарь» (решение автора 15.12.2026; GURPS — как прежде)
      const sided = sysCap(X.S, 'classes'),
        SD = { arm: 'Руки', hand: 'Кисти', leg: 'Ноги', foot: 'Ступни' },
        PARTS = [
          ['skull', 'Череп'],
          ['eye', 'Глаза'],
          ['face', 'Лицо'],
          ['neck', 'Шея'],
          ['torso', 'Торс'],
          ['vitals', 'Жизненно важные органы'],
          ['groin', 'Пах'],
          ['arm', 'Руки'],
          ['hand', 'Кисти'],
          ['leg', 'Ноги'],
          ['foot', 'Ступни'],
        ].flatMap(([gl, n]) =>
          sided && SD[gl]
            ? [
                ['r' + gl, n + ': правая'],
                ['l' + gl, n + ': левая'],
              ]
            : [[gl, n]]
        ),
        TY = [
          ['cr', 'дроб.'],
          ['cut', 'реж.'],
          ['imp', 'прон.'],
          ['pi', 'пробив.'],
          ['burn', 'обжиг.'],
        ],
        worn = L.filter(x => X.G.eqx(x).dr && Inv.carried(L, x, 'equipped') && Inv.worn(L, x)),
        specTxt = sp =>
          sp
            ? ' против ' +
              (
                String(sp)
                  .toLowerCase()
                  .match(/burn|cor|cr|cut|imp|pi|tox|fat/g) || [sp]
              )
                // виды урона по-русски, как в столбце СП
                .map(
                  k =>
                    ({
                      cr: 'дроб.',
                      cut: 'реж.',
                      imp: 'прон.',
                      pi: 'пробив.',
                      burn: 'обжиг.',
                      cor: 'разъед.',
                      tox: 'токс.',
                      fat: 'утомл.',
                    })[k] || k
                )
                .join(', ')
            : '';
      const rows = PARTS.map(([gl, n]) => {
        const skull = gl === 'skull' ? 2 : 0,
          v = X.G.drGcs(X.D, gl, '') + skull,
          alt = TY.map(([t, nm]) => [nm, X.G.drGcs(X.D, gl, t) + skull]).filter(([, x]) => x !== v),
          grp = {};
        alt.forEach(([nm, x]) => (grp[x] = [...(grp[x] || []), nm]));
        const src = [
          ...worn.flatMap(x =>
            X.G.eqx(x)
              .dr.filter(z => X.G.locAny(z.loc, gl))
              .map(z => `${esc(ruE(x))}${esc(X.G.locSideTxt(z.loc, gl))} ${z.n}${esc(specTxt(z.spec))}`)
          ),
          ...(X.D.traits || []).flatMap(t =>
            (t.features || [])
              .filter(f => f.type === 'dr_bonus' && (X.G.locAny(f.locations, gl) || (f.locations || []).includes('all')))
              .map(
                f =>
                  `${esc(X.G.ruName(X.S, 't', t) || t.name)} ${(Number(f.amount) || 0) * (f.per_level ? X.G.lv(t) : 1)}${esc(specTxt(f.specialization))}`
              )
          ),
          ...(skull ? ['череп сам 2'] : []),
        ];
        // СП против отдельных видов урона — мелко под общим числом, чтобы таблица помещалась в блок
        const vs = Object.entries(grp)
          .map(([x, L2]) => `${L2.join(', ')} — ${x}`)
          .join('; ');
        // правая и левая сторона с разным СП (отдельные части брони): крупно — меньшее, мелко — обе стороны
        const sd = X.G.drSidesTxt(X.D, gl, '');
        return HTM`<tr${v ? '' : ' class="muted"'}><td>${n}</td><td class="ar-v">${v}${sd ? `<small class="ar-vs ar-sd">${esc(sd)}</small>` : ''}${vs ? `<small class="ar-vs" data-tip="СП против этих видов урона">${vs}</small>` : ''}</td><td class="small ar-src">${src.map(x => `<span>${x}</span>`).join('') || '<span class="muted">ничего</span>'}</td></tr>`;
      }).join('');
      // слоты куклы — общий список частей тела DOLL_ZONES (конец файла)
      // у АвПП слоты рук, кистей, ног и ступней — по сторонам: правая — слева на рисунке (персонаж смотрит на нас), левая — справа
      const SLOTS = sided
          ? X.DOLL_ZONES.flatMap(z =>
              SD[z[0][0]]
                ? [
                    [['r' + z[0][0]], SD[z[0][0]] + ': правая', 'l', z[3], z[0][0], 'r'],
                    [['l' + z[0][0]], SD[z[0][0]] + ': левая', 'r', [200 - z[3][0], z[3][1]], z[0][0], 'l'],
                  ]
                : [z]
            )
          : X.DOLL_ZONES,
        drv = gl => X.G.drGcs(X.D, gl, '') + (gl === 'skull' ? 2 : 0),
        altTxt = gl => {
          const v = drv(gl),
            grp = {};
          TY.forEach(([t, nm]) => {
            const x = X.G.drGcs(X.D, gl, t) + (gl === 'skull' ? 2 : 0);
            if (x !== v) grp[x] = [...(grp[x] || []), nm];
          });
          return Object.entries(grp)
            .map(([x, L2]) => `${L2.join(', ')} ${x}`)
            .join('; ');
        },
        covers = (x, P) => Wear.covers(X.G, x, P),
        slot = ([P, n], k) => {
          const items = worn.filter(x => covers(x, P)),
            open = V.slot === k,
            cand = L.filter(x => !worn.includes(x) && covers(x, P) && !x.destroyed),
            main = drv(P[0]),
            other = P.slice(1)
              .map(gl => [gl, drv(gl)])
              .filter(([, v]) => v !== main),
            NM = { face: 'лицо', eye: 'глаза', vitals: 'органы', skull: 'череп' };
          return HTM`<div class="ar-slot${items.length ? ' on' : ''}${open ? ' open' : ''}" data-act="arslot" data-arslot="${k}" data-tip="Нажми: снять или надеть другое" tabindex="0"><div class="ar-sh"><span>${n}</span><b data-tip="СП">${main}</b></div>${
            other.length ? `<small class="muted">${other.map(([gl, v]) => `${NM[gl] || gl} ${v}`).join(', ')}</small>` : ''
          }${X.G.drSidesTxt(X.D, P[0], '') ? `<small class="ar-alt ar-sd">${esc(X.G.drSidesTxt(X.D, P[0], ''))}</small>` : ''}${altTxt(P[0]) ? `<small class="ar-alt">${esc(altTxt(P[0]))}</small>` : ''}<div class="ar-it">${
            items.length ? items.map(x => `<span>${esc(ruE(x))}</span>`).join('') : '<span class="muted">Нажми, чтобы надеть</span>'
          }</div>${
            open
              ? `<div class="ar-acts">${items
                  .map(x => `<button type="button" class="ib" data-aroff="${L.indexOf(x)}">Снять: ${esc(ruE(x))}</button>`)
                  .join('')}${cand
                  .map(
                    x =>
                      `<button type="button" class="ib on" data-aron="${L.indexOf(x)}|${k}" data-tip="Надеть; то, что закрывает только эти же места, снимается">${items.length ? 'Заменить на' : 'Надеть'}: ${esc(ruE(x))}</button>`
                  )
                  .join(
                    ''
                  )}${items.length || cand.length ? '' : '<small class="muted">в инвентаре нет ничего для этой части тела</small>'}</div>`
              : ''
          }</div>`;
        };
      const doll = HTM`<div class="ar-doll"><div class="ar-col">${SLOTS.map((x, k) => (x[2] === 'l' ? slot(x, k) : '')).join('')}</div>\
        <svg class="ar-fig" viewBox="0 0 200 360" role="img" aria-label="Силуэт персонажа со СП по частям тела">\
        <g class="ar-body"><circle cx="100" cy="28" r="20"/><rect x="90" y="48" width="20" height="14" rx="4"/>\
        <path d="M64 64 Q100 56 136 64 L132 168 Q100 176 68 168 Z"/><path d="M64 66 L40 100 L28 178 L40 180 L54 108 L70 92 Z"/>\
        <path d="M136 66 L160 100 L172 178 L160 180 L146 108 L130 92 Z"/><circle cx="34" cy="190" r="9"/><circle cx="166" cy="190" r="9"/>\
        <path d="M70 170 L98 172 L96 322 L80 324 Z"/><path d="M130 170 L102 172 L104 322 L120 324 Z"/>\
        <rect x="70" y="324" width="28" height="14" rx="5"/><rect x="102" y="324" width="28" height="14" rx="5"/></g>\
        <image class="ar-art" href="${X.G.dollArt(X.C)}" x="-20" y="0" width="240" height="360" preserveAspectRatio="xMidYMid meet"/>\
        ${SLOTS.map(([P, , , xy, tw, sd]) => {
          // у картинки расы свои точки (tools/doll-import.js → points.json), иначе — точки нарисованного силуэта;
          // у левой стороны — та же точка зеркально (рисунок и картинка расы — по середине 100)
          const dp = X.DOLL_PTS && X.DOLL_PTS[(X.G.dollArt(X.C).match(/([a-z-]+-[mf])\.webp$/) || [])[1]],
            pt = dp && dp[X.DOLL_KEY[tw || P[0]]],
            [x, y] = pt ? (sd === 'l' ? [200 - pt[0], pt[1]] : pt) : xy;
          const v = drv(P[0]);
          return `<g class="ar-b${v ? ' on' : ''}"><circle cx="${x}" cy="${y}" r="11"/><text x="${x}" y="${y + 4}">${v}</text></g>`;
        }).join('')}</svg>\
        <div class="ar-col">${SLOTS.map((x, k) => (x[2] === 'r' ? slot(x, k) : '')).join('')}</div></div>`;
      return card(
        'armor',
        'Броня по частям тела',
        `надето: ${worn.length ? worn.map(x => esc(ruE(x))).join(', ') : 'ничего'}`,
        `<details class="ar-dollw"${closed.has('armor-doll') ? '' : ' open'} data-gefold="armor-doll"><summary>Кукла персонажа</summary><p class="ar-sex muted small" data-dollsex="${X.G.genderOf(X.C)}">${
          // кукла — по полу персонажа (при создании или в «Текстах» → «Личные данные»); переключателя здесь нет (решение автора 12.12.2026)
          X.G.sexIn(X.C)
            ? `Кукла по полу персонажа: ${X.G.sexIn(X.C) === 'f' ? 'женщина' : 'мужчина'}. Сменить пол — во вкладке «Backstory», «Личные данные».`
            : 'Пол персонажа не указан: кукла мужская. Указать пол — во вкладке «Backstory», «Личные данные».'
        }</p>${X.G.dollFormHtml(X.C)}${doll}</details><details class="ar-more"><summary>Подробно: каждая часть тела и что дает СП</summary><table class="g-sk g-inv-t ar-t"><tr><th>Часть тела</th><th data-tip="Сопротивление повреждениям (DR); мелко — против отдельных видов урона" aria-label="Сопротивление повреждениям (DR); мелко — против отдельных видов урона">СП</th><th>Что дает</th></tr>${rows}</table></details>`,
        '',
        ' inv-armor',
        null
      );
    };
    // разделы: на себе и с собой, каждый верхний контейнер, не с собой
    const topL = L.filter(e => !Inv.inBox(L, e)),
      boxes = topL.filter(e => Inv.isBox(L, e) && vis(e)),
      loose = topL.filter(e => !Inv.isBox(L, e) && vis(e)),
      self = loose.filter(e => e.equipped !== false && !e.stored),
      away = loose.filter(e => e.equipped === false || e.stored);
    const closed = new Set(V.closed || []);
    const card = (key, title, info, body, extra = '', cls = '', bin = '') =>
      HTM`<details class="inv-sec${cls}"${closed.has(key) ? '' : ' open'} data-gefold="${esc(key)}"${bin !== null ? ` data-gebin="${esc(bin)}"` : ''}><summary><b>${title}</b>${
        info ? ` <small class="muted">${info}</small>` : ''
      }<span class="sp"></span>${extra}</summary>${body}</details>`;
    const secs = [
      !q && (V.tab === 'auto:Броня' || (!V.tab && L.some(x => X.G.eqx(x).dr))) ? armorCard() : '',
      self.length || !on
        ? card(
            'self',
            'На себе и с собой',
            `${self.length} · ${X.G.wf(
              X.S,
              X.D,
              self.reduce((n, e) => n + wOf(e) + wIn(e), 0)
            )}`,
            self.length ? tbl(self) : '<p class="muted small">Ничего. Перетащи сюда предмет, чтобы вынуть его из контейнера.</p>'
          )
        : '',
      ...boxes.map(b => {
        const bi = L.indexOf(b),
          carried = Inv.carried(L, b, 'equipped'),
          items = Inv.kids(L, b).filter(k => !k.att && (!on || hit(b) ? !q || vis(k) : vis(k)));
        return card(
          Inv.id(b),
          esc(ruE(b)),
          `внутри ${X.G.wf(X.S, X.D, wIn(b))}, сам ${X.G.wf(X.S, X.D, b.weight || '0')}`,
          items.length ? tbl(items) : '<p class="muted small">Контейнер пока пуст: перетащи сюда предмет.</p>',
          HTM`<label class="chk small"><input type="checkbox" data-geon="${bi}"${b.equipped !== false ? ' checked' : ''}><span>ношу</span></label><button type="button" class="btn ghost xs" data-gdrop="${bi}">${
            b.equipped !== false ? 'Сбросить' : 'Поднять'
          }</button>${
            X.ED() ? ` ${Inv.select(L, b, `data-gein="${bi}"`, ruE)}` : ''
          }<button type="button" class="ib" data-gesell="${bi}" data-tip="Продать контейнер за полцены (содержимое останется у персонажа)" aria-label="Продать контейнер за полцены (содержимое останется у персонажа)">½</button><button type="button" class="ib x" data-gedel="equip|${bi}" data-tip="Убрать контейнер (содержимое останется у персонажа)" aria-label="Убрать контейнер (содержимое останется у персонажа)">×</button>`,
          ` inv-box${carried ? '' : ' off'}`,
          Inv.id(b)
        ).replace('<summary>', `<summary data-grec="e|${bi}">`);
      }),
      away.length ? card('away', 'Не с собой', `${away.length} · не идет в нагрузку и атаки`, tbl(away), '', ' inv-away', '!away') : '',
    ].filter(Boolean);
    return HTM`<section class="blk g-inv fs-${V.fs}"><h3>Снаряжение${G$.Hands ? G$.Hands.chip(X.D, X.S) : ''}</h3>${X.G.moneyHtml(X.S, X.D, 'Деньги')}
      \
      <p class="small muted">В нагрузке: ${X.G.wf(X.S, X.D, c.wt ?? 0)}. Базовый груз ${X.G.wf(X.S, X.D, c.bl)}. Сброшенные контейнеры не считаются.</p>
      <div \
      class="row gap g-addrow">\
      ${X.G.customBtn ? X.G.customBtn('e') : ''}<button type="button" class="btn ghost sm" data-gadd="item">${icon('plus')}Добавить или купить предмет</button>${
        L.length > 1
          ? `<span class="g-sort"><small class="muted">Порядок:</small>${[
              ['name', 'А–Я'],
              ['cat', 'Категория'],
              ['price', 'Цена'],
              ['weight', 'Вес'],
            ]
              .map(([k, n]) => `<button type="button" class="btn ghost sm" data-gesort="${k}">${n}</button>`)
              .join('')}</span>`
          : ''
      }${view}\
      </div>${tabBar}
      ${
        L.length
          ? secs.length
            ? `<div class="inv-cols" style="--cols:${V.cols}">${secs.join('')}</div>`
            : '<p class="muted">Ничего не найдено.</p>'
          : '<p class="muted">Здесь появятся вещи персонажа. Добавь их из компендиума (Ctrl+Q).</p>'
      }</section>`;
  };
  return { blkEquip };
}
export { makeGEquip };
