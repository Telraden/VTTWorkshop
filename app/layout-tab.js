// Вкладка «Макет» листа персонажа (экранный и печатный шаблоны, «Оформление», кнопки шапки персонажа) и «Пустой бланк»
// (конструктор бланков). Ленивый модуль layoutTab (app/lazy.js): app.js собирает его при первом открытии «Макета» или
// бланка и передает свои функции набором X (состояние экрана, перерисовка листа, библиотека шаблонов, поля фактов).
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { $, HTM, esc, setTheme } from './util.js';
import { Tpl } from './sheet-layout.js';
import { gurpsy, sheetNew, sheetView } from './sys-ui.js';
import { needIn, needSheet } from './lazy.js';

export function makeLayout(X) {
  const { state, charView, SH, library, factsEditor, bindFacts, go, crumbs, topAct, topKey, topFixed } = X;
  const { ENGINES, DEFAULT_FACTS, DEFAULT_TEXTS, defaultTpl, tplCopy } = X;
  // переключатель частей «Макета»: Экран, Печать, Оформление (общий с редактором, sheet-layout-editor.js .ted-seg)
  function layoutSwitch(k, v) {
    if (k === 'look') state.layPart = 'look';
    else {
      state.layPart = '';
      state.tplKind = k;
    }
    charView(v);
  }
  // «Макет» → «Оформление»: тема, свои цвета, шрифты и картинки листа (разметка — exportTab в режиме 'look')
  function lookPart(root, c, S, E, save, v) {
    root.innerHTML = HTML_LOOK;
    const seg = root.querySelector('.ted-seg');
    seg.onclick = e => {
      const b = e.target.closest('[data-kind]');
      if (b && b.dataset.kind !== 'look') layoutSwitch(b.dataset.kind, v);
    };
    const box = root.querySelector('.ted-look-c');
    needIn(box, 'exportSheet', m => m.exportTab(box, c, S, E, save, 'look'));
  }
  const HTML_LOOK = `<div class="ted ted-look"><aside class="ted-l"><div class="ted-seg" role="group" aria-label="Часть макета">\
  <button type="button" data-kind="screen">Экран</button><button type="button" data-kind="print">Печать</button>\
  <button type="button" class="on" data-kind="look" aria-pressed="true">Оформление</button></div>\
  <p class="muted small">Тема листа, свои цвета, шрифты и картинки. Блоки и вкладки листа — в «Экран», бумажный лист — в «Печать».</p></aside>\
  <section class="ted-c ted-look-c"></section></div>`;
  const topName = e =>
    (e.dataset.tip || e.getAttribute('aria-label') || e.title || e.textContent || '')
      .replace(/\s*\((?:Ctrl|Alt)[^()]*\)\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  const TED_TOP = { open: false };
  function topUiPanel(c) {
    const box = $('#topAct');
    if (!box) return '';
    const u = (c.tpl.screen && c.tpl.screen.ui) || {},
      L = [...box.children].filter(e => topKey(e));
    return HTM`<details data-topui="1"${TED_TOP.open ? ' open' : ''}><summary>Кнопки шапки персонажа</summary>\
      <p class="muted small">Порядок и видимость кнопок над листом. «Макет» и открытая вкладка не прячутся.</p><ol class="ted-top">${L.map(
        (e, i) => {
          const k = topKey(e),
            n = topName(e);
          return HTM`<li><label class="chk"><input type="checkbox" data-tbv="${k}"${(u.hide || []).includes(k) ? '' : ' checked'}${topFixed(k) ? ' disabled' : ''}>\
            <span>${esc(n)}</span></label><button type="button" class="x" data-tbm="${k}" data-d="-1" aria-label="${esc('Выше: ' + n)}"${i ? '' : ' disabled'}>↑</button>\
            <button type="button" class="x" data-tbm="${k}" data-d="1" aria-label="${esc('Ниже: ' + n)}"${i < L.length - 1 ? '' : ' disabled'}>↓</button></li>`;
        }
      ).join(
        ''
      )}</ol><button type="button" class="btn ghost sm" data-tbreset="1"${c.tpl.screen.ui ? '' : ' disabled'}>Сбросить к стандартному</button></details>`;
  }
  function topUiAct(c, b, persist, v) {
    const t = c.tpl.screen,
      box = $('#topAct');
    if (b.dataset.tbreset) delete t.ui;
    else if (b.dataset.tbm || b.dataset.tbv) {
      const u = (t.ui = t.ui || { order: [], hide: [] });
      u.order = [...box.children].map(topKey).filter(Boolean);
      u.hide = u.hide || [];
      if (b.dataset.tbm) {
        const i = u.order.indexOf(b.dataset.tbm),
          j = i + Number(b.dataset.d);
        if (i < 0 || j < 0 || j >= u.order.length) return;
        [u.order[i], u.order[j]] = [u.order[j], u.order[i]];
      } else {
        const k = b.dataset.tbv;
        u.hide = u.hide.filter(x => x !== k).concat(b.checked ? [] : [k]);
      }
    } else return;
    TED_TOP.open = true;
    persist();
    charView(v);
  }
  function layoutTab(root, c, S, persist, v) {
    const kind = state.tplKind;
    SH(S).bind(
      S,
      c,
      () => {},
      () => {},
      false
    );
    const ctx = SH(S).ctx();
    Tpl.editor(
      root,
      ctx,
      () => c.tpl[kind],
      t => {
        c.tpl[kind] = t;
        persist();
      },
      {
        kind,
        switchKind: k => layoutSwitch(k, v),
        look: true,
        onTheme: th => {
          if (th) setTheme(th, c.colors);
          else setTheme(c.theme, c.colors);
        },
        library: library(S, kind, t => {
          c.tpl[kind] = t;
          persist();
        }),
        extraProps: it => factsEditor(c, it),
        // кнопки шапки персонажа: порядок и видимость (решение автора 14.12.2026) — только в экранном макете
        ...(kind === 'screen'
          ? {
              leftExtra: () => topUiPanel(c),
              onLeft: (e, b) => topUiAct(c, b, persist, v),
            }
          : {}),
        // вид листа GURPS и АвПП «Старый / Новый» — в «Готовых макетах» (решение автора 14.12.2026): переключает лист целиком
        view:
          kind === 'screen' && gurpsy(c.system)
            ? {
                get: () => (sheetNew(c) ? 'witcher' : ''),
                set: w => {
                  (G$.GSheet ? G$.GSheet.setView : sheetView)(c, w);
                  persist();
                },
              }
            : null,
      }
    );
    bindFacts(root, c, () => {
      persist();
      charView(v);
    });
  }

  // ---------- конструктор бланков ----------
  function blankChar(S) {
    const E = ENGINES[S.engine];
    return {
      id: 'blank',
      system: S.id,
      name: '',
      facts: DEFAULT_FACTS(),
      portrait: '',
      data: E.blank(S),
      items: [],
      attacks: [],
      texts: DEFAULT_TEXTS(),
      journal: [],
      fields: {},
    };
  }
  async function openBuilder(sysId) {
    const S = await api.sysGet(sysId);
    const E0 = ENGINES[S.engine];
    if (E0 && typeof E0.lib === 'function') await E0.lib(S);
    state.sys = S;
    state.bchar = blankChar(S);
    state.bt = (S.defaultTemplates || {}).blank
      ? tplCopy(S.templates.find(x => x.id === S.defaultTemplates.blank))
      : defaultTpl(S, 'print');
    state.tplKind = 'print';
    state.btSaved = false;
    go('builder');
  }
  async function builder(v) {
    const S = state.sys;
    setTheme(state.bt.theme || 'light');
    crumbs(['Пустой бланк', S.name]);
    topAct(
      HTM`<span class="muted bstat">${state.btSaved ? 'Сохраняется в «Мои» автоматически' : 'Не сохранен'}</span>\
        <button type="button" class="btn ghost" data-bsave="1">${state.btSaved ? 'Сохранить копию' : 'Сохранить в «Мои»'}</button>\
        <button type="button" class="btn" data-bpdf="1">PDF с полями</button><button type="button" class="btn ghost" data-bpaper="1">Печать</button>`
    );
    v.innerHTML = `<div class="cv wide" id="cv"></div>`;
    const root = $('#cv'),
      c = state.bchar;
    await needSheet(S);
    SH(S).bind(
      S,
      c,
      () => {},
      () => {},
      true
    );
    const ctx = SH(S).ctx();
    let autosave;
    Tpl.editor(
      root,
      ctx,
      () => state.bt,
      t => {
        state.bt = t;
        if (state.btSaved) {
          clearTimeout(autosave);
          autosave = setTimeout(() => api.tplSave(state.bt), 500);
        }
      },
      {
        kind: state.tplKind,
        switchKind: k => {
          state.tplKind = k;
          state.bt = defaultTpl(S, k);
          state.btSaved = false;
          builder(v);
        },
        onTheme: th => setTheme(th || 'light'),
        library: library(
          S,
          state.tplKind,
          t => {
            state.bt = t;
            state.btSaved = !!t.from;
            if (t.from) t.id = t.from;
            topBar();
          },
          n => {
            state.bt = n;
            state.btSaved = true;
            topBar();
          }
        ),
        extraProps: it => factsEditor(c, it),
      }
    );
    bindFacts(root, c, () => builder(v));
    function topBar() {
      $('.bstat') && ($('.bstat').textContent = state.btSaved ? 'Сохраняется в «Мои» автоматически' : 'Не сохранен');
    }
  }

  return { layoutTab, lookPart, blankChar, openBuilder, builder };
}
