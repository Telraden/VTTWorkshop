import { G$, reg } from './reg.js';
import { HTM, $, $$, esc, toast, uid, askOk } from './util.js';
import { Checks } from './checks.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Texts: () => Texts });
// Редактор текстов: разделы, библиотека фрагментов, проверки по правилам скилла.
// Сверху — «Личные данные» персонажа любой системы: поля шапки (c.facts). Заполненные видны в шапке листа;
// пол, волосы, глаза, кожа, ведущая рука, день рождения, религия, титул и игрок уходят в профиль GCS.
const PERSONA = [
  ['Пол', 'sex'],
  ['Возраст', ''],
  ['Рост', ''],
  ['Вес', ''],
  ['Национальность', 'народ, подданство'],
  ['Родина', ''],
  ['Живет', 'где живет сейчас'],
  ['Религия', 'вера, покровитель'],
  ['Род занятий', ''],
  ['Языки', ''],
  ['Волосы', ''],
  ['Глаза', ''],
  ['Кожа', ''],
  ['Ведущая рука', ''],
  ['День рождения', ''],
  ['Титул', ''],
  ['Игрок', 'кто играет'],
];
const factOf = (c, k) =>
  (c.facts || []).find(
    f =>
      String(f.k || '')
        .trim()
        .toLowerCase() === k.toLowerCase()
  );
let personaOpen = true;
const personaHTML = c => {
  const own = (c.facts || [])
    .map((f, i) => [f, i])
    .filter(
      ([f]) =>
        !PERSONA.some(
          ([k]) =>
            k.toLowerCase() ===
            String(f.k || '')
              .trim()
              .toLowerCase()
        )
    );
  return HTM`<details class="tx-persona"${personaOpen ? ' open' : ''}><summary>Личные данные <small class="muted">заполненные видны в шапке листа</small></summary><div class="tx-pf">${PERSONA.map(
    ([k, ph]) => {
      const v = (factOf(c, k) || {}).v || '';
      if (ph === 'sex') {
        // разные написания пола («ж», «жен», «female», «М»…) — как у куклы брони (GURPS4.sexIn)
        const g = G$.GURPS4 && G$.GURPS4.sexIn ? G$.GURPS4.sexIn(c) : c.gender || (/^(ж|f)/i.test(v) ? 'f' : /^(м|m)/i.test(v) ? 'm' : '');
        return `<label class="f">Пол<select data-pf="Пол"><option value="">не указан</option><option value="мужской"${g === 'm' ? ' selected' : ''}>Мужчина</option><option value="женский"${g === 'f' ? ' selected' : ''}>Женщина</option></select></label>`;
      }
      return `<label class="f">${k}<input data-pf="${esc(k)}" value="${esc(v)}"${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`;
    }
  ).join('')}${own
    .map(
      ([f, i]) =>
        `<label class="f tx-own"><input data-pfk="${i}" value="${esc(f.k)}" placeholder="Поле" aria-label="Название поля"><input data-pfv="${i}" value="${esc(f.v)}" placeholder="Значение"></label>`
    )
    .join('')}</div><button type="button" class="btn ghost sm" data-pfadd="1">+ свое поле</button></details>`;
};
const Texts = (() => {
  let C,
    save,
    frags = [],
    cur,
    ordUndo = [], // прошлые порядки разделов (id) для Ctrl+Z
    ordFor = null;
  async function render(root, c, saveFn) {
    if (ordFor !== c.id) {
      ordUndo = [];
      ordFor = c.id;
    }
    C = c;
    save = saveFn;
    frags = await api.fragLoad();
    C.texts =
      C.texts && C.texts.length
        ? C.texts
        : [
            { id: uid(), title: 'Биография', html: '' },
            { id: uid(), title: 'История', html: '' },
            { id: uid(), title: 'Близкие', html: '' },
          ];
    if (!cur || !C.texts.some(t => t.id === cur)) cur = C.texts[0].id;
    const t = C.texts.find(x => x.id === cur);
    root.innerHTML = HTM`<div class="tx">
      <aside class="tx-side"><h3>Разделы</h3><ul class="tx-list">${C.texts
        .map(
          (x, i) =>
            HTM`<li data-ti="${i}"><span class="tx-grip" data-grip="${i}" title="Перетащить раздел" aria-hidden="true">⠿</span><button type="button" class="tx-sec${x.id === cur ? ' on' : ''}" data-sec="${x.id}" title="Alt+↑ / Alt+↓ — переставить, Ctrl+Z — отменить перестановку" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown">${esc(x.title)}</button>\
              <span class="tx-ord"><button type="button" data-up="${i}" title="Выше">↑</button><button type="button" data-down="${i}" title="Ниже">↓</button>\
              </span></li>`
        )
        .join('')}\
      </ul>
        \
      <button type="button" class="btn ghost" data-act="addsec">Новый раздел</button>
        <h3>Фрагменты</h3>\
      <input class="tx-q" id="fq" placeholder="Поиск">
        <ul class="frag-list">${
          frags
            .map(
              f =>
                HTM`<li data-fid="${f.id}"><b>${esc(f.title)}</b><small>${esc(Checks.plain(f.html).slice(0, 90))}</small><span class="row">\
                  <button type="button" data-fins="${f.id}">Вставить</button><button type="button" data-fdel="${f.id}" title="Удалить">×</button>\
                  </span></li>`
            )
            .join('') || '<li class="muted">Выдели текст и нажми «Сохранить фрагмент» — его можно будет вставлять в другие тексты.</li>'
        }\
      </ul>\
      </aside>
      <section class="tx-main">${personaHTML(C)}
        <div class="tx-head"><input class="tx-title" data-title value="${esc(t.title)}">\
      <button type="button" class="btn ghost" data-act="delsec">Удалить раздел</button></div>
        <div class="tx-tools">${[
          ['bold', 'Ж'],
          ['italic', 'К'],
          ['h3', 'Заголовок'],
          ['ul', 'Список'],
          ['quote', 'Цитата'],
          ['clear', 'Без формата'],
        ]
          .map(([k, l]) => `<button type="button" data-cmd="${k}">${l}</button>`)
          .join('')}<span class="sp">\
      </span><button type="button" data-act="hist" title="Прежние версии раздела: посмотреть и вернуть">Версии${(t.hist || []).length ? ` (${t.hist.length})` : ''}</button>\
      <button type="button" data-act="tofrag">Сохранить фрагмент</button><button type="button" class="btn" data-act="check" title="Проверить текст раздела: двойные пробелы, дефис вместо тире, латиница в русских словах, повторы слов и предложений, слова-паразиты, годы и возрасты">Проверить</button>\
      </div>
        <div class="tx-ed" contenteditable="true" spellcheck="true" lang="ru">${t.html || '<p></p>'}</div>
        <div class="tx-stat muted">\
      </div>
        <div class="tx-checks"></div>
      </section></div>`;
    const ed = $('.tx-ed', root);
    const stat = () => {
      const p = Checks.plain(ed.innerHTML);
      $('.tx-stat', root).textContent = `${p.trim() ? p.trim().split(/\s+/).length : 0} слов · ${p.length} знаков`;
    };
    stat();
    ed.oninput = () => {
      const prev = t.html || '';
      t.html = ed.innerHTML;
      stat();
      // история: снимок прошлой версии не чаще раза в 2 минуты, хранится 30 последних
      if (prev && Date.now() - (t.histAt || 0) > 120000) {
        t.hist = t.hist || [];
        t.hist.unshift({ at: new Date().toISOString(), html: prev });
        t.hist.length = Math.min(t.hist.length, 30);
        t.histAt = Date.now();
      }
      save(false);
    };
    $('#fq', root).oninput = e => {
      const q = e.target.value.toLowerCase();
      $$('.frag-list li[data-fid]', root).forEach(li => (li.hidden = !li.textContent.toLowerCase().includes(q)));
    };
    // правки личных данных: сразу в поля шапки, сохранение с задержкой (без перерисовки — курсор не теряется)
    if (!root._pf) {
      root._pf = true;
      root.addEventListener('input', e => {
        const t = e.target,
          ds = t.dataset || {};
        if (ds.pf === undefined && ds.pfk === undefined && ds.pfv === undefined) return;
        C.facts = C.facts || [];
        if (ds.pf !== undefined) {
          let f = factOf(C, ds.pf);
          if (!f) C.facts.push((f = { k: ds.pf, v: '' }));
          f.v = t.value;
          // смена пола здесь — единственный способ сменить и куклу брони (на кукле переключателя нет)
          if (ds.pf === 'Пол') C.gender = /^ж/i.test(t.value) ? 'f' : /^м/i.test(t.value) ? 'm' : undefined;
          if (!C.gender) delete C.gender;
        }
        if (ds.pfk !== undefined) C.facts[Number(ds.pfk)].k = t.value;
        if (ds.pfv !== undefined) C.facts[Number(ds.pfv)].v = t.value;
        save();
      });
      root.addEventListener(
        'toggle',
        e => {
          if (e.target.classList && e.target.classList.contains('tx-persona')) personaOpen = e.target.open;
        },
        true
      );
    }
    // перестановка разделов с клавиатуры: Alt+↑/↓ на выбранном разделе; Ctrl+Z вне текста — отмена перестановки
    root.onkeydown = e => {
      const sec = e.target.closest && e.target.closest('.tx-sec');
      if (sec && e.altKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        const i = C.texts.findIndex(x => x.id === sec.dataset.sec),
          j = e.key === 'ArrowUp' ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= C.texts.length) return;
        moveSec(root, i, j > i ? j + 1 : j);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ') {
        const a = e.target;
        if (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable) return;
        if (!ordUndo.length) return;
        e.preventDefault();
        const ids = ordUndo.pop(),
          byId = new Map(C.texts.map(x => [x.id, x]));
        C.texts = [...ids.map(id => byId.get(id)).filter(Boolean), ...C.texts.filter(x => !ids.includes(x.id))];
        save(false);
        toast('Перестановка отменена');
        render(root, C, save).then(() => focusSec(root, cur));
      }
    };
    root.onpointerdown = e => {
      const g = e.target.closest && e.target.closest('[data-grip]');
      if (!g || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      dragSec(root, g, e);
    };
    root.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.pfadd) {
        (C.facts = C.facts || []).push({ k: '', v: '' });
        save();
        return render(root, C, save);
      }
      if (b.dataset.sec) {
        cur = b.dataset.sec;
        return render(root, C, save);
      }
      if (b.dataset.up || b.dataset.down) {
        const i = Number(b.dataset.up ?? b.dataset.down),
          j = b.dataset.up ? i - 1 : i + 1;
        if (j < 0 || j >= C.texts.length) return;
        return moveSec(root, i, j > i ? j + 1 : j);
      }
      if (b.dataset.cmd) {
        ed.focus();
        const k = b.dataset.cmd;
        if (k === 'bold' || k === 'italic') document.execCommand(k);
        if (k === 'h3') document.execCommand('formatBlock', false, 'h3');
        if (k === 'quote') document.execCommand('formatBlock', false, 'blockquote');
        if (k === 'ul') document.execCommand('insertUnorderedList');
        if (k === 'clear') {
          document.execCommand('removeFormat');
          document.execCommand('formatBlock', false, 'p');
        }
        t.html = ed.innerHTML;
        return save(false);
      }
      if (b.dataset.act === 'addsec') {
        const n = { id: uid(), title: 'Новый раздел', html: '' };
        C.texts.push(n);
        cur = n.id;
        save(false);
        return render(root, C, save);
      }
      if (b.dataset.act === 'delsec') {
        if (C.texts.length < 2) return toast('Нужен хотя бы один раздел');
        if (!(await confirmDel(t.title))) return;
        C.texts = C.texts.filter(x => x.id !== t.id);
        cur = null;
        save(false);
        return render(root, C, save);
      }
      if (b.dataset.act === 'tofrag') {
        const s = window.getSelection();
        let html = '';
        if (s.rangeCount && ed.contains(s.anchorNode) && !s.isCollapsed) {
          const d = document.createElement('div');
          d.appendChild(s.getRangeAt(0).cloneContents());
          html = d.innerHTML;
        } else html = ed.innerHTML;
        const p = Checks.plain(html).trim();
        if (!p) return toast('Нечего сохранять');
        frags.unshift({ id: uid(), title: p.slice(0, 40) + (p.length > 40 ? '…' : ''), html });
        await api.fragSave(frags);
        toast('Фрагмент сохранен');
        return render(root, C, save);
      }
      if (b.dataset.fins) {
        const f = frags.find(x => x.id === b.dataset.fins);
        ed.focus();
        document.execCommand('insertHTML', false, f.html);
        t.html = ed.innerHTML;
        return save(false);
      }
      if (b.dataset.fdel) {
        frags = frags.filter(x => x.id !== b.dataset.fdel);
        await api.fragSave(frags);
        return render(root, C, save);
      }
      if (b.dataset.act === 'check') return showChecks(root, ed, t);
      if (b.dataset.act === 'hist') {
        const box = $('.tx-checks', root);
        const H = t.hist || [];
        box.innerHTML =
          `<h3>Версии раздела «${esc(t.title)}»</h3>` +
          (H.length
            ? HTM`<ul class="hist">${H.map(
                (x, i) =>
                  HTM`<li><span>${new Date(x.at).toLocaleString('ru-RU').slice(0, 17)}</span><span class="muted">${Checks.plain(x.html).trim().split(/\s+/).length} слов</span>\
                    <span class="hprev">${esc(Checks.plain(x.html).slice(0, 110))}…</span><button type="button" class="btn ghost sm" data-hrest="${i}">Вернуть</button>\
                    </li>`
              ).join('')}\
              </ul>`
            : '<p class="muted">Пока пусто. Когда ты правишь текст, прошлая версия сохраняется сюда — не чаще раза в 2 минуты.</p>');
        return;
      }
      if (b.dataset.hrest) {
        const H = t.hist,
          x = H[Number(b.dataset.hrest)];
        if (!(await askOk('Вернуть эту версию? Текущая уйдет в историю.'))) return;
        H.unshift({ at: new Date().toISOString(), html: t.html });
        t.html = x.html;
        t.histAt = Date.now();
        save(false);
        return render(root, C, save);
      }
      if (b.dataset.fix) {
        if (b.dataset.fix === 'all') ['yo', 'spaces', 'dash'].forEach(k => (ed.innerHTML = Checks.fix(ed.innerHTML, k)));
        else ed.innerHTML = Checks.fix(ed.innerHTML, b.dataset.fix);
        t.html = ed.innerHTML;
        save(false);
        return showChecks(root, ed, t);
      }
      if (b.dataset.act === 'checkall') return showChecks(root, ed, t, true);
    };
  }
  // перестановка раздела: from — откуда, ins — место вставки в старом порядке (0…длина); сохраняется как и стрелками
  function moveSec(root, from, ins) {
    if (ins === from || ins === from + 1) return;
    ordUndo.push(C.texts.map(x => x.id));
    if (ordUndo.length > 30) ordUndo.shift();
    const [x] = C.texts.splice(from, 1);
    C.texts.splice(ins > from ? ins - 1 : ins, 0, x);
    save(false);
    return render(root, C, save).then(() => focusSec(root, x.id));
  }
  function focusSec(root, id) {
    const b = $(`.tx-sec[data-sec="${id}"]`, root);
    if (b) b.focus();
  }
  // перетаскивание за ручку: указатель (мышь, перо, палец), черта места вставки, прокрутка у краев
  function dragSec(root, grip, e0) {
    const from = Number(grip.dataset.grip),
      list = $('.tx-list', root),
      side = $('.tx-side', root),
      items = $$('li[data-ti]', list),
      li = items[from];
    if (!li) return;
    let on = false,
      y = e0.clientY,
      ins = from,
      raf = 0;
    try {
      grip.setPointerCapture(e0.pointerId);
    } catch {
      /* указатель уже отпущен */
    }
    const mark = () => {
      items.forEach(x => x.classList.remove('drop-before', 'drop-after'));
      ins = items.length;
      for (let k = 0; k < items.length; k++) {
        const r = items[k].getBoundingClientRect();
        if (y < r.top + r.height / 2) {
          ins = k;
          break;
        }
      }
      if (ins === from || ins === from + 1) return;
      if (ins < items.length) items[ins].classList.add('drop-before');
      else items[items.length - 1].classList.add('drop-after');
    };
    const tick = () => {
      raf = 0;
      if (!on) return;
      const E = 36,
        sp = d => Math.ceil((E - d) / 3);
      let moved = false;
      if (side && side.scrollHeight > side.clientHeight) {
        const r = side.getBoundingClientRect();
        if (y < r.top + E && side.scrollTop > 0) {
          side.scrollTop -= sp(Math.max(0, y - r.top));
          moved = true;
        } else if (y > r.bottom - E && side.scrollTop + side.clientHeight < side.scrollHeight) {
          side.scrollTop += sp(Math.max(0, r.bottom - y));
          moved = true;
        }
      }
      if (!moved && y < E && window.scrollY > 0) {
        window.scrollBy(0, -sp(Math.max(0, y)));
        moved = true;
      } else if (!moved && y > innerHeight - E) {
        const before = window.scrollY;
        window.scrollBy(0, sp(Math.max(0, innerHeight - y)));
        moved = window.scrollY !== before;
      }
      if (moved) {
        mark();
        raf = requestAnimationFrame(tick);
      }
    };
    const move = e => {
      y = e.clientY;
      if (!on && Math.abs(y - e0.clientY) < 4) return;
      if (!on) {
        on = true;
        li.classList.add('tx-dragging');
        list.classList.add('tx-dnd');
      }
      mark();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const end = e => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      if (raf) cancelAnimationFrame(raf);
      items.forEach(x => x.classList.remove('drop-before', 'drop-after', 'tx-dragging'));
      list.classList.remove('tx-dnd');
      const was = on;
      on = false;
      if (was && e.type === 'pointerup') moveSec(root, from, ins);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }
  function confirmDel(n) {
    return askOk(`Удалить раздел «${n}»?`);
  }
  function showChecks(root, ed, t, all) {
    const names = [C.name, ...(C.facts || []).filter(f => /имя|спутник/i.test(f.k)).map(f => f.v)]
      .filter(x => x && x.length > 3)
      .map(x => x.split(/\s+/)[0]);
    const text = all ? C.texts.map(x => Checks.plain(x.html)).join('\n') : Checks.plain(ed.innerHTML);
    const res = Checks.run(text, { names });
    const box = $('.tx-checks', root);
    box.innerHTML = HTM`<div class="row gap"><h3>Проверки ${all ? 'всех разделов' : 'раздела'}</h3><button type="button" data-act="${all ? 'check' : 'checkall'}">${all ? 'Только этот раздел' : 'Все разделы'}\
      </button>${
        res.some(r => r.fix) && !all ? '<button type="button" class="btn" data-fix="all">Исправить все автоматически</button>' : ''
      }\
      </div>\
      ${
        res.length
          ? res
              .map(
                r =>
                  HTM`<details class="chk-r ${r.kind}" open><summary>${esc(r.title)} <span class="badge">${r.items.length}</span>${
                    r.fix && !all ? ` <button type="button" data-fix="${r.fix}">Исправить</button>` : ''
                  }\
                    </summary>\
                    <ul>${r.items
                      .slice(0, 20)
                      .map(i => `<li>${esc(i)}</li>`)
                      .join('')}</ul>\
                    </details>`
              )
              .join('')
          : '<p class="wz-good">Замечаний нет.</p>'
      }`;
  }
  return { render };
})();

export { Texts };
