import { G$ } from './reg.js';
import { $, HTM, esc, icon, toast } from './util.js';
import { PF2 } from './engine-pf2.js';
// Мастер создания персонажа Pathfinder 2e: шаги, повышения характеристик, план на 20 уровней, заклинания и снаряжение.
// Вынесено из engine-pf2.js: правила и расчеты остаются в движке, здесь только экран создания.
const { AB, ABR, RANK, SIZE, SK, SLN, STEPS, TRAD, TRN, takeItem, by, calc, featPool, lib, plan, preChk, priceTxt, ru, sg, validate, wst } =
  PF2;
async function wizard(root, S, c, save, rerender) {
  const L = await lib(S),
    d = c.data;
  let step = root.dataset.step || 'class';
  if (!STEPS.some(s => s[0] === step)) step = 'class';
  const C = calc(S, d),
    checks = validate(S, d, c),
    okStep = id => checks.filter(x => x.step === id).every(x => x.ok);
  const nav = HTM`<ol class="wz-steps">${STEPS.map(
    ([id, t], i) =>
      HTM`<li><button type="button" class="wz-s${id === step ? ' on' : ''}${id !== 'done' && okStep(id) ? ' ok' : ''}" data-step="${id}">\
        <span>${i + 1}</span>${t}</button></li>`
  ).join('')}\
    </ol>`;
  const card = (attr, id, on, title, sub) =>
    HTM`<button type="button" class="sys dpick${on ? ' on' : ''}" ${attr}="${id}"><b>${title}</b><small>${sub}</small>\
      </button>`;
  const cl = by(L, 'classes', d.cls),
    an = by(L, 'ancestries', d.anc),
    bg = by(L, 'backgrounds', d.bg);
  let body = '';
  if (step === 'class')
    body = HTM`<h2>Имя, класс и уровень</h2><div class="grid3"><label class="f">Имя персонажа<input data-c="name" value="${esc(c.name)}">\
      </label><label class="f">Уровень<select data-plv="1">${Array.from(
        { length: 20 },
        (_, i) => `<option${d.level === i + 1 ? ' selected' : ''}>${i + 1}</option>`
      ).join('')}</select>\
      </label></div>
    <div class="sgrid">${L.classes
      .map(k =>
        card(
          'data-pcls',
          k.id,
          d.cls === k.id,
          ru(k.id, k.name),
          `ОЗ ${k.hp} + ТЕЛ за уровень · ключевая ${k.key.map(a => ABR[a]).join(' или ')}${k.spellcasting ? ' · заклинания' : ''} · ${k.src}`
        )
      )
      .join('')}\
      </div>
    \
      ${
        cl
          ? HTM`<details class="pickbox" open><summary>${esc(cl.name)}: особенности 1 уровня</summary>${cl.features
              .filter(f => f.level === 1)
              .map(f => `<p><b>${esc(f.name)}.</b> ${esc(f.desc.slice(0, 500))}${f.desc.length > 500 ? '…' : ''}</p>`)
              .join('')}\
            </details>`
          : ''
      }`;
  if (step === 'origin') {
    const H = L.heritages.filter(h => h.anc === d.anc || !h.anc);
    body = HTM`<h2>Народ и наследие</h2><div class="sgrid">${L.ancestries
      .map(x =>
        card(
          'data-panc',
          x.id,
          d.anc === x.id,
          ru(x.id, x.name),
          `ОЗ ${x.hp} · ${SIZE[x.size] || x.size} · скорость ${x.speed} фт. · ${x.src}`
        )
      )
      .join('')}</div>
      \
      ${
        an
          ? HTM`<details class="pickbox"><summary>О народе</summary><p>${esc(an.desc).replace(/\n/g, '<br>')}</p></details><h3>Наследие</h3>\
            <div class="sgrid">${H.map(h =>
              card(
                'data-pher',
                h.id,
                d.her === h.id,
                esc(h.name) + (h.anc ? '' : ' <small>(универсальное)</small>'),
                esc(h.desc.slice(0, 160)) + '…'
              )
            ).join('')}</div>`
          : ''
      }`;
  }
  if (step === 'bg')
    body = HTM`<h2>Предыстория</h2><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}"><div class="sgrid">${L.backgrounds
      .filter(b => !wst.q || b.name.toLowerCase().includes(wst.q.toLowerCase()))
      .map(b =>
        card(
          'data-pbg',
          b.id,
          d.bg === b.id,
          esc(b.name),
          HTM`${b.boosts[0].map(a => ABR[a]).join(' или ')} + свободное · ${b.skills.map(s => (SK[s] || [s])[0]).join(', ')}${b.lore.length ? ', ' + b.lore.join(', ') : ''} \
            · черта: ${b.feat.join(', ')}`
        )
      )
      .join('')}\
      </div>${bg ? `<p class="muted">${esc(bg.desc)}</p>` : ''}`;
  if (step === 'abil') {
    const b = d.boosts,
      cell = (row, a, on, dis, cls = 'boost') =>
        HTM`<td><button type="button" class="pb-b ${cls}${on ? ' on' : ''}" data-pbst="${row}|${a}"${dis ? ' disabled' : ''}>${cls === 'flaw' ? 'Изъян' : cls === 'key' ? 'Ключ' : 'Повыш.'}\
          </button>\
          </td>`;
    const ancRow = () => {
      if (!an) return '';
      if (b.alt) return `<tr><th>Народ (2 свободных)</th>${AB.map(a => cell('anc', a, (b.anc || []).includes(a))).join('')}</tr>`;
      const fixed = an.boosts.filter(o => o.length === 1).map(o => o[0]),
        free = an.boosts.filter(o => o.length > 1).length;
      return HTM`<tr><th>Народ: ${esc(an.name)}${
        fixed.length ? ` <small>(${fixed.map(a => ABR[a]).join(', ')} + ${free} своб.)</small>` : ` <small>(${free} своб.)</small>`
      }\
        </th>${AB.map(a =>
          fixed.includes(a) ? '<td><span class="pb-b on fixed">Повыш.</span></td>' : cell('anc', a, (b.anc || []).includes(a))
        ).join('')}\
        </tr>${
          an.flaws.length
            ? HTM`<tr><th>Изъян народа</th>${AB.map(a =>
                an.flaws.includes(a) ? '<td><span class="pb-b flaw on fixed">Изъян</span></td>' : '<td></td>'
              ).join('')}\
              </tr>`
            : ''
        }`;
    };
    const rows = [
      [1, 'l1'],
      [5, 'l5'],
      [10, 'l10'],
      [15, 'l15'],
      [20, 'l20'],
    ];
    body = HTM`<h2>Характеристики</h2><p class="muted">Повышение дает +1, а если модификатор уже +4 и выше — половину (два таких повышения = +1). В одной строке нельзя \
      повышать одну характеристику дважды.</p>
      ${
        an
          ? HTM`<label class="chk"><input type="checkbox" data-palt="1"${b.alt ? ' checked' : ''}><span>Альтернативные повышения народа: два свободных без изъяна</span>\
            </label>`
          : ''
      }\
      
      \
      <div class="pb-wrap">\
      <table class="pb-t"><tr><th></th>${AB.map(a => `<th>${ABR[a]}</th>`).join('')}</tr>${ancRow()}
      ${
        an && !b.alt
          ? `<tr><th>Добровольные изъяны <small>(по желанию)</small></th>${AB.map(a =>
              cell('flaw', a, (b.flaw || []).includes(a), false, 'flaw')
            ).join('')}</tr>`
          : ''
      }
      \
      ${
        bg
          ? HTM`<tr><th>Предыстория: ${esc(bg.name)} <small>(${bg.boosts[0].map(a => ABR[a]).join(' или ')} + свободное)</small>\
            </th>${AB.map(a => cell('bg', a, (b.bg || []).includes(a))).join('')}</tr>`
          : '<tr><th class="muted">Предыстория не выбрана</th><td colspan="6"></td></tr>'
      }\
      
      \
      ${
        cl
          ? `<tr><th>Класс: ${esc(cl.name)} <small>(ключевая)</small></th>${AB.map(a =>
              cl.key.includes(a) ? cell('cls', a, b.cls === a, false, 'key') : '<td></td>'
            ).join('')}</tr>`
          : ''
      }
      \
      ${rows
        .map(
          ([lv, k]) =>
            HTM`<tr class="${d.level < lv ? 'pb-future' : ''}"><th>Уровень ${lv} <small>(4 свободных)</small></th>${AB.map(a =>
              cell(k, a, (b[k] || []).includes(a), d.level < lv)
            ).join('')}\
              </tr>`
        )
        .join('')}\
      
      \
      <tr class="pb-tot">\
      <th>Итог</th>${AB.map(a => `<td title="${esc(C.A.log[a].join(', '))}"><b>${sg(C.M[a])}</b></td>`).join('')}</tr>\
      </table></div>`;
  }
  if (step === 'skills') {
    const need = cl ? cl.addSkills + Math.max(0, C.M.int) : 0,
      fixed = new Set([...(cl ? cl.skills : []), ...(bg ? bg.skills : [])]);
    body = HTM`<h2>Навыки</h2>${
      cl
        ? HTM`<p>Класс дает обученность: ${cl.skills.map(s => SK[s][0]).join(', ') || '—'}. Предыстория: ${bg ? bg.skills.map(s => (SK[s] || [s])[0]).join(', ') : '—'}\
          . \
          Еще на выбор: <b>${need}</b> (${cl.addSkills} от класса + ИНТ).</p>${(cl.choices || [])
            .map(
              ch =>
                HTM`<label class="f">Выбор класса<select data-pch="${ch.flag}"><option value="">—</option>${ch.options
                  .map(o => `<option value="${o}"${d.choices[ch.flag] === o ? ' selected' : ''}>${(SK[o] || [o])[0]}</option>`)
                  .join('')}\
                  </select>\
                  </label>`
            )
            .join('')}`
        : '<p class="muted">Сначала выбери класс.</p>'
    }\
      
      \
      ${
        cl && cl.prog.some(p => p.t === 'choice-save')
          ? HTM`<label class="f">Спасбросок для особенности «Путь к совершенству» (7, 11, 15 ур.)<select data-psave="1">${[
              ['fortitude', 'Стойкость'],
              ['reflex', 'Реакция'],
              ['will', 'Воля'],
            ]
              .map(([k, n]) => `<option value="${k}"${((d.saveChoice || [])[0] || 'fortitude') === k ? ' selected' : ''}>${n}</option>`)
              .join('')}\
            </select>\
            </label>`
          : ''
      }\
      
      \
      <table class="sk-t">\
      <tr><th>Навык</th><th>Хар.</th><th>Обучен (выбор)</th><th>Ранг</th><th>Итог</th></tr>${C.skills
        .map(
          s =>
            HTM`<tr><td>${s.name} <small class="muted">${s.id}</small></td><td>${ABR[s.attr]}</td><td>${
              fixed.has(s.id) || (d.choices && Object.values(d.choices).includes(s.id))
                ? '<span class="muted">дано</span>'
                : `<input type="checkbox" data-psk="${s.id}"${(d.skills || []).includes(s.id) ? ' checked' : ''}>`
            }\
              </td>\
              <td>${RANK[s.rank]}</td><td><b>${sg(s.v)}</b></td></tr>`
        )
        .join('')}\
      </table>
      \
      <h3>Знания (Lore)</h3>${(d.lore || [])
        .map(
          (l, i) =>
            HTM`<div class="row gap"><input data-plore="${i}" value="${esc(l.name)}" placeholder="например, Знания: кузнечное дело">\
              <select data-plr="${i}">${[1, 2, 3, 4]
                .map(r => `<option value="${r}"${Number(l.rank) === r ? ' selected' : ''}>${RANK[r]}</option>`)
                .join('')}\
              </select>\
              <button type="button" class="x" data-plx="${i}">${icon('delete')}</button></div>`
        )
        .join('')}\
      <button \
      type="button" class="btn ghost sm" data-pladd="1">${icon('plus')}Знания</button>${
        bg && bg.lore.length ? `<p class="muted small">От предыстории: ${bg.lore.join(', ')}.</p>` : ''
      }`;
  }
  if (step === 'feats') {
    const P = plan(L, d),
      q = wst.q.toLowerCase();
    body = HTM`<h2>Черты и план развития</h2><p class="muted">Все 20 уровней сразу. Доступно до текущего уровня ${d.level}; уровень меняется на шаге «Класс» или кнопкой \
      «Уровень» в шапке.</p>${
        !cl
          ? '<p class="muted">Сначала выбери класс.</p>'
          : HTM`<div class="pp">${P.map(
              r =>
                HTM`<section class="pp-r${r.lv > d.level ? ' fut' : ''}"><b class="pp-l">${r.lv}</b><div>${
                  r.feats.length ? `<small class="muted">Особенности: ${r.feats.map(esc).join(', ')}</small>` : ''
                }\
                  <div \
                  class="row gap">${r.slots
                    .map(([cat, lv]) => {
                      const f = (L.feats || []).find(x => x.id === d.feats[cat + '-' + lv]);
                      return HTM`<button type="button" class="pp-s${f ? ' set' : ''}${wst.slot === cat + '-' + lv ? ' on' : ''}" data-pslot="${cat}-${lv}"${r.lv > d.level ? ' disabled' : ''}\
                        >\
                        <small>${SLN[cat]}</small>${f ? esc(f.name) : 'не выбрано'}</button>`;
                    })
                    .join('')}\
                  ${
                    r.inc
                      ? HTM`<label class="pp-s${(d.inc || {})[r.lv] ? ' set' : ''}"><small>Повышение навыка</small><select data-pinc="${r.lv}"${r.lv > d.level ? ' disabled' : ''}\
                        >\
                        <option value="">—</option>${Object.entries(SK)
                          .map(([k, [n]]) => `<option value="${k}"${(d.inc || {})[r.lv] === k ? ' selected' : ''}>${n}</option>`)
                          .join('')}\
                        </select>\
                        </label>`
                      : ''
                  }\
                  ${r.boost ? `<span class="pp-s set"><small>4 повышения</small>шаг «Характеристики»</span>` : ''}</div>\
                  </div></section>`
            ).join('')}\
            </div>
      \
            ${
              wst.slot
                ? (() => {
                    const [cat, lv] = wst.slot.split('-'),
                      pool = featPool(L, d, cat, Number(lv))
                        .filter(f => !q || (f.name + ' ' + f.traits.join(' ')).toLowerCase().includes(q))
                        // «только доступные»: прячет черты с невыполненным требованием (как фильтр по предпосылкам в Demiplane)
                        .filter(f => !wst.ok || !f.pre || !preChk(L, d, f.pre, Number(lv), wst.slot).bad.length)
                        .sort((a, b) => b.lvl - a.lvl || a.name.localeCompare(b.name));
                    return HTM`<div class="pp-pick"><h3>${SLN[cat]} ${lv} уровня</h3><input class="gq" data-gq="1" placeholder="Поиск по названию и признакам" value="${esc(wst.q)}">\
                      <label class="chk" title="Спрятать черты, требования которых персонаж пока не выполняет"><input type="checkbox" data-pfok="1"${wst.ok ? ' checked' : ''}><span>Только доступные</span></label><button type="button" class="btn ghost sm" data-pfclr="${wst.slot}">Очистить слот</button><ul class="g-lib">${pool
                        .slice(0, 200)
                        .map(
                          f =>
                            HTM`<li><button type="button" data-pfeat="${f.id}"><b>${esc(f.name)}</b><span>${f.lvl} ур.</span><small>${
                              f.act ? '◆'.repeat(Number(f.act) || 1) + ' ' : f.atype === 'reaction' ? '⤾ ' : f.atype === 'free' ? '◇ ' : ''
                            }\
                              ${esc(f.traits.join(', '))}${f.pre ? ` · <span class="${preChk(L, d, f.pre, Number(lv), wst.slot).bad.length ? 'bad' : ''}">требует: ${esc(f.pre)}</span>` : ''}</small>\
                              <small class="muted">${esc(f.desc.slice(0, 220))}…</small></button></li>`
                        )
                        .join('')}\
                      </ul>\
                      </div>`;
                  })()
                : ''
            }`
      }`;
  }
  if (step === 'spells') {
    const caster = cl && cl.spellcasting,
      trad = d.trad || TRAD[d.cls] || '',
      maxR = Math.min(10, Math.ceil(d.level / 2)),
      q = wst.q.toLowerCase();
    const pool = L.spells
      .filter(
        s =>
          !s.focus &&
          s.rar === 'common' &&
          (!trad || s.trad.includes(trad)) &&
          (s.cantrip || s.rank <= maxR) &&
          (!q || s.name.toLowerCase().includes(q))
      )
      .sort((a, b) => (a.cantrip ? 0 : a.rank) - (b.cantrip ? 0 : b.rank) || a.name.localeCompare(b.name));
    body = HTM`<h2>Заклинания</h2>${
      !caster
        ? '<p class="muted">У класса нет обычных заклинаний (фокусные — через черты).</p>'
        : HTM`<div class="grid3"><label class="f">Традиция<select data-ptrad="1">${Object.entries(TRN)
            .map(([k, n]) => `<option value="${k}"${trad === k ? ' selected' : ''}>${n}</option>`)
            .join('')}</select>\
          </label><div><small>Атака заклинанием</small><b>${sg(C.spAtk.v)}</b></div><div><small>КС заклинаний</small><b>${C.spDC.v}</b>\
          </div></div>
      <p class="muted small">Ячейки по рангам задаются на листе (блок «Заклинания»). Доступны заклинания до ${maxR} ранга.</p>
      \
          <div class="g-two">\
          <section><h3>Выбраны (${(d.spells || []).length})</h3><ul class="g-mine">${
            (d.spells || [])
              .map((id, i) => {
                const s = L.spells.find(x => x.id === id);
                return s
                  ? HTM`<li><div class="row between"><b>${esc(s.name)}</b><span class="row gap"><small class="muted">${s.cantrip ? 'чары' : s.rank + ' ранг'}</small>\
                    <button type="button" class="x" data-pspdel="${i}">${icon('delete')}</button></span></div></li>`
                  : '';
              })
              .join('') || '<li class="muted">Пока нет.</li>'
          }\
          </ul>\
          </section>
      <section><h3>Список: ${TRN[trad] || 'все'}</h3><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}">\
          <ul class="g-lib">${pool
            .slice(0, 250)
            .map(
              s =>
                HTM`<li><button type="button" data-pspadd="${s.id}"${(d.spells || []).includes(s.id) ? ' disabled' : ''}><b>${esc(s.name)}</b>\
                  <span>${s.cantrip ? 'чары' : s.rank + ' ранг'}</span><small>${esc(s.traits.join(', '))} · ${esc(s.time || '')} · ${esc(s.range || '')}</small>\
                  </button></li>`
            )
            .join('')}\
          </ul>\
          </section></div>`
    }`;
  }
  if (step === 'equip') {
    const q = wst.q.toLowerCase(),
      all = L.equipment.filter(e => e.rar === 'common' && e.lvl <= Math.max(1, d.level)),
      catOf = e => [e.type, ['weapon', 'armor'].includes(e.type) ? e.cat : ''].filter(Boolean),
      cnt = {};
    all.forEach(e => catOf(e).forEach(t => (cnt[t] = (cnt[t] || 0) + 1)));
    const cats = Object.keys(cnt).sort((p, r) => G$.Rules.catRu(p).localeCompare(G$.Rules.catRu(r), 'ru'));
    const pool = all.filter(e => (!q || e.name.toLowerCase().includes(q)) && (!wst.cat || catOf(e).includes(wst.cat)));
    body = HTM`<h2>Снаряжение</h2><p>КД ${C.AC.v} · нагрузка ${C.bulk} из ${C.encAt} (предел ${C.maxBulk}) · в кошельке: ${esc(G$.Shop.wallet(S, d))}</p>\
      <div class="g-two"><section><h3>У персонажа</h3><ul class="g-mine">${
        (d.equip || [])
          .map(
            (e, i) =>
              HTM`<li><div class="row between"><b>${esc(e.name)}</b><span class="row gap"><span class="stepper"><button type="button" data-peq="${i}|-1">−</button>\
                <small>×${e.qty || 1}</small><button type="button" data-peq="${i}|1">+</button></span>${
                  ['armor', 'shield', 'weapon'].includes(e.type)
                    ? HTM`<label class="chk small"><input type="checkbox" data-pwear="${i}"${e.worn ? ' checked' : ''}><span>${e.type === 'weapon' ? 'в руках' : 'надето'}</span>\
                      </label>`
                    : ''
                }\
                <button \
                type="button" class="x" data-pedel="${i}">${icon('delete')}</button>\
                </span></div></li>`
          )
          .join('') || '<li class="muted">Пусто.</li>'
      }\
      </ul>\
      </section>
      <section><h3>Библиотека</h3><div class="row gap"><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}">\
      ${
        cats.length > 1
          ? HTM`<select data-wcat="1" title="Категория"><option value="">Любая категория</option>${cats
              .map(t => `<option value="${esc(t)}"${wst.cat === t ? ' selected' : ''}>${esc(G$.Rules.catRu(t))} (${cnt[t]})</option>`)
              .join('')}\
            </select>`
          : ''
      }\
      <span class="muted small">${pool.length}</span></div>\
      <ul class="g-lib">${pool
        .slice(0, 200)
        .map(
          e =>
            HTM`<li class="g-buyrow"><button type="button" data-peadd="${e.id}" title="Взять бесплатно"><b>${esc(e.name)}</b>\
              <span>${priceTxt(e.price)}</span><small>${
                e.type === 'weapon'
                  ? `${e.dmg.dice}${e.dmg.die} ${e.dmg.damageType} · ${e.cat}`
                  : e.type === 'armor'
                    ? `КД +${e.ac} · ${e.cat}`
                    : e.type === 'shield'
                      ? `КД +${e.ac}, прочность ${e.hardness}`
                      : e.type
              } · ${e.lvl} ур. · массивность ${e.bulk === 0.1 ? 'L' : e.bulk}</small>\
              </button><button type="button" class="btn ghost sm g-buy" data-pebuy="${e.id}">Купить</button></li>`
        )
        .join('')}\
      </ul>\
      </section></div>`;
  }
  if (step === 'done')
    body = HTM`<h2>Итог</h2><ul class="wz-list">${checks
      .map(x => `<li class="${x.ok ? 'ok' : 'bad'}">${icon(x.ok ? 'check' : 'close')} ${esc(x.text)}</li>`)
      .join('')}\
      </ul>\
      <p>Уровень ${C.lv}, ОЗ ${C.hpMax}, КД ${C.AC.v}, Восприятие ${sg(C.per.v)}, спасброски ${sg(C.saves.fortitude.v)} / ${sg(C.saves.reflex.v)} / ${sg(C.saves.will.v)}\
      , \
      КС класса ${C.classDC.v}, скорость ${C.speed} фт.</p>`;
  const i = STEPS.findIndex(s => s[0] === step),
    prev = STEPS[i - 1],
    next = STEPS[i + 1];
  root.innerHTML = HTM`<div class="wz">${nav}<section class="blk wz-body">${body}<div class="wz-foot">${
    prev ? `<button type="button" class="btn ghost" data-step="${prev[0]}">← ${prev[1]}</button>` : '<span></span>'
  }\
    ${
      next
        ? `<button type="button" class="btn" data-step="${next[0]}">${next[1]} →</button>`
        : '<button type="button" class="btn" data-step="open-sheet">Открыть лист</button>'
    }\
    </div>\
    </section></div>`;
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset,
      B = d.boosts;
    if (ds.step === 'open-sheet') {
      const t = document.querySelector('#topAct [data-tab="sheet"]');
      if (t) t.click();
      return;
    }
    if (ds.step) {
      root.dataset.step = ds.step;
      wst.q = '';
      wst.cat = '';
      wst.slot = null;
      window.scrollTo(0, 0);
      return rerender();
    }
    if (ds.pcls) {
      if (d.cls !== ds.pcls) {
        d.cls = ds.pcls;
        B.cls = '';
        d.feats = {};
        d.choices = {};
        d.trad = '';
      }
      return save(true);
    }
    if (ds.panc) {
      if (d.anc !== ds.panc) {
        d.anc = ds.panc;
        d.her = '';
        B.anc = [];
        B.flaw = [];
      }
      return save(true);
    }
    if (ds.pher) {
      d.her = ds.pher;
      return save(true);
    }
    if (ds.pbg) {
      if (d.bg !== ds.pbg) {
        d.bg = ds.pbg;
        B.bg = [];
      }
      return save(true);
    }
    if (ds.pbst) {
      const [row, a] = ds.pbst.split('|');
      if (row === 'cls') {
        B.cls = a;
        return save(true);
      }
      const arr = (B[row] = (B[row] || []).filter(Boolean)),
        has = arr.includes(a);
      if (has) {
        B[row] = arr.filter(x => x !== a);
        return save(true);
      }
      if (row === 'anc') {
        const need = B.alt ? 2 : an.boosts.filter(o => o.length > 1).length,
          fixed = B.alt ? [] : an.boosts.filter(o => o.length === 1).map(o => o[0]);
        if (fixed.includes(a)) return toast('Это повышение уже дает народ', 'bad');
        if (arr.length >= need) return toast(`Народ дает ${need} свободных`, 'bad');
      }
      if (row === 'bg') {
        if (arr.length >= 2) return toast('Предыстория дает 2 повышения', 'bad');
        const first = bg.boosts[0];
        if (!arr.some(x => first.includes(x)) && !first.includes(a) && arr.length === 1)
          return toast(`Одно из повышений должно быть ${first.map(x => ABR[x]).join(' или ')}`, 'bad');
      }
      if (/^l\d+/.test(row) && arr.length >= 4) return toast('Четыре повышения на уровне', 'bad');
      arr.push(a);
      B[row] = arr;
      return save(true);
    }
    if (ds.pslot) {
      wst.slot = wst.slot === ds.pslot ? null : ds.pslot;
      wst.q = '';
      return rerender();
    }
    if (ds.pfeat) {
      d.feats[wst.slot] = ds.pfeat;
      wst.slot = null;
      return save(true);
    }
    if (ds.pfclr) {
      delete d.feats[ds.pfclr];
      wst.slot = null;
      return save(true);
    }
    if (ds.pladd) {
      (d.lore = d.lore || []).push({ name: (bg && bg.lore[d.lore.length]) || '', rank: 1 });
      return save(true);
    }
    if (ds.plx) {
      d.lore.splice(Number(ds.plx), 1);
      return save(true);
    }
    if (ds.pspadd) {
      (d.spells = d.spells || []).push(ds.pspadd);
      return save(true);
    }
    if (ds.pspdel) {
      d.spells.splice(Number(ds.pspdel), 1);
      return save(true);
    }
    if (ds.peadd) {
      takeItem(L, d, ds.peadd, 1);
      toast('Добавлено');
      return save(true);
    }
    if (ds.pebuy) {
      const x = L.equipment.find(y => y.id === ds.pebuy);
      return G$.Shop.open(
        S,
        c,
        x,
        q => takeItem(L, d, x.id, q),
        () => save(true)
      );
    }
    if (ds.peq) {
      const [k, n] = ds.peq.split('|');
      d.equip[k].qty = Math.max(1, (d.equip[k].qty || 1) + Number(n));
      return save(true);
    }
    if (ds.pedel) {
      d.equip.splice(Number(ds.pedel), 1);
      return save(true);
    }
  };
  let qt;
  root.oninput = e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.gq) {
      wst.q = t.value;
      clearTimeout(qt);
      qt = setTimeout(() => {
        const p = t.selectionStart;
        rerender();
        setTimeout(() => {
          const g = $('.gq', root);
          if (g) {
            g.focus();
            g.setSelectionRange(p, p);
          }
        }, 0);
      }, 250);
      return;
    }
    if (ds.c) {
      c[ds.c] = t.value;
      return save(false);
    }
    if (ds.plore) {
      d.lore[ds.plore].name = t.value;
      return save(false);
    }
  };
  root.onchange = e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.pfok) {
      wst.ok = t.checked;
      return rerender();
    }
    if (ds.wcat) {
      wst.cat = t.value;
      return rerender();
    }
    if (ds.plv) {
      d.level = Number(t.value);
      return save(true);
    }
    if (ds.palt !== undefined) {
      d.boosts.alt = t.checked;
      d.boosts.anc = [];
      d.boosts.flaw = [];
      return save(true);
    }
    if (ds.psk) {
      d.skills = t.checked ? [...new Set([...(d.skills || []), ds.psk])] : d.skills.filter(x => x !== ds.psk);
      return save(true);
    }
    if (ds.pch) {
      d.choices[ds.pch] = t.value;
      return save(true);
    }
    if (ds.plr) {
      d.lore[ds.plr].rank = Number(t.value);
      return save(true);
    }
    if (ds.pinc) {
      d.inc = d.inc || {};
      if (t.value) d.inc[ds.pinc] = t.value;
      else delete d.inc[ds.pinc];
      return save(true);
    }
    if (ds.ptrad) {
      d.trad = t.value;
      return save(true);
    }
    if (ds.psave) {
      d.saveChoice = [t.value];
      return save(true);
    }
    if (ds.pwear !== undefined) {
      const it = d.equip[ds.pwear];
      if (it.type === 'armor' && t.checked)
        d.equip.forEach(x => {
          if (x.type === 'armor') x.worn = false;
        });
      it.worn = t.checked;
      return save(true);
    }
  };
}
PF2.wizard = wizard;
