import { HTM, esc, icon, normQ } from './util.js';
import { RichEdit } from './rich-edit.js';
// Хроника: разделы — обзор, сессии, таймлайн, персонажи и НИП, связи, иерархия, команды, долги, доска ведущего, границы, генераторы
// VTT Workshop © Sardor Isakhodjaev. Вынесено из chron.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
// подписи заметок доски, заведенных на экране ведущего (gmscreen.js, поле gms)
const GMS_NOTE = { sess: 'Заметки сессии', own: 'Личные заметки', cheat: 'Шпаргалка: свое' };
function makeViews(X) {
  // ---------- разделы ----------
  function over() {
    const d = X.D(),
      played = d.sess.filter(x => x.status === 'played'),
      mins = d.sess.reduce((s, x) => s + (x.min || 0), 0),
      last = [...d.sess].sort((a, b) => (b.n || 0) - (a.n || 0))[0];
    return HTM`<h2>${esc(X.B.name)}</h2>${X.B.desc ? `<p class="muted">${esc(X.B.desc)}</p>` : ''}<div class="ch-stat"><div><b>${d.sess.length}</b>\
      <small>сессий, сыграно ${played.length}</small></div><div><b>${X.dur(mins)}</b><small>за столом</small></div><div>\
      <b>${X.C.length}</b><small>персонажей игроков</small></div><div><b>${d.npcs.length}</b><small>НИП</small></div>\
      <div>\
      <b>${d.rels.length}</b><small>связей</small></div><div><b>${
        d.favs.filter(f => ['open', 'called', 'disputed'].includes(f.status)).length
      }</b>\
      <small>открытых долгов</small></div></div>
      <h3>Команда игроков</h3><div class="ch-cards">${
        X.C.map(c => card(X.ent('c:' + c.id))).join('') ||
        '<p class="muted">Укажи эту кампанию у персонажей на главной (поле «Кампания»).</p>'
      }</div>
      \
      ${
        last
          ? HTM`<h3>Последняя сессия</h3><button type="button" class="ch-sess" data-sopen="${last.id}"><b>${String(last.n).padStart(2, '0')} · ${esc(last.title)}</b>\
            <small>${X.SS[last.status]}${last.min ? ' · ' + X.dur(last.min) : ''}</small><span>${esc(plain(last.html).slice(0, 260)) || 'Итогов пока нет.'}</span>\
            </button>`
          : ''
      }\
      
      \
      ${
        d.npcs.filter(n => n.deck).length
          ? `<h3>На подходе (НИП для ближайшей сцены)</h3><div class="ch-cards">${d.npcs
              .filter(n => n.deck)
              .map(n => card(X.ent('n:' + n.id)))
              .join('')}</div>`
          : ''
      }`;
  }
  const plain = h => {
    const x = document.createElement('div');
    x.innerHTML = h || '';
    return x.textContent.replace(/\s+/g, ' ').trim();
  };
  const card = e =>
    e
      ? HTM`<button type="button" class="ch-card" data-cgo="${e.ref}">${
          e.img ? `<img src="${e.img}" alt="">` : `<span class="ch-noimg">${esc(e.name.slice(0, 1))}</span>`
        }\
        <b>${esc(e.name)}</b>\
        <small>${esc(e.sub || '')}${e.gm ? ' · скрыт' : ''}${
          e.kind === 'npc' && e.x.status && e.x.status !== 'alive' ? ' · ' + X.NS[e.x.status] : ''
        }</small>\
        </button>`
      : '';
  function sess() {
    const d = X.D();
    if (X.st.cur) {
      const x = d.sess.find(y => y.id === X.st.cur);
      if (!x) {
        X.st.cur = null;
        return sess();
      }
      const all = [...d.sess].sort((a, b) => a.n - b.n),
        i = all.indexOf(x),
        E = X.ents().filter(e => X.mentions(x.html, e));
      return HTM`<button type="button" class="btn ghost sm" data-cback="1">← Все сессии</button><div class="row between"><h2>Сессия ${x.n}</h2>\
        <span class="row gap">${
          x.status === 'playing'
            ? `<button type="button" class="btn" data-sstop="1">${icon('check')}Закончить сессию</button>`
            : `<button type="button" class="btn ghost sm" data-sstart="1">${icon('dice')}Начать сессию</button>`
        }\
        <button \
        type="button" class="btn danger sm" data-sdel="1">${icon('delete')}</button>\
        </span></div>
        <div class="grid3"><label class="f">Название<input data-sf="title" value="${esc(x.title)}">\
        </label><label class="f">Дата игры<input type="date" data-sf="date" value="${esc(x.date || '')}"></label><label class="f">Статус<select data-sf="status">${Object.entries(
          X.SS
        )
          .map(([k, n]) => `<option value="${k}"${x.status === k ? ' selected' : ''}>${n}</option>`)
          .join('')}\
        </select>\
        </label><label class="f">Время за столом, ч<input type="number" min="0" step="0.25" data-sf="min" value="${Math.round((x.min || 0) / 15) / 4}">\
        </label><label class="f">Дата в мире игры<span class="row gap"><input data-sf="world" value="${esc(x.world || '')}" placeholder="например, 17 Первого \
        зерна 3Э 427">\
        <button type="button" class="btn ghost sm" data-sworld="1" title="Взять текущую дату из общего календаря кампании">${icon('initiative')}Из календаря</button>\
        </span></label></div>
        <h3>Итоги сессии</h3><p><button type="button" class="btn ghost sm" data-qol="recap" data-book="${esc(X.B.id)}" data-sess="${esc(x.id)}" title="Черновик из чата и боев на столе с начала сессии; сам не сохраняется">${icon('texts')}Собрать итоги сессии</button></p>${RichEdit.bar({ h: 'h3' })}\
        <div class="ch-ed tx-ed rx" data-rx="at" data-rx-book="${esc(X.B.id)}" contenteditable="true" spellcheck="true" lang="ru">${x.html || '<p></p>'}</div><p class="muted small rx-hint">${RichEdit.HINT}</p>
        <label class="f">Заметки ведущего \
        (игрокам не показываются)<textarea rows="3" data-sf="gm">${esc(x.gm || '')}</textarea>\
        </label>
        ${
          E.length
            ? HTM`<p class="muted small">Упомянуты: ${E.map(e => `<a href="#" class="lk" data-cgo="${e.ref}">${esc(e.name)}</a>`).join(
                ', '
              )} \
              — сессия появится в их летописи.</p>`
            : '<p class="muted small">Упомяни в итогах персонажа или НИП по имени — сессия сама попадет в его летопись.</p>'
        }\
        
        \
        <div class="row between">${
          all[i - 1]
            ? `<button type="button" class="btn ghost sm" data-sopen="${all[i - 1].id}">← ${esc(all[i - 1].title)}</button>`
            : '<span></span>'
        }\
        ${all[i + 1] ? `<button type="button" class="btn ghost sm" data-sopen="${all[i + 1].id}">${esc(all[i + 1].title)} →</button>` : ''}\
        </div>`;
    }
    const L = [...d.sess].sort((a, b) => (b.n || 0) - (a.n || 0)),
      mins = d.sess.reduce((s, x) => s + (x.min || 0), 0);
    return HTM`<div class="row between"><h2>Сессии и итоги</h2><button type="button" class="btn" data-snew="1">${icon('plus')}Сессия</button>\
      </div><p class="muted">${d.sess.length} сессий · ${X.dur(mins)} за столом</p>
      ${
        L.map(
          x =>
            HTM`<button type="button" class="ch-sess${x.status === 'playing' ? ' live' : ''}" data-sopen="${x.id}"><b>${String(x.n).padStart(2, '0')} · ${esc(x.title)}\
              </b>\
              <small>${X.SS[x.status]}${
                x.date ? ' · ' + new Date(x.date).toLocaleDateString('ru-RU') : ''
              }${x.min ? ' · ' + X.dur(x.min) : ''}${x.world ? ' · ' + esc(x.world) : ''}</small>\
              <span>${esc(plain(x.html).slice(0, 240)) || 'Итогов пока нет.'}</span></button>`
        ).join('') || '<p class="muted">Пока нет сессий.</p>'
      }`;
  }
  function time() {
    const d = X.D(),
      f = X.st.tf,
      E = X.ents();
    const ev = [...d.events].sort((a, b) => (a.order || 0) - (b.order || 0)).filter(x => !f || x.refs.includes(f));
    const ss = [...d.sess].filter(x => x.status === 'played' && (!f || X.mentions(x.html, X.ent(f)))).sort((a, b) => a.n - b.n);
    return HTM`<div class="row between"><h2>Хронология</h2><span class="row gap"><select data-tft><option value="">Все</option>${E.map(
      e => `<option value="${e.ref}"${f === e.ref ? ' selected' : ''}>${esc(e.name)}</option>`
    ).join('')}\
      </select>\
      <button type="button" class="btn" data-enew="1">${icon('plus')}Событие</button></span></div>
      <p class="muted small">События мира в нужном порядке \
      (стрелки ↑↓). Ниже — сыгранные сессии.</p>
      <ol class="ch-tl">${
        ev
          .map(x =>
            X.st.edit === x.id
              ? HTM`<li class="ed"><div class="grid3"><label class="f">Когда (в мире)<input data-ef="${x.id}|date" value="${esc(x.date)}">\
                </label><label class="f">Событие<input data-ef="${x.id}|title" value="${esc(x.title)}"></label><label class="chk">\
                <input type="checkbox" data-ef="${x.id}|gm"${x.gm ? ' checked' : ''}><span>Только ведущему</span></label></div>\
                <label class="f">Описание<textarea rows="3" data-ef="${x.id}|text">${esc(x.text)}</textarea></label>
        <div class="row gap">${x.refs
          .map(r => `<span class="tag">${esc(X.nm(r))} <button type="button" class="x" data-erefx="${x.id}|${r}">×</button></span>`)
          .join('')}\
                <select \
                data-eref="${x.id}">\
                <option value="">+ участник</option>${E.map(e => `<option value="${e.ref}">${esc(e.name)}</option>`).join('')}</select>\
                </div><div class="row gap"><button type="button" class="btn sm" data-edone="1">Готово</button><button type="button" class="btn danger sm" data-edel="${x.id}\
                ">Удалить</button>\
                </div></li>`
              : HTM`<li><span class="ch-tl-d">${esc(x.date || '—')}</span><div><b>${esc(x.title)}</b>${x.gm ? ' <small class="muted">ведущему</small>' : ''}<p>${esc(x.text)}\
                </p>${
                  x.refs.length
                    ? `<p class="small">${x.refs.map(r => `<a href="#" class="lk" data-cgo="${r}">${esc(X.nm(r))}</a>`).join(', ')}</p>`
                    : ''
                }\
                </div>\
                <span class="row"><button type="button" class="x" data-emove="${x.id}|-1">↑</button><button type="button" class="x" data-emove="${x.id}|1">↓</button>\
                <button type="button" class="x" data-eedit="${x.id}">${icon('wizard')}</button></span></li>`
          )
          .join('') || '<li class="muted">Событий нет.</li>'
      }\
      </ol>
      \
      ${
        ss.length
          ? HTM`<h3>Сыгранные сессии</h3><ol class="ch-tl">${ss
              .map(
                x =>
                  HTM`<li><span class="ch-tl-d">${esc(x.world || 'Сессия ' + x.n)}</span><div><a href="#" class="lk" data-sopen="${x.id}">${esc(x.title)}</a>\
                    <p>${esc(plain(x.html).slice(0, 220))}</p></div></li>`
              )
              .join('')}\
            </ol>`
          : ''
      }`;
  }
  function looksHTML(ref, o) {
    const L = o.looks || [];
    return HTM`<h3>Облики</h3><p class="muted small">Разные арты одного персонажа: маскировка, превращение, возраст. Выбранный облик идет в портрет и на стол.</p>\
      <div class="ch-looks">${L.map(
        l =>
          HTM`<figure class="${(o.look || (L[0] || {}).id) === l.id ? 'on' : ''}"><button type="button" data-lkset="${ref}|${l.id}" title="Сделать текущим">\
            <img src="${l.img}" alt=""></button><figcaption>${esc(l.name)}</figcaption><button type="button" class="x" data-lkdel="${ref}|${l.id}" title="Убрать">×</button>\
            </figure>`
      ).join('')}\
      <button \
      type="button" class="ch-lk-add" data-lkadd="${ref}">${icon('plus')}Облик</button>\
      </div>`;
  }
  function relsOf(ref) {
    const d = X.D();
    return d.rels.filter(r => r.a === ref || r.b === ref);
  }
  function relList(ref) {
    const R = relsOf(ref),
      cats = [...new Set(Object.values(X.RT).map(x => x[0]))];
    return HTM`<div class="row between"><h3>Связи <small class="muted">${R.length}</small></h3><button type="button" class="btn ghost sm" data-rnew="${ref}">${icon('plus')}\
      Связь</button>\
      </div>${
        cats
          .map(cat => {
            const L = R.filter(r => (X.RT[r.type] || X.RT.knows)[0] === cat);
            return L.length
              ? HTM`<h4>${cat}</h4><div class="ch-cards sm">${L.map(r => {
                  const o = r.a === ref ? r.b : r.a,
                    T = X.RT[r.type] || X.RT.knows;
                  return X.st.edit === r.id
                    ? relEd(r)
                    : HTM`<div class="ch-rel"><button type="button" class="ch-card" data-cgo="${o}">${
                        (X.ent(o) || {}).img
                          ? `<img src="${X.ent(o).img}" alt="">`
                          : `<span class="ch-noimg">${esc(X.nm(o).slice(0, 1))}</span>`
                      }<b>${esc(X.nm(o))}</b>\
                      <small style="color:${T[2]}">${esc(X.role(T, r.a === ref))}${r.label ? ': ' + esc(r.label) : ''}${r.gm ? ' · скрыта' : ''}</small>\
                      </button><button type="button" class="x" data-redit="${r.id}">${icon('wizard')}</button></div>`;
                }).join('')}\
                </div>`
              : '';
          })
          .join('') || '<p class="muted">Связей нет.</p>'
      }`;
  }
  const relEd = r =>
    HTM`<div class="ch-ed-box"><div class="grid3"><label class="f">Кто${X.entSel(`rf="${r.id}|a"`, r.a)}</label><label class="f">Тип<select data-rf="${r.id}|type">${Object.entries(
      X.RT
    )
      .map(([k, v]) => `<option value="${k}"${r.type === k ? ' selected' : ''}>${v[0]}: ${v[1]}</option>`)
      .join('')}\
      </select>\
      </label><label class="f">С кем${X.entSel(`rf="${r.id}|b"`, r.b)}</label><label class="f">Своя подпись<input data-rf="${r.id}|label" value="${esc(r.label || '')}\
      " \
      placeholder="например, кровные узы">\
      </label><label class="f">Линия<select data-rf="${r.id}|style">${[
        ['', 'по типу связи'],
        ['solid', 'сплошная'],
        ['dash', 'пунктир'],
        ['dot', 'точки'],
        ['bold', 'жирная'],
      ]
        .map(([k, n]) => `<option value="${k}"${(r.style || '') === k ? ' selected' : ''}>${n}</option>`)
        .join(
          ''
        )}</select></label><label class="chk"><input type="checkbox" data-rf="${r.id}|gm"${r.gm ? ' checked' : ''}><span>Только ведущему</span>\
      </label></div><label class="f">Заметка<textarea rows="2" data-rf="${r.id}|note">${esc(r.note || '')}</textarea>\
      </label><div class="row gap"><button type="button" class="btn sm" data-rdone="1">Готово</button><button type="button" class="btn danger sm" data-rdel="${r.id}\
      ">Удалить \
      связь</button>\
      </div></div>`;
  function favsOf(ref) {
    return X.D().favs.filter(f => !ref || f.debtor === ref || f.creditor === ref);
  }
  const favRow = f =>
    X.st.edit === f.id
      ? HTM`<div class="ch-ed-box"><div class="grid3"><label class="f">Должник${X.entSel(`ff="${f.id}|debtor"`, f.debtor)}</label>\
        <label class="f">Кому должен${X.entSel(`ff="${f.id}|creditor"`, f.creditor)}</label><label class="f">Размер<select data-ff="${f.id}|level">${Object.entries(
          X.LV
        )
          .map(([k, n]) => `<option value="${k}"${f.level === k ? ' selected' : ''}>${n}</option>`)
          .join('')}\
        </select>\
        </label><label class="f">Статус<select data-ff="${f.id}|status">${Object.entries(X.FS)
          .map(([k, n]) => `<option value="${k}"${f.status === k ? ' selected' : ''}>${n}</option>`)
          .join('')}</select>\
        </label><label class="f">Дата<input type="date" data-ff="${f.id}|date" value="${esc(f.date || '')}"></label><label class="chk">\
        <input type="checkbox" data-ff="${f.id}|gm"${f.gm ? ' checked' : ''}><span>Только ведущему</span></label></div>\
        <label class="f">За что<textarea rows="2" data-ff="${f.id}|what">${esc(f.what || '')}</textarea></label><div class="row gap">\
        <button type="button" class="btn sm" data-fdone="1">Готово</button><button type="button" class="btn danger sm" data-fdel="${f.id}">Удалить</button>\
        </div></div>`
      : HTM`<div class="ch-fav s-${f.status}"><span><a href="#" class="lk" data-cgo="${f.debtor}">${esc(X.nm(f.debtor))}</a> должен <a href="#" class="lk" data-cgo="${f.creditor}\
        ">${esc(X.nm(f.creditor))}</a>\
        </span><b>${X.LV[f.level]}</b><small>${X.FS[f.status]}${
          f.date ? ' · ' + new Date(f.date).toLocaleDateString('ru-RU') : ''
        }${f.gm ? ' · скрыта' : ''}</small>\
        <span class="muted">${esc(f.what || '')}</span><button type="button" class="x" data-fedit="${f.id}">${icon('wizard')}</button>\
        </div>`;
  function cast() {
    const d = X.D();
    if (X.st.cur && X.st.cur.startsWith('n:')) {
      const n = d.npcs.find(x => 'n:' + x.id === X.st.cur);
      if (!n) {
        X.st.cur = null;
        return cast();
      }
      const e = X.ent(X.st.cur),
        ed = X.st.edit === X.st.cur;
      return HTM`<button type="button" class="btn ghost sm" data-cback="1">← Все персонажи</button><div class="ch-hero">${X.av(e, 'xl')}<div>\
        <h2>${esc(n.name)}</h2><p class="muted">${esc(
          [n.role, n.faction].filter(Boolean).join(' · ') || 'НИП'
        )} · ${X.NS[n.status || 'alive']}${n.gm ? ' · скрыт от игроков' : ''}</p>\
        <div class="row gap"><button type="button" class="btn ghost sm" data-nedit="1">${icon('wizard')}Изменить</button>\
        <button type="button" class="btn ghost sm" data-ndeck="${X.st.cur}">${n.deck ? 'Убрать из «На подходе»' : 'На подходе'}</button>\
        <button type="button" class="btn ghost sm" data-ntable="1" title="Статист с этим именем и обликом на активной сцене стола">${icon('token')}На стол</button>\
        <button type="button" class="btn ghost sm" data-nlore="1" title="Страница с таким же названием в книге кампании">${icon('journal')}${
          X.B.pages.some(p => p.title.toLowerCase() === n.name.toLowerCase()) ? 'Страница в лоре' : 'Создать страницу в лоре'
        }\
        </button>\
        <button type="button" class="btn ghost sm" data-nshow="1" title="Карточка НИП в окне игроков: только открытые поля">${icon('vision')}Игрокам</button>\
        <button type="button" class="btn danger sm" data-ndel="1">${icon('delete')}</button></div></div></div>
        ${
          ed
            ? HTM`<div class="grid3"><label class="f">Имя<input data-nf="name" value="${esc(n.name)}"></label><label class="f">Роль, титул<input data-nf="role" value="${esc(n.role || '')}\
              ">\
              </label><label class="f">Фракция, народ<input data-nf="faction" value="${esc(n.faction || '')}"></label><label class="f">Состояние<select data-nf="status">${Object.entries(
                X.NS
              )
                .map(([k, v]) => `<option value="${k}"${(n.status || 'alive') === k ? ' selected' : ''}>${v}</option>`)
                .join('')}\
              </select>\
              </label><label class="f">Метки через запятую<input data-nf="tags" value="${esc((n.tags || []).join(', '))}"></label>\
              <label class="chk"><input type="checkbox" data-nf="gm"${n.gm ? ' checked' : ''}><span>Скрыт от игроков</span>\
              </label>\
              </div><p class="small"><b>Что видят игроки</b> (для «Игрокам»): ${[
                ['name', 'имя'],
                ['img', 'портрет'],
                ['role', 'роль'],
                ['faction', 'фракция'],
                ['status', 'состояние'],
                ['bio', 'биография'],
              ]
                .map(
                  ([k, l]) =>
                    HTM`<label class="chk"><input type="checkbox" data-nrv="${k}"${(n.reveal || {})[k] !== false ? ' checked' : ''}><span>${l}</span>\
                      </label>`
                )
                .join(' ')}\
              </p>\
              <label class="f">Биография<textarea rows="5" data-nf="bio">${esc(n.bio || '')}</textarea></label><label class="f">Заметки ведущего, зацепки<textarea \
              rows="3" data-nf="notes">${esc(n.notes || '')}</textarea>\
              </label><button type="button" class="btn sm" data-ndone="1">Готово</button>`
            : HTM`${n.bio ? `<p>${esc(n.bio).replace(/\n/g, '<br>')}</p>` : '<p class="muted">Биографии нет.</p>'}${
                n.notes ? `<p class="muted"><b>Ведущему:</b> ${esc(n.notes)}</p>` : ''
              }\
              ${(n.tags || []).length ? `<p class="small">${n.tags.map(t => `<span class="tag">${esc(t)}</span>`).join(' ')}</p>` : ''}`
        }\
        
        \
        ${looksHTML(X.st.cur, n)}${relList(X.st.cur)}${(() => {
          const F = favsOf(X.st.cur);
          return F.length ? `<h3>Услуги и долги</h3>${F.map(favRow).join('')}` : '';
        })()}
        \
        ${(() => {
          const S = d.sess.filter(x => X.mentions(x.html, e));
          return S.length
            ? HTM`<h3>В сессиях</h3><p>${S.map(x => `<a href="#" class="lk" data-sopen="${x.id}">${x.n}. ${esc(x.title)}</a>`).join(', ')}\
              </p>`
            : '';
        })()}`;
    }
    const q = normQ(X.st.q.trim()),
      N = d.npcs
        .filter(n => !q || normQ([n.name, n.role, n.faction, ...(n.tags || [])].join(' ')).includes(q))
        .sort((a, b) => (b.deck ? 1 : 0) - (a.deck ? 1 : 0) || a.name.localeCompare(b.name, 'ru'));
    return HTM`<div class="row between"><h2>Персонажи и НИП</h2><span class="row gap"><input class="ch-q" type="search" placeholder="Поиск по имени, роли, меткам" value="${esc(X.st.q)}\
      ">\
      <button type="button" class="btn" data-nnew="1">${icon('plus')}НИП</button></span></div>
      <h3>Персонажи игроков <small class="muted">${X.C.length}</small>\
      </h3><div class="ch-cards">${
        X.C.map(c => card(X.ent('c:' + c.id))).join('') ||
        '<p class="muted">Нет. У персонажа на главной укажи кампанию «' + esc(X.B.name) + '».</p>'
      }</div>
      <h3>НИП <small class="muted">${d.npcs.length}</small>\
      </h3><div class="ch-cards">${N.map(n => card(X.ent('n:' + n.id))).join('') || '<p class="muted">НИП пока нет. Добавь первого кнопкой «НИП» вверху.</p>'}</div>`;
  }
  function rels() {
    const d = X.D(),
      f = X.st.rf;
    return HTM`<div class="row between"><h2>Связи</h2><span class="row gap"><select data-rft><option value="">Все категории</option>${[
      ...new Set(Object.values(X.RT).map(x => x[0])),
    ]
      .map(c => `<option${f === c ? ' selected' : ''}>${c}</option>`)
      .join('')}\
      </select>\
      ${X.st.view === 'list' ? '' : `<label class="chk small" title="НИП одной фракции и ее команда — в общей рамке"><input type="checkbox" data-rgframes${X.st.gframes !== false ? ' checked' : ''}><span>Рамки фракций</span></label><button type="button" class="btn ghost sm" data-rshare="1" title="Картинка карты без скрытых связей и НИП — в окно игроков">${icon('u-show')}Показать игрокам</button>`}\
      <button type="button" class="btn ghost sm" data-rview="${X.st.view === 'list' ? 'map' : 'list'}">${X.st.view === 'list' ? 'Карта' : 'Список'}</button>\
      <button type="button" class="btn" data-rnew="1">${icon('plus')}Связь</button></span></div>
      ${
        X.st.view === 'list'
          ? HTM`${
              d.rels
                .filter(r => !f || (X.RT[r.type] || X.RT.knows)[0] === f)
                .map(r =>
                  X.st.edit === r.id
                    ? relEd(r)
                    : HTM`<div class="ch-fav"><span><a href="#" class="lk" data-cgo="${r.a}">${esc(X.nm(r.a))}</a> — <a href="#" class="lk" data-cgo="${r.b}">${esc(X.nm(r.b))}</a>\
                      </span><b style="color:${(X.RT[r.type] || X.RT.knows)[2]}">${esc((X.RT[r.type] || X.RT.knows)[1])}${r.label ? ': ' + esc(r.label) : ''}</b>\
                      <small>${r.gm ? 'скрыта' : ''}</small><span class="muted">${esc(r.note || '')}</span><button type="button" class="x" data-redit="${r.id}">${icon('wizard')}\
                      </button>\
                      </div>`
                )
                .join('') || '<p class="muted">Связей нет.</p>'
            }`
          : HTM`<div class="ch-g"><canvas></canvas></div><div class="row gap"><span class="muted small">Карточки можно таскать мышью. Щелчок открывает карточку, колесо мыши приближает и отдаляет.</span>\
            <span class="sp"></span><button type="button" class="btn ghost sm" data-rlay="1">Разложить заново</button><button type="button" class="btn ghost sm" \
            data-rpng="1">${icon('export')}PNG</button>\
            </div><div class="ch-leg">${Object.entries(X.RT)
              .filter(([k]) => d.rels.some(r => r.type === k))
              .map(([, v]) => `<span><i style="background:${v[2]}"></i>${v[1]}</span>`)
              .join('')}</div>`
      }`;
  }
  function hier() {
    const d = X.D();
    const tree = (o, pid) => {
      const K = o.nodes.filter(n => (n.parent || '') === pid);
      return K.length
        ? HTM`<ul>${K.map(n => {
            const e = n.holder ? X.ent(n.holder) : null,
              ed = X.st.edit === n.id;
            return HTM`<li><div class="ch-hn${n.hidden ? ' hid' : ''}">${
              ed
                ? HTM`<input data-of="${o.id}|${n.id}|title" value="${esc(n.title)}" placeholder="Должность">${X.entSel(
                    `of="${o.id}|${n.id}|holder"`,
                    n.holder,
                    { empty: '— никто —' }
                  )}<label class="chk small">\
                  <input type="checkbox" data-of="${o.id}|${n.id}|hidden"${n.hidden ? ' checked' : ''}><span>Игрокам «неизвестно»</span>\
                  </label><span class="row"><button type="button" class="x" data-odone="1">${icon('check')}</button><button type="button" class="x" data-odel="${o.id}|${n.id}\
                  ">${icon('delete')}</button>\
                  </span>`
                : HTM`${X.av(e)}<span><small>${esc(n.title)}</small><b>${
                    e ? `<a href="#" class="lk" data-cgo="${e.ref}">${esc(e.name)}</a>` : '<i class="muted">не занято</i>'
                  }\
                  </b>${n.hidden ? '<small class="muted">для игроков: неизвестно</small>' : ''}</span>\
                  <span class="row"><button type="button" class="x" data-oedit="${n.id}" title="Изменить">${icon('wizard')}</button>\
                  <button type="button" class="x" data-okid="${o.id}|${n.id}" title="Подчиненный">${icon('plus')}</button></span>`
            }\
              </div>${tree(o, n.id)}</li>`;
          }).join('')}\
          </ul>`
        : '';
    };
    return HTM`<div class="row between"><h2>Иерархия</h2><button type="button" class="btn" data-onew="1">${icon('plus')}Организация</button>\
      </div><p class="muted small">Дерево должностей: глава, заместители, подчиненные. Должность можно скрыть от игроков («неизвестно»).</p>
      ${
        d.orgs
          .map(
            o =>
              HTM`<section class="ch-org"><div class="row between"><input class="ch-on" data-of="${o.id}||name" value="${esc(o.name)}">\
                <span class="row gap"><button type="button" class="btn ghost sm" data-okid="${o.id}|">${icon('plus')}Должность наверху</button>\
                <button type="button" class="x" data-orm="${o.id}">${icon('delete')}</button></span></div><div class="ch-tree">${tree(o, '')}</div>\
                </section>`
          )
          .join('') || '<p class="muted">Организаций нет.</p>'
      }`;
  }
  function crews() {
    const d = X.D();
    if (X.st.cur && X.st.cur.startsWith('g:')) {
      const g = d.crews.find(x => 'g:' + x.id === X.st.cur);
      if (!g) {
        X.st.cur = null;
        return crews();
      }
      const ed = X.st.edit === X.st.cur;
      return HTM`<button type="button" class="btn ghost sm" data-cback="1">← Все команды</button><div class="ch-hero">${X.av(X.ent(X.st.cur), 'xl')}<div>${
        ed ? `<input class="ch-on" data-gf="name" value="${esc(g.name)}">` : `<h2>${esc(g.name)}</h2>`
      }\
        <div \
        class="row gap">\
        <button type="button" class="btn ghost sm" data-gimg="1">${icon('import')}Эмблема</button><button type="button" class="btn danger sm" data-gdel="1">${icon('delete')}\
        </button>\
        </div></div></div>
        <label class="f">Описание<textarea rows="3" data-gf="desc">${esc(g.desc || '')}</textarea>\
        </label><h3>Состав <small class="muted">${g.members.length}</small></h3><div class="ch-cards sm">${g.members
          .map(m => `<div class="ch-rel">${card(X.ent(m))}<button type="button" class="x" data-gmx="${m}">×</button></div>`)
          .join('')}\
        </div>${X.entSel('gmadd', '', { empty: '+ добавить в команду', kind: ['pc', 'npc'] })}
        \
        <label class="f">Заметки (цели, ресурсы, напряжение внутри)<textarea rows="3" data-gf="notes">${esc(g.notes || '')}</textarea>\
        </label>${relList(X.st.cur)}${(() => {
          const F = favsOf(X.st.cur);
          return F.length ? `<h3>Услуги и долги</h3>${F.map(favRow).join('')}` : '';
        })()}`;
    }
    return HTM`<div class="row between"><h2>Команды</h2><button type="button" class="btn" data-gnew="1">${icon('plus')}Команда</button>\
      </div><p class="muted small">Отряд игроков, банда, гильдия, ячейка — группа со своим составом, связями и долгами.</p>\
      <div class="ch-cards">${d.crews.map(g => card(X.ent('g:' + g.id))).join('') || '<p class="muted">Команд нет.</p>'}</div>`;
  }
  function favs() {
    const L = favsOf();
    const open = L.filter(f => ['open', 'called', 'disputed'].includes(f.status)),
      done = L.filter(f => !open.includes(f));
    return HTM`<div class="row between"><h2>Услуги и долги</h2><button type="button" class="btn" data-fnew="1">${icon('plus')}Услуга</button>\
      </div><p class="muted small">Кто кому должен и за что: от мелкой услуги до долга жизни.</p>
      <h3>Открытые <small class="muted">${open.length}</small>\
      </h3>${open.map(favRow).join('') || '<p class="muted">Открытых услуг и долгов пока нет. Добавь первую кнопкой «Услуга».</p>'}${
        done.length ? `<h3>Закрытые</h3>${done.map(favRow).join('')}` : ''
      }`;
  }
  // ---------- доска ведущего: сюжетные нити по статусам и заметки ----------
  const TS = { seed: 'Зерно', active: 'Активна', dormant: 'Спит', resolved: 'Закрыта' };
  function plan() {
    const d = X.D();
    return HTM`<div class="row between"><h2>Доска ведущего</h2><span class="row gap"><button type="button" class="btn" data-tnew="1">${icon('plus')}Нить</button>\
      <button type="button" class="btn ghost" data-snote="1">${icon('plus')}Заметка</button></span></div><p class="muted small">Сюжетные нити по статусам (перетаскивай \
      карточку в другую колонку) и заметки. Игрокам не показывается.</p>
      <div class="ch-board">${Object.entries(TS)
        .map(
          ([k, n]) =>
            HTM`<section class="ch-col" data-tdrop="${k}"><h4>${n} <small class="muted">${d.threads.filter(x => x.status === k).length}</small>\
              </h4>${d.threads
                .filter(x => x.status === k)
                .map(x =>
                  X.st.edit === x.id
                    ? HTM`<div class="ch-ed-box"><input data-thf="${x.id}|title" value="${esc(x.title)}"><label class="f">Напряжение 0–5<input type="range" min="0" max="5" data-thf="${x.id}\
                      |tension" \
                      value="${x.tension || 0}">\
                      </label><textarea rows="3" data-thf="${x.id}|text" placeholder="Что происходит, что дальше">${esc(x.text || '')}</textarea>\
                      <textarea rows="3" data-thf="${x.id}|goalsTxt" placeholder="Цели, по одной в строке">${esc((x.goals || []).map(g => g.t).join('\n'))}</textarea>\
                      <input data-thf="${x.id}|giver" value="${esc(x.giver || '')}" placeholder="Кто поручил"><input data-thf="${x.id}|reward" value="${esc(x.reward || '')}\
                      " \
                      placeholder="Награда">\
                      <div class="row gap">${X.entSel(`thref="${x.id}"`, '', { empty: '+ кто вовлечен' })}</div><p class="small">${(
                        x.refs || []
                      )
                        .map(
                          r =>
                            `<span class="tag">${esc(X.nm(r))} <button type="button" class="x" data-threfx="${x.id}|${r}">×</button></span>`
                        )
                        .join(' ')}\
                      </p>\
                      ${X.clues.edit(x)}<div class="row gap"><button type="button" class="btn sm" data-thdone="1">Готово</button><button type="button" class="btn danger sm" data-thdel="${x.id}\
                      ">Удалить</button>\
                      </div></div>`
                    : HTM`<div class="ch-th" draggable="true" data-thdrag="${x.id}"><b>${esc(x.title)}</b>${
                        x.tension
                          ? `<span class="ch-tn" title="Напряжение">${'▮'.repeat(x.tension)}${'▯'.repeat(5 - x.tension)}</span>`
                          : ''
                      }\
                      <p>${esc((x.text || '').slice(0, 160))}</p>${
                        (x.goals || []).length
                          ? HTM`<ul class="ch-goals">${x.goals
                              .map(
                                (g, i) =>
                                  HTM`<li><label class="chk small"><input type="checkbox" data-thgoal="${x.id}|${i}"${g.done ? ' checked' : ''}><span${g.done ? ' class="muted"' : ''}>${esc(g.t)}\
                                    </span>\
                                    </label></li>`
                              )
                              .join('')}\
                            </ul>\
                            <small class="muted">Целей выполнено: ${x.goals.filter(g => g.done).length} из ${x.goals.length}</small>`
                          : ''
                      }\
                      ${X.clues.card(x)}${x.giver ? `<small>Поручил: ${esc(x.giver)}</small>` : ''}${x.reward ? `<small>Награда: ${esc(x.reward)}</small>` : ''}${
                        (x.refs || []).length ? `<small>${x.refs.map(r => esc(X.nm(r))).join(', ')}</small>` : ''
                      }\
                      <button \
                      type="button" class="x" data-thedit="${x.id}">${icon('wizard')}</button>\
                      </div>`
                )
                .join('')}\
              </section>`
        )
        .join('')}\
      </div>
      \
      <h3>Заметки</h3>\
      <div class="ch-notes">${
        d.notes
          .map(
            (x, i) =>
              HTM`<div class="ch-note" style="--nc:${x.color || '#34d6c8'}">${
                x.gms
                  ? `<small class="muted" title="Заметка с экрана ведущего (Ctrl+G); правка здесь снимет оформление">${esc(GMS_NOTE[x.gms] || 'Экран ведущего')}</small>`
                  : ''
              }<textarea rows="4" data-sn="${i}" aria-label="${esc(x.gms ? GMS_NOTE[x.gms] || 'Заметка' : 'Заметка')}">${esc(x.text || '')}</textarea>\
                <span class="row gap">${['#34d6c8', '#7ad1ff', '#9b8cff', '#4cc98a', '#8fb8ff']
                  .map(c => `<button type="button" class="ch-nc" style="background:${c}" data-snc="${i}|${c}"></button>`)
                  .join('')}\
                <span \
                class="sp">\
                </span><button type="button" class="x" data-snx="${i}">×</button></span></div>`
          )
          .join('') || '<p class="muted">Заметок нет.</p>'
      }\
      </div>`;
  }
  // ---------- линии и завесы ----------
  function lines() {
    const d = X.D();
    const CAT = [
      'Насилие над детьми',
      'Сексуальное насилие',
      'Пытки',
      'Жестокость к животным',
      'Суицид и самоповреждение',
      'Расизм и травля',
      'Насекомые и пауки',
      'Телесный ужас',
      'Психические расстройства',
      'Наркотики и зависимости',
      'Беременность и роды',
      'Утопление и удушье',
      'Огонь и ожоги',
      'Тюрьма и заточение',
      'Религиозная тематика',
      'Откровенные сцены',
    ];
    const L = d.lines,
      line = L.filter(x => x.kind === 'line'),
      veil = L.filter(x => x.kind === 'veil');
    const row = x =>
      HTM`<div class="ch-fav"><span>${esc(x.topic)}</span><b>${x.kind === 'line' ? 'Линия' : 'Завеса'}</b><small class="muted">${x.who ? esc(x.who) : 'анонимно'}\
        </small>\
        <span class="muted">${esc(x.note || '')}</span><button type="button" class="x" data-lvx="${x.id}">×</button></div>`;
    return HTM`<h2>Границы стола</h2><p class="muted">Линия — этого не будет в игре. Завеса — может случиться, но за кадром. Имя игрока указывать не обязательно.</p>
      <div class="grid3">\
      <label class="f">Тема<input data-lvt list="lvcat" placeholder="тема своими словами или из списка"><datalist id="lvcat">${CAT.map(c => `<option>${c}</option>`).join('')}\
      </datalist>\
      </label><label class="f">Что это<select data-lvk><option value="line">Линия — не показывать вообще</option><option value="veil">Завеса — только за кадром</option>\
      </select></label><label class="f">Кто попросил (необязательно)<input data-lvw placeholder="анонимно"></label>\
      </div>\
      <label class="f">Пояснение<input data-lvn></label><button type="button" class="btn sm" data-lvadd="1">${icon('plus')}Добавить</button>
      <h3>Линии \
      <small class="muted">${line.length}</small>\
      </h3>${line.map(row).join('') || '<p class="muted">Линий пока нет: добавь первую полем выше.</p>'}<h3>Завесы <small class="muted">${veil.length}</small>\
      </h3>${veil.map(row).join('') || '<p class="muted">Завес пока нет: добавь первую полем выше.</p>'}
      <p><button type="button" class="btn ghost sm" data-lvshow="1">${icon('vision')}Показать \
      список игрокам</button>\
      </p>`;
  }
  // ---------- генераторы: свои таблицы с весами ----------
  function gen() {
    const d = X.D();
    return HTM`<div class="row between"><h2>Генераторы</h2><button type="button" class="btn" data-gtnew="1">${icon('plus')}Таблица</button>\
      </div><p class="muted small">Свои случайные таблицы: имена, слухи, погода, встречи. Строка «3 | Волки» выпадает в 3 раза чаще.</p>
      ${
        d.gens
          .map(
            (g, i) =>
              HTM`<section class="ch-org"><div class="row between"><input class="ch-on" data-gtn="${i}" value="${esc(g.name)}">\
                <span class="row gap"><button type="button" class="btn sm" data-gtroll="${i}">${icon('dice')}Бросить</button>\
                <button type="button" class="btn ghost sm" data-gtroll3="${i}">×3</button>\
                <button type="button" class="x" data-gtx="${i}">${icon('delete')}</button></span></div><textarea rows="5" data-gtr="${i}" placeholder="по строке на вариант; \
                вес через «|»">${esc(g.rows || '')}</textarea>${
                  g.last ? `<p class="ch-gres">${g.last.map(esc).join('<br>')}</p>` : ''
                }</section>`
          )
          .join('') || '<p class="muted">Таблиц нет.</p>'
      }`;
  }
  function pickRow(rows) {
    const R = String(rows || '')
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean)
      .map(s => {
        const m = s.match(/^(\d+(?:\.\d+)?)\s*\|\s*(.+)$/);
        return m ? [Number(m[1]), m[2]] : [1, s];
      });
    const tot = R.reduce((a, r) => a + r[0], 0);
    if (!tot) return '—';
    let x = Math.random() * tot;
    for (const r of R) {
      x -= r[0];
      if (x <= 0) return r[1];
    }
    return R[R.length - 1][1];
  }
  return { over, sess, time, cast, rels, hier, crews, favs, plan, lines, gen, pickRow };
}
export { makeViews };
