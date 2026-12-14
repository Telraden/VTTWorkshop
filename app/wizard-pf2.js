import { stepCls, seen, sumList } from './wizard-common.js';
import { G$ } from './reg.js';
import { HTM, emblem, esc, icon, smartHit, toast } from './util.js';
import { PF2 } from './engine-pf2.js';
import { ruSub, trDesc, trHtml, trSpan } from './tr-view.js';
import { SysUi } from './sys-ui.js';
// Мастер создания персонажа Pathfinder 2e: шаги, повышения характеристик, план на 20 уровней, заклинания и снаряжение.
// Вынесено из engine-pf2.js: правила и расчеты остаются в движке, здесь только экран создания.
const { AB, ABR, RANK, SIZE, SK, SLN, STEPS, TRAD, TRN, takeItem, by, calc, featPool, lib, plan, preChk, priceTxt, sg, validate, wst } =
  PF2;
const {
  ru1,
  featRu,
  bgRu,
  herRu,
  loreRu,
  dtRu,
  catRu,
  traitsHTML,
  isCaster,
  focusList,
  bgFeats,
  bgLore,
  skillSrc,
  freePicks,
  ancDesc,
  herDesc,
} = PF2;
// доктрины жреца (Player Core): свой перевод, английское имя рядом
const DOCN = { cloistered: 'Затворник (Cloistered Cleric)', warpriest: 'Боевой жрец (Warpriest)' };
async function wizard(root, S, c, save, rerender) {
  const L = await lib(S),
    d = c.data;
  let step = root.dataset.step || 'class';
  if (!STEPS.some(s => s[0] === step)) step = 'class';
  seen(c, step);
  const C = calc(S, d),
    checks = validate(S, d, c),
    okStep = id => checks.filter(x => (x.step === 'origin' ? 'class' : x.step) === id).every(x => x.ok);
  const nav = HTM`<ol class="wz-steps">${STEPS.map(
    ([id, t], i) =>
      HTM`<li><button type="button" class="wz-s${id === step ? ' on' : ''}${stepCls(c, id, okStep(id))}" data-step="${id}">\
        <span>${i + 1}</span>${t}</button></li>`
  ).join('')}\
    </ol>`;
  const card = (attr, id, on, title, sub) =>
    HTM`<button type="button" class="sys dpick${on ? ' on' : ''}" ${attr}="${id}">${{ 'data-dcls': 'class', 'data-pcls': 'class', 'data-dsp': 'race', 'data-panc': 'race' }[attr] ? emblem({ 'data-dcls': 'class', 'data-pcls': 'class', 'data-dsp': 'race', 'data-panc': 'race' }[attr], id) : ''}<b>${title}</b><small>${sub}</small>\
      </button>`;
  const cl = by(L, 'classes', d.cls),
    an = by(L, 'ancestries', d.anc),
    bg = by(L, 'backgrounds', d.bg);
  let body = '',
    classPart = '',
    ancPart = '',
    levelSel = '';
  if (step === 'class') {
    levelSel = HTM`<label class="f">Уровень<select data-plv="1">${Array.from(
      { length: 20 },
      (_, i) => `<option${d.level === i + 1 ? ' selected' : ''}>${i + 1}</option>`
    ).join('')}</select>\
      </label>`;
    classPart = HTM`<div class="sgrid">${L.classes
      .map(k =>
        card(
          'data-pcls',
          k.id,
          d.cls === k.id,
          `<span data-tip="${esc(k.name)}">${esc(ru1(k.id, k.name))}</span>`,
          `ОЗ ${k.hp} + ТЕЛ за уровень · ключевая ${k.key.map(a => ABR[a]).join(' или ')}${k.spellcasting ? ' · заклинания' : ''} · ${k.src}`
        )
      )
      .join('')}\
      </div>
    \
      ${
        cl
          ? HTM`${
              // описание класса из книги: перевод (lib/tr) с кнопкой «Оригинал»
              cl.desc ? `<details class="pickbox"><summary>О классе</summary>${trDesc(cl)}</details>` : ''
            }<details class="pickbox" open><summary>${esc(ru1(cl.id, cl.name))}: особенности 1 уровня</summary>${cl.features
              .filter(f => f.level === 1)
              .map(f => trHtml(f.ruDesc, f.desc, t => `<p><b data-tip="${esc(f.name)}">${esc(featRu(f.name))}.</b> ${esc(t)}</p>`))
              .join('')}\
            </details>`
          : ''
      }`;
  }
  if (step === 'class') {
    const H = L.heritages.filter(h => h.anc === d.anc || !h.anc);
    ancPart = HTM`<div class="sgrid">${L.ancestries
      .filter(x => !wst.q || x.id === d.anc || smartHit(x.name + ' ' + ru1(x.id, x.name), wst.q))
      .map(x =>
        card(
          'data-panc',
          x.id,
          d.anc === x.id,
          `<span data-tip="${esc(x.name)}">${esc(ru1(x.id, x.name))}</span>`,
          `ОЗ ${x.hp} · ${SIZE[x.size] || x.size} · скорость ${x.speed} фт. · ${x.src}${(x.feats || []).length ? ' · ' + x.feats.map(n => `<span data-tip="${esc(n)}">${esc(featRu(n))}</span>`).join(', ') : ''}`
        )
      )
      .join('')}</div>
      \
      ${
        an
          ? HTM`${(an.feats || []).length ? `<p class="small">Особенности народа: ${an.feats.map(n => `<b data-tip="${esc(n)}">${esc(featRu(n))}</b>`).join(', ')}</p>` : ''}<details class="pickbox"><summary>О народе</summary>${trHtml(an.ruDesc, ancDesc(an), t => `<p>${esc(t).replace(/\n/g, '<br>')}</p>`)}</details><h3>Наследие</h3>\
            <div class="sgrid her">${H.map(h =>
              card(
                'data-pher',
                h.id,
                d.her === h.id,
                `<span data-tip="${esc(h.name)}">${esc(herRu(h))}</span>` + (h.anc ? '' : ' <small>(универсальное)</small>'),
                trSpan(h.ruDesc, herDesc(h))
              )
            ).join('')}</div>`
          : ''
      }`;
  }
  // «Концепция»: слева — кто это (имя, пол, уровень), справа — вкладки «Класс | Народ»: список и полное описание
  if (step === 'class') {
    const tab = wst.otab === 'anc' ? 'anc' : 'class';
    body = HTM`<h2>Концепция</h2><div class="wz-cc"><section class="wz-cc-l"><h3>Кто это</h3><label class="f">Имя персонажа<input data-c="name" value="${esc(c.name)}"></label><label class="f">Пол<select data-gsex="1" data-tip="Для случайного имени" aria-label="Для случайного имени"><option value=""${c.gender ? '' : ' selected'}>не указан</option><option value="m"${c.gender === 'm' ? ' selected' : ''}>Мужчина</option><option value="f"${c.gender === 'f' ? ' selected' : ''}>Женщина</option></select></label>${levelSel}<h3>Выбрано</h3><p>${cl ? '<b>' + esc(ru1(cl.id, cl.name)) + '</b>' : '<span class="muted">класс не выбран</span>'} · ${an ? '<b>' + esc(ru1(an.id, an.name)) + '</b>' : '<span class="muted">народ не выбран</span>'}</p></section><section class="wz-cc-r"><div class="wz-otabs" role="tablist"><button type="button" role="tab" data-wotab="class" aria-selected="${tab === 'class'}" class="${tab === 'class' ? 'on' : ''}">Класс${cl ? ': ' + esc(ru1(cl.id, cl.name)) : ''}</button><button type="button" role="tab" data-wotab="anc" aria-selected="${tab === 'anc'}" class="${tab === 'anc' ? 'on' : ''}">Народ${an ? ': ' + esc(ru1(an.id, an.name)) : ''}</button></div>${tab === 'anc' ? HTM`<input class="gq" data-gq="1" placeholder="Поиск народа" value="${esc(wst.q)}">` : ''}<div class="wz-or">${tab === 'class' ? classPart : ancPart}${(tab === 'class' ? cl : an) ? '' : '<p class="muted wz-or-hint">Выбери в списке: здесь появится полное описание.</p>'}</div></section></div>`;
  }
  if (step === 'bg')
    body = HTM`<h2>Предыстория</h2><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}"><div class="sgrid">${L.backgrounds
      .filter(b => !wst.q || smartHit(b.name + ' ' + bgRu(b), wst.q))
      .map(b =>
        card(
          'data-pbg',
          b.id,
          d.bg === b.id,
          `<span data-tip="${esc(b.name)}">${esc(bgRu(b))}</span>`,
          HTM`Повышения: ${b.boosts[0].map(a => ABR[a]).join(' или ')} + свободное · навыки: ${esc(b.skills.map(s => (SK[s] || [s])[0]).join(', ') || '—')}${
            b.lore.length ? ' · ' + esc(b.lore.map(loreRu).join(', ')) : ''
          } \
            · черта: ${esc(b.feat.join(', ') || 'нет')}`
        )
      )
      .join('')}\
      </div>${
        bg
          ? HTM`<p class="p2-note">Предыстория сразу дает: навыки ${esc(bg.skills.map(s => (SK[s] || [s])[0]).join(', ') || '—')}${
              bg.lore.length ? ', ' + esc(bg.lore.map(loreRu).join(', ')) : ''
            }${
              bgFeats(L, d).length
                ? '; черту ' +
                  esc(
                    bgFeats(L, d)
                      .map(x => x.name + (x.f ? '' : ' (без описания)'))
                      .join(', ')
                  )
                : ''
            }. Выбирать их отдельно не нужно.</p>\
            ${trDesc(bg, t => `<p class="muted">${esc(t)}</p>`)}`
          : ''
      }`;
  if (step === 'abil') {
    const c0 = by(L, 'classes', d.cls),
      b = d.boosts,
      cell = (row, a, on, dis, cls = 'boost') =>
        HTM`<td><button type="button" class="pb-b ${cls}${on ? ' on' : ''}" data-pbst="${row}|${a}"${dis ? ' disabled' : ''}>${cls === 'flaw' ? 'Изъян' : cls === 'key' ? 'Ключ' : 'Повыш.'}\
          </button>\
          </td>`;
    const ancRow = () => {
      if (!an) return '';
      if (b.alt) return `<tr><th>Народ (2 свободных)</th>${AB.map(a => cell('anc', a, (b.anc || []).includes(a))).join('')}</tr>`;
      const fixed = an.boosts.filter(o => o.length === 1).map(o => o[0]),
        free = an.boosts.filter(o => o.length > 1).length;
      return HTM`<tr><th>Народ: ${esc(ru1(an.id, an.name))}${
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
      ${
        c0
          ? HTM`<p class="row gap"><button type="button" class="btn ghost sm" data-pdist="1">Распределить по классу (ключевая: ${esc(ABR[b.cls || c0.key[0]] || '')})</button></p>`
          : ''
      }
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
          ? HTM`<tr><th>Предыстория: ${esc(bgRu(bg))} <small>(${bg.boosts[0].map(a => ABR[a]).join(' или ')} + свободное; выбрано ${(b.bg || []).filter(Boolean).length} из 2)</small>\
            </th>${AB.map(a => cell('bg', a, (b.bg || []).includes(a))).join('')}</tr>`
          : '<tr><th class="muted">Предыстория не выбрана</th><td colspan="6"></td></tr>'
      }\
      
      \
      ${
        cl
          ? `<tr><th>Класс: ${esc(ru1(cl.id, cl.name))} <small>(ключевая, выбери 1)</small></th>${AB.map(a =>
              cl.key.includes(a) ? cell('cls', a, b.cls === a, false, 'key') : '<td></td>'
            ).join('')}</tr>`
          : ''
      }
      \
      ${rows
        .map(
          ([lv, k]) =>
            HTM`<tr class="${d.level < lv ? 'pb-future' : ''}"><th>Уровень ${lv} <small class="${(b[k] || []).length > 4 ? 'bad' : ''}">(выбрано ${(b[k] || []).length} из 4)</small></th>${AB.map(
              a => cell(k, a, (b[k] || []).includes(a), d.level < lv)
            ).join('')}\
              </tr>`
        )
        .join('')}\
      
      \
      <tr class="pb-tot">\
      <th>Итог</th>${AB.map(a => `<td data-tip="${esc(C.A.log[a].join(', '))}"><b>${sg(C.M[a])}</b></td>`).join('')}</tr>\
      </table></div>`;
  }
  if (step === 'skills') {
    const need = cl ? cl.addSkills + Math.max(0, C.M.int) : 0,
      src = skillSrc(L, { ...d, skills: [] }),
      picks = freePicks(L, d),
      over = picks.length > need;
    body = HTM`<h2>Навыки</h2>${
      cl
        ? HTM`<p>Класс дает обученность: ${cl.skills.map(s => SK[s][0]).join(', ') || '—'}. Предыстория: ${bg ? bg.skills.map(s => (SK[s] || [s])[0]).join(', ') || '—' : '—'}\
          .</p><p class="p2-cnt${over ? ' bad' : picks.length === need ? ' ok' : ''}" data-p2cnt="1">Навыки на выбор: выбрано <b>${picks.length}</b> из <b>${need}</b> \
          (${cl.addSkills} от класса + ИНТ ${Math.max(0, C.M.int)})${over ? ` — лишних ${picks.length - need}, сними отметки` : ''}</p>${(
            cl.choices || []
          )
            .map(
              ch =>
                HTM`<label class="f">Навык класса: ${ch.options.map(o => (SK[o] || [o])[0]).join(' или ')}<select data-pch="${ch.flag}"><option value="">— выбери один —</option>${ch.options
                  .map(o => `<option value="${o}"${d.choices[ch.flag] === o ? ' selected' : ''}>${(SK[o] || [o])[0]}</option>`)
                  .join('')}\
                  </select>\
                  </label>`
            )
            .join('')}`
        : '<p class="muted">Сначала выбери класс.</p>'
    }\
      ${
        cl && cl.prog.some(p => p.t === 'choice-save')
          ? (() => {
              const SV = [
                  ['fortitude', 'Стойкость'],
                  ['reflex', 'Реакция'],
                  ['will', 'Воля'],
                ],
                sc = PF2.saveChoices(d);
              // 7 ур. — любой; 11 ур. — другой спасбросок; 15 ур. — один из двух выбранных
              return [
                ['«Путь к совершенству» (7 ур.)', SV],
                ['«Второй путь к совершенству» (11 ур.)', SV.filter(([k]) => k !== sc[0])],
                ['«Третий путь к совершенству» (15 ур.)', SV.filter(([k]) => k === sc[0] || k === sc[1])],
              ]
                .map(
                  ([t, o], i) =>
                    HTM`<label class="f">Спасбросок: ${t}<select data-psave="${i}">${o
                      .map(([k, n]) => `<option value="${k}"${sc[i] === k ? ' selected' : ''}>${n}</option>`)
                      .join('')}\
                      </select>\
                      </label>`
                )
                .join('');
            })()
          : ''
      }${
        cl && (cl.doctrines || []).length
          ? HTM`<label class="f">Доктрина жреца<select data-pdoc="1">${cl.doctrines
              .map(k => `<option value="${k}"${(d.doctrine || cl.doctrines[0]) === k ? ' selected' : ''}>${DOCN[k] || k}</option>`)
              .join('')}\
            </select>\
            </label>`
          : ''
      }${PF2.groupPicks(L, d)
        .map(
          p =>
            HTM`<label class="f">Группа оружия: ${p.feat} (${p.level} ур.)<select data-pgrp="${p.key}"><option value="">— не выбрана —</option>${PF2.weaponGroups(
              L
            )
              .map(
                g => `<option value="${g}"${(d.choices || {})[p.key] === g ? ' selected' : ''}>${g[0].toUpperCase() + g.slice(1)}</option>`
              )
              .join('')}\
              </select>\
              </label>`
        )
        .join('')}\
      <div class="p2-scroll"><table class="sk-t p2-skt">\
      <tr><th>Навык</th><th data-tip="Характеристика навыка" aria-label="Характеристика навыка">Хар.</th><th>Обучен</th><th>Ранг</th><th>Итог</th></tr>${C.skills
        .map(
          s =>
            HTM`<tr class="${(d.skills || []).includes(s.id) && !src[s.id] && over ? 'p2-over' : ''}"><td data-tip="${esc(s.id)}">${s.name}</td><td>${ABR[s.attr]}</td><td>${
              src[s.id]
                ? `<span class="p2-src">${esc(src[s.id])}</span>`
                : HTM`<label class="chk small"><input type="checkbox" data-psk="${s.id}"${(d.skills || []).includes(s.id) ? ' checked' : ''}><span>выбрать</span>\
                  </label>`
            }\
              </td>\
              <td>${RANK[s.rank]}</td><td><b>${sg(s.v)}</b></td></tr>`
        )
        .join('')}\
      </table></div>
      \
      <h3>Знания (Lore)</h3>${bgLore(L, d)
        .map(
          n => HTM`<p class="row gap"><b data-tip="${esc(n)}">${esc(loreRu(n))}</b> <span class="p2-src">от предыстории, обучен</span></p>`
        )
        .join('')}${(d.lore || [])
        .map(
          (l, i) =>
            HTM`<div class="row gap"><input data-plore="${i}" value="${esc(l.name)}" placeholder="например, Знания: кузнечное дело">\
              <select data-plr="${i}" data-tip="Ранг знания" aria-label="Ранг знания">${[1, 2, 3, 4]
                .map(r => `<option value="${r}"${Number(l.rank) === r ? ' selected' : ''}>${RANK[r]}</option>`)
                .join('')}\
              </select>\
              <button type="button" class="x" data-plx="${i}" data-tip="Убрать знание" aria-label="Убрать знание">${icon('delete')}</button></div>`
        )
        .join('')}\
      <button \
      type="button" class="btn ghost sm" data-pladd="1">${icon('plus')}Добавить свое знание</button>`;
  }
  if (step === 'feats') {
    const P = plan(L, d),
      q = wst.q.toLowerCase();
    body = HTM`<h2>Черты и план развития</h2><p class="muted">План на все 20 уровней. Доступно до текущего уровня ${d.level}.</p>${
      bgFeats(L, d).length
        ? `<p class="p2-note">Черта от предыстории уже взята: ${esc(
            bgFeats(L, d)
              .map(x => x.name)
              .join(', ')
          )}. Слот для нее не нужен.</p>`
        : ''
    }${
      !cl
        ? '<p class="muted">Сначала выбери класс.</p>'
        : HTM`<div class="pp">${P.map(
            r =>
              HTM`<section class="pp-r${r.lv > d.level ? ' fut' : ''}"><b class="pp-l">${r.lv}</b><div>${
                r.feats.length
                  ? `<small class="muted">Особенности класса: ${r.feats.map(n => `<span data-tip="${esc(n)}">${esc(featRu(n))}</span>`).join(', ')}</small>`
                  : ''
              }\
                <div \
                class="row gap">${r.slots
                  .map(([cat, lv]) => {
                    const f = (L.feats || []).find(x => x.id === d.feats[cat + '-' + lv]);
                    return HTM`<button type="button" class="pp-s${f ? ' set' : ''}${wst.slot === cat + '-' + lv ? ' on' : ''}" data-pslot="${cat}-${lv}"${r.lv > d.level ? ' disabled' : ''}\
                      >\
                      <small>${SLN[cat]}</small>${f ? esc(f.name) : 'Выбрать черту'}</button>`;
                  })
                  .join('')}\
                ${
                  r.inc
                    ? HTM`<label class="pp-s${(d.inc || {})[r.lv] ? ' set' : ''}"><small>Повышение навыка</small><select data-pinc="${r.lv}"${r.lv > d.level ? ' disabled' : ''}\
                      >\
                      <option value="">— выбери навык —</option>${Object.entries(SK)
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
                      .filter(f => !q || smartHit(f.name + ' ' + f.traits.join(' ') + ' ' + (f.ruName || ''), q))
                      // «только доступные»: прячет черты с невыполненным требованием (как фильтр по предпосылкам в Demiplane)
                      .filter(f => !wst.ok || !f.pre || !preChk(L, d, f.pre, Number(lv), wst.slot).bad.length)
                      .sort((a, b) => b.lvl - a.lvl || a.name.localeCompare(b.name));
                  return HTM`<div class="pp-pick"><h3>${SLN[cat]} ${lv} уровня</h3><input class="gq" data-gq="1" placeholder="Поиск по названию и признакам" value="${esc(wst.q)}">\
                    <label class="chk" data-tip="Спрятать черты, требования которых персонаж пока не выполняет"><input type="checkbox" data-pfok="1"${wst.ok ? ' checked' : ''}><span>Только доступные</span></label><button type="button" class="btn ghost sm" data-pfclr="${wst.slot}">Очистить слот</button>${pool.length > 300 ? `<p class="muted small">Показаны первые 300 из ${pool.length}: уточни поиск.</p>` : ''}<ul class="g-lib">${pool
                      .slice(0, 300)
                      .map(
                        f =>
                          HTM`<li><button type="button" data-pfeat="${f.id}"><b>${esc(f.name)}${ruSub(f, 'muted')}</b><span>${f.lvl} ур.</span><small>${
                            f.act ? '◆'.repeat(Number(f.act) || 1) + ' ' : f.atype === 'reaction' ? '⤾ ' : f.atype === 'free' ? '◇ ' : ''
                          }\
                            ${traitsHTML(f.traits)}${
                              f.pre
                                ? (r =>
                                    ` · <span class="${r.bad.length ? 'bad' : ''}">требует: ${esc(f.pre)}</span>${
                                      (r.self || []).length || (r.unk || []).length
                                        ? ` · <span class="pre-self">проверь сам: ${esc([...(r.self || []), ...(r.unk || [])].join('; '))}</span>`
                                        : ''
                                    }`)(preChk(L, d, f.pre, Number(lv), wst.slot))
                                : ''
                            }</small>\
                            <small class="muted">${trSpan(f.ruDesc, f.desc)}</small></button></li>`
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
    const caster = isCaster(cl),
      trad = d.trad || TRAD[d.cls] || '',
      maxR = Math.min(10, Math.ceil(d.level / 2)),
      q = wst.q.toLowerCase(),
      fl = cl ? focusList(L, d.cls).filter(s => !q || smartHit(s.name, q)) : [],
      rk = s => (s.cantrip ? 'чары' : s.rank + ' ранг');
    const pool = caster
      ? L.spells
          .filter(
            s =>
              !s.focus &&
              s.rar === 'common' &&
              (!trad || s.trad.includes(trad)) &&
              (s.cantrip || s.rank <= maxR) &&
              (!q || smartHit(s.name, q))
          )
          .sort((a, b) => (a.cantrip ? 0 : a.rank) - (b.cantrip ? 0 : b.rank) || a.name.localeCompare(b.name))
      : [];
    const li = s =>
      HTM`<li><button type="button" data-pspadd="${s.id}"${(d.spells || []).includes(s.id) ? ' disabled' : ''}><b>${esc(s.name)}</b>\
        <span>${rk(s)}${s.focus ? ' · фокус' : ''}</span><small>${traitsHTML(s.traits)} · ${esc(s.time || '')} · ${esc(s.range || '')}</small>\
        </button></li>`;
    const mine = HTM`<section><h3>Выбраны (${(d.spells || []).length})</h3><div class="row gap"><button type="button" class="btn sm" data-spb="1">Подбор заклинаний…</button></div><ul class="g-mine">${
      (d.spells || [])
        .map((id, i) => {
          const s = L.spells.find(x => x.id === id);
          return s
            ? HTM`<li><div class="row between"><b>${esc(s.name)}</b><span class="row gap"><small class="muted">${rk(s)}${s.focus ? ' · фокус' : ''}</small>\
              <button type="button" class="x" data-pspdel="${i}" data-tip="Убрать заклинание" aria-label="Убрать заклинание">${icon('delete')}</button></span></div></li>`
            : '';
        })
        .join('') || '<li class="muted">Заклинаний пока нет. Выбери их в списке справа.</li>'
    }</ul></section>`;
    const focusBox = fl.length
      ? HTM`<h3>Фокусные заклинания класса${TRN[trad] ? ` (${TRN[trad].toLowerCase()} традиция)` : ''}</h3>\
        <p class="muted small">Тратят очки фокуса. Запас — по числу фокусных заклинаний, не больше 3.</p>\
        <ul class="g-lib" data-p2focus="1">${fl.map(li).join('')}</ul>`
      : '';
    body = HTM`<h2>Заклинания</h2>${
      !cl
        ? '<p class="muted">Сначала выбери класс.</p>'
        : !caster
          ? HTM`<p class="muted">У класса нет обычных заклинаний${fl.length ? ', только фокусные' : ''}.</p>${
              fl.length
                ? HTM`<div class="grid3"><div><small>Традиция</small><b>${TRN[trad] || 'по особенности'}</b></div><div><small>Атака заклинанием</small><b>${sg(C.spAtk.v)}</b></div>\
                  <div><small>КС заклинаний</small><b>${C.spDC.v}</b></div></div><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}">\
                  <div class="g-two">${mine}<section>${focusBox}</section></div>`
                : ''
            }`
          : HTM`<div class="grid3"><label class="f">Традиция<select data-ptrad="1">${Object.entries(TRN)
              .map(([k, n]) => `<option value="${k}"${trad === k ? ' selected' : ''}>${n}</option>`)
              .join('')}</select>\
            </label><div><small>Атака заклинанием</small><b>${sg(C.spAtk.v)}</b></div><div><small>КС заклинаний</small><b>${C.spDC.v}</b>\
            </div></div>
        <p class="muted small">Ячейки задаются на листе, в блоке «Заклинания». Доступны заклинания до ${maxR} ранга.</p>
            <div class="g-two">${mine}<section><h3>Список: ${TRN[trad] || 'все'} <small class="muted" data-p2n="1">${pool.length}</small></h3>\
            <input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}">\
            <ul class="g-lib" data-p2list="1">${pool.map(li).join('')}</ul>${focusBox}</section></div>`
    }`;
  }
  if (step === 'equip') {
    const q = wst.q.toLowerCase(),
      all = L.equipment.filter(e => e.rar === 'common' && e.lvl <= Math.max(1, d.level)),
      catOf = e => [e.type, ['weapon', 'armor'].includes(e.type) ? e.cat : ''].filter(Boolean),
      cnt = {};
    all.forEach(e => catOf(e).forEach(t => (cnt[t] = (cnt[t] || 0) + 1)));
    const cats = Object.keys(cnt).sort((p, r) => G$.Rules.catRu(p).localeCompare(G$.Rules.catRu(r), 'ru'));
    const pool = all.filter(e => (!q || smartHit(e.name, q)) && (!wst.cat || catOf(e).includes(wst.cat)));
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
          .join('') || '<li class="muted">Снаряжения пока нет. Возьми его в библиотеке справа.</li>'
      }\
      </ul>\
      </section>
      <section><h3>Библиотека</h3><div class="row gap"><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}">\
      ${
        cats.length > 1
          ? HTM`<select data-wcat="1" data-tip="Категория" aria-label="Категория"><option value="">Любая категория</option>${cats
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
            HTM`<li class="g-buyrow"><button type="button" data-peadd="${e.id}" data-tip="Взять бесплатно"><b>${esc(e.name)}</b>\
              <span>${priceTxt(e.price)}</span><small>${
                e.type === 'weapon'
                  ? `${e.dmg.dice}${e.dmg.die} ${esc(dtRu(e.dmg.damageType))} · ${esc(catRu(e.cat))}`
                  : e.type === 'armor'
                    ? `КД +${e.ac} · ${esc(catRu(e.cat))}`
                    : e.type === 'shield'
                      ? `КД +${e.ac}, прочность ${e.hardness}`
                      : e.type
              } · ${e.lvl} ур. · массивность ${e.bulk === 0.1 ? 'L' : e.bulk}</small>\
              </button><button type="button" class="btn ghost sm g-buy" data-pebuy="${e.id}">Купить</button><button type="button" class="btn ghost sm g-buy" data-pecart="${e.id}" data-tip="Положить в корзину: потом купить несколько предметов сразу" aria-label="В корзину">${icon('u-cart')}</button></li>`
        )
        .join('')}\
      </ul>${G$.Cart ? G$.Cart.html(S, c, () => save(true)) : ''}\
      </section></div>`;
  }
  if (step === 'done')
    body = HTM`<h2>Итог</h2>${sumList(checks, s => (STEPS.some(x => x[0] === s) && s !== 'done' ? s : s === 'origin' ? 'class' : 'abil'))}\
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
  // запас фокуса: по числу фокусных заклинаний, не больше 3 (текст особенностей класса в данных)
  const focusMax = () => {
    const n = (d.spells || []).filter(id => (L.spells.find(s => s.id === id) || {}).focus).length,
      f = (d.focus = d.focus || { max: 0, used: 0 });
    f.max = Math.min(3, n);
    f.used = Math.min(f.used || 0, f.max);
  };
  root.onclick = e => {
    {
      const sb = e.target.closest && e.target.closest('[data-spb]');
      if (sb && G$.SpellBrowse5) return void G$.SpellBrowse5.open({ S, c, kind: 'pf2', after: () => save(false), close: () => save(true) });
    }
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset,
      B = d.boosts;
    if (ds.step === 'open-sheet') {
      const t = document.querySelector('#topAct [data-tab="sheet"]');
      if (t) t.click();
      return;
    }
    if (ds.wotab) {
      wst.otab = ds.wotab;
      wst.q = '';
      return rerender();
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
    if (ds.pdist) {
      // «Распределить по классу»: ключевая характеристика, потом Телосложение, Ловкость, Мудрость, остальные; внутри шага без повторов
      const cl = by(L, 'classes', d.cls);
      if (!cl) return;
      const key = B.cls || cl.key[0],
        pr = [...new Set([key, 'con', 'dex', 'wis', 'int', 'str', 'cha'])],
        pick = (n, not = []) => pr.filter(x => !not.includes(x)).slice(0, n);
      B.cls = key;
      if (an) {
        const fixed = B.alt ? [] : an.boosts.filter(o => o.length === 1).map(o => o[0]),
          need = B.alt ? 2 : an.boosts.filter(o => o.length > 1).length;
        B.anc = pick(need, [...fixed, ...(B.alt ? [] : an.flaws || [])]);
      }
      if (bg) {
        const first = bg.boosts[0],
          one = pr.find(x => first.includes(x)) || first[0];
        B.bg = [one, ...pick(1, [one])];
      }
      B.l1 = pick(4);
      for (const r of [5, 10, 15, 20]) if ((d.level || 1) >= r) B['l' + r] = pick(4);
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
        if (fixed.includes(a)) G$.Soft.note(c, 'Это повышение уже дает народ.');
        else if (arr.length >= need) G$.Soft.note(c, `Народ дает ${need} свободных повышения.`);
      }
      if (row === 'bg') {
        const first = bg.boosts[0];
        if (arr.length >= 2) G$.Soft.note(c, 'Предыстория дает 2 повышения.');
        else if (!arr.some(x => first.includes(x)) && !first.includes(a) && arr.length === 1)
          G$.Soft.note(c, `Одно из повышений должно быть ${first.map(x => ABR[x]).join(' или ')}.`);
      }
      if (/^l\d+/.test(row) && arr.length >= 4) G$.Soft.note(c, 'На уровне дается четыре повышения.');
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
      // знания предыстории даются сами; здесь только свои
      (d.lore = d.lore || []).push({ name: '', rank: 1 });
      return save(true);
    }
    if (ds.plx) {
      d.lore.splice(Number(ds.plx), 1);
      return save(true);
    }
    if (ds.pspadd) {
      (d.spells = d.spells || []).push(ds.pspadd);
      focusMax();
      return save(true);
    }
    if (ds.pspdel) {
      d.spells.splice(Number(ds.pspdel), 1);
      focusMax();
      return save(true);
    }
    if (ds.peadd) {
      takeItem(L, d, ds.peadd, 1);
      toast('Добавлено');
      return save(true);
    }
    if (ds.pecart) {
      const x = L.equipment.find(y => y.id === ds.pecart);
      return G$.Cart.add(S, c, {
        key: x.id,
        item: x,
        name: x.name,
        price: G$.Shop.cost(S, c, x),
        qty: 1,
        give: (c2, q) => takeItem(L, c2.data, x.id, q),
      });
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
        const p0 = t.selectionStart,
          atEnd = p0 === t.value.length;
        rerender();
        // перерисовка асинхронная: ждем новое поле поиска (до секунды) и возвращаем в него курсор
        // (за это время лист может перерисоваться и не один раз): если фокус ушел со страницы — вернуть в поле поиска
        let n = 0;
        const back = () => {
          const g = (root.isConnected ? root : document).querySelector('.gq'),
            a = document.activeElement;
          if (g && g.isConnected && a !== g && (!a || a === document.body || !a.isConnected || a === t)) {
            if (g.value !== wst.q) g.value = wst.q;
            const p = atEnd ? g.value.length : Math.min(p0, g.value.length);
            g.focus();
            g.setSelectionRange(p, p);
          }
          if (n++ < 90) requestAnimationFrame(back);
        };
        requestAnimationFrame(back);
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
    // пол — для случайного имени (своего поля пола в PF2e нет)
    if (ds.gsex !== undefined) {
      if (t.value) c.gender = t.value;
      else delete c.gender;
      return save(true);
    }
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
      const cl2 = by(L, 'classes', d.cls),
        need = cl2 ? cl2.addSkills + Math.max(0, calc(S, d).M.int) : 0;
      if (t.checked && freePicks(L, d).length >= need) G$.Soft.note(c, `Навыков на выбор ${need}: выбрано больше.`);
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
      const sc = PF2.saveChoices({ saveChoice: d.saveChoice });
      sc[Number(ds.psave) || 0] = t.value;
      d.saveChoice = PF2.saveChoices({ saveChoice: sc });
      return save(true);
    }
    if (ds.pgrp) {
      d.choices = d.choices || {};
      if (t.value) d.choices[ds.pgrp] = t.value;
      else delete d.choices[ds.pgrp];
      return save(true);
    }
    if (ds.pdoc) {
      d.doctrine = t.value;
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
SysUi.register('pf2e', { wizard });
