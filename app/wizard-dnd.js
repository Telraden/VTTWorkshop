import { $, HTM, askOk, clone, emblem, esc, icon, smartHit, toast, uid } from './util.js';
import { stepCls, seen, sumList } from './wizard-common.js';
import { G$ } from './reg.js';
import { DND } from './engine-dnd.js';
import { trHtml } from './tr-view.js';
import { SysUi } from './sys-ui.js';
// Мастер создания персонажа D&D 5.5e: шаги, выбор класса, вида, предыстории, характеристик, заклинаний и снаряжения, окно уровня.
// Вынесено из engine-dnd.js: правила и расчеты остаются в движке, здесь только экран создания.
const { AB, ABN, ABR, ARRAY, pbSpent, RU, SIZE_RU, STEPS, calc, cls, lib, ru, sg, validate, wst } = DND;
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
  const card = (attr, id, on, title, sub, body = '') =>
    `<button type="button" class="sys dpick${on ? ' on' : ''}" ${attr}="${id}">${{ 'data-dcls': 'class', 'data-pcls': 'class', 'data-dsp': 'race', 'data-panc': 'race' }[attr] ? emblem({ 'data-dcls': 'class', 'data-pcls': 'class', 'data-dsp': 'race', 'data-panc': 'race' }[attr], id) : ''}<b>${title}</b><small>${sub}</small>${body}</button>`;
  // стартовое снаряжение класса или предыстории: варианты из текста данных, кнопка берет вариант целиком (предметы и золото)
  const kitBox = (src, text) => {
    const opts = DND.kitParse(S, text),
      cur = (d.kitPick || {})[src];
    if (!opts.length) return text ? `<p class="muted">Стартовое снаряжение: ${esc(text)}</p>` : '';
    return HTM`<div class="d-kit" data-dkitbox="${src}"><h3>Стартовое снаряжение ${src === 'cls' ? 'класса' : 'предыстории'}</h3>\
      <p class="muted small" title="${esc(text)}">${opts
        .map(
          o =>
            `${o.key}: ${esc([...o.items.map(i => (i.qty > 1 ? i.qty + ' × ' : '') + DND.nmItem(S, i.e || { name: i.name })), o.gp ? o.gp + ' ЗМ' : ''].filter(Boolean).join(', '))}`
        )
        .join(' · ')}</p>\
      <div class="row gap">${opts
        .map(
          o =>
            `<button type="button" class="btn${cur === o.key ? '' : ' ghost'} sm" data-dkit="${src}|${o.key}">${
              o.items.length ? `Взять набор снаряжения (${o.key})` : `Взять золото (${o.key}): ${o.gp} ЗМ`
            }${cur === o.key ? ' ✓' : ''}</button>`
        )
        .join('')}${cur ? `<button type="button" class="btn ghost sm" data-dkit="${src}|">Убрать взятое</button>` : ''}</div></div>`;
  };
  let body = '',
    classPart = '',
    spPart = '';
  if (step === 'class') {
    const cur = (d.hist[0] || {}).cls;
    classPart = HTM`<p class="muted small">Класс первого уровня задает спасброски и владения. Новые уровни — кнопкой «Уровень» в шапке листа.</p>
      <div class="sgrid">${L.classes
        .map(k =>
          card(
            'data-dcls',
            k.id,
            cur === k.id,
            ru(k.id, k.name),
            `Кость хитов d${k.hd} · ${k.primary.map(a => ABR[a]).join(' или ')}${k.cast ? ' · заклинания (' + ABR[k.cast] + ')' : ''}`
          )
        )
        .join('')}\
      </div>
      \
      ${
        cur
          ? HTM`<details class="pickbox" open><summary>Особенности 1 уровня: ${esc(ru(cur, cls(L, cur).name))}</summary>${cls(L, cur)
              .levels[0].f.map(f => L.features[f])
              .filter(Boolean)
              .map(f => trHtml(f.ruDesc, f.desc, t => `<p><b title="${esc(f.name)}">${esc(DND.featRu(f.name))}.</b> ${esc(t)}</p>`))
              .join('')}\
            </details>
            ${kitBox('cls', cls(L, cur).equip.join(' '))}`
          : ''
      }`;
  }
  if (step === 'class') {
    const sp = L.species.find(x => x.id === d.species);
    spPart = HTM`<div class="sgrid">${L.species
      .map(x =>
        card(
          'data-dsp',
          x.id,
          d.species === x.id,
          ru(x.id, x.name),
          `${SIZE_RU[x.size] || 'Средний или Маленький'} · скорость ${x.speed} фт.`
        )
      )
      .join('')}\
      </div>
      \
      ${
        sp
          ? HTM`${
              sp.subs.length
                ? HTM`<h3>Разновидность</h3><div class="row gap">${sp.subs
                    .map(
                      s =>
                        `<button type="button" class="pal-i${d.sub === s.id ? ' on' : ''}" data-dsub="${s.id}" title="${esc(s.name)}">${esc(s.ruName || s.name)}</button>`
                    )
                    .join('')}\
                  </div>`
                : ''
            }\
            <details \
            class="pickbox" open>\
            <summary>Черты вида</summary>${sp.traits
              .map(t => trHtml(t.ruDesc, t.desc, x => `<p><b title="${esc(t.name)}">${esc(t.ruName || t.name)}.</b> ${esc(x)}</p>`))
              .join('')}\
            </details>`
          : ''
      }`;
  }
  // «Концепция»: слева — кто это (имя, пол), справа — вкладки «Класс | Вид»: список и полное описание выбранного
  if (step === 'class') {
    const curC = (d.hist[0] || {}).cls,
      spc = L.species.find(x => x.id === d.species),
      tab = wst.otab === 'sp' ? 'sp' : 'class';
    body = HTM`<h2>Концепция</h2><div class="wz-cc"><section class="wz-cc-l"><h3>Кто это</h3><label class="f">Имя персонажа<input data-c="name" value="${esc(c.name)}"></label><label class="f">Пол<select data-gsex="1" title="Для случайного имени"><option value=""${c.gender ? '' : ' selected'}>не указан</option><option value="m"${c.gender === 'm' ? ' selected' : ''}>Мужчина</option><option value="f"${c.gender === 'f' ? ' selected' : ''}>Женщина</option></select></label><h3>Выбрано</h3><p>${curC ? '<b>' + esc(ru(curC, cls(L, curC).name)) + '</b>' : '<span class="muted">класс не выбран</span>'} · ${spc ? '<b>' + esc(ru(spc.id, spc.name)) + '</b>' : '<span class="muted">вид не выбран</span>'}</p></section><section class="wz-cc-r"><div class="wz-otabs" role="tablist"><button type="button" role="tab" data-wotab="class" aria-selected="${tab === 'class'}" class="${tab === 'class' ? 'on' : ''}">Класс${curC ? ': ' + esc(ru(curC, cls(L, curC).name)) : ''}</button><button type="button" role="tab" data-wotab="sp" aria-selected="${tab === 'sp'}" class="${tab === 'sp' ? 'on' : ''}">Вид${spc ? ': ' + esc(ru(spc.id, spc.name)) : ''}</button></div><div class="wz-or">${tab === 'class' ? classPart : spPart}${(tab === 'class' ? curC : spc) ? '' : '<p class="muted wz-or-hint">Выбери в списке: здесь появится полное описание.</p>'}</div></section></div>`;
  }
  if (step === 'bg') {
    const bg = L.backgrounds.find(b => b.id === d.bg);
    body = HTM`<h2>Предыстория</h2><div class="sgrid">${L.backgrounds
      .map(b =>
        card(
          'data-dbg',
          b.id,
          d.bg === b.id,
          ru(b.id, b.name),
          `${b.abil.map(a => ABR[a]).join(', ')} · навыки: ${b.skills.map(s => RU[s] || s).join(', ')} · черта: ${esc(
            DND.nm(
              S,
              'feats',
              L.feats.find(f => f.id === b.feat)
            ) || b.feat
          )}${b.featNote ? ' (' + esc(b.featNote) + ')' : ''}`
        )
      )
      .join('')}\
      </div>
      \
      ${
        bg
          ? HTM`<h3>Бонусы характеристик</h3><p class="muted">+2 к одной и +1 к другой, или +1 к трем. Только из: ${bg.abil.map(a => ABN[a]).join(', ')}.</p>\
            <div class="row gap">${bg.abil
              .map(
                a =>
                  HTM`<label class="f">${ABN[a]}<select data-dasi="${a}">${[0, 1, 2]
                    .map(n => `<option${Number((d.bgAsi || {})[a] || 0) === n ? ' selected' : ''}>${n}</option>`)
                    .join('')}\
                    </select>\
                    </label>`
              )
              .join('')}\
            </div>\
            <p class="muted">Инструменты: ${bg.tools.map(esc).join(', ') || '—'}.</p>${kitBox('bg', bg.equip.join(' '))}`
          : ''
      }`;
  }
  if (step === 'abil') {
    const pb = pbSpent(d.base),
      spent = pb.spent,
      seen = {},
      fc = cls(L, (d.hist[0] || {}).cls);
    AB.forEach(a => (seen[d.base[a]] = (seen[d.base[a]] || 0) + 1));
    const dupA = new Set(
      Object.entries(seen)
        .filter(([, n]) => n > 1)
        .map(([v]) => Number(v))
    );
    body = HTM`<h2>Характеристики</h2><div class="row gap">${[
      ['pointbuy', 'Покупка (27 очков)'],
      ['array', 'Стандартный набор'],
      ['manual', 'Вручную или броском'],
    ]
      .map(([k, n]) => `<button type="button" class="pal-i${d.method === k ? ' on' : ''}" data-dmeth="${k}">${n}</button>`)
      .join('')}\
      </div>
      ${
        fc && d.method !== 'manual'
          ? `<p class="row gap"><button type="button" class="btn ghost sm" data-ddist="1" title="Большие числа — основным характеристикам класса, затем Телосложению">Распределить по классу (${fc.primary
              .map(a => ABN[a])
              .join(', ')} — выше всех)</button></p>`
          : ''
      }
      \
      ${
        d.method === 'pointbuy'
          ? `<p>Потрачено: <b class="${pb.ok ? '' : 'bad'}">${spent}</b> из 27 (от 8 до 15)${pb.note ? ` — <span class="bad">${pb.note}</span>` : ''}.</p>`
          : d.method === 'array'
            ? `<p class="muted">Распредели числа 15, 14, 13, 12, 10, 8, каждое один раз.</p>`
            : HTM`<p class="muted">Впиши значения 3–18 или брось кубики: 4d6, три старших складываются.</p>\
              <p class="row gap"><button type="button" class="btn sm" data-droll="1">${icon('dice')}Бросить 4d6 шесть раз</button>${
                d.rolled
                  ? `<span class="muted">Выпало: ${d.rolled.map(r => `${r.sum} <small>(${r.dice.join(', ')})</small>`).join(' · ')}. Значения можно переставить.</span>`
                  : ''
              }</p>`
      }
      \
      <table class="sk-t">\
      <thead><tr><th>Характеристика</th><th>База</th><th>Предыстория</th><th>Уровни</th><th>Итог</th><th title="Модификатор характеристики">Мод.</th></tr>\
      </thead><tbody>${AB.map(
        a =>
          HTM`<tr><td>${ABN[a]}</td><td>${
            d.method === 'array'
              ? HTM`<select data-dbase="${a}"${dupA.has(Number(d.base[a])) ? ' class="bad" title="Число повторяется"' : ''}>${ARRAY.map(
                  n => {
                    const at = AB.find(x => x !== a && Number(d.base[x]) === n);
                    return `<option value="${n}"${Number(d.base[a]) === n ? ' selected' : ''}>${n}${at ? ' · у ' + ABR[at] : ''}</option>`;
                  }
                ).join('')}\
                </select>`
              : d.method === 'manual'
                ? `<input type="number" min="3" max="20" data-dbase="${a}" value="${d.base[a]}" style="width:5rem">`
                : HTM`<span class="stepper"><button type="button" data-dpb="${a}|-1">−</button><b>${d.base[a]}</b><button type="button" data-dpb="${a}|1">+</button>\
                  </span>`
          }\
            </td>\
            <td>${(d.bgAsi || {})[a] ? '+' + d.bgAsi[a] : ''}</td><td>${C.sc[a] - d.base[a] - (Number((d.bgAsi || {})[a]) || 0) || ''}</td>\
            <td><b>${C.sc[a]}</b></td><td>${sg(C.M[a])}</td></tr>`
      ).join('')}\
      </tbody>\
      </table>`;
  }
  if (step === 'skills') {
    const f = cls(L, (d.hist[0] || {}).cls),
      bg = L.backgrounds.find(b => b.id === d.bg),
      exN = DND.expertN(S, d),
      exC = (d.expertise || []).length,
      clsN = f ? (d.skills || []).filter(s => f.skills.from.includes(s)).length : 0,
      picks = DND.spPicks(S, d),
      spSet = new Set(d.spSkills || []);
    let pi = 0;
    body = HTM`<h2>Навыки</h2>${
      f
        ? `<p>Выбери ${f.skills.n} из навыков класса «${ru(f.id)}». От предыстории: ${bg ? bg.skills.map(s => RU[s]).join(', ') : '—'}.</p>`
        : '<p class="muted">Сначала выбери класс.</p>'
    }\
      <p class="d-cnt">Навыки класса <b class="${f && clsN > f.skills.n ? 'bad' : ''}">${clsN}/${f ? f.skills.n : 0}</b>${
        exN || exC ? HTM` · экспертиза <b class="${exC > exN ? 'bad' : ''}" data-dexcnt="1">${exC}/${exN}</b>` : ''
      }</p>
      ${picks
        .map(p =>
          Array.from({ length: p.n }, () => {
            const i = pi++,
              v = (d.spSkills || [])[i] || '';
            return HTM`<label class="f">Навык от вида: ${esc(p.name)}<select data-dspsk="${i}"><option value="">— выбрать —</option>${p.from
              .map(id => (L.skills || []).find(x => x.id === id))
              .filter(Boolean)
              .map(x => {
                const busy = x.id !== v && (C.skills.find(y => y.id === x.id) || {}).prof;
                return `<option value="${x.id}"${x.id === v ? ' selected' : ''}${busy ? ' disabled' : ''}>${esc(RU[x.id] || x.name)}${busy ? ' (уже есть)' : ''}</option>`;
              })
              .join('')}</select></label>`;
          }).join('')
        )
        .join('')}
      <div class="d-scroll"><table class="sk-t d-skt">\
      <thead><tr><th>Навык</th><th title="Характеристика навыка">Хар.</th><th title="Владение">Влад.</th>${exN ? '<th title="Экспертиза: удвоенный бонус мастерства">Эксп.</th>' : ''}<th>Итог</th></tr></thead><tbody>${C.skills
        .map(s => {
          const fromBg = bg && bg.skills.includes(s.id),
            can = f && f.skills.from.includes(s.id);
          return HTM`<tr><td>${RU[s.id] || s.name} <small class="muted d-en">${s.name}</small></td><td>${ABR[s.abil]}</td><td>${
            fromBg
              ? 'предыстория'
              : spSet.has(s.id)
                ? 'вид'
                : can
                  ? `<input type="checkbox" data-dsk="${s.id}"${(d.skills || []).includes(s.id) ? ' checked' : ''}>`
                  : ''
          }\
            </td>\
            ${
              exN
                ? `<td>${
                    s.prof
                      ? `<input type="checkbox" data-dex="${s.id}"${(d.expertise || []).includes(s.id) ? ' checked' : ''} title="Экспертиза">`
                      : ''
                  }</td>`
                : ''
            }\
            <td><b>${sg(s.v)}</b></td></tr>`;
        })
        .join('')}\
      </tbody>\
      </table></div>`;
  }
  if (step === 'spells') {
    const cs = C.cast,
      maxL = Math.max(0, ...C.slots.map((n, i) => (n ? i + 1 : 0)), ...(C.pact || []).map((n, i) => (n ? i + 1 : 0))),
      q = wst.q.toLowerCase(),
      cnt = DND.spellCount(S, d, C),
      un = new Set(d.unprep || []);
    const pool = L.spells.filter(
      s => cs.some(x => s.classes.includes(x.id)) && s.level <= maxL && (!q || smartHit(DND.nm(S, 'spells', s), q))
    );
    body = HTM`<h2>Заклинания</h2>${
      cs.length
        ? HTM`<p>${cs
            .map(x => `${ru(x.id)}: заговоров ${x.cantrips}, подготовленных ${x.prepared}, СЛ ${x.dc}, атака ${sg(x.atk)}`)
            .join(' · ')}\
          . \
          Доступны круги до ${maxL}.</p>
      <p class="d-cnt" data-dspcnt="1">Заговоров <b class="${cnt.cantr > cnt.maxC ? 'bad' : ''}">${cnt.cantr}/${cnt.maxC}</b> · подготовлено <b class="${
        cnt.prep > cnt.maxP ? 'bad' : ''
      }">${cnt.prep}/${cnt.maxP}</b>${cnt.cantr > cnt.maxC || cnt.prep > cnt.maxP ? ' — <span class="bad">больше, чем позволяет класс</span>' : ''}</p>
      <div class="g-two">\
          <section><h3>Выбраны (${(d.spells || []).length})</h3><div class="row gap"><button type="button" class="btn sm" data-spb="1" title="Окно подбора: круги, школы, время, концентрация, доступность по классу">Подбор заклинаний…</button></div><ul class="g-mine">${
            (d.spells || [])
              .map((id, i) => {
                const s = L.spells.find(x => x.id === id);
                return s
                  ? HTM`<li><div class="row between"><b>${esc(DND.nm(S, 'spells', s))}</b><span class="row gap"><small class="muted">${s.level ? s.level + ' круг' : 'заговор'}</small>${
                      s.level
                        ? `<label class="chk small" title="Подготовлено: считается в числе подготовленных"><input type="checkbox" data-dwprep="${s.id}"${un.has(s.id) ? '' : ' checked'}><span>подг.</span></label>`
                        : ''
                    }\
                    <button type="button" class="x" data-dspdel="${i}" title="Убрать">${icon('delete')}</button></span></div></li>`
                  : '';
              })
              .join('') || '<li class="muted">Заклинаний пока нет. Выбери их в списке класса справа.</li>'
          }\
          </ul>\
          </section>
      <section><h3>Список класса</h3><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}">\
          <ul class="g-lib">${pool
            .sort((a, b) => a.level - b.level || DND.nm(S, 'spells', a).localeCompare(DND.nm(S, 'spells', b), 'ru'))
            .map(
              s =>
                HTM`<li><button type="button" data-dspadd="${s.id}"${(d.spells || []).includes(s.id) ? ' disabled' : ''}><b>${esc(DND.nm(S, 'spells', s))}</b>\
                  <span>${s.level ? s.level + ' круг' : 'заговор'}</span><small title="${esc(s.school + ' · ' + s.time + ' · ' + s.range)}">${esc(DND.schoolRu(s.school))} · ${esc(
                    DND.timeRu(s.time)
                  )} · ${esc(DND.rangeRu(s.range))}${s.conc ? ' · концентрация' : ''}</small>\
                  </button></li>`
            )
            .join('')}\
          </ul>\
          </section></div>`
        : '<p class="muted">У классов персонажа нет заклинаний.</p>'
    }`;
  }

  if (step === 'equip') {
    const q = wst.q.toLowerCase(),
      all = [...L.equipment, ...L.magic.map(m => ({ ...m, magic: true }))],
      catOf = e => (e.magic ? ['magic', e.cat].filter(Boolean) : e.cats || []),
      cnt = {};
    all.forEach(e => catOf(e).forEach(t => (cnt[t] = (cnt[t] || 0) + 1)));
    const cats = Object.keys(cnt).sort((p, r) => G$.Rules.catRu(p).localeCompare(G$.Rules.catRu(r), 'ru'));
    const pool = all.filter(e => (!q || smartHit(DND.nmItem(S, e), q)) && (!wst.cat || catOf(e).includes(wst.cat)));
    body = HTM`<h2>Снаряжение</h2><p>КД ${C.ac} (${esc(C.acSrc)}).</p><div class="g-two"><section><h3>У персонажа</h3><ul class="g-mine">${
      (d.equip || [])
        .map(
          (e, i) =>
            HTM`<li><div class="row between"><b>${esc(DND.nmItem(S, e))}</b><span class="row gap"><span class="stepper"><button type="button" data-deq="${i}|-1">−</button>\
              <small>×${e.qty || 1}</small><button type="button" data-deq="${i}|1">+</button></span><label class="chk small">\
              <input type="checkbox" data-deon="${i}"${e.equipped !== false ? ' checked' : ''}><span>надето</span></label><button type="button" class="x" data-dedel="${i}\
              ">${icon('delete')}</button>\
              </span></div><small class="muted">${
                e.dmg ? e.dmg + ' ' + DND.dmgRu(e.dt || '') : e.ac ? 'КД ' + e.ac.base : esc(e.rarity || '')
              } · ${esc(e.cost || '')} · ${e.wt || 0} фнт.</small>\
              </li>`
        )
        .join('') || '<li class="muted">Снаряжения пока нет. Возьми его в библиотеке справа или добавь свой предмет.</li>'
    }\
      </ul>
      \
      <details class="pickbox">\
      <summary>Свой предмет</summary><div class="row gap"><input id="dcN" placeholder="Название"><button type="button" class="btn ghost sm" data-decustom="1">Добавить</button>\
      </div></details></section>
      <section><h3>Библиотека</h3><div class="row gap"><input class="gq" data-gq="1" placeholder="Поиск предмета или магического \
      предмета" value="${esc(wst.q)}">\
      ${
        cats.length > 1
          ? HTM`<select data-wcat="1" title="Категория"><option value="">Любая категория</option>${cats
              .map(t => `<option value="${esc(t)}"${wst.cat === t ? ' selected' : ''}>${esc(G$.Rules.catRu(t))} (${cnt[t]})</option>`)
              .join('')}\
            </select>`
          : ''
      }\
      <span class="muted small">${pool.length}</span></div>\
      <p class="muted small">В кошельке: ${esc(G$.Shop.wallet(S, d))}. Монеты меняются на листе в блоке «Снаряжение».</p>\
      <ul class="g-lib">${pool
        .slice(0, 150)
        .map(
          e =>
            HTM`<li class="g-buyrow"><button type="button" data-deadd="${e.id}" title="Взять бесплатно"><b>${esc(DND.nmItem(S, e))}</b>\
              <span>${e.magic ? esc(e.rarity) : esc(e.cost)}</span><small>${
                e.dmg ? e.dmg + ' ' + DND.dmgRu(e.dt) : e.ac ? 'КД ' + e.ac.base : esc(e.cat || (e.cats || []).join(', '))
              }\
              </small>\
              </button><button type="button" class="btn ghost sm g-buy" data-debuy="${e.id}" title="Купить: списать монеты">Купить</button>\
              <button type="button" class="btn ghost sm g-buy" data-decart="${e.id}" title="Положить в корзину: потом купить несколько предметов сразу" aria-label="В корзину">${icon('u-cart')}</button></li>`
        )
        .join('')}\
      </ul>${G$.Cart ? G$.Cart.html(S, c, () => save(true)) : ''}\
      </section></div>`;
  }
  if (step === 'done')
    body = HTM`<h2>Итог</h2>${sumList(checks, s => (STEPS.some(x => x[0] === s) && s !== 'done' ? s : s === 'origin' ? 'class' : 'abil'))}\
      <p>Уровень ${C.total}, хиты ${C.hp}, КД ${C.ac}, инициатива ${sg(C.init)}, бонус мастерства ${sg(C.pb)}, пассивная внимательность ${C.passive}.</p>`;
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
  // убрать взятый набор снаряжения (src: cls — класса, bg — предыстории) и его золото
  const kitDrop = src => {
    d.equip = (d.equip || []).filter(e => e.kit !== src);
    const co = (d.coins = d.coins || {}),
      kg = d.kitGp || {};
    if (kg[src]) co.gp = Math.max(0, (Number(co.gp) || 0) - kg[src]);
    if (d.kitGp) delete d.kitGp[src];
    if (d.kitPick) delete d.kitPick[src];
  };
  root.onclick = async e => {
    {
      const sb = e.target.closest && e.target.closest('[data-spb]');
      if (sb && G$.SpellBrowse5) return void G$.SpellBrowse5.open({ S, c, kind: 'dnd', after: () => save(false), close: () => save(true) });
    }
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.step === 'open-sheet') {
      const t = document.querySelector('#topAct [data-tab="sheet"]');
      if (t) t.click();
      return;
    }
    if (ds.wotab) {
      wst.otab = ds.wotab;
      return rerender();
    }
    if (ds.step) {
      root.dataset.step = ds.step;
      wst.q = '';
      wst.cat = '';
      window.scrollTo(0, 0);
      return rerender();
    }
    if (ds.dcls) {
      if (!d.hist.length) {
        d.hist.push({ cls: ds.dcls });
        return save(true);
      }
      const old = d.hist[0].cls;
      if (old === ds.dcls) return;
      // смена класса: убрать то, что пришло от старого класса (его заклинания, экспертиза, подкласс, навыки, набор снаряжения)
      const drop = (d.spells || []).filter(id => {
          const s = L.spells.find(x => x.id === id);
          return s && s.classes.includes(old) && !s.classes.includes(ds.dcls);
        }),
        kitIn = (d.equip || []).some(e => e.kit === 'cls') || (d.kitPick || {}).cls,
        parts = [
          drop.length ? `заклинания старого класса (${drop.length})` : '',
          (d.expertise || []).length ? 'экспертиза' : '',
          (d.subs || {})[old] ? 'подкласс' : '',
          (d.skills || []).length ? 'навыки класса' : '',
          kitIn ? 'стартовое снаряжение класса' : '',
        ].filter(Boolean);
      if (parts.length && !(await askOk(`Сменить класс на «${ru(ds.dcls)}»? Будут убраны: ${parts.join(', ')}.`))) return;
      d.hist = d.hist.map(h => (h.cls === old ? { ...h, cls: ds.dcls } : h));
      d.spells = (d.spells || []).filter(id => !drop.includes(id));
      d.unprep = (d.unprep || []).filter(id => !drop.includes(id));
      d.expertise = [];
      if (d.subs) delete d.subs[old];
      kitDrop('cls');
      d.skills = [];
      if (parts.length) toast('Класс сменен. Убрано: ' + parts.join(', '));
      return save(true);
    }
    if (ds.dkit) {
      const [src, key] = ds.dkit.split('|'),
        text =
          src === 'cls'
            ? cls(L, (d.hist[0] || {}).cls).equip.join(' ')
            : (L.backgrounds.find(b => b.id === d.bg) || { equip: [] }).equip.join(' '),
        opt = DND.kitParse(S, text).find(o => o.key === key);
      kitDrop(src);
      if (opt) {
        const co = (d.coins = d.coins || {});
        let armor = d.equip.some(e => e.ac && e.equipped !== false && !(e.cats || []).includes('shields'));
        opt.items.forEach(it => {
          const o = it.e ? clone(it.e) : { id: 'custom', name: it.name, cats: [] };
          o.uid = uid();
          o.qty = it.qty;
          o.kit = src;
          o.name = it.name;
          const isArmor = o.ac && !(o.cats || []).includes('shields');
          o.equipped = !(isArmor && armor);
          if (isArmor) armor = true;
          d.equip.push(o);
        });
        co.gp = (Number(co.gp) || 0) + opt.gp;
        (d.kitGp = d.kitGp || {})[src] = opt.gp;
        (d.kitPick = d.kitPick || {})[src] = opt.key;
        toast(
          `Взят вариант ${opt.key}: ${[opt.items.length ? opt.items.length + ' предм.' : '', opt.gp ? opt.gp + ' ЗМ' : ''].filter(Boolean).join(', ')}`
        );
      }
      return save(true);
    }
    if (ds.ddist) {
      // «Распределить по классу»: 15, 14, 13, 12, 10, 8 — сперва основным характеристикам класса (данные classes.json, primary), затем Телосложению
      const f = cls(L, (d.hist[0] || {}).cls);
      if (!f) return;
      const order = [...new Set([...f.primary, 'con', ...AB])];
      order.forEach((a, k) => (d.base[a] = ARRAY[k]));
      return save(true);
    }
    if (ds.dsp) {
      if (d.species !== ds.dsp) {
        d.species = ds.dsp;
        d.sub = '';
        d.spSkills = [];
      }
      return save(true);
    }
    if (ds.dsub) {
      d.sub = ds.dsub;
      return save(true);
    }
    if (ds.dbg) {
      if (d.bg !== ds.dbg) {
        d.bg = ds.dbg;
        d.bgAsi = {};
        kitDrop('bg');
      }
      return save(true);
    }
    if (ds.droll) {
      d.rolled = AB.map(() => {
        const dice = [1, 2, 3, 4].map(() => 1 + Math.floor(Math.random() * 6));
        return { dice, sum: dice.reduce((x, y) => x + y, 0) - Math.min(...dice) };
      });
      AB.forEach((a, k) => (d.base[a] = d.rolled[k].sum));
      return save(true);
    }
    if (ds.dmeth) {
      d.method = ds.dmeth;
      if (d.method === 'array') AB.forEach((a, k) => (d.base[a] = ARRAY[k]));
      if (d.method === 'pointbuy') AB.forEach(a => (d.base[a] = Math.max(8, Math.min(15, d.base[a]))));
      return save(true);
    }
    if (ds.dpb) {
      const [a, n] = ds.dpb.split('|'),
        v = d.base[a] + Number(n);
      if (v < 3 || v > 20) return;
      const t = { ...d.base, [a]: v };
      // покупка очков: вне 8–15 и сверх 27 очков — можно, правила только предупреждают
      if (v < 8 || v > 15) G$.Soft.note(c, 'Покупка очков дает значения от 8 до 15.');
      else if (pbSpent(t).spent > 27) G$.Soft.note(c, 'Очки покупки (27) кончились.');
      d.base[a] = v;
      return save(true);
    }
    if (ds.dspadd) {
      (d.spells = d.spells || []).push(ds.dspadd);
      return save(true);
    }
    if (ds.dspdel) {
      d.spells.splice(Number(ds.dspdel), 1);
      return save(true);
    }
    if (ds.decart) {
      const x = L.equipment.find(y => y.id === ds.decart) || L.magic.find(y => y.id === ds.decart);
      return G$.Cart.add(S, c, {
        key: x.id,
        item: x,
        name: DND.nmItem(S, x),
        price: G$.Shop.cost(S, c, x),
        qty: 1,
        give: (c2, q) => {
          const o = clone(x);
          o.uid = uid();
          o.qty = q;
          o.equipped = false;
          if (L.magic.includes(x)) o.magic = true;
          c2.data.equip.push(o);
        },
      });
    }
    if (ds.debuy) {
      const x = L.equipment.find(y => y.id === ds.debuy) || L.magic.find(y => y.id === ds.debuy);
      return G$.Shop.open(
        S,
        c,
        x,
        q => {
          const o = clone(x);
          o.uid = uid();
          o.qty = q;
          o.equipped = false;
          if (L.magic.includes(x)) o.magic = true;
          d.equip.push(o);
        },
        () => save(true)
      );
    }
    if (ds.deadd) {
      const x = L.equipment.find(y => y.id === ds.deadd) || L.magic.find(y => y.id === ds.deadd);
      const o = clone(x);
      o.uid = uid();
      o.qty = 1;
      o.equipped = !(
        o.ac &&
        d.equip.some(e => e.ac && e.equipped !== false && !(e.cats || []).includes('shields')) &&
        !(o.cats || []).includes('shields')
      );
      d.equip.push(o);
      toast('Добавлено: ' + DND.nmItem(S, x));
      return save(true);
    }
    if (ds.deq) {
      const [k, n] = ds.deq.split('|');
      d.equip[k].qty = Math.max(1, (d.equip[k].qty || 1) + Number(n));
      return save(true);
    }
    if (ds.dedel) {
      d.equip.splice(Number(ds.dedel), 1);
      return save(true);
    }
    if (ds.decustom) {
      const n = $('#dcN', root).value.trim();
      if (n) {
        d.equip.push({ uid: uid(), id: 'custom', name: n, qty: 1, equipped: true });
        return save(true);
      }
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
  };
  root.onchange = e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.wcat) {
      wst.cat = t.value;
      return rerender();
    }
    // пол — для случайного имени (своего поля пола в D&D нет)
    if (ds.gsex !== undefined) {
      if (t.value) c.gender = t.value;
      else delete c.gender;
      return save(true);
    }
    if (ds.dasi) {
      d.bgAsi = { ...d.bgAsi, [ds.dasi]: Number(t.value) };
      const vals = Object.values(d.bgAsi).filter(Boolean);
      if (vals.reduce((a, b) => a + b, 0) > 3 || vals.filter(v => v === 2).length > 1) {
        toast('Можно +2 и +1 или +1, +1, +1', 'bad');
        d.bgAsi[ds.dasi] = 0;
      }
      return save(true);
    }
    if (ds.dbase) {
      const a = ds.dbase,
        v = Math.max(3, Math.min(20, Number(t.value) || 8));
      // стандартный набор: каждое число один раз — занятое число меняется местами с прежним значением
      if (d.method === 'array') {
        const other = AB.find(x => x !== a && Number(d.base[x]) === v);
        if (other) d.base[other] = d.base[a];
      }
      d.base[a] = v;
      return save(true);
    }
    if (ds.dspsk !== undefined) {
      const s = (d.spSkills = [...(d.spSkills || [])]);
      s[Number(ds.dspsk)] = t.value;
      d.spSkills = s.map(x => x || '').filter((x, i, A) => !x || A.indexOf(x) === i);
      while (d.spSkills.length && !d.spSkills[d.spSkills.length - 1]) d.spSkills.pop();
      return save(true);
    }
    if (ds.dwprep) {
      const un = new Set(d.unprep || []);
      if (t.checked) un.delete(ds.dwprep);
      else un.add(ds.dwprep);
      d.unprep = [...un];
      return save(true);
    }
    if (ds.dsk) {
      const f = cls(L, d.hist[0].cls);
      let s = (d.skills || []).filter(x => x !== ds.dsk);
      if (t.checked) {
        if (s.filter(x => f.skills.from.includes(x)).length >= f.skills.n) {
          toast(`Только ${f.skills.n} навыка класса`, 'bad');
          t.checked = false;
          return;
        }
        s.push(ds.dsk);
      }
      d.skills = s;
      return save(true);
    }
    if (ds.dex) {
      const n = DND.expertN(S, d);
      if (t.checked && (d.expertise || []).length >= n)
        G$.Soft.note(c, n ? `Экспертиза — не больше ${n} навыков.` : 'У класса нет экспертизы.');
      d.expertise = t.checked ? [...new Set([...(d.expertise || []), ds.dex])] : d.expertise.filter(x => x !== ds.dex);
      return save(true);
    }
    if (ds.deon !== undefined) {
      d.equip[ds.deon].equipped = t.checked;
      return save(true);
    }
  };
}
SysUi.register('dnd2024', { wizard });
