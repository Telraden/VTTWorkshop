import { HTM, askForm, esc, icoTag, icon, sign, toast } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { failText, stepCls, seen, sumList } from './wizard-common.js';
import { G$ } from './reg.js';
import { SysUi } from './sys-ui.js';
// Мастер создания персонажа FoM2: шаги, выбор народа, навыков, знака
// Вынесено из engine-fom2.js: правила и расчеты остаются в движке, здесь только экран создания.
const { RACE_IC, STEPS, allStunts, cap, race, refresh, resources, skills, validate, wealth } = FOM2;
function wizard(root, sys, c, save, rerender) {
  const d = c.data;
  let step = root.dataset.step || 'name';
  seen(c, step);
  const checks = validate(sys, d, c);
  const stepOk = id => checks.filter(x => x.step === id).every(x => x.ok);
  const v = skills(sys, d),
    r = race(sys, d);
  const nav = HTM`<ol class="wz-steps">${STEPS.map(
    (s, i) =>
      HTM`<li><button type="button" class="wz-s${s.id === step ? ' on' : ''}${stepCls(c, s.id, stepOk(s.id))}" data-step="${s.id}">\
        <span>${i + 1}</span>${s.t}</button></li>`
  ).join('')}\
    </ol>`;
  let body = '';
  const hint = id => {
    const bad = checks.filter(x => x.step === id && !x.ok);
    return bad.length
      ? `<ul class="wz-bad">${bad.map(x => `<li>${esc(failText(x))}</li>`).join('')}</ul>`
      : `<p class="wz-good">Шаг заполнен по правилам.</p>`;
  };
  if (step === 'name')
    body = HTM`<h2>Имя и концепция</h2><label class="f">Имя персонажа<input data-c="name" value="${esc(c.name)}"></label>
    <div class="grid2">${(c.facts || [])
      .map((f, i) => `<label class="f">${esc(f.k)}<input data-fact="${i}" value="${esc(f.v)}"></label>`)
      .join('')}</div>
    \
      <p class="muted">Поля шапки листа (возраст, рост, родина и т. п.) можно поменять во вкладке «Макет».</p>${hint('name')}`;
  if (step === 'aspects')
    body = HTM`<h2>Аспекты</h2><p class="muted">Сначала «Мое занятие» — концепция героя, затем «Маленький секрет» — то, что ему мешает. Народ указывается в одном из аспектов.</p>
    \
      ${d.aspects
        .map(
          (a, i) =>
            HTM`<div class="asp-ed"><b>${esc(a.slot)}</b><input data-asp="${i}" data-k="name" placeholder="Аспект" value="${esc(a.name)}">\
              <textarea data-asp="${i}" data-k="note" rows="2" placeholder="Пояснение от первого лица">${esc(a.note)}</textarea>\
              </div>`
        )
        .join('')}\
      ${hint('aspects')}`;
  if (step === 'sign') {
    // Астрологический знак (книга правил FoM2, с. 37–39): по желанию; знак можно вписать отдельным аспектом
    const G = sys.signs || [],
      cur = G.find(x => x.id === d.sign),
      cal = sys.calendar || { months: [] },
      bm = d.birth && d.birth.m !== '' && d.birth.m != null ? Number(d.birth.m) : null,
      inSeason = G.filter(x => bm != null && (x.months || []).includes(bm));
    body = HTM`<h2>Знак</h2><p class="muted">Созвездие, под которым родился герой. Шаг необязательный (с. 37–39).</p>\
      <div class="row gap sign-date"><label class="f">День рождения<input type="number" min="1" max="${bm != null ? cal.months[bm][1] : 31}" data-bd="d" value="${esc((d.birth || {}).d ?? '')}" style="width:5rem"></label>\
      <label class="f">Месяц<select data-bd="m"><option value="">—</option>${cal.months
        .map((m, i) => `<option value="${i}"${bm === i ? ' selected' : ''}>${esc(m[0])}</option>`)
        .join('')}</select></label>${
        bm != null
          ? `<span class="muted">${
              inSeason.length
                ? 'В этом месяце сезон знака: ' + inSeason.map(x => `<b>${esc(x.name)}</b>`).join(', ')
                : 'У этого месяца в книге нет знака-подданного: подойдет созвездие-хранитель или Змей'
            }</span>`
          : ''
      }</div>\
      <div class="sign-grid">${G.map(
        x =>
          HTM`<button type="button" class="sign${x.id === d.sign ? ' on' : ''}${inSeason.includes(x) ? ' season' : ''}" data-sign="${x.id}">\
            ${icoTag(`systems/fom2/signs/${x.id}.webp`, 'sign-ic')}<b>${esc(x.name)}</b><small>${esc(x.kind)}</small><small>Сезон: ${esc(x.season)}</small></button>`
      ).join('')}</div>${
        cur
          ? HTM`<div class="sign-card">${icoTag(`systems/fom2/signs/${cur.id}.webp`, 'sign-ic big')}<div><h3>${esc(cur.name)}</h3>\
            <p class="muted">${esc(cur.kind)} · сезон: ${esc(cur.season)}${cur.charges ? ' · подданные: ' + esc(cur.charges) : ''}</p><p>${esc(cur.text)}</p>\
            <p><b>Призыв.</b> ${esc(cur.invoke)}</p><p><b>Навязывание.</b> ${esc(cur.compel)}</p>\
            <p class="row gap"><button type="button" class="btn sm" data-signasp="1">Вписать знак аспектом</button>\
            <button type="button" class="btn ghost sm" data-sign="">Убрать знак</button></p></div></div>`
          : '<p class="muted">Знак не выбран.</p>'
      }`;
  }
  if (step === 'race') {
    body = HTM`<h2>Народ</h2><div class="race-grid">${sys.races
      .map(
        x =>
          HTM`<button type="button" class="race${x.id === d.race ? ' on' : ''}" data-race="${x.id}">${RACE_IC.includes(x.id) ? icoTag(`systems/fom2/races/${x.id}.webp`, 'race-ic') : ''}<b>${esc(x.name)}</b><small>${x.skills.join(', ')}</small>\
            </button>`
      )
      .join('')}\
      </div>`;
    if (r) {
      const sum = Object.values(d.racePts || {}).reduce((a, n) => a + Number(n || 0), 0);
      body += HTM`<h3>Трюки народа</h3>${
        r.mandatoryOne
          ? `<p class="muted">Обязательно одно из: ${r.mandatoryOne.join(', ')}.</p>`
          : '<p class="muted">Минимум один. Каждый трюк сверх трех бесплатных стоит 1 обновления.</p>'
      }
      \
        <div class="pick">${r.stunts
          .map(
            s =>
              HTM`<label class="chk"><input type="checkbox" data-rstunt="${esc(s.name)}"${(d.raceStunts || []).includes(s.name) ? ' checked' : ''}>\
                <span><b>${esc(s.name)}.</b> ${esc(s.text)}</span></label>`
          )
          .join('')}\
        </div>
      \
        ${r.cost ? `<p class="warn">Цена народа: ${esc(r.cost)}</p>` : ''}
      <h3>Очки народа: ${sum} из ${sys.budget.racePoints}</h3>\
        <div class="pts">${((d.options || {}).freeRace ? sys.skills.map(x => x.name) : r.skills)
          .map(
            k =>
              HTM`<label class="pt">${esc(k)}<span class="stepper"><button type="button" data-rp="${esc(k)}" data-d="-1">−</button>\
                <output>${d.racePts[k] || 0}</output><button type="button" data-rp="${esc(k)}" data-d="1">+</button></span></label>`
          )
          .join('')}\
        </div>`;
    }
    body += hint('race');
  }
  if (step === 'skills') {
    const role = k => (d.main.includes(k) ? 'main' : d.important.includes(k) ? 'imp' : '');
    body = HTM`<h2>Навыки</h2><p class="left">Осталось: главных <b>${sys.budget.main.count - d.main.length}</b>, важных <b>${sys.budget.important.count - d.important.length}\
      </b>.</p>\
      <p class="muted">Главные: ${sys.budget.main.count} по +${sys.budget.main.value}. Важные: ${sys.budget.important.count} по +${sys.budget.important.value}\
      . \
      Очки народа уже учтены. Потолок +${cap(sys, d)}.</p>
    <table class="sk-t">\
      <thead><tr><th>Навык</th><th>Народ</th><th>Роль: главный +${sys.budget.main.value}, важный +${sys.budget.important.value}</th>\
      <th>Итог</th></tr></thead><tbody>${sys.skills
        .map(
          s =>
            HTM`<tr class="${v[s.name] > cap(sys, d) ? 'bad' : ''}"><td>${s.icon ? icoTag(s.icon) : ''}${esc(s.name)}</td>\
              <td>${d.racePts[s.name] ? '+' + d.racePts[s.name] : ''}</td>
      <td><span class="seg"><button type="button" data-tip="Главный навык" data-role="main" \
              data-sk="${esc(s.name)}" class="${role(s.name) === 'main' ? 'on' : ''}">+${sys.budget.main.value}</button>\
              <button type="button" data-tip="Важный навык" data-role="imp" data-sk="${esc(s.name)}" class="${role(s.name) === 'imp' ? 'on' : ''}">+${sys.budget.important.value}\
              </button>\
              </span></td><td><b>${sign(v[s.name])}</b></td></tr>`
        )
        .join('')}\
      </tbody>\
      </table>${hint('skills')}`;
  }
  if (step === 'stunts') {
    const mine = d.stunts || [];
    const ex = Object.entries(sys.stunts.examples)
      .filter(([k]) => (v[k] || 0) > 0)
      .concat(Object.entries(sys.stunts.examples).filter(([k]) => !(v[k] || 0)));
    body = HTM`<h2>Трюки</h2><p class="muted">Бесплатно ${sys.stunts.free}. Сейчас трюков: ${allStunts(sys, d).length}, обновление: ${refresh(sys, d)}.</p>
    <h3>Взяты</h3>${
      allStunts(sys, d)
        .map(
          s =>
            HTM`<div class="stunt-row"><b>${esc(s.name)}</b>${
              s.source === 'race'
                ? ' <span class="badge">народ</span>'
                : ` <button type="button" class="x" data-delstunt="${esc(s.name)}" data-tip="Убрать" aria-label="Убрать">×</button>`
            }\
              <div>${esc(s.text)}</div>\
              </div>`
        )
        .join('') || '<p class="muted">Трюков пока нет. Отметь примеры из книги ниже или придумай свой.</p>'
    }\
      
    \
      <details class="pickbox">\
      <summary>Примеры трюков из книги</summary>${ex
        .map(
          ([k, l]) =>
            HTM`<h4>${esc(k)} ${sign(v[k] || 0)}</h4>${l
              .map(
                s =>
                  HTM`<label class="chk"><input type="checkbox" data-addstunt="${esc(k)}|${esc(s.name)}"${mine.some(m => m.name === s.name) ? ' checked' : ''}>\
                    <span><b>${esc(s.name)}.</b> ${esc(s.text)}</span></label>`
              )
              .join('')}`
        )
        .join('')}\
      
      \
      <h4>Еще</h4>${(sys.extraStunts || [])
        .map(
          s =>
            HTM`<label class="chk"><input type="checkbox" data-addstunt="|${esc(s.name)}"${mine.some(m => m.name === s.name) ? ' checked' : ''}>\
              <span><b>${esc(s.name)}.</b> ${esc(s.text)}</span></label>`
        )
        .join('')}\
      </details>
    \
      <div class="row gap"><button class="btn ghost sm" type="button" id="nsAdd">${icon('plus')}Добавить свой трюк</button></div>${hint('stunts')}`;
  }
  if (step === 'gear') {
    const w = wealth(sys, d);
    body = HTM`<h2>Снаряжение</h2><p>Богатство по навыку <b>${w.skill} ${sign(w.val)}</b>: оружие до рейтинга <b>${w.weapon}</b>, доспехи до <b>${w.armor}</b>, инструменты: \
      ${esc(w.tools)}. Материалы: ${esc(w.materials)}.</p>
    <table class="sk-t">\
      <thead><tr><th>Навык</th><th>Оружие</th><th>Доспехи</th><th>Инструменты</th><th>Материалы</th></tr></thead><tbody>${sys.wealth.tiers
        .map(
          t =>
            HTM`<tr class="${
              t === sys.wealth.tiers.find(x => x.from === w.from) ? 'on' : ''
            }"><td>+${t.from}${t.to !== t.from ? '…' + (t.to > 9 ? '' : '+' + t.to) : ''}</td>\
              <td>${t.weapon}</td><td>${t.armor}</td><td>${esc(t.tools)}</td><td>${esc(t.materials)}</td></tr>`
        )
        .join('')}\
      </tbody>\
      </table>
    <p class="muted">Предметы добавляются во вкладке «Инвентарь». Каждая вещь опирается на аспект, трюк или навык не ниже +1.</p>${hint('gear')}`;
  }
  if (step === 'done') {
    const res = resources(sys, d);
    const sg = (sys.signs || []).find(x => x.id === d.sign),
      bd = d.birth && d.birth.m !== '' && d.birth.m != null ? `${d.birth.d || '?'} ${sys.calendar.months[d.birth.m][0]}` : '';
    body = HTM`<h2>Итог</h2>${sumList(checks, s => (STEPS.some(x => x.id === s) && s !== 'done' ? s : 'name'), 'sumlist')}
    \
      <p>Физический стресс ${res.phys.max}, ментальный ${res.ment.max}, мана ${res.mana.max} (от навыка ${res.mana.skill}). Обновление ${refresh(sys, d)}. \
      Последствия \
      2/4/6.</p>${sg || bd ? `<p>${sg ? 'Знак: <b>' + esc(sg.name) + '</b>' : ''}${sg && bd ? ' · ' : ''}${bd ? 'родился ' + esc(bd) : ''}</p>` : ''}`;
  }
  const si = STEPS.findIndex(x => x.id === step),
    prev = STEPS[si - 1],
    next = STEPS[si + 1];
  const foot = HTM`<div class="wz-foot">${
    prev ? `<button type="button" class="btn ghost" data-step="${prev.id}">← ${prev.t}</button>` : '<span></span>'
  }\
    ${
      next
        ? `<button type="button" class="btn" data-step="${next.id}">${next.t} →</button>`
        : '<button type="button" class="btn" data-step="open-sheet">Открыть лист</button>'
    }\
    </div>`;
  root.innerHTML = `<div class="wz">${nav}<section class="wz-body">${body}${foot}</section></div>`;

  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.step === 'open-sheet') {
      const t = document.querySelector('#topAct [data-tab="sheet"]');
      if (t) t.click();
      return;
    }
    if (b.dataset.step) {
      root.dataset.step = b.dataset.step;
      window.scrollTo(0, 0);
      return rerender();
    }
    if (b.dataset.sign !== undefined) {
      d.sign = b.dataset.sign === d.sign ? '' : b.dataset.sign;
      return save(true);
    }
    if (b.dataset.signasp) {
      const g = (sys.signs || []).find(x => x.id === d.sign),
        name = 'Рожден под знаком: ' + g.name;
      if (d.aspects.some(x => x.name === name)) return toast('Знак уже вписан аспектом');
      const slot = d.aspects.find(x => !x.name.trim() && /Прочее/.test(x.slot)) || d.aspects.find(x => !x.name.trim());
      if (!slot) return toast('Свободных строк аспектов нет: впиши знак в любую строку на шаге «Аспекты» вручную');
      slot.name = name;
      slot.note = `Призыв: ${g.invoke} Навязывание: ${g.compel}`;
      toast(`Вписано в строку «${slot.slot}»`);
      return save(true);
    }
    if (b.dataset.race) {
      if (d.race !== b.dataset.race) {
        d.race = b.dataset.race;
        d.raceStunts = [];
        d.racePts = {};
      }
      return save(true);
    }
    if (b.dataset.rp) {
      const k = b.dataset.rp,
        dd = Number(b.dataset.d),
        B = sys.budget;
      const sum = Object.values(d.racePts || {}).reduce((a, n) => a + Number(n || 0), 0);
      if (dd > 0 && sum >= B.racePoints) G$.Soft.note(c, `Все ${B.racePoints} очков народа уже распределены.`);
      else if (dd > 0 && !(d.options || {}).noCap && (skills(sys, d)[k] || 0) + 1 > cap(sys, d))
        G$.Soft.note(c, `${k} выше потолка +${cap(sys, d)}.`);
      d.racePts[k] = Math.max(0, (d.racePts[k] || 0) + dd);
      return save(true);
    }
    if (b.dataset.role) {
      const k = b.dataset.sk,
        R = b.dataset.role === 'main' ? 'main' : 'important',
        O = R === 'main' ? 'important' : 'main',
        B = sys.budget;
      if (d[R].includes(k)) d[R] = d[R].filter(x => x !== k);
      else {
        const lim = R === 'main' ? B.main : B.important;
        if (d[R].length >= lim.count) G$.Soft.note(c, `${R === 'main' ? 'Главных' : 'Важных'} навыков больше ${lim.count}.`);
        const t = { ...d, main: d.main.filter(x => x !== k), important: d.important.filter(x => x !== k) };
        t[R] = [...t[R], k];
        if (!(d.options || {}).noCap && (skills(sys, t)[k] || 0) > cap(sys, d)) G$.Soft.note(c, `${k} выше потолка +${cap(sys, d)}.`);
        d[O] = d[O].filter(x => x !== k);
        d[R].push(k);
      }
      return save(true);
    }
    if (b.dataset.delstunt) {
      d.stunts = d.stunts.filter(s => s.name !== b.dataset.delstunt);
      return save(true);
    }
    if (b.id === 'nsAdd') {
      // поля — в окне, на странице только кнопка (решение автора 14.12.2026)
      askForm(
        'Свой трюк',
        [
          { k: 'name', label: 'Название', req: true, maxlength: 80, reqMsg: 'Впиши название трюка.' },
          { k: 'text', label: 'Текст', type: 'textarea', rows: 3, hint: 'Что трюк дает. Ctrl+Enter — добавить.' },
        ],
        {
          check: v =>
            d.stunts.some(x => x.name.toLowerCase() === v.name.toLowerCase()) ? { name: 'Трюк с таким названием уже есть.' } : {},
        }
      ).then(v => {
        if (!v) return;
        d.stunts.push({ name: v.name, text: v.text, source: 'custom' });
        save(true);
      });
      return;
    }
  };
  root.onchange = e => {
    const t = e.target;
    if (t.dataset.bd) {
      d.birth = d.birth || { d: '', m: '' };
      d.birth[t.dataset.bd] = t.value === '' ? '' : Number(t.value);
      const mm = d.birth.m !== '' ? (sys.calendar || { months: [] }).months[d.birth.m] : null;
      if (mm && d.birth.d !== '') d.birth.d = Math.max(1, Math.min(mm[1], d.birth.d));
      return save(true);
    }
    if (t.dataset.rstunt) {
      const n = t.dataset.rstunt;
      d.raceStunts = t.checked ? [...new Set([...(d.raceStunts || []), n])] : d.raceStunts.filter(x => x !== n);
      return save(true);
    }
    if (t.dataset.addstunt) {
      const [k, n] = t.dataset.addstunt.split('|');
      const src = k ? sys.stunts.examples[k].find(s => s.name === n) : sys.extraStunts.find(s => s.name === n);
      if (t.checked) d.stunts.push({ name: src.name, text: src.text, source: 'book', skill: k });
      else d.stunts = d.stunts.filter(s => s.name !== n);
      return save(true);
    }
  };
  root.oninput = e => {
    const t = e.target;
    if (t.dataset.c) {
      c[t.dataset.c] = t.value;
      save(false);
    }
    if (t.dataset.fact) {
      c.facts[t.dataset.fact].v = t.value;
      save(false);
    }
    if (t.dataset.asp) {
      d.aspects[t.dataset.asp][t.dataset.k] = t.value;
      save(false);
    }
  };
}
SysUi.register('fate-fom2', { wizard });
