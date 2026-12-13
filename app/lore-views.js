import { HTM, esc, icon } from './util.js';
import { G$ } from './reg.js';
import { Secrets } from './lore-secrets.js';
import { RichEdit } from './rich-edit.js';
import { playersBook, shareNow } from './net-lore.js';
// Лор: вид страницы и вид книги (чтение и правка, поля типов страниц, ссылки, персонажи кампании)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из lore.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
// вложения страницы (0.046): p.files = [{ n — имя файла, ref — vttfile://f/<имя>, size }]
const kb = n => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ');
const filesHTML = (p, edit) =>
  (p.files || []).length
    ? HTM`<h4 class="lr-grp">Вложения</h4><ul class="lr-files-l">${p.files
        .map(
          (f, i) =>
            HTM`<li><button type="button" class="btn ghost sm" data-lfopen="${esc(f.ref)}" title="Открыть программой Windows">${icon('u-file')}${esc(f.n)}</button> <small class="muted">${kb(Number(f.size) || 0)}</small>${
              edit
                ? `<button type="button" class="x" data-lfdel="${i}" title="Убрать вложение" aria-label="Убрать вложение ${esc(f.n)}">${icon('close')}</button>`
                : ''
            }</li>`
        )
        .join('')}</ul>`
    : '';
// «Как видит игрок»: та же копия, что уходит игрокам по сети (net-lore.js playersBook), или показ «Игрокам» у мира
const LINK = /\[\[([^\]|]{1,80})(?:\|([^\]]{1,80}))?\]\]/g;
function playerView(b, p) {
  const sec = Secrets.count(p).closed,
    hid = [
      sec ? `закрытые секреты (${sec})` : '',
      p.pf && Object.values(p.pf).some(a => (a || []).some(Boolean)) ? 'поля типа страницы' : '',
      (p.aliases || []).length ? 'другие имена' : '',
    ].filter(Boolean);
  const box = (head, body) => HTM`<div class="lr-pview"><p class="lr-pv-h">${icon('u-show-players')}<b>${head}</b></p>${body}</div>`;
  if (p.own)
    return box(
      'Это записка партии',
      '<p class="small">Записки игроки видят по правам самой записки: кнопка «Кто видит и правит» в ее окне на столе.</p>'
    );
  if (p.gm)
    return box(
      'Игроки эту страницу не видят',
      '<p class="small">Она помечена «Только ведущему»: по сети не уходит, кнопка «Игрокам» покажет только картинку.</p>'
    );
  let pg = null,
    titles = null,
    note = '';
  if (b.kind === 'campaign' && !b.net) {
    const sh = shareNow(),
      pb = playersBook(b, sh, []);
    pg = pb.pages.find(x => x.id === p.id);
    titles = new Set(pb.pages.map(x => String(x.title || '').toLowerCase()));
    if (!sh.lore)
      note =
        'Сейчас страницы лора по сети не уходят: галочка «Страницы лора» на экране «Сетевая игра» снята. Так их увидят, когда ее поставить.';
    if (!pg) pg = { ...p, html: Secrets.expand(p, 'players') };
  } else {
    pg = { ...p, html: Secrets.expand(p, 'players') };
    note =
      b.kind === 'campaign'
        ? 'Это копия от ведущего.'
        : 'Страницы мира по сети игрокам не уходят (уходит только книга кампании). Так страница покажется в окне игроков по кнопке «Игрокам».';
  }
  const html = String(pg.html || '').replace(LINK, (m, t, txt) =>
    /^\s*\/(r|б)\s/i.test(t)
      ? m
      : titles && !titles.has(t.trim().toLowerCase())
        ? `<span class="lk miss" title="У игроков такой страницы нет">${esc(txt || t)}</span>`
        : `<a href="#" class="lk" data-lk="${esc(t)}">${esc(txt || t)}</a>`
  );
  return box(
    'Так страницу видят игроки',
    HTM`${note ? `<p class="small muted">${esc(note)}</p>` : ''}${hid.length ? `<p class="small">Игрокам не видно: ${esc(hid.join(', '))}.</p>` : '<p class="small">Скрытого на странице нет: игроки видят ее целиком.</p>'}\
      ${pg.img ? `<img class="lr-cover" src="${esc(pg.img)}" alt="">` : ''}<div class="lr-v rx-view">${html || '<p class="muted">Текста, видимого игрокам, на странице нет.</p>'}</div>`
  );
}
function makeViews(X) {
  const pageHTML = (b, p, chars) => {
    const bl = X.backlinks(b, p);
    if (X.st.edit)
      return HTM`<div class="lr-h"><input class="lr-title" data-lf="title" value="${esc(p.title)}"><button type="button" class="btn sm" data-ledit="0">${icon('check')}\
        Готово</button>\
        </div>
      <div class="grid3 small"><label class="f">Тип страницы<select data-lf="ptype">${Object.entries(X.PT)
        .map(([k, v]) => `<option value="${k}"${(p.ptype || '') === k ? ' selected' : ''}>${v[0]}</option>`)
        .join('')}\
        </select>\
        </label>${(X.PT[p.ptype || ''] || X.PT[''])[1]
          .map((f, i) => `<label class="f">${f}<input data-lpf="${i}" value="${esc(((p.pf || {})[p.ptype] || [])[i] || '')}"></label>`)
          .join('')}\
        <label \
        class="f">Раздел<select data-lf="cat">${b.cats
          .map(c => `<option${c === p.cat ? ' selected' : ''}>${esc(c)}</option>`)
          .join('')}</select>\
        </label><label class="f">Метки через запятую<input data-lf="tags" value="${esc((p.tags || []).join(', '))}"></label>\
        <label class="f" title="По другим именам и их падежам находятся ссылки [[…]] и упоминания в тексте">Другие имена через запятую<input data-lf="aliases" value="${esc((p.aliases || []).join(', '))}" placeholder="например, Порт Кабестан, Город-на-Скале"></label>\
        <label class="f">Внутри страницы<select data-lf="parent"><option value="">— на верхнем уровне —</option>${(() => {
          const bad = (() => {
            const o = new Set([p.id]);
            let g = true;
            while (g) {
              g = false;
              b.pages.forEach(x => {
                if (x.parent && o.has(x.parent) && !o.has(x.id)) {
                  o.add(x.id);
                  g = true;
                }
              });
            }
            return o;
          })();
          return b.pages
            .filter(x => !bad.has(x.id))
            .sort((x, y) => x.title.localeCompare(y.title, 'ru'))
            .map(x => `<option value="${x.id}"${p.parent === x.id ? ' selected' : ''}>${esc(x.title)}</option>`)
            .join('');
        })()}\
        </select>\
        </label><label class="chk"><input type="checkbox" data-lf="gm"${p.gm ? ' checked' : ''}><span>Только ведущему</span>\
        </label><label class="f">Шаблон<select data-ltpl="1"><option value="">— вставить шаблон —</option>${Object.entries(X.TPL)
          .map(([k, v]) => `<option value="std:${k}">${esc(v[0])}</option>`)
          .join('')}${(b.tpls || []).map(t => `<option value="my:${t.id}">${esc(t.name)} (свой)</option>`).join('')}</select>\
        </label><button type="button" class="btn ghost sm lr-tpls" data-ltplsave="1" title="Текст этой страницы станет шаблоном книги">${icon('copy')}Сохранить как шаблон</button></div>
      ${RichEdit.bar({ h: 'h3', quote: 1, link: 1, img: 1, sec: 1, clear: 1 })}
      \
        <div class="lr-ed tx-ed rx" data-rx="sec img link at" data-rx-book="${esc(b.id)}" contenteditable="true" spellcheck="true" lang="ru">${Secrets.expand(p, 'edit') || '<p></p>'}</div>
      ${filesHTML(p, true)}<p class="muted small">Ссылка на страницу: <code>[[Название]]</code> или <code>[[Название|текст]]</code>. «Секрет» скрывает абзац, ячейку таблицы или пункт списка от игроков. ${RichEdit.HINT} «@» — упоминание персонажа, сцены или страницы.</p>
      <div class="row gap">\
        <button type="button" class="btn ghost sm" data-lfadd="1" title="Документ, таблица, PDF: копия ляжет в папку данных приложения">${icon('import')}Прикрепить файл</button>\
        <button type="button" class="btn ghost sm" data-limg="1">${icon('import')}${p.img ? 'Заменить обложку' : 'Обложка'}</button>${
          p.img ? `<button type="button" class="btn ghost sm" data-limgx="1">Убрать обложку</button>` : ''
        }\
        <span \
        class="sp">\
        </span><button type="button" class="btn danger sm" data-ldel="1">${icon('delete')}Удалить страницу</button></div>`;
    const soft = X.softOf(b, p),
      ment = X.st.mentOn ? X.mentions(b, p) : null,
      mk = (b.marks || []).includes(p.id),
      H = X.st.hist || [],
      hi = X.st.hi ?? -1,
      pf = (X.PT[p.ptype || ''] || X.PT[''])[1].map((f, i) => [f, ((p.pf || {})[p.ptype] || [])[i]]).filter(x => x[1]);
    return HTM`<div class="lr-h"><h2><button type="button" class="x" data-lhist="-1" title="Назад"${hi > 0 ? '' : ' disabled'}>←</button>\
      <button type="button" class="x" data-lhist="1" title="Вперед"${hi < H.length - 1 ? '' : ' disabled'}>→</button> ${esc(p.title)}${
        p.ptype && X.PT[p.ptype] ? ` <small class="muted">${X.PT[p.ptype][0]}</small>` : ''
      }\
      </h2>\
      <span class="row gap"><button type="button" class="btn ghost sm${mk ? ' on' : ''}" data-lmark="1" title="Закладка: страница всегда под рукой вверху списка">${mk ? '★ В закладках' : '☆ В закладки'}\
      </button>\
      <button type="button" class="btn ghost sm${X.st.pview ? ' on' : ''}" data-lpview="${X.st.pview ? 0 : 1}" title="Страница глазами игрока: без закрытых секретов, полей типа и страниц ведущему">${icon('u-show-players')}${X.st.pview ? 'Как видит ведущий' : 'Как видит игрок'}</button>\
      <button type="button" class="btn ghost sm" data-ledit="1">${icon('wizard')}Изменить</button><button type="button" class="btn ghost sm" data-lshow="1" \
      title="Показать в окне игроков">${icon('vision')}Игрокам</button>\
      ${b.net ? '' : `<button type="button" class="x" data-lhist0="1" title="История версий: кто и когда правил, вернуть прежнюю">${icon('u-history')}</button>`}<button type="button" class="x" data-ldup="1" title="Копия">${icon('copy')}</button></span></div>
      ${(() => {
        const ch = [],
          seen = new Set();
        let x = p;
        while (x.parent && !seen.has(x.parent)) {
          seen.add(x.parent);
          x = b.pages.find(y => y.id === x.parent);
          if (!x) break;
          ch.unshift(x);
        }
        return ch.length
          ? `<p class="small lr-crumbs">${ch
              .map(y => `<a href="#" class="lk" data-lk="${esc(y.title)}">${esc(y.title)}</a>`)
              .join(' › ')} › ${esc(p.title)}</p>`
          : '';
      })()}${(p.aliases || []).length ? `<p class="small lr-aka">Другие имена: ${p.aliases.map(esc).join(', ')}</p>` : ''}<p \
      class="muted small">${esc(p.cat)}${
        (p.tags || []).length ? ' · ' + p.tags.map(esc).join(', ') : ''
      }${p.gm ? ' · только ведущему' : ''}${Secrets.count(p).closed ? ' · закрытых секретов: ' + Secrets.count(p).closed : ''} \
      ${p.updated && !isNaN(new Date(p.updated)) ? '· изменено ' + new Date(p.updated).toLocaleDateString('ru-RU') : ''}</p>
      ${(() => {
        const n = ((b.chron || {}).npcs || []).find(x => x.name.toLowerCase() === p.title.toLowerCase());
        return n
          ? HTM`<p class="small"><button type="button" class="btn ghost sm" data-lnpc="${n.id}">${icon('journal')}Карточка НИП в хронике</button>\
            </p>`
          : '';
      })()}\
      
      \
      ${
        pf.length ? `<dl class="lr-pf">${pf.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''
      }${p.img ? `<img class="lr-cover" src="${p.img}" alt="">` : ''}\
      ${X.st.pview ? playerView(b, p) : ''}<div \
      class="lr-v rx-view"${X.st.pview ? ' hidden' : ''}>${
        X.softLinks(b, p, X.linkify(b, Secrets.expand(p, 'gm'))) ||
        // страница-раздел: текста нет, внутри вложенные страницы — они списком ниже, «Пусто» не пишем
        (b.pages.some(x => x.parent === p.id)
          ? ''
          : '<p class="muted">На странице пока нет текста. Нажми «Править», чтобы написать его.</p>')
      }</div>
      ${filesHTML(p, false)}${(() => {
        const ch = b.pages
          .filter(x => x.parent === p.id)
          .sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.title.localeCompare(y.title, 'ru'));
        return ch.length
          ? HTM`<h4>Внутри</h4><ul class="lr-sub">${ch
              .map(
                x =>
                  HTM`<li><a href="#" class="lk" data-lk="${esc(x.title)}">${esc(x.title)}</a> <small class="muted">${esc(x.cat)}</small>\
                    </li>`
              )
              .join('')}\
            </ul>`
          : '';
      })()}\
      
      \
      <div class="row gap wrap lr-pgx"><button type="button" class="btn ghost sm" data-lnpin="${p.id}">${icon('plus')}Вложенная страница</button>\
      <button type="button" class="btn ghost sm" data-lexp="mdpg" title="Эта страница в файл Markdown (для ведущего: секреты помечены)">${icon('export')}Страница в Markdown</button>${
        b.pages.some(x => x.parent === p.id)
          ? `<button type="button" class="btn ghost sm" data-lexp="mdbr" title="Страница со всеми вложенными в один файл Markdown">${icon('export')}Ветка в Markdown</button>`
          : ''
      }</div>
      ${
        soft.length
          ? HTM`<p class="small lr-soft">${icon('u-lore')}Упоминаний других страниц без ссылки: ${soft.length} (подчеркнуты пунктиром). \
            <button type="button" class="btn ghost sm" data-lsoft="1" title="Каждое упоминание станет ссылкой [[…]] на свою страницу">Сделать ссылками</button></p>`
          : ''
      }${
        ment
          ? ment.length
            ? HTM`<h4>Упоминают без ссылки</h4><ul class="lr-ment">${ment
                .map(
                  x =>
                    HTM`<li><a href="#" class="lk" data-lk="${esc(x.title)}">${esc(x.title)}</a> <button type="button" class="btn ghost sm" data-lment="${x.id}" title="Упоминания «${esc(p.title)}» на этой странице станут ссылками">Сделать ссылками</button></li>`
                )
                .join('')}</ul>`
            : '<p class="muted small">Другие страницы книги не упоминают эту страницу без ссылки.</p>'
          : `<p class="small"><button type="button" class="btn ghost sm" data-lmentq="1" title="Найти страницы, где эта упомянута простым текстом, в любом падеже и по другим именам">${icon('search')}Найти упоминания без ссылки</button></p>`
      }${
        bl.length
          ? `<h4>Ссылаются сюда</h4><p>${bl
              .map(x => `<a href="#" class="lk" data-lk="${esc(x.title)}">${esc(x.title)}</a>`)
              .join(', ')}</p>`
          : ''
      }`;
  };
  const bookHTML = (b, chars) => {
    const pcs = chars.filter(c => X.inCamp(c, b));
    return HTM`<h2>${esc(b.name)}</h2><div class="grid2"><label class="f">Название<input data-lb="name" value="${esc(b.name)}">\
      </label>${
        b.kind === 'campaign'
          ? HTM`<label class="f">Система кампании<select data-lb="sys"><option value="">не задана</option>${(G$.SYSLIST || [])
              .map(x => `<option value="${x.id}"${b.sys === x.id ? ' selected' : ''}>${esc(x.name)}</option>`)
              .join('')}\
            </select>\
            </label>`
          : ''
      }\
      <label \
      class="f">Вид<select data-lb="kind">${Object.entries(X.KINDS)
        .map(([k, n]) => `<option value="${k}"${b.kind === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
      </label></div>
      <label class="f">Описание<textarea data-lb="desc" rows="3">${esc(b.desc || '')}</textarea>\
      </label>
      <label class="f">Разделы через запятую<input data-lb="cats" value="${esc(b.cats.join(', '))}">\
      </label>
      ${
        b.kind === 'campaign'
          ? HTM`<label class="f">Мир<select data-lb="parent"><option value="">— без мира —</option>${X.db.books
              .filter(x => x.kind === 'setting')
              .map(x => `<option value="${x.id}"${b.parent === x.id ? ' selected' : ''}>${esc(x.name)}</option>`)
              .join('')}\
            </select>\
            </label><p class="muted small">Ссылки [[…]] на страницы мира работают из кампании.</p>`
          : HTM`<h3>Кампании в этом мире</h3>${
              X.kids(b).length
                ? HTM`<p>${X.kids(b)
                    .map(k => `<button type="button" class="btn ghost sm" data-lgo="${k.id}">${esc(k.name)}</button>`)
                    .join(' ')}\
                  </p>`
                : '<p class="muted">Пока нет.</p>'
            }\
            <div \
            class="row gap">\
            <button type="button" class="btn sm" data-lnb="campaign" data-lpar="${b.id}">${icon('plus')}Новая кампания в этом мире</button>${
              X.db.books.some(x => x.kind === 'campaign' && x.parent !== b.id)
                ? `<select data-lattach="${b.id}"><option value="">Добавить существующую кампанию…</option>${X.db.books
                    .filter(x => x.kind === 'campaign' && x.parent !== b.id)
                    .map(x => `<option value="${x.id}">${esc(x.name)}</option>`)
                    .join('')}</select>`
                : ''
            }\
            </div>`
      }\
      
      \
      ${
        b.kind === 'campaign'
          ? HTM`<div class="chr-cta"><div><b>Хроника кампании</b><small>Сессии и итоги, летопись, НИП, связи, иерархия, команды, услуги.</small>\
            </div><button type="button" class="btn" data-lchron="${b.id}">${icon('journal')}Открыть хронику</button></div>`
          : ''
      }\
      
      \
      ${
        b.kind === 'campaign'
          ? HTM`<h3>Персонажи кампании</h3><p class="muted">Персонажи, у которых на главной указана кампания «${esc(b.name)}».</p>${
              pcs.length
                ? HTM`<p>${pcs.map(c => `<button type="button" class="btn ghost sm" data-lch="${c.id}">${esc(c.name)}</button>`).join(' ')}\
                  </p>`
                : '<p class="muted">Пока никого.</p>'
            }`
          : ''
      }\
      
      \
      <p>Страниц: ${b.pages.length}. Последние: ${
        [...b.pages]
          .sort((x, y) => (y.updated || '').localeCompare(x.updated || ''))
          .slice(0, 6)
          .map(x => `<a href="#" class="lk" data-lk="${esc(x.title)}">${esc(x.title)}</a>`)
          .join(', ') || '—'
      }</p>
      \
      <h4 class="lr-grp">Файлы книги</h4><div class="row gap lr-files">\
      <button type="button" class="btn ghost sm" data-lexp="json">${icon('export')}Файл книги (.json)</button><button type="button" class="btn ghost sm" data-lexp="md">Markdown \
      (.md)</button>\
      <button type="button" class="btn ghost sm" data-lexp="mdp" title="Без страниц «только ведущему» и без закрытых секретов">Markdown для игроков</button>\
      <button type="button" class="btn ghost sm" data-lzip="book" title="Каждая страница — файл Markdown, папки — разделы и вложенность; открывается в Obsidian">${icon('export')}Архив .zip</button>\
      <button type="button" class="btn ghost sm" data-lmd="1" title="Заметки Obsidian, выгрузка Notion или файлы .md — в эту книгу или в новую">${icon('import')}Из Obsidian или Notion</button>\
      <button type="button" class="btn ghost sm" data-limp="1">${icon('import')}Книга из файла</button><button type="button" class="btn ghost sm" data-lstd="1">${icon('journal')}\
      Готовые \
      справки</button>\
      </div>
      <h4 class="lr-grp">Новая книга</h4><div class="row gap lr-newb"><button type="button" class="btn ghost sm" data-lnb="campaign">${icon('plus')}Новая кампания</button>\
      <button type="button" class="btn ghost sm" data-lnb="setting">${icon('plus')}Новый мир</button><span class="sp">\
      </span><button type="button" class="btn danger sm" data-lbdel="1">${icon('delete')}Удалить книгу</button></div>`;
  };
  return { pageHTML, bookHTML };
}
export { makeViews };
