import { $, HTM, clone, esc, icon, toast, uid } from './util.js';
import { G$ } from './reg.js';
import { DND } from './engine-dnd.js';
// Мастер создания персонажа D&D 5.5e: шаги, выбор класса, вида, предыстории, характеристик, заклинаний и снаряжения, окно уровня.
// Вынесено из engine-dnd.js: правила и расчеты остаются в движке, здесь только экран создания.
const { AB, ABN, ABR, ARRAY, PB_COST, RU, SIZE_RU, STEPS, calc, cls, lib, ru, sg, validate, wst } = DND;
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
  const card = (attr, id, on, title, sub, body = '') =>
    `<button type="button" class="sys dpick${on ? ' on' : ''}" ${attr}="${id}"><b>${title}</b><small>${sub}</small>${body}</button>`;
  let body = '';
  if (step === 'class') {
    const cur = (d.hist[0] || {}).cls;
    body = HTM`<h2>Имя и класс</h2><label class="f">Имя персонажа<input data-c="name" value="${esc(c.name)}"></label><p class="muted">Класс первого уровня определяет \
      спасброски и владения. Мультикласс и следующие уровни — кнопкой «Уровень» в шапке листа.</p>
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
          ? HTM`<details class="pickbox" open><summary>Особенности 1 уровня: ${esc(cls(L, cur).name)}</summary>${cls(L, cur)
              .levels[0].f.map(f => L.features[f])
              .filter(Boolean)
              .map(f => `<p><b>${esc(f.name)}.</b> ${esc(f.desc.slice(0, 400))}${f.desc.length > 400 ? '…' : ''}</p>`)
              .join('')}\
            <p \
            class="muted">Стартовое снаряжение: ${cls(L, cur).equip.map(esc).join(' ')}</p>\
            </details>`
          : ''
      }`;
  }
  if (step === 'origin') {
    const sp = L.species.find(x => x.id === d.species);
    body = HTM`<h2>Вид</h2><div class="sgrid">${L.species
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
                      s => `<button type="button" class="pal-i${d.sub === s.id ? ' on' : ''}" data-dsub="${s.id}">${esc(s.name)}</button>`
                    )
                    .join('')}\
                  </div>`
                : ''
            }\
            <details \
            class="pickbox" open>\
            <summary>Черты вида</summary>${sp.traits
              .map(t => `<p><b>${esc(t.name)}.</b> ${esc(t.desc.slice(0, 350))}${t.desc.length > 350 ? '…' : ''}</p>`)
              .join('')}\
            </details>`
          : ''
      }`;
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
            <p class="muted">Инструменты: ${bg.tools.map(esc).join(', ') || '—'}. Снаряжение: ${bg.equip.map(esc).join(' ')}</p>`
          : ''
      }`;
  }
  if (step === 'abil') {
    const spent = AB.reduce((s, a) => s + (PB_COST[d.base[a]] ?? 0), 0);
    body = HTM`<h2>Характеристики</h2><div class="row gap">${[
      ['pointbuy', 'Покупка (27 очков)'],
      ['array', 'Стандартный набор'],
      ['manual', 'Вручную или броском'],
    ]
      .map(([k, n]) => `<button type="button" class="pal-i${d.method === k ? ' on' : ''}" data-dmeth="${k}">${n}</button>`)
      .join('')}\
      </div>
      \
      ${
        d.method === 'pointbuy'
          ? `<p>Потрачено: <b class="${spent > 27 ? 'bad' : ''}">${spent}</b> из 27 (от 8 до 15).</p>`
          : d.method === 'array'
            ? `<p class="muted">Распредели 15, 14, 13, 12, 10, 8.</p>`
            : HTM`<p class="muted">Впиши значения 3–18 или брось кубики: на каждую характеристику 4d6, складываются три старших (SRD 5.2.1, «Создание персонажа»).</p>\
              <p class="row gap"><button type="button" class="btn sm" data-droll="1">${icon('dice')}Бросить 4d6 шесть раз</button>${
                d.rolled
                  ? `<span class="muted">Выпало: ${d.rolled.map(r => `${r.sum} <small>(${r.dice.join(', ')})</small>`).join(' · ')} — значения записаны по порядку, их можно переставить вручную.</span>`
                  : ''
              }</p>`
      }
      \
      <table class="sk-t">\
      <thead><tr><th>Характеристика</th><th>База</th><th>Предыстория</th><th>Уровни</th><th>Итог</th><th>Мод.</th></tr>\
      </thead><tbody>${AB.map(
        a =>
          HTM`<tr><td>${ABN[a]}</td><td>${
            d.method === 'array'
              ? HTM`<select data-dbase="${a}">${ARRAY.map(n => `<option${Number(d.base[a]) === n ? ' selected' : ''}>${n}</option>`).join(
                  ''
                )}\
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
      bg = L.backgrounds.find(b => b.id === d.bg);
    body = HTM`<h2>Навыки</h2>${
      f
        ? `<p>Выбери ${f.skills.n} из навыков класса «${ru(f.id)}». От предыстории: ${bg ? bg.skills.map(s => RU[s]).join(', ') : '—'}.</p>`
        : '<p class="muted">Сначала выбери класс.</p>'
    }\
      
      \
      <table class="sk-t">\
      <thead><tr><th>Навык</th><th>Хар.</th><th>Владение</th><th>Экспертиза</th><th>Итог</th></tr></thead><tbody>${C.skills
        .map(s => {
          const fromBg = bg && bg.skills.includes(s.id),
            can = f && f.skills.from.includes(s.id);
          return HTM`<tr><td>${RU[s.id] || s.name} <small class="muted">${s.name}</small></td><td>${ABR[s.abil]}</td><td>${
            fromBg
              ? 'предыстория'
              : can
                ? `<input type="checkbox" data-dsk="${s.id}"${(d.skills || []).includes(s.id) ? ' checked' : ''}>`
                : ''
          }\
            </td>\
            <td>${
              s.prof
                ? `<input type="checkbox" data-dex="${s.id}"${(d.expertise || []).includes(s.id) ? ' checked' : ''} title="Экспертиза (плут, бард и др.)">`
                : ''
            }\
            </td>\
            <td><b>${sg(s.v)}</b></td></tr>`;
        })
        .join('')}\
      </tbody>\
      </table>`;
  }
  if (step === 'spells') {
    const cs = C.cast,
      maxL = Math.max(0, ...C.slots.map((n, i) => (n ? i + 1 : 0)), ...(C.pact || []).map((n, i) => (n ? i + 1 : 0))),
      q = wst.q.toLowerCase();
    const pool = L.spells.filter(
      s => cs.some(x => s.classes.includes(x.id)) && s.level <= maxL && (!q || DND.nm(S, 'spells', s).toLowerCase().includes(q))
    );
    body = HTM`<h2>Заклинания</h2>${
      cs.length
        ? HTM`<p>${cs
            .map(x => `${ru(x.id)}: заговоров ${x.cantrips}, подготовленных ${x.prepared}, СЛ ${x.dc}, атака ${sg(x.atk)}`)
            .join(' · ')}\
          . \
          Доступны круги до ${maxL}.</p>
      <div class="g-two">\
          <section><h3>Выбраны (${(d.spells || []).length})</h3><ul class="g-mine">${
            (d.spells || [])
              .map((id, i) => {
                const s = L.spells.find(x => x.id === id);
                return s
                  ? HTM`<li><div class="row between"><b>${esc(DND.nm(S, 'spells', s))}</b><span class="row gap"><small class="muted">${s.level ? s.level + ' круг' : 'заговор'}</small>\
                    <button type="button" class="x" data-dspdel="${i}">${icon('delete')}</button></span></div></li>`
                  : '';
              })
              .join('') || '<li class="muted">Пока нет.</li>'
          }\
          </ul>\
          </section>
      <section><h3>Список класса</h3><input class="gq" data-gq="1" placeholder="Поиск" value="${esc(wst.q)}">\
          <ul class="g-lib">${pool
            .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
            .map(
              s =>
                HTM`<li><button type="button" data-dspadd="${s.id}"${(d.spells || []).includes(s.id) ? ' disabled' : ''}><b>${esc(DND.nm(S, 'spells', s))}</b>\
                  <span>${s.level ? s.level + ' круг' : 'заговор'}</span><small>${esc(s.school)} · ${esc(s.time)} · ${esc(s.range)}${s.conc ? ' · концентрация' : ''}</small>\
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
    const pool = all.filter(e => (!q || DND.nmItem(S, e).toLowerCase().includes(q)) && (!wst.cat || catOf(e).includes(wst.cat)));
    body = HTM`<h2>Снаряжение</h2><p>КД ${C.ac} (${esc(C.acSrc)}).</p><div class="g-two"><section><h3>У персонажа</h3><ul class="g-mine">${
      (d.equip || [])
        .map(
          (e, i) =>
            HTM`<li><div class="row between"><b>${esc(DND.nmItem(S, e))}</b><span class="row gap"><span class="stepper"><button type="button" data-deq="${i}|-1">−</button>\
              <small>×${e.qty || 1}</small><button type="button" data-deq="${i}|1">+</button></span><label class="chk small">\
              <input type="checkbox" data-deon="${i}"${e.equipped !== false ? ' checked' : ''}><span>надето</span></label><button type="button" class="x" data-dedel="${i}\
              ">${icon('delete')}</button>\
              </span></div><small class="muted">${
                e.dmg ? e.dmg + ' ' + (e.dt || '') : e.ac ? 'КД ' + e.ac.base : esc(e.rarity || '')
              } · ${esc(e.cost || '')} · ${e.wt || 0} фнт.</small>\
              </li>`
        )
        .join('') || '<li class="muted">Пусто.</li>'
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
                e.dmg ? e.dmg + ' ' + e.dt : e.ac ? 'КД ' + e.ac.base : esc(e.cat || (e.cats || []).join(', '))
              }\
              </small>\
              </button><button type="button" class="btn ghost sm g-buy" data-debuy="${e.id}" title="Купить: списать монеты">Купить</button>\
              </li>`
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
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.step === 'open-sheet') {
      const t = document.querySelector('#topAct [data-tab="sheet"]');
      if (t) t.click();
      return;
    }
    if (ds.step) {
      root.dataset.step = ds.step;
      wst.q = '';
      wst.cat = '';
      window.scrollTo(0, 0);
      return rerender();
    }
    if (ds.dcls) {
      if (!d.hist.length) d.hist.push({ cls: ds.dcls });
      else {
        const old = d.hist[0].cls;
        d.hist = d.hist.map(h => (h.cls === old ? { ...h, cls: ds.dcls } : h));
      }
      d.skills = [];
      return save(true);
    }
    if (ds.dsp) {
      if (d.species !== ds.dsp) {
        d.species = ds.dsp;
        d.sub = '';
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
      if (v < 8 || v > 15) return;
      const t = { ...d.base, [a]: v };
      if (AB.reduce((s, x) => s + PB_COST[t[x]], 0) > 27) return toast('Очки покупки кончились', 'bad');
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
  };
  root.onchange = e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.wcat) {
      wst.cat = t.value;
      return rerender();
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
      d.base[ds.dbase] = Math.max(3, Math.min(20, Number(t.value) || 8));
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
      d.expertise = t.checked ? [...new Set([...(d.expertise || []), ds.dex])] : d.expertise.filter(x => x !== ds.dex);
      return save(true);
    }
    if (ds.deon !== undefined) {
      d.equip[ds.deon].equipped = t.checked;
      return save(true);
    }
  };
}
DND.wizard = wizard;
