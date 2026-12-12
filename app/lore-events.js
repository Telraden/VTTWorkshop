import { Icons } from './icons.js';
import { Rules } from './rules.js';
import { $, $$, HTM, askText, clone, esc, icon, toast, uid, askOk } from './util.js';
import { Table } from './table.js';
import { G$ } from './reg.js';
import { Secrets } from './lore-secrets.js';
// Лор: обработчики — нажатия, перетаскивание страниц и книг, ввод и изменения полей
// VTT Workshop © Sardor Isakhodjaev. Вынесено из lore.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeEvents(X) {
  // наведение на [[ссылку]] показывает начало страницы, не уходя со своей (как превью в Obsidian)
  let pvT = null;
  const pvHide = () => {
    clearTimeout(pvT);
    const o = $('#lkPv');
    if (o) o.remove();
  };
  X.root.onmouseover = e => {
    const a = e.target.closest('a[data-lk]');
    if (!a || a.closest('[contenteditable="true"]')) return;
    clearTimeout(pvT);
    pvT = setTimeout(() => {
      const f = X.findAny(X.book(), a.dataset.lk);
      pvHide();
      const r = a.getBoundingClientRect(),
        d = document.createElement('div');
      d.id = 'lkPv';
      d.className = 'lk-pv';
      if (!f) d.innerHTML = HTM`<b>${esc(a.dataset.lk)}</b><p class="muted small">Такой страницы еще нет. Щелкни, чтобы создать.</p>`;
      else {
        const t = X.plain(f.p.html);
        d.innerHTML = HTM`${f.p.img ? `<img src="${esc(f.p.img)}" alt="">` : ''}<b>${esc(f.p.title)}</b>${f.p.cat ? ` <small class="muted">${esc(f.p.cat)}</small>` : ''}${
          f.b !== X.book() ? ` <small class="muted">· ${esc(f.b.name)}</small>` : ''
        }<p>${esc(t.slice(0, 320))}${t.length > 320 ? '…' : t ? '' : '<span class="muted">Страница пока пустая.</span>'}</p>`;
      }
      document.body.appendChild(d);
      const w = d.offsetWidth,
        h = d.offsetHeight;
      d.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
      d.style.top = (r.bottom + h + 12 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    }, 350);
  };
  X.root.onmouseout = e => {
    if (e.target.closest('a[data-lk]')) pvHide();
  };
  X.root.onclick = async e => {
    pvHide();
    if (e.target.closest('[data-lico]')) {
      const bk = X.book();
      return Icons.pick(v => {
        if (v) bk.icon = v;
        else delete bk.icon;
        X.persist();
        X.draw();
      });
    }
    if (e.target.closest('[data-lhome]')) {
      X.st.home = true;
      return X.draw();
    }
    {
      const lo = e.target.closest('[data-lopen]');
      if (lo) {
        if (lo.dataset.lopen === 'lore') {
          X.st.home = false;
          const L = X.lastOf(X.book());
          X.st.cat = L.cat;
          return X.go(L.page);
        }
        X.st.camps = !X.st.camps;
        return X.draw();
      }
    }
    // узел-сирота в списке под графом
    const gp = e.target.closest('[data-lgp]');
    if (gp) {
      e.preventDefault();
      const [bid, pid] = gp.dataset.lgp.split('|');
      return X.openAt(bid, pid);
    }
    const lg = e.target.closest('[data-lgo]');
    if (lg) {
      e.preventDefault();
      X.st.book = lg.dataset.lgo;
      X.st.home = X.st.home === true && (X.book() || {}).kind === 'setting' ? 'set' : false;
      X.st.camps = false;
      X.st.cat = '';
      // книга открывается там, где ее оставили: последняя страница и раздел
      if (!X.st.home) {
        const L = X.lastOf(X.book());
        X.st.cat = L.cat;
        return X.go(L.page);
      }
      return X.go(null);
    }
    // узкий экран: от страницы обратно к списку
    if (e.target.closest('[data-lback]')) return X.go(null);
    const lp2 = e.target.closest('[data-lp2]');
    if (lp2) {
      e.preventDefault();
      return X.go(X.book().pages.find(x => x.id === lp2.dataset.lp2));
    }
    const a = e.target.closest('[data-lk]');
    if (a) {
      e.preventDefault();
      const b = X.book(),
        f = X.findAny(b, a.dataset.lk);
      if (!f) {
        const p = X.newPage(b, a.dataset.lk.trim());
        return X.go(p, true);
      }
      if (f.b !== b) {
        X.st.book = f.b.id;
        X.st.home = false;
        X.st.cat = '';
      }
      return X.go(f.p);
    }
    const t = e.target.closest('button');
    if (!t) return;
    const b = X.book(),
      p = X.page();
    if (t.dataset.lnew) {
      const cur = X.book(),
        set = cur && (cur.kind === 'setting' ? cur : X.parentOf(cur));
      const box = Rules.modal(
        HTM`<h2>Создать</h2><div class="sgrid tiles"><button type="button" class="sys" data-mk="setting">${icon('map')}<b>Новый мир</b>\
          <small>Мир: места, народы, боги, история. Внутри можно вести кампании.</small></button>${
            set
              ? HTM`<button type="button" class="sys" data-mk="campaign" data-mkp="${set.id}">${icon('journal')}<b>Кампания в «${esc(set.name)}»</b>\
                <small>Сессии, персонажи, квесты. Ссылки на страницы мира работают.</small></button>`
              : ''
          }\
          <button \
          type="button" class="sys" data-mk="campaign">${icon('journal')}<b>Кампания без мира</b>\
          <small>Отдельная книга кампании. Мир можно выбрать позже.</small></button></div>`,
        'wide'
      );
      box.onclick = ev => {
        const m = ev.target.closest('[data-mk]');
        if (!m) return;
        $('#mdl').remove();
        const nb = X.newBook(m.dataset.mk, m.dataset.mkp);
        X.st.book = nb.id;
        X.st.home = false;
        X.st.cat = '';
        X.st.page = null;
        X.draw();
      };
      return;
    }
    if (t.dataset.lnb) {
      const nb = X.newBook(t.dataset.lnb, t.dataset.lpar);
      X.st.book = nb.id;
      X.st.home = false;
      X.st.cat = '';
      return X.go(null);
    }
    if (t.dataset.lbook) return X.go(null);
    if (t.dataset.lgraph) {
      X.st.graph = t.dataset.lgraph === '1';
      return X.draw();
    }
    if (t.dataset.lsecopen) return openSecret(b, p, t.dataset.lsecopen);
    if (t.dataset.lsechide) {
      Secrets.setOpen(p, t.dataset.lsechide, false);
      const un = Secrets.unlogReveal(X.db.books, b, t.dataset.lsechide);
      X.persist();
      toast('Секрет снова скрыт от игроков' + (un ? '; запись о нем убрана из итогов сессии' : ''));
      return X.draw();
    }
    if (t.dataset.lcat !== undefined) {
      X.st.cat = t.dataset.lcat;
      return X.draw();
    }
    {
      const fo = e.target.closest('[data-lfold]');
      if (fo) {
        const id = fo.dataset.lfold;
        X.st.fold.has(id) ? X.st.fold.delete(id) : X.st.fold.add(id);
        return X.draw();
      }
    }
    if (t.dataset.lp) return X.go(b.pages.find(x => x.id === t.dataset.lp));
    if (t.dataset.ltbl) {
      X.st.tbl.on = t.dataset.ltbl === '1';
      if (X.st.tbl.on) ((X.st.graph = false), (X.st.edit = false));
      return X.draw();
    }
    if (t.dataset.ltsort) {
      const k = t.dataset.ltsort;
      X.st.tbl.dir = X.st.tbl.sort === k ? -X.st.tbl.dir : 1;
      X.st.tbl.sort = k;
      return X.draw();
    }
    if (t.dataset.ltplsave && p) {
      const ed = $('.lr-ed', X.root),
        name = await askText('Название шаблона', p.title || 'Шаблон');
      if (!name) return;
      if (ed) Secrets.store(p, ed);
      (b.tpls = b.tpls || []).push({ id: uid(), name, ptype: p.ptype || '', html: Secrets.expand(p, 'edit') });
      X.persist();
      toast(`Шаблон «${name}» сохранен: он в списке «Шаблон» у страниц этой книги`);
      return X.draw();
    }
    if (t.dataset.lfadd && p) {
      if (!api.fileAdd) return toast('Вложения работают в приложении для Windows', 'bad');
      const L = (await api.fileAdd()) || [],
        ok = L.filter(f => f && f.ref),
        bad = L.filter(f => f && f.err);
      if (ok.length) {
        p.files = [...(p.files || []), ...ok.map(f => ({ n: String(f.n || 'файл'), ref: f.ref, size: Number(f.size) || 0 }))];
        p.updated = new Date().toISOString();
        X.persist();
        X.draw();
      }
      if (bad.length) toast('Не прикреплено: ' + bad.map(f => f.err).join('; '), 'bad');
      return;
    }
    if (t.dataset.lfdel && p) {
      (p.files || []).splice(Number(t.dataset.lfdel), 1);
      if (!p.files.length) delete p.files;
      X.persist();
      return X.draw();
    }
    if (t.dataset.lfopen) {
      if (!api.fileOpen) return toast('Вложения открываются в приложении для Windows', 'bad');
      const r = await api.fileOpen(t.dataset.lfopen);
      if (r) toast('Не открылось: ' + r, 'bad');
      return;
    }
    if (t.dataset.lnp) return X.go(X.newPage(b), true);
    if (t.dataset.lnpin) {
      const par = b.pages.find(x => x.id === t.dataset.lnpin);
      const n = X.newPage(b, 'Новая страница', par.cat);
      n.parent = par.id;
      X.persist();
      return X.go(n, true);
    }
    if (t.dataset.ledit) {
      X.st.edit = t.dataset.ledit === '1';
      return X.draw();
    }
    if (t.dataset.ldup) {
      const n = { ...clone(p), id: uid(), title: p.title + ' (копия)', updated: new Date().toISOString() };
      b.pages.push(n);
      X.persist();
      return X.go(n, true);
    }
    if (t.dataset.ldel) {
      // записка партии — в корзину записок (party-notes.js), ее можно вернуть со всеми правами
      if (p.own && G$.PNotes) {
        if (!(await askOk(`Удалить записку «${p.title}»? Она уйдет в корзину записок на столе.`, 'Удалить'))) return;
        G$.PNotes.trash(b, p);
        return X.go(null);
      }
      if (!(await askOk(`Удалить страницу «${p.title}»?`))) return;
      b.pages = b.pages.filter(x => x !== p);
      X.persist();
      return X.go(null);
    }
    if (t.dataset.limg) {
      const img = await api.imgPick();
      if (img) {
        p.img = img;
        X.persist();
        X.draw();
      }
      return;
    }
    if (t.dataset.limgx) {
      p.img = '';
      X.persist();
      return X.draw();
    }
    if (t.dataset.lshow) {
      // игрокам — без закрытых секретов и без ссылок
      const hid = Secrets.count(p).closed;
      Table.handout({
        title: p.title,
        img: p.img,
        html: p.gm ? '' : X.linkify(b, Secrets.expand(p, 'players')).replace(/<a [^>]*>([^<]*)<\/a>/g, '$1'),
      });
      return toast(
        p.gm
          ? 'Показана только картинка: страница помечена «только ведущему»'
          : 'Отправлено в окно игроков' + (hid ? `; закрытых секретов не видно: ${hid}` : '')
      );
    }
    if (t.dataset.lfmt) {
      const ed = $('.lr-ed', X.root);
      ed.focus();
      const k = t.dataset.lfmt;
      if (k === 'bold' || k === 'italic') document.execCommand(k);
      if (k === 'h3') document.execCommand('formatBlock', false, 'h3');
      if (k === 'ul') document.execCommand('insertUnorderedList');
      if (k === 'quote') document.execCommand('formatBlock', false, 'blockquote');
      if (k === 'secret') toast(Secrets.toggle(ed) === 'on' ? 'Блок стал секретом: игроки его не увидят' : 'Секрет снят');
      if (k === 'clear') {
        document.execCommand('removeFormat');
        document.execCommand('formatBlock', false, 'p');
      }
      if (k === 'link') {
        const sl = window.getSelection(),
          rng = sl.rangeCount ? sl.getRangeAt(0).cloneRange() : null,
          sel = String(sl || '').trim();
        const n = sel || (await askText('Название страницы для ссылки'));
        if (n) {
          ed.focus();
          if (rng) {
            sl.removeAllRanges();
            sl.addRange(rng);
          }
          document.execCommand('insertText', false, `[[${n}]]`);
        }
      }
      if (k === 'image') {
        const img = await api.imgPick();
        if (img) {
          ed.focus();
          document.execCommand('insertHTML', false, `<img src="${img}" alt="">`);
        }
      }
      Secrets.store(p, ed);
      p.updated = new Date().toISOString();
      X.persist();
      return;
    }
    if (t.dataset.lhist) {
      const hi = (X.st.hi ?? 0) + Number(t.dataset.lhist),
        pg =
          b.pages.find(x => x.id === (X.st.hist || [])[hi]) || X.db.books.flatMap(x => x.pages).find(x => x.id === (X.st.hist || [])[hi]);
      if (!pg) return;
      X.st.hi = hi;
      // страница из другой книги: сначала переключить книгу, иначе откроется обзор
      const owner = X.db.books.find(x => x.pages.includes(pg));
      if (owner && owner.id !== X.st.book) {
        X.st.book = owner.id;
        X.st.home = false;
      }
      return X.go(pg, false, true);
    }
    if (t.dataset.lmark && p) {
      b.marks = b.marks || [];
      b.marks = b.marks.includes(p.id) ? b.marks.filter(x => x !== p.id) : [...b.marks, p.id];
      X.persist();
      return X.draw();
    }
    if (t.dataset.lbm) {
      const pg = b.pages.find(x => x.id === t.dataset.lbm);
      return pg && X.go(pg);
    }
    if (t.dataset.lnpc) {
      e.preventDefault && e.preventDefault();
      return G$.go('chron', { chronBook: b.id, chronSec: 'cast', chronCur: 'n:' + t.dataset.lnpc });
    }
    if (t.dataset.lchron) return G$.go('chron', { chronBook: t.dataset.lchron });
    if (t.dataset.lch) {
      return G$.go('char', { charId: t.dataset.lch, tab: 'sheet', char: null });
    }
    if (t.dataset.lexp === 'json') {
      await api.saveText(
        `${b.name}.vttlore.json`,
        JSON.stringify({ format: 'vtt-lore', ...b }, null, 1),
        G$.SaveDirs ? G$.SaveDirs.where('lore', { camp: b.name }) : null
      );
      return;
    }
    // одна страница или ветка (страница со всеми вложенными) — для ведущего, секреты помечены
    if ((t.dataset.lexp === 'mdpg' || t.dataset.lexp === 'mdbr') && p) {
      await api.saveText(
        `${p.title || 'Страница'}.md`,
        mdBranch(b, p, t.dataset.lexp === 'mdbr'),
        G$.SaveDirs ? G$.SaveDirs.where('lore', { camp: b.name }) : null
      );
      return;
    }
    if (t.dataset.lexp === 'md' || t.dataset.lexp === 'mdp') {
      const pl = t.dataset.lexp === 'mdp';
      await api.saveText(
        `${b.name}${pl ? ' (игрокам)' : ''}.md`,
        mdOf(b, pl),
        G$.SaveDirs ? G$.SaveDirs.where('lore', { camp: b.name }) : null
      );
      return;
    }
    if (t.dataset.limp) {
      const f = await api.openText(['json']);
      if (!f) return;
      try {
        const j = JSON.parse(f.text);
        if (!Array.isArray(j.pages)) throw new Error('нет страниц');
        const nb = {
          id: uid(),
          name: j.name || 'Книга',
          kind: j.kind === 'setting' ? 'setting' : 'campaign',
          desc: j.desc || '',
          cats: j.cats || X.CATS.campaign,
          // страница без названия (чужой или старый файл) получает его, иначе список книги и ссылки падали бы
          pages: j.pages
            .filter(x => x && typeof x === 'object')
            .map(x => ({ ...x, id: x.id || uid(), title: String(x.title || x.name || 'Без названия') })),
        };
        // хроника кампании (сессии, НИП, часы…) и система переносятся вместе с книгой; сеттинг — если он есть здесь
        if (j.chron && typeof j.chron === 'object') nb.chron = j.chron;
        if (j.sys) nb.sys = j.sys;
        if (j.parent && X.db.books.some(k => k.id === j.parent)) nb.parent = j.parent;
        X.scrub(nb);
        X.db.books.push(nb);
        X.persist();
        X.st.book = nb.id;
        X.st.home = false;
        toast('Книга добавлена: ' + nb.name);
        return X.go(null);
      } catch (err) {
        return toast('Не получилось: ' + err.message, 'bad');
      }
    }
    if (t.dataset.lstd) {
      const STD = [
        ['tes', 'The Elder Scrolls'],
        ['wow', 'World of Warcraft'],
        ['touhou', 'Touhou Project'],
        ['dnd', 'D&D: Забытые Королевства'],
        ['pf', 'Pathfinder: Голарион'],
        // кампания: встает внутрь сеттинга World of Warcraft, если он есть
        ['avpp', 'Азерот: в преддверии Пылающего похода — путеводитель АвПП 1.22e (кампания)', 'wow'],
      ];
      const box = Rules.modal(
        HTM`<h2>Справочники миров</h2><p class="muted">Готовые справочники по мирам: люди, места, фракции, боги и события. Здесь можно вернуть удаленный справочник. Свои правки при обновлении сохраняются.</p>${STD.map(
          ([k, n]) =>
            HTM`<label class="chk"><input type="checkbox" value="${k}"${X.db.books.some(x => x.std === k) ? ' disabled' : ' checked'}>\
              <span>${n}${X.db.books.some(x => x.std === k) ? ' — уже есть' : ''}</span></label>`
        ).join('')}\
          <div \
          class="row gap">\
          <button type="button" class="btn" data-lstdok="1">Добавить</button></div>`
      );
      box.onclick = async ev => {
        if (!ev.target.closest('[data-lstdok]')) return;
        const ks = $$('input:checked', box).map(x => x.value);
        let n = 0;
        for (const k of ks) {
          try {
            const j = await api.assetJson('lore/' + k + '.json');
            const par = (STD.find(x => x[0] === k) || [])[2],
              host = par && X.db.books.find(x => x.std === par);
            X.db.books.push({
              id: uid(),
              std: k,
              stdRev: Number(j.rev) || 1,
              name: j.name,
              kind: j.kind || 'setting',
              desc: j.desc,
              cats: j.cats,
              pages: j.pages,
              ...(host ? { parent: host.id } : {}),
            });
            n++;
          } catch (err) {
            /* сбой не мешает работе: остается значение по умолчанию */
          }
        }
        X.persist();
        $('#mdl').remove();
        toast('Добавлено книг: ' + n);
        if (!X.st.book && X.db.books[0]) X.st.book = X.db.books[0].id;
        return X.go(null);
      };
      return;
    }
    if (t.dataset.lbdel) {
      if (
        !(await askOk(
          `Удалить книгу «${b.name}» со всеми страницами? Перед удалением приложение сделает автокопию всех данных — из нее книгу можно вернуть (Настройки, «Автокопии»).`
        ))
      )
        return;
      // книга с хроникой пропадает целиком: свежая автокопия позволяет вернуть ее
      if (api.bakAuto) await api.bakAuto().catch(() => null);
      X.db.books = X.db.books.filter(x => x !== b);
      X.db.books.forEach(x => {
        if (x.parent === b.id) delete x.parent;
      });
      X.persist();
      X.st.book = null;
      X.st.home = true;
      return X.open(X.root);
    }
  };
  // Markdown книги: для ведущего — все страницы, секреты помечены; для игроков — без страниц «только ведущему» и без закрытых секретов
  function mdOf(b, players) {
    const body = x => X.htmlToMd(Secrets.expand(x, players ? 'players' : 'md'));
    return (
      `# ${b.name}\n\n${b.desc || ''}\n\n` +
      b.cats
        .map(c => {
          const ps = b.pages.filter(x => x.cat === c && !(players && x.gm));
          return ps.length ? `## ${c}\n\n` + ps.map(x => `### ${x.title}${x.gm ? ' (ведущему)' : ''}\n\n${body(x)}\n`).join('\n') : '';
        })
        .join('\n')
    );
  }
  // вставить шаблон: в пустую страницу — вместо текста, иначе (после вопроса) в конец; секреты шаблона получают свои id
  async function tplApply(b, p, v) {
    const [kind, id] = [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)],
      T = kind === 'std' ? X.TPL[id] && { name: X.TPL[id][0], html: X.TPL[id][1], ptype: id } : (b.tpls || []).find(x => x.id === id);
    const ed = $('.lr-ed', X.root);
    if (!T || !ed) return;
    const empty = !ed.textContent.trim() && !ed.querySelector('img,table');
    if (!empty && !(await askOk(`Добавить шаблон «${T.name}» в конец страницы?`, 'Добавить'))) return;
    const d = document.createElement('div');
    d.innerHTML = T.html;
    d.querySelectorAll('[data-secret]').forEach(el => (el.dataset.secret = uid()));
    if (empty) ed.innerHTML = d.innerHTML;
    else ed.insertAdjacentHTML('beforeend', d.innerHTML);
    if (T.ptype && !p.ptype && X.PT[T.ptype]) p.ptype = T.ptype;
    Secrets.store(p, ed);
    p.updated = new Date().toISOString();
    X.persist();
    X.draw();
  }
  // страница (и ее вложенные, если ветка): заголовок страницы — «#», вложенные — уровнем ниже
  function mdBranch(b, p, deep) {
    const out = [],
      seen = new Set();
    const one = (x, lvl) => {
      if (seen.has(x.id)) return;
      seen.add(x.id);
      out.push(`${'#'.repeat(Math.min(6, lvl))} ${x.title}${x.gm ? ' (ведущему)' : ''}\n\n${X.htmlToMd(Secrets.expand(x, 'md'), lvl)}\n`);
      if (deep)
        b.pages
          .filter(y => y.parent === x.id)
          .sort((u, v) => (u.order ?? 1e9) - (v.order ?? 1e9) || u.title.localeCompare(v.title, 'ru'))
          .forEach(y => one(y, lvl + 1));
    };
    one(p, 1);
    return out.join('\n');
  }
  // «Открыть секрет»: игрокам он теперь виден, а в итоги текущей или последней сессии кампании пишется «Раскрыто: …»
  function openSecret(b, p, id) {
    const s = Secrets.setOpen(p, id, true);
    if (!s) return;
    const r = Secrets.logReveal(X.db.books, b, p.title, s, id);
    X.persist();
    toast(
      r ? `Секрет открыт. Записано в итоги: «${r.camp.name}», ${r.sess.title}` : 'Секрет открыт. Записать некуда: в кампании нет сессий'
    );
    return X.draw();
  }
  // галочка чек-листа на странице в режиме чтения: номер галочки — тот же в тексте с секретами для правки
  if (X.root._rxc) X.root.removeEventListener('rx-check', X.root._rxc);
  X.root._rxc = e => {
    const p = X.page();
    if (!p || X.st.edit || !e.target.closest('.lr-v')) return;
    const d = document.createElement('div');
    d.innerHTML = Secrets.expand(p, 'edit');
    const li = d.querySelectorAll('li[data-chk]')[e.detail.i];
    if (!li) return;
    li.dataset.chk = e.detail.on ? '1' : '0';
    Secrets.store(p, d);
    p.updated = new Date().toISOString();
    X.persist();
  };
  X.root.addEventListener('rx-check', X.root._rxc);
  X.root.ondragstart = e => {
    const bd = e.target.closest('[data-bdrag]'),
      pd = e.target.closest('[data-pdrag]');
    if (bd) e.dataTransfer.setData('text/plain', 'b:' + bd.dataset.bdrag);
    else if (pd) e.dataTransfer.setData('text/plain', 'p:' + pd.dataset.pdrag);
  };
  // строка дерева: верхняя четверть — поставить выше, нижняя — ниже, середина — вложить внутрь
  const zoneOf = (li, e) => {
    const r = li.getBoundingClientRect(),
      y = (e.clientY - r.top) / Math.max(1, r.height);
    return y < 0.25 ? 'up' : y > 0.75 ? 'dn' : 'in';
  };
  X.root.ondragover = e => {
    const z = e.target.closest('[data-bdrop],[data-cdrop],[data-pdrag]');
    if (!z) return;
    e.preventDefault();
    z.classList.add('dropto');
    if (z.dataset.pdrag) {
      const k = zoneOf(z, e);
      z.classList.toggle('drop-up', k === 'up');
      z.classList.toggle('drop-dn', k === 'dn');
      z.classList.toggle('drop-in', k === 'in');
    }
  };
  X.root.ondragleave = e => {
    const z = e.target.closest('.dropto');
    if (z && !z.contains(e.relatedTarget)) z.classList.remove('dropto', 'drop-up', 'drop-dn', 'drop-in');
  };
  X.root.ondrop = e => {
    const v = e.dataTransfer.getData('text/plain') || '';
    const zone = (() => {
      const li = e.target.closest('[data-pdrag]');
      return li ? zoneOf(li, e) : '';
    })();
    $$('.dropto', X.root).forEach(x => x.classList.remove('dropto', 'drop-up', 'drop-dn', 'drop-in'));
    const b = X.book();
    const bz = e.target.closest('[data-bdrop]'),
      cz = e.target.closest('[data-cdrop]'),
      pz = e.target.closest('[data-pdrag]');
    if (v.startsWith('b:') && bz) {
      e.preventDefault();
      const k = X.db.books.find(x => x.id === v.slice(2));
      if (!k) return;
      if (bz.dataset.bdrop) {
        k.parent = bz.dataset.bdrop;
        toast(`«${k.name}» теперь в мире`);
      } else {
        delete k.parent;
        toast(`«${k.name}» без мира`);
      }
      X.persist();
      return X.draw();
    }
    if (v.startsWith('p:') && b) {
      e.preventDefault();
      const pg = b.pages.find(x => x.id === v.slice(2));
      if (!pg) return;
      if (cz) {
        pg.cat = cz.dataset.cdrop;
        X.persist();
        toast(`«${pg.title}» → ${pg.cat}`);
        return X.draw();
      }
      if (pz && pz.dataset.pdrag !== pg.id) {
        const tg = b.pages.find(x => x.id === pz.dataset.pdrag);
        // страницу нельзя вложить в свою же ветку
        const inside = (() => {
          const seen = new Set();
          for (let x = tg; x && x.parent && !seen.has(x.id); x = b.pages.find(y => y.id === x.parent)) {
            seen.add(x.id);
            if (x.parent === pg.id) return true;
          }
          return false;
        })();
        if (inside) return toast('Страницу нельзя вложить в ее же вложенную страницу', 'bad');
        if (zone === 'in') {
          pg.parent = tg.id;
          X.st.fold.delete(tg.id);
          const n = b.pages.filter(x => x.parent === tg.id && x !== pg).length;
          pg.order = n;
          X.persist();
          toast(`«${pg.title}» теперь внутри «${tg.title}»`);
          return X.draw();
        }
        if (X.st.sort !== 'manual') {
          X.st.sort = 'manual';
        }
        const L = [...b.pages]
          .filter(x => (x.parent || '') === (tg.parent || ''))
          .sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.title.localeCompare(y.title, 'ru'))
          .filter(x => x !== pg);
        if ((pg.parent || '') !== (tg.parent || '')) {
          if (tg.parent) pg.parent = tg.parent;
          else delete pg.parent;
        }
        L.splice(L.indexOf(tg) + (zone === 'dn' ? 1 : 0), 0, pg);
        L.forEach((x, k) => (x.order = k));
        X.persist();
        return X.draw();
      }
    }
  };
  X.root.oninput = X.root.onchange = e => {
    const t = e.target,
      b = X.book(),
      p = X.page();
    // поиск: только при наборе и с задержкой; change при потере фокуса не перерисовывает (иначе съедался щелчок по найденной странице)
    if (t.classList.contains('lr-q')) {
      if (e.type !== 'input') return;
      X.st.q = t.value;
      clearTimeout(X.qT);
      X.qT = setTimeout(() => {
        const n0 = $('.lr-q', X.root),
          pos = n0 ? n0.selectionStart : 0;
        X.draw();
        const n = $('.lr-q', X.root);
        if (n) {
          n.focus();
          n.setSelectionRange(pos, pos);
        }
      }, 200);
      return;
    }
    if (t.dataset.ltt && e.type === 'change') {
      X.st.tbl[t.dataset.ltt] = t.value === '-' ? '' : t.value;
      if (t.dataset.ltt === 'type') X.st.tbl.sort = X.st.tbl.sort.startsWith('f') ? 'title' : X.st.tbl.sort;
      return X.draw();
    }
    if (t.dataset.ltf && b) {
      const [pid, i] = t.dataset.ltf.split('|'),
        x = b.pages.find(y => y.id === pid);
      if (!x) return;
      x.pf = x.pf || {};
      const a = (x.pf[x.ptype || ''] = x.pf[x.ptype || ''] || []);
      a[Number(i)] = t.value;
      x.updated = new Date().toISOString();
      return X.persist();
    }
    if (t.dataset.ltg && b) {
      const x = b.pages.find(y => y.id === t.dataset.ltg);
      if (!x) return;
      x.tags = t.value
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
      x.updated = new Date().toISOString();
      X.persist();
      if (e.type === 'change') X.draw();
      return;
    }
    if (t.dataset.ltpl && p && e.type === 'change') {
      const v = t.value;
      t.value = '';
      return tplApply(b, p, v);
    }
    if (t.dataset.lgf && e.type === 'change') {
      X.st.gf[t.dataset.lgf] = t.type === 'checkbox' ? t.checked : t.value;
      return X.draw();
    }
    if (t.classList.contains('lr-sort') && e.type === 'change') {
      X.st.sort = t.value;
      if (X.st.sort === 'manual') {
        const b2 = X.book();
        [...b2.pages]
          .sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.title.localeCompare(y.title, 'ru'))
          .forEach((x, k) => (x.order = k));
        X.persist();
      }
      return X.draw();
    }
    if (t.classList.contains('lr-book') && e.type === 'change') {
      X.st.book = t.value;
      X.st.home = false;
      X.st.cat = '';
      X.st.page = null;
      return X.draw();
    }
    if (t.dataset.lf === 'parent' && p) {
      if (e.type !== 'change') return;
      if (t.value) p.parent = t.value;
      else delete p.parent;
      X.persist();
      return X.draw();
    }
    if (t.dataset.lpf !== undefined && p) {
      p.pf = p.pf || {};
      const a = (p.pf[p.ptype || ''] = p.pf[p.ptype || ''] || []);
      a[Number(t.dataset.lpf)] = t.value;
      p.updated = new Date().toISOString();
      return X.persist();
    }
    if (t.dataset.lf === 'ptype' && p) {
      if (e.type !== 'change') return;
      p.ptype = t.value;
      X.persist();
      // страница без текста получает шаблон своего типа (НИП, Локация, Сессия)
      const ed = $('.lr-ed', X.root);
      if (X.TPL[p.ptype] && ed && !ed.textContent.trim() && !ed.querySelector('img,table')) return tplApply(b, p, 'std:' + p.ptype);
      return X.draw();
    }
    if (t.dataset.lf && p) {
      const k = t.dataset.lf;
      p[k] =
        k === 'tags'
          ? t.value
              .split(',')
              .map(x => x.trim())
              .filter(Boolean)
          : t.type === 'checkbox'
            ? t.checked
            : t.value;
      p.updated = new Date().toISOString();
      X.persist();
      if (k === 'cat' && e.type === 'change') X.draw();
      return;
    }
    if (t.dataset.lattach && t.value && e.type === 'change') {
      const k = X.db.books.find(x => x.id === t.value);
      if (k) {
        k.parent = t.dataset.lattach;
        X.persist();
        toast(`Кампания «${k.name}» теперь в мире`);
      }
      return X.draw();
    }
    if (t.dataset.lb === 'parent' && b) {
      if (e.type !== 'change') return;
      if (t.value) b.parent = t.value;
      else delete b.parent;
      X.persist();
      return X.draw();
    }
    if (t.dataset.lb === 'name' && b && e.type === 'change' && b.kind === 'campaign')
      setTimeout(() => X.relink().then(() => toast('Название кампании обновлено у персонажей')), 400);
    if (t.dataset.lb && b) {
      const k = t.dataset.lb;
      b[k] =
        k === 'cats'
          ? t.value
              .split(',')
              .map(x => x.trim())
              .filter(Boolean)
          : t.value;
      if (k === 'cats' && !b.cats.length) b.cats = ['Заметки'];
      X.persist();
      if (e.type === 'change' && k !== 'desc') setTimeout(X.draw);
    }
  };
  return {};
}
export { makeEvents };
