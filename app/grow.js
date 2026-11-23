import { reg } from './reg.js';
import { HTM, $, esc, icon, toast, uid } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { Campaign } from './campaign.js';
import { Rules } from './rules.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Grow: () => Grow });
// Развитие героя FoM2: вехи и прорывы (книга правил, глава «Развитие героев»)
// VTT Workshop © Sardor Isakhodjaev
const Grow = (() => {
  const MILE = [
    ['swap', 'Поменять величины двух навыков местами'],
    ['newimp', 'Выучить новый важный навык (+1) вместо одного старого'],
    ['aspect', 'Переписать один аспект (кроме «Моего занятия»)'],
    ['stunt', 'Переформулировать один трюк'],
    ['finish', 'Дописать то, что не доделали при создании'],
    ['buy', 'Купить новый трюк за единицу обновления'],
    ['armor', 'Восстановить потраченные пункты брони'],
    ['skip', 'Пропустить веху'],
  ];
  const BREAK = [
    ['job', 'Переписать «Мое занятие»'],
    ['main', '+1 к одному из главных навыков'],
    ['learn', 'Разучить новый важный навык из навыков +0'],
  ];
  function campDate(c, S) {
    try {
      if (c.calendar && typeof Campaign !== 'undefined') {
        Campaign.bind(S, c);
        return Campaign.fmt(c.calendar, false);
      }
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
    return new Date().toLocaleDateString('ru-RU');
  }
  function open(c, S, save) {
    const D = c.data;
    D.advance = D.advance || [];
    const st = { kind: null, pick: 'swap', brk: 'main', key: false, restore: true, heal: true };
    const box = Rules.modal('<h2>Развитие персонажа</h2><div class="grw"></div>', 'wide');
    const v = () => FOM2.skills(S, D);
    const skSel = (id, list, sel) =>
      `<select data-g="${id}">${list.map(n => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    const names = () => S.skills.map(s => s.name);
    const draw = () => {
      const V = v(),
        cap = FOM2.cap(S, D);
      let form = '';
      if (st.kind) {
        form = HTM`<div class="card pad grw-f"><h3>${st.kind === 'break' ? 'Прорыв' : 'Веха'}</h3>
          ${
            st.kind === 'break'
              ? HTM`<p class="muted">Прорыв — завершен крупный этап истории. Изменение как на вехе, плюс одно из трех.</p>${BREAK.map(
                  ([k, n]) =>
                    HTM`<label class="chk"><input type="radio" name="gb" data-gb="${k}"${st.brk === k ? ' checked' : ''}><span>${n}</span>\
                      </label>`
                ).join('')}\
                
            \
                ${st.brk === 'main' ? `<p>${skSel('bmain', D.main || [], st.bmain)} <span class="muted">потолок +${cap}</span></p>` : ''}
            ${
              st.brk === 'learn'
                ? `<p>${skSel(
                    'blearn',
                    names().filter(n => (V[n] || 0) === 0),
                    st.blearn
                  )}</p>`
                : ''
            }\
                
            \
                ${
                  st.brk === 'job'
                    ? HTM`<p><input data-g="bjob" placeholder="Новое «Мое занятие»" value="${esc(st.bjob || (D.aspects[0] || {}).name || '')}" style="width:100%">\
                      </p>`
                    : ''
                }\
                
            \
                <label class="chk">\
                <input type="checkbox" data-g="key"${st.key ? ' checked' : ''}><span>Ключевое событие для провинции: обновление +1 и потолок навыков +1</span>\
                </label><h4>Изменение как на вехе</h4>`
              : '<p class="muted">Веха — конец игровой сессии. Выберите одно.</p>'
          }\
          
          \
          ${MILE.map(
            ([k, n]) =>
              HTM`<label class="chk"><input type="radio" name="gm" data-gm="${k}"${st.pick === k ? ' checked' : ''}><span>${n}</span>\
                </label>`
          ).join('')}\
          
          \
          ${st.pick === 'swap' ? `<p>${skSel('a', names(), st.a)} ⇄ ${skSel('b', names(), st.b || names()[1])}</p>` : ''}
          ${
            st.pick === 'newimp'
              ? `<p>Старый ${skSel(
                  'old',
                  names().filter(n => (V[n] || 0) > 0),
                  st.old
                )} → новый ${skSel(
                  'nw',
                  names().filter(n => (V[n] || 0) === 0),
                  st.nw
                )}</p>`
              : ''
          }\
          
          \
          ${
            st.pick === 'aspect'
              ? HTM`<p><select data-g="asp">${D.aspects
                  .map((a, i) =>
                    i ? `<option value="${i}"${Number(st.asp) === i ? ' selected' : ''}>${esc(a.slot)}: ${esc(a.name || '—')}</option>` : ''
                  )
                  .join('')}\
                </select> \
                <input data-g="aspt" placeholder="Новый текст аспекта" value="${esc(st.aspt || '')}" style="width:100%;margin-top:.4rem">\
                </p>`
              : ''
          }\
          
          \
          ${
            ['stunt', 'finish', 'buy'].includes(st.pick)
              ? HTM`<p class="muted">Отметится в истории. Сам трюк или недоделанное меняется во вкладке «Создание» или через «Выборы». Купленный трюк уменьшит обновление \
                сам (минимум 1).</p>`
              : ''
          }\
          
          \
          <h4>На вехе также</h4>\
          <label class="chk"><input type="checkbox" data-g="restore"${st.restore ? ' checked' : ''}><span>Восстановить все счетчики: ману, физический и ментальный \
          стресс</span>\
          </label>
          <label class="chk"><input type="checkbox" data-g="heal"${st.heal ? ' checked' : ''}><span>Лечение: снять легкое последствие и среднее, \
          отмеченное «лечится» (если прошла полная сессия)</span>\
          </label>
          <label class="f">Заметка<input data-g="note" value="${esc(st.note || '')}" placeholder="Что случилось в истории">\
          </label>
          <div class="row gap"><button type="button" class="btn" data-gok="1">Записать</button><button type="button" class="btn ghost" data-gcancel="1">Отмена</button>\
          </div></div>`;
      }
      $('.grw', box).innerHTML =
        HTM`<p>Потолок навыков сейчас <b>+${cap}</b>, обновление <b>${FOM2.refresh(S, D)}</b>. Вех: ${D.advance.filter(a => a.kind === 'mile').length}, прорывов: \
          ${D.advance.filter(a => a.kind === 'break').length}.</p>
        ${
          st.kind
            ? form
            : HTM`<div class="row gap"><button type="button" class="btn" data-gk="mile">${icon('plus')}Веха</button><button type="button" class="btn ghost" data-gk="break">${icon('plus')}\
              Прорыв</button>\
              </div>`
        }\
          
        \
          <h3>История</h3>${
            D.advance.length
              ? HTM`<ol class="grw-l" reversed>${[...D.advance]
                  .reverse()
                  .map(
                    (a, i) =>
                      HTM`<li><b>${a.kind === 'break' ? 'Прорыв' : 'Веха'}</b> <small class="muted">${esc(a.at || '')}</small><br>${esc(a.text)}${
                        a.note ? `<br><small class="muted">${esc(a.note)}</small>` : ''
                      }\
                        ${i === 0 ? ` <button type="button" class="btn ghost sm" data-gundo="1">Отменить последнее</button>` : ''}</li>`
                  )
                  .join('')}\
                </ol>`
              : '<p class="muted">Пока пусто.</p>'
          }`;
    };
    function commit() {
      const V = v(),
        e = { id: uid(), kind: st.kind, at: campDate(c, S), skills: {}, refresh: 0, capUp: 0, note: st.note || '', parts: [] };
      const addSk = (k, n) => {
        e.skills[k] = (e.skills[k] || 0) + n;
      };
      if (st.kind === 'break') {
        if (st.key) {
          e.refresh = 1;
          e.capUp = 1;
          e.parts.push('ключевое событие: обновление +1, потолок +1');
        }
        if (st.brk === 'main') {
          const k = st.bmain || (D.main || [])[0];
          if (!k) return toast('Нет главных навыков', 'bad');
          if ((V[k] || 0) + 1 > FOM2.cap(S, D) + e.capUp && !(D.options || {}).noCap) return toast(`${k} упрется в потолок`, 'bad');
          addSk(k, 1);
          e.parts.push(`${k} +1`);
        }
        if (st.brk === 'learn') {
          const k = st.blearn || names().find(n => (V[n] || 0) === 0);
          addSk(k, 1);
          e.parts.push(`новый важный навык: ${k} +1`);
        }
        if (st.brk === 'job') {
          e.aspect = { i: 0, prev: D.aspects[0].name };
          D.aspects[0].name = st.bjob || D.aspects[0].name;
          e.parts.push(`«Мое занятие»: ${D.aspects[0].name}`);
        }
      }
      const cur = k => (V[k] || 0) + (e.skills[k] || 0);
      const p = st.pick;
      if (p === 'swap') {
        const a = st.a || names()[0],
          b = st.b || names()[1];
        if (a === b) return toast('Выбери два разных навыка', 'bad');
        const d = cur(b) - cur(a);
        addSk(a, d);
        addSk(b, -d);
        e.parts.push(`${a} ⇄ ${b}`);
      }
      if (p === 'newimp') {
        const o = st.old || names().find(n => cur(n) > 0),
          n = st.nw || names().find(x => cur(x) === 0);
        addSk(o, -1);
        addSk(n, 1);
        e.parts.push(`${o} −1, ${n} +1`);
      }
      if (p === 'aspect') {
        const i = Number(st.asp || 1);
        if (!st.aspt) return toast('Напиши новый аспект', 'bad');
        e.aspect = { i, prev: D.aspects[i].name };
        D.aspects[i].name = st.aspt;
        e.parts.push(`аспект «${D.aspects[i].slot}»: ${st.aspt}`);
      }
      if (['stunt', 'finish', 'buy', 'skip'].includes(p)) e.parts.push((MILE.find(x => x[0] === p) || ['', ''])[1].toLowerCase());
      if (p === 'armor') {
        Object.keys(D.tracks)
          .filter(k => k.startsWith('armor') || k.startsWith('ar_'))
          .forEach(k => (D.tracks[k] = []));
        e.parts.push('броня восстановлена');
      }
      if (st.restore) {
        ['phys', 'ment', 'mana'].forEach(k => (D.tracks[k] = []));
        e.parts.push('счетчики восстановлены');
      }
      if (st.heal) {
        const H = D.consHeal || {};
        S.consequences.forEach(q => {
          if (D.cons && D.cons[q.id] && (q.value <= 2 || (q.value <= 4 && H[q.id]))) {
            e.parts.push(`снято: ${D.cons[q.id]}`);
            D.cons[q.id] = '';
            H[q.id] = false;
          }
        });
      }
      e.text = e.parts.join('; ');
      D.advance.push(e);
      st.kind = null;
      save();
      toast(e.kind === 'break' ? 'Прорыв записан' : 'Веха записана');
      draw();
    }
    box.onchange = box.oninput = ev => {
      const t = ev.target;
      if (t.dataset.gm) {
        st.pick = t.dataset.gm;
        return draw();
      }
      if (t.dataset.gb) {
        st.brk = t.dataset.gb;
        return draw();
      }
      if (t.dataset.g) {
        const k = t.dataset.g;
        st[k] = t.type === 'checkbox' ? t.checked : t.value;
      }
    };
    box.onclick = ev => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.gk) {
        st.kind = b.dataset.gk;
        return draw();
      }
      if (b.dataset.gcancel) {
        st.kind = null;
        return draw();
      }
      if (b.dataset.gok) return commit();
      if (b.dataset.gundo) {
        const e = D.advance.pop();
        if (e && e.aspect) D.aspects[e.aspect.i].name = e.aspect.prev;
        save();
        toast('Отменено. Счетчики и последствия не возвращаются.');
        draw();
      }
    };
    draw();
  }
  return { open };
})();

export { Grow };
