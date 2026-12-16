import { G$ } from './reg.js';
import {
  $,
  $$,
  HTM,
  SH_FONTS,
  fontChoices,
  SH_KEYS,
  USER_THEMES,
  sheetThemeMenu,
  themeOf,
  applyFont,
  askText,
  clone,
  esc,
  fontName,
  shVars,
  sheetTheme,
  toast,
  uiFonts,
  uid,
  askOk,
} from './util.js';
import { need } from './lazy.js';
import { GURPS4 } from './engine-gurps.js';
import { Sheet } from './sheet.js';
import { printSheet, sheetHtml } from './sheet-export.js';
// Вкладки «Экспорт» (печать и PDF, файлы и другие программы, токен; выгрузка текстов) и «Оформление» (тема, цвета, шрифты листа)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js.
// mode 'look' — вкладка «Оформление» (тема, свои цвета, шрифты), иначе «Экспорт» (все остальное)
function exportTab(root, c, S, E, save, mode = 'export') {
  // имена приложения приходят через реестр: модуль подключен раньше app.js
  const { sheetPdf, snap } = G$;
  root.classList.add('ex-tab');
  root.innerHTML = HTM`<section class="blk"><h2>Печать и PDF</h2><p class="muted">Вид печатного листа настраивается во вкладке «Макет» → «Печать».</p>\
    <div class="sgrid">
    <div class="sys"><b>PDF листа</b><small>Все вкладки листа подряд, ничего не обрезается. Так же, как кнопка PDF в шапке.</small>\
    <label class="chk"><input type="radio" name="pcol" data-pcol="sheet"${c.printColor !== 'light' ? ' checked' : ''}>\
    <span>В цветах листа</span></label><label class="chk"><input type="radio" name="pcol" data-pcol="light"${c.printColor === 'light' ? ' checked' : ''}>\
    <span>Светлый, для принтера</span></label><button type="button" class="btn sm" data-ex="sheetpdf">Сохранить PDF</button>\
    </div>
    <div class="sys"><b>PDF альбомный</b><small>Лист A4 в альбомной ориентации: блоки идут в три колонки, \
    таблицы — во всю ширину, высота блоков по содержимому, ничего не обрезается. Цвета — как выбрано для «PDF листа».</small>\
    <label class="chk"><input type="checkbox" data-popen="1"${c.printOpen !== false ? ' checked' : ''}>\
    <span>Раскрывать все описания (навыки, карточки, тексты) — для альбомного PDF. В HTML описания закрыты и раскрываются щелчком</span></label>\
    <button type="button" class="btn ghost sm" data-ex="landpdf">Сохранить альбомный PDF</button></div>
    <button type="button" class="sys" data-ex="html"><b>HTML-файл листа</b><small>Один файл со всеми вкладками, стилями и картинками внутри. \
    Открывается в любом браузере, подстраивается под ширину окна, печатается альбомно.</small>\
    <span class="btn ghost sm">Сохранить HTML</span></button>
    <button type="button" class="sys" data-ex="pdf"><b>PDF с полями (A4)</b><small>По макету печати. Стресс, мана, последствия, жетоны и заметки \
    остаются заполняемыми. Длинные тексты ужимаются под лист.</small>\
    <span class="btn ghost sm">Сохранить PDF с полями</span></button>
    <button type="button" class="sys" data-ex="paper">\
    <b>Печать</b><small>Сразу на принтер: весь лист, светлый.</small><span class="btn ghost sm">Печатать</span></button>
    ${
      S.engine === 'fate-fom2'
        ? HTM`    <div class="sys cards-ex"><b>Карточки (PDF)</b><small>По 9 на лист A4, размер игральной карты. Режь и держи под рукой.</small>\
          <span class="row gap"><label class="chk"><input type="checkbox" value="spells" checked><span>Заклинания</span>\
          </label><label class="chk"><input type="checkbox" value="weapons" checked><span>Оружие</span></label><label class="chk">\
          <input type="checkbox" value="items"><span>Предметы</span></label><label class="chk"><input type="checkbox" value="stunts" checked>\
          <span>Трюки</span></label></span><button type="button" class="btn sm" data-ex="cards">Сохранить PDF</button></div>`
        : ''
    }\
    
    \
    </div>\
    </section><section class="blk"><h2>Файлы и другие программы</h2><div class="sgrid">
    <div class="sys"><b>Backstory</b>\
    <small>Биография, история и все разделы одним файлом.</small><span class="row gap"><button type="button" class="btn ghost sm" data-ex="md">Markdown (.md)</button>\
    <button type="button" class="btn ghost sm" data-ex="doc">Word (.doc)</button></span></div>
    <button type="button" class="sys" data-ex="json">\
    <b>Файл персонажа (.json)</b><small>Полная копия для VTT Workshop: перенос, резерв, обмен.</small><span class="btn ghost sm">Сохранить .json</span>\
    </button>
    ${
      S.engine === 'gurps4'
        ? HTM`<div class="sys"><b>GCS (.gcs)</b><small>Персонаж GURPS в формате GCS 5: атрибуты, черты с модификаторами, навыки, техники, заклинания, снаряжение \
          с оружием и контейнерами.</small>\
          <button type="button" class="btn sm" data-ex="gcs">Сохранить .gcs</button></div>\
          <div class="sys"><b>GMentor (.xml)</b><small>Файл для GMentor: загружается поверх персонажа командой «Загрузить файл поверх текущего \
          персонажа».</small>\
          <button type="button" class="btn sm" data-ex="gmx">Сохранить .xml</button></div>`
        : ''
    }\
    
    \
    ${
      S.engine === 'fate-fom2'
        ? HTM`<div class="sys"><b>Foundry VTT</b><small>Персонаж для системы Fate Core Official. Чтобы загрузить, \
          создай персонажа в Foundry, щелкни по нему правой кнопкой → «Импорт данных» и выбери файл.</small>\
          <button type="button" class="btn sm" data-ex="foundry">Сохранить для Foundry</button></div>`
        : ''
    }\
    ${
      S.engine === 'gurps4'
        ? HTM`<div class="sys"><b>Foundry VTT</b><small>Для GURPS и АвПП выгрузки в Foundry пока нет. Перенеси персонажа файлом GCS (.gcs) выше.</small></div>`
        : ''
    }\
    ${
      ['dnd2024', 'pf2e'].includes(S.engine)
        ? HTM`<div class="sys"><b>Foundry VTT (пробный)</b><small>Актер для системы ${
            S.engine === 'pf2e'
              ? 'pf2e: уровень, характеристики, ранги навыков, ОЗ, черты и предметы по названиям, сводка и тексты в биографии'
              : 'dnd5e: характеристики, навыки, хиты, КД, монеты, классы с уровнями, заклинания, предметы и черты по названиям, тексты в биографии'
          }\
          . \
          После импорта проверь числа. Чтобы загрузить, создай персонажа, \
          щелкни по нему правой кнопкой → «Импорт данных».</small>\
          <button type="button" class="btn sm" data-ex="foundry">Сохранить для Foundry</button></div>`
        : ''
    }\
    </div>
    \
    </section>\
    <section class="blk"><h2>Оформление</h2><h3>Тема листа</h3>${sheetThemeMenu(c.theme, 'theme-pick', true)}
    \
    <h3>Свои цвета</h3>\
    <p class="muted">Эти цвета меняются только у этого персонажа, поверх темы. Пустое поле — цвет из темы.</p>
    <div class="colgrid">${SH_KEYS.map(([k, n]) => {
      const v = (c.colors || {})[k];
      return HTM`<label class="colf${v ? ' set' : ''}"><input type="color" data-col="${k}" value="${v || shVars(c.theme, c.colors)[k] || '#000000'}">\
        <span>${n}</span>${v ? `<button type="button" class="x" data-colx="${k}" data-tip="Как в теме" aria-label="Как в теме">×</button>` : ''}</label>`;
    }).join('')}\
    </div>
    \
    <div class="row gap">\
    <button type="button" class="btn ghost sm" data-colreset="1">Сбросить свои цвета</button><button type="button" class="btn ghost sm" data-colsave="1">Сохранить \
    как новую тему</button>\
    </div>
    <h3>Шрифты и кегли</h3><p class="muted">Шрифты этого персонажа на экране, в PDF и при печати. Шрифт отдельного блока задается в редакторе шаблона.</p>
    <div class="fontgrid">${[
      ['head', 'Заголовки'],
      ['body', 'Текст и описания'],
      ['num', 'Подписи, числа, таблицы'],
    ]
      .map(([k, n]) => {
        const v = (c.font || {})[k] || '';
        const L = [SH_FONTS[0], ...fontChoices()];
        return HTM`<label class="f">${n}<select data-fnt="${k}">${L.map(
          ([f, nm]) =>
            `<option value="${esc(f)}"${f === v ? ' selected' : ''} style="font-family:${esc(f || 'inherit')}">${esc(nm)}</option>`
        ).join('')}\
          ${v && !L.some(x => x[0] === v) ? `<option value="${esc(v)}" selected>${esc(fontName(v))}</option>` : ''}<option \
          value="__own">Свой шрифт…</option>\
          </select></label>`;
      })
      .join('')}\
    
      \
    <label class="f">Кегль текста, пт<input type="number" min="7" max="20" step="0.5" data-fntn="text" value="${(c.font || {}).text || ''}" placeholder="как \
    в теме">\
    </label>
      <label class="f">Заголовки, %<input type="number" min="60" max="200" step="5" data-fntn="hk" value="${(c.font || {}).hk || ''}" placeholder="100">\
    </label>
      <label class="f">Масштаб листа на экране, %<input type="number" min="50" max="200" step="5" data-fntn="zoom" value="${(c.font || {}).zoom || ''}\
    " \
    placeholder="100">\
    </label></div>
    ${
      uiFonts().force
        ? '<p class="small muted">В настройках шрифт приложения включен и для листов, поэтому шрифты здесь не действуют. Кегли и масштаб действуют.</p>'
        : ''
    }<div class="fontprev" id="fntPrev"><h3>Заголовок блока</h3><p>Текст описания: аспекты, трюки, биография. <b>Навык +3</b> · 12/14</p>\
    </div>
    <div class="row gap"><button type="button" class="btn ghost sm" data-fntreset="1">Сбросить шрифты</button>\
    </div>
    <p class="muted">Где хранятся персонажи: <span id="dd"></span> <button type="button" class="btn ghost sm" data-ex="open">Открыть папку</button>\
    </p></section>
    <section class="blk"><h2>Токен на столе</h2><p class="muted">Как персонаж выглядит и видит на столе. Размер и дальность — в клетках, \
    0 — нет.</p>
      <div class="grid3">\
    <label class="f">Размер<input type="number" min="1" max="4" data-tk="size" value="${c.token.size}"></label><label class="f">Зрение: ясно видит<input \
    type="number" min="0" data-tv="bright" value="${c.token.vision.bright}">\
    </label><label class="f">Зрение: в сумраке<input type="number" min="0" data-tv="dim" value="${c.token.vision.dim}">\
    </label><label class="f">Темное зрение<input type="number" min="0" data-tv="dark" value="${c.token.vision.dark}">\
    </label><label class="f">Свой свет: яркий<input type="number" min="0" data-tl="bright" value="${c.token.light.bright}">\
    </label><label class="f">Свой свет: тусклый<input type="number" min="0" data-tl="dim" value="${c.token.light.dim}">\
    </label></div></section>`;
  // одна разметка на обе вкладки: «Оформление» оставляет свой раздел, «Экспорт» — все остальные
  const look = [...root.children].find(x => x.tagName === 'SECTION' && ($('h2', x) || {}).textContent === 'Оформление');
  if (look) {
    const dd = $('#dd', look),
      dir = dd && dd.closest('p');
    if (mode === 'look') {
      [...root.children].forEach(x => x !== look && x.remove());
      if (dir) dir.remove();
    } else {
      if (dir && root.firstElementChild) root.firstElementChild.appendChild(dir);
      look.remove();
    }
  }
  api.dataDir().then(d => {
    const el = $('#dd');
    if (el) el.textContent = d;
  });
  if ($('#fntPrev')) applyFont($('#fntPrev'), c.font);
  root.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.utdel || e.target.closest('[data-utdel]')) {
      const id = (e.target.closest('[data-utdel]') || b).dataset.utdel;
      if (!(await askOk('Удалить свою тему?'))) return;
      G$.USER_THEMES = USER_THEMES.filter(t => t.id !== id);
      await api.kvSet('sheet-themes', USER_THEMES);
      if (c.theme === id) c.theme = 'sea-night';
      return save(true);
    }
    if (b.dataset.themePick) {
      c.theme = b.dataset.themePick;
      c.themeSet = 1;
      const ut = themeOf(c.theme);
      if (ut && ut.font) c.font = clone(ut.font);
      return save(true);
    }
    if (b.dataset.colx) {
      delete (c.colors || {})[b.dataset.colx];
      return save(true);
    }
    if (b.dataset.colreset) {
      c.colors = null;
      return save(true);
    }
    if (b.dataset.fntreset) {
      c.font = null;
      return save(true);
    }
    if (b.dataset.colsave) {
      const name = await askText('Название темы листа', (c.name || 'Моя') + ' — тема');
      if (!name) return;
      const base = themeOf(c.theme);
      const col = shVars(c.theme, c.colors);
      const t = { id: 'u-' + uid(), name, base: base ? base.base : sheetTheme(c.theme), colors: col, font: c.font ? clone(c.font) : null };
      USER_THEMES.push(t);
      await api.kvSet('sheet-themes', USER_THEMES);
      c.theme = t.id;
      c.colors = null;
      toast('Тема сохранена: ' + name);
      return save(true);
    }
    if (b.dataset.ex === 'json') {
      const f = await api.charExport(c, G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null);
      if (f) toast('Сохранено: ' + f);
    }
    if (b.dataset.ex === 'sheetpdf') return sheetPdf(c, S);
    if (b.dataset.ex === 'landpdf') return sheetPdf(c, S, false, true);
    if (b.dataset.ex === 'html') return sheetHtml(c, S);
    if (b.dataset.ex === 'gmx') {
      const f = await api.saveText(
        `${c.name || 'персонаж'}.xml`,
        GURPS4.toGMX(S, c),
        G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null
      );
      if (f) toast('Сохранено: ' + f);
      return;
    }
    if (b.dataset.ex === 'gcs') {
      const j = await GURPS4.toGCS(S, c);
      const f = await api.saveText(
        `${c.name || 'персонаж'}.gcs`,
        JSON.stringify(j, null, 1),
        G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null
      );
      if (f) toast('Сохранено: ' + f);
      return;
    }
    if (b.dataset.ex === 'pdf') printSheet({ c, S, t: c.tpl.print, name: (c.name || 'персонаж') + ' (с полями)' });
    if (b.dataset.ex === 'cards') {
      const kinds = $$('.cards-ex input:checked').map(x => x.value);
      Sheet.bind(
        S,
        c,
        () => {},
        () => {},
        false
      );
      const t = Sheet.cardsTemplate(kinds);
      if (!t.count) return toast('Нечего печатать: отметь, какие карточки нужны', 'bad');
      printSheet({ c, S, t, name: (c.name || 'персонаж') + ' — карточки' });
    }
    if (b.dataset.ex === 'md' || b.dataset.ex === 'doc') exportTexts(c, b.dataset.ex);
    if (b.dataset.ex === 'foundry') need('foundry').then(({ Foundry }) => Foundry.exportChar(S, c));
    if (b.dataset.ex === 'paper') sheetPdf(c, S, true);
    if (b.dataset.ex === 'open') api.openData();
  };
  root.onchange = async e => {
    const t = e.target;
    if (t.dataset.fnt) {
      let v = t.value;
      if (v === '__own') {
        v = await askText('Название шрифта, установленного в системе (например, PT Serif)', '');
        if (!v) return save(true);
        v = `"${v.replace(/"/g, '')}", serif`;
      }
      c.font = { ...(c.font || {}), [t.dataset.fnt]: v };
      return save(true);
    }
    if (t.dataset.fntn) {
      c.font = { ...(c.font || {}), [t.dataset.fntn]: t.value ? Number(t.value) : '' };
      applyFont($('#fntPrev'), c.font);
      snap(c);
      return save(false);
    }
    if (t.dataset.pcol) {
      c.printColor = t.dataset.pcol;
      return save(false);
    }
    if (t.dataset.popen) {
      c.printOpen = t.checked;
      return save(false);
    }
    if (t.dataset.col) {
      (c.colors = c.colors || {})[t.dataset.col] = t.value;
      save(true);
    }
  };
  root.oninput = e => {
    const t = e.target;
    if (t.dataset.col) return;
    if (t.dataset.tk) c.token[t.dataset.tk] = Number(t.value) || 1;
    if (t.dataset.tv) c.token.vision[t.dataset.tv] = Number(t.value) || 0;
    if (t.dataset.tl) c.token.light[t.dataset.tl] = Number(t.value) || 0;
    save(false);
  };
}

// тексты персонажа в Markdown или Word
function htmlToMd(html) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  const walk = n =>
    [...n.childNodes]
      .map(x => {
        if (x.nodeType === 3) return x.textContent;
        const t = x.tagName,
          inner = walk(x);
        return t === 'H1' || t === 'H2' || t === 'H3'
          ? `\n### ${inner.trim()}\n\n`
          : t === 'P' || t === 'DIV'
            ? inner.trim() + '\n\n'
            : t === 'BR'
              ? '\n'
              : t === 'B' || t === 'STRONG'
                ? `**${inner}**`
                : t === 'I' || t === 'EM'
                  ? `*${inner}*`
                  : t === 'LI'
                    ? `- ${inner.trim()}\n`
                    : t === 'UL' || t === 'OL'
                      ? inner + '\n'
                      : t === 'BLOCKQUOTE'
                        ? '> ' + inner.trim() + '\n\n'
                        : inner;
      })
      .join('');
  return walk(d)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function exportTexts(c, kind) {
  const name = (c.name || 'персонаж') + ' — тексты';
  if (kind === 'md') {
    const md = `# ${c.name || ''}\n\n` + (c.texts || []).map(t => `## ${t.title}\n\n${htmlToMd(t.html)}`).join('\n\n') + '\n';
    const f = await api.saveText(name + '.md', md, G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null);
    if (f) toast('Сохранено: ' + f);
    return;
  }
  const html = HTM`<html><head><meta charset="utf-8"><style>body{font-family:'Times New Roman';font-size:12pt}p{text-align:justify;text-indent:1.25cm;margin:0 0 6pt}h1,h2,h3{font-family:'Times \
    New Roman'}</style>\
    </head><body><h1>${esc(c.name || '')}</h1>${(c.texts || []).map(t => `<h2>${esc(t.title)}</h2>${t.html || ''}`).join('')}</body>\
    </html>`;
  const f = await api.saveText(name + '.doc', html, G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null);
  if (f) toast('Сохранено: ' + f);
}
export { exportTab, htmlToMd, exportTexts };
