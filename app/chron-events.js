import { G$ } from './reg.js';
import { $, askText, esc, toast, uid, askOk } from './util.js';
import { Table } from './table.js';
import { Campaign } from './campaign.js';
// Хроника: обработчики — перетаскивание нитей, нажатия, ввод и изменения полей во всех разделах
// VTT Workshop © Sardor Isakhodjaev. Вынесено из chron.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeEvents(X) {
  X.root.ondragstart = e => {
    const t = e.target.closest('[data-thdrag]');
    if (t) e.dataTransfer.setData('text/thread', t.dataset.thdrag);
  };
  X.root.ondragover = e => {
    if (e.target.closest('[data-tdrop]')) e.preventDefault();
  };
  X.root.ondrop = e => {
    const c = e.target.closest('[data-tdrop]'),
      id = e.dataTransfer.getData('text/thread');
    if (!c || !id) return;
    e.preventDefault();
    const x = X.D().threads.find(y => y.id === id);
    if (x) {
      x.status = c.dataset.tdrop;
      X.save();
      X.draw();
    }
  };
  X.root.onclick = async e => {
    if (X.tools.some(T => T.click(e, X.D()))) return;
    const b = e.target.closest('button,[data-cgo]');
    if (!b) return;
    const ds = b.dataset,
      d = X.D();
    if (ds.cs) {
      X.sec = ds.cs;
      X.st.cur = null;
      X.st.edit = null;
      return X.draw();
    }
    if (ds.cgo) {
      const [k, id] = ds.cgo.split(':');
      if (k === 'c') {
        return G$.go('char', { charId: id, tab: 'chron', char: null });
      }
      X.sec = k === 'g' ? 'crews' : 'cast';
      X.st.cur = ds.cgo;
      return X.draw();
    }
    if (ds.cback) {
      X.st.cur = null;
      X.st.edit = null;
      return X.draw();
    }
    // сессии
    if (ds.snew) {
      const n = d.sess.reduce((m, x) => Math.max(m, x.n || 0), 0) + 1;
      const x = {
        id: uid(),
        n,
        title: 'Сессия ' + n,
        date: new Date().toISOString().slice(0, 10),
        status: 'planned',
        min: 0,
        html: '',
        gm: '',
      };
      d.sess.push(x);
      X.st.cur = x.id;
      X.save();
      return X.draw();
    }
    if (ds.sopen) {
      X.st.cur = ds.sopen;
      return X.draw();
    }
    if (ds.sworld) {
      const x = d.sess.find(y => y.id === X.st.cur),
        w = await worldDate();
      if (!w) return toast('У кампании нет общего календаря: включи «общий календарь» у персонажа (блок «Журнал и время»)', 'bad');
      x.world = w;
      X.save();
      return X.draw();
    }
    if (ds.sstart) {
      const x = d.sess.find(y => y.id === X.st.cur);
      x.status = 'playing';
      x.t0 = Date.now();
      if (!x.world) x.world = (await worldDate()) || '';
      X.save();
      toast('Сессия идет, время считается');
      return X.draw();
    }
    if (ds.sstop) {
      const x = d.sess.find(y => y.id === X.st.cur);
      if (x.t0) x.min = (x.min || 0) + (Date.now() - x.t0) / 60000;
      x.t0 = null;
      x.status = 'played';
      X.save();
      toast('Сессия сыграна: ' + X.dur(x.min));
      return X.draw();
    }
    if (ds.sdel) {
      if (!(await askOk('Удалить сессию и ее итоги?'))) return;
      d.sess = d.sess.filter(y => y.id !== X.st.cur);
      X.B.chron.sess = d.sess;
      X.st.cur = null;
      X.save();
      return X.draw();
    }
    if (ds.sfmt) {
      const ed = $('.ch-ed', X.root);
      ed.focus();
      const k = ds.sfmt;
      if (k === 'h3') document.execCommand('formatBlock', false, 'h3');
      else if (k === 'ul') document.execCommand('insertUnorderedList');
      else document.execCommand(k);
      return;
    }
    // таймлайн
    if (ds.enew) {
      const x = { id: uid(), date: '', title: 'Событие', text: '', refs: [], gm: false, order: (d.events.length + 1) * 10 };
      d.events.push(x);
      X.st.edit = x.id;
      X.save();
      return X.draw();
    }
    if (ds.eedit) {
      X.st.edit = ds.eedit;
      return X.draw();
    }
    if (ds.edone) {
      X.st.edit = null;
      return X.draw();
    }
    if (ds.edel) {
      d.events.splice(
        d.events.findIndex(x => x.id === ds.edel),
        1
      );
      X.st.edit = null;
      X.save();
      return X.draw();
    }
    if (ds.emove) {
      const [id, dir] = ds.emove.split('|'),
        L = [...d.events].sort((a, b) => (a.order || 0) - (b.order || 0)),
        i = L.findIndex(x => x.id === id),
        j = i + Number(dir);
      if (j < 0 || j >= L.length) return;
      [L[i].order, L[j].order] = [L[j].order, L[i].order];
      X.save();
      return X.draw();
    }
    if (ds.erefx) {
      const [id, ref] = ds.erefx.split('|'),
        x = d.events.find(y => y.id === id);
      x.refs = x.refs.filter(r => r !== ref);
      X.save();
      return X.draw();
    }
    // НИП
    if (ds.nnew) {
      const x = {
        id: uid(),
        name: 'Новый НИП',
        role: '',
        faction: '',
        status: 'alive',
        tags: [],
        bio: '',
        notes: '',
        gm: true,
        looks: [],
      };
      d.npcs.push(x);
      X.st.cur = 'n:' + x.id;
      X.st.edit = 'n:' + x.id;
      X.save();
      return X.draw();
    }
    if (ds.nedit) {
      X.st.edit = X.st.cur;
      return X.draw();
    }
    if (ds.ndone) {
      X.st.edit = null;
      return X.draw();
    }
    if (ds.ndel) {
      if (!(await askOk('Удалить НИП вместе с его связями?'))) return;
      const id = X.st.cur.slice(2);
      d.npcs = d.npcs.filter(x => x.id !== id);
      X.B.chron.npcs = d.npcs;
      X.B.chron.rels = d.rels.filter(r => r.a !== X.st.cur && r.b !== X.st.cur);
      X.st.cur = null;
      X.st.edit = null;
      X.save();
      return X.draw();
    }
    if (ds.ntable) {
      const n = d.npcs.find(x => 'n:' + x.id === X.st.cur),
        L = n.looks || [],
        img = (L.find(l => l.id === n.look) || L[0] || {}).img || '';
      const sc = await Table.addExternal({ name: n.name, img, hidden: !!n.gm, hp: { v: 0, max: 0 }, npcRef: X.B.id + ':' + n.id });
      return toast(`На столе: сцена «${sc}»${n.gm ? ', токен скрыт от игроков' : ''}`);
    }
    if (ds.nlore) {
      const n = d.npcs.find(x => 'n:' + x.id === X.st.cur);
      let pg = X.B.pages.find(p => p.title.toLowerCase() === n.name.toLowerCase());
      if (!pg) {
        const cat = X.B.cats.find(c => /персонаж|нип|npc|люди/i.test(c)) || X.B.cats[0] || 'Заметки';
        pg = {
          id: uid(),
          title: n.name,
          cat,
          html: n.bio ? `<p>${esc(n.bio).replace(/\n/g, '<br>')}</p>` : '<p></p>',
          tags: ['НИП'],
          img: (n.looks || [])[0] ? n.looks[0].img : '',
          gm: !!n.gm,
          updated: X.now(),
        };
        X.B.pages.push(pg);
        X.save();
        toast('Страница создана в лоре');
      }
      return G$.go('lore', { loreBook: X.B.id, lorePage: pg.id });
    }
    if (ds.nshow) {
      const n = d.npcs.find(x => 'n:' + x.id === X.st.cur),
        rv = n.reveal || {},
        on = k => rv[k] !== false,
        L = n.looks || [],
        img = (L.find(l => l.id === n.look) || L[0] || {}).img || '';
      Table.handout({
        title: on('name') ? n.name : 'Незнакомец',
        img: on('img') ? img : '',
        html: [
          on('role') && n.role ? `<p><b>${esc(n.role)}</b></p>` : '',
          on('faction') && n.faction ? `<p>${esc(n.faction)}</p>` : '',
          on('status') && n.status && n.status !== 'alive' ? `<p>${X.NS[n.status]}</p>` : '',
          on('bio') && n.bio ? `<p>${esc(n.bio).replace(/\n/g, '<br>')}</p>` : '',
        ].join(''),
      });
      return toast('Показано игрокам: только отмеченные поля');
    }
    if (ds.ndeck) {
      const n = d.npcs.find(x => 'n:' + x.id === ds.ndeck);
      n.deck = !n.deck;
      X.save();
      return X.draw();
    }
    if (ds.lkadd) {
      const owner = ownerOf(ds.lkadd);
      const img = await api.imgPick();
      if (!img) return;
      const L = (owner.looks = owner.looks || []);
      const name = await askText('Название облика', L.length ? 'Облик ' + (L.length + 1) : 'Обычный');
      const l = { id: uid(), name: name || 'Облик', img };
      L.push(l);
      owner.look = l.id;
      await X.saveOwner(ds.lkadd);
      return X.draw();
    }
    if (ds.lkset) {
      const [r, id] = ds.lkset.split('|'),
        o = ownerOf(r);
      o.look = id;
      if (r.startsWith('c:')) o.portrait = (o.looks.find(l => l.id === id) || {}).img || o.portrait;
      await X.saveOwner(r);
      toast('Облик выбран');
      return X.draw();
    }
    if (ds.lkdel) {
      const [r, id] = ds.lkdel.split('|'),
        o = ownerOf(r);
      o.looks = o.looks.filter(l => l.id !== id);
      if (o.look === id) o.look = (o.looks[0] || {}).id;
      await X.saveOwner(r);
      return X.draw();
    }
    // связи
    if (ds.rnew) {
      const E = X.ents();
      if (E.length < 2) return toast('Нужно хотя бы два персонажа или НИП', 'bad');
      const x = {
        id: uid(),
        a: ds.rnew !== '1' ? ds.rnew : E[0].ref,
        b: (E.find(y => y.ref !== (ds.rnew !== '1' ? ds.rnew : E[0].ref)) || E[1]).ref,
        type: 'knows',
        label: '',
        note: '',
        gm: false,
      };
      d.rels.push(x);
      X.st.edit = x.id;
      X.save();
      return X.draw();
    }
    if (ds.redit) {
      X.st.edit = ds.redit;
      return X.draw();
    }
    if (ds.rdone) {
      X.st.edit = null;
      return X.draw();
    }
    if (ds.rdel) {
      X.B.chron.rels = d.rels.filter(r => r.id !== ds.rdel);
      X.st.edit = null;
      X.save();
      return X.draw();
    }
    if (ds.rview) {
      X.st.view = ds.rview;
      return X.draw();
    }
    if (ds.rshare) return X.st._share && X.st._share() ? toast('Карта связей — в окне игроков') : toast('Окно игроков недоступно', 'bad');
    if (ds.rpng) {
      const cv = $('.ch-g canvas', X.root);
      if (cv) {
        const f = await api.saveDataUrl(
          X.B.name + ' — связи.png',
          cv.toDataURL('image/png'),
          G$.SaveDirs ? G$.SaveDirs.where('chron', { camp: X.B.name }) : null
        );
        if (f) toast('Сохранено: ' + f);
      }
      return;
    }
    if (ds.rlay) {
      d.pos = {};
      X.save();
      return X.draw();
    }
    // иерархия
    if (ds.onew) {
      const x = { id: uid(), name: 'Новая организация', nodes: [{ id: uid(), title: 'Глава', holder: '', hidden: false, parent: '' }] };
      d.orgs.push(x);
      X.save();
      return X.draw();
    }
    if (ds.okid) {
      const [oid, pid] = ds.okid.split('|'),
        o = d.orgs.find(x => x.id === oid);
      o.nodes.push({ id: uid(), title: 'Должность', holder: '', hidden: false, parent: pid });
      X.save();
      return X.draw();
    }
    if (ds.odel) {
      const [oid, nid] = ds.odel.split('|'),
        o = d.orgs.find(x => x.id === oid);
      const rm = new Set([nid]);
      let g = true;
      while (g) {
        g = false;
        o.nodes.forEach(n => {
          if (rm.has(n.parent) && !rm.has(n.id)) {
            rm.add(n.id);
            g = true;
          }
        });
      }
      o.nodes = o.nodes.filter(n => !rm.has(n.id));
      X.save();
      return X.draw();
    }
    if (ds.oedit) {
      X.st.edit = ds.oedit;
      return X.draw();
    }
    if (ds.odone) {
      X.st.edit = null;
      return X.draw();
    }
    if (ds.orm) {
      if (!(await askOk('Удалить организацию?'))) return;
      X.B.chron.orgs = d.orgs.filter(x => x.id !== ds.orm);
      X.save();
      return X.draw();
    }
    // команды
    if (ds.gnew) {
      const x = { id: uid(), name: 'Новая команда', desc: '', img: '', members: [], notes: '' };
      d.crews.push(x);
      X.st.cur = 'g:' + x.id;
      X.st.edit = X.st.cur;
      X.save();
      return X.draw();
    }
    if (ds.gimg) {
      const g = d.crews.find(x => 'g:' + x.id === X.st.cur);
      const img = await api.imgPick();
      if (img) {
        g.img = img;
        X.save();
        X.draw();
      }
      return;
    }
    if (ds.gmx) {
      const g = d.crews.find(x => 'g:' + x.id === X.st.cur);
      g.members = g.members.filter(m => m !== ds.gmx);
      X.save();
      return X.draw();
    }
    if (ds.gdel) {
      if (!(await askOk('Удалить команду?'))) return;
      X.B.chron.crews = d.crews.filter(x => 'g:' + x.id !== X.st.cur);
      X.st.cur = null;
      X.st.edit = null;
      X.save();
      return X.draw();
    }
    // услуги
    if (ds.fnew) {
      const E = X.ents();
      if (E.length < 2) return toast('Нужно хотя бы два персонажа или НИП', 'bad');
      const x = {
        id: uid(),
        debtor: E[0].ref,
        creditor: E[1].ref,
        level: 'minor',
        status: 'open',
        what: '',
        date: new Date().toISOString().slice(0, 10),
        gm: false,
      };
      d.favs.push(x);
      X.st.edit = x.id;
      X.save();
      return X.draw();
    }
    if (ds.fedit) {
      X.st.edit = ds.fedit;
      return X.draw();
    }
    if (ds.fdone) {
      X.st.edit = null;
      return X.draw();
    }
    if (ds.fdel) {
      X.B.chron.favs = d.favs.filter(x => x.id !== ds.fdel);
      X.st.edit = null;
      X.save();
      return X.draw();
    }
    if (ds.tnew) {
      const x = { id: uid(), title: 'Новая нить', status: 'seed', tension: 0, text: '', refs: [] };
      d.threads.push(x);
      X.st.edit = x.id;
      X.save();
      return X.draw();
    }
    if (ds.thedit) {
      X.st.edit = ds.thedit;
      return X.draw();
    }
    if (ds.thdone) {
      X.st.edit = null;
      return X.draw();
    }
    if (ds.thdel) {
      X.B.chron.threads = d.threads.filter(x => x.id !== ds.thdel);
      X.st.edit = null;
      X.save();
      return X.draw();
    }
    if (ds.threfx) {
      const [id, r] = ds.threfx.split('|'),
        x = d.threads.find(y => y.id === id);
      x.refs = x.refs.filter(y => y !== r);
      X.save();
      return X.draw();
    }
    if (ds.snote) {
      d.notes.push({ text: '', color: '#34d6c8' });
      X.save();
      return X.draw();
    }
    if (ds.snc) {
      const [i, c] = ds.snc.split('|');
      d.notes[i].color = c;
      X.save();
      return X.draw();
    }
    if (ds.snx) {
      d.notes.splice(Number(ds.snx), 1);
      X.save();
      return X.draw();
    }
    if (ds.lvadd) {
      const t = $('[data-lvt]', X.root).value.trim();
      if (!t) return toast('Укажи тему', 'bad');
      d.lines.push({
        id: uid(),
        topic: t,
        kind: $('[data-lvk]', X.root).value,
        who: $('[data-lvw]', X.root).value.trim(),
        note: $('[data-lvn]', X.root).value.trim(),
      });
      X.save();
      return X.draw();
    }
    if (ds.lvx) {
      X.B.chron.lines = d.lines.filter(x => x.id !== ds.lvx);
      X.save();
      return X.draw();
    }
    if (ds.lvshow) {
      Table.handout({
        title: 'Границы стола',
        img: '',
        html: `<p><b>Линии</b> (не будет в игре): ${
          d.lines
            .filter(x => x.kind === 'line')
            .map(x => esc(x.topic))
            .join(', ') || 'нет'
        }</p><p><b>Завесы</b> (только за кадром): ${
          d.lines
            .filter(x => x.kind === 'veil')
            .map(x => esc(x.topic))
            .join(', ') || 'нет'
        }</p>`,
      });
      return toast('Список показан игрокам, без имен');
    }
    if (ds.gtnew) {
      d.gens.push({ name: 'Новая таблица', rows: '' });
      X.save();
      return X.draw();
    }
    if (ds.gtx) {
      if (!(await askOk('Удалить таблицу?'))) return;
      d.gens.splice(Number(ds.gtx), 1);
      X.save();
      return X.draw();
    }
    if (ds.gtroll || ds.gtroll3) {
      const i = Number(ds.gtroll || ds.gtroll3),
        g = d.gens[i];
      g.last = Array.from({ length: ds.gtroll3 ? 3 : 1 }, () => X.pickRow(g.rows));
      X.save();
      return X.draw();
    }
    if (ds.nimg) {
      const n = d.npcs.find(x => 'n:' + x.id === X.st.cur);
      const img = await api.imgPick();
      if (img) {
        n.looks = n.looks || [];
        const l = { id: uid(), name: 'Обычный', img };
        n.looks.push(l);
        n.look = l.id;
        X.save();
        X.draw();
      }
    }
  };
  X.root.oninput = e => {
    const t = e.target,
      ds = t.dataset,
      d = X.D();
    if (X.tools.some(T => T.input(t, d))) return;
    let x;
    if (ds.sf) {
      x = d.sess.find(y => y.id === X.st.cur);
      x[ds.sf] = ds.sf === 'min' ? Number(t.value) * 60 || 0 : t.value;
      return X.save();
    }
    if (ds.ef) {
      const [id, k] = ds.ef.split('|');
      x = d.events.find(y => y.id === id);
      x[k] = t.type === 'checkbox' ? t.checked : t.value;
      return X.save();
    }
    if (ds.thf) {
      const [id, k] = ds.thf.split('|');
      x = d.threads.find(y => y.id === id);
      if (k === 'goalsTxt') {
        const old = x.goals || [];
        x.goals = t.value
          .split('\n')
          .map(v => v.trim())
          .filter(Boolean)
          .map(v => ({ t: v, done: (old.find(o => o.t === v) || {}).done || false }));
        return X.save();
      }
      x[k] = k === 'tension' ? Number(t.value) : t.value;
      return X.save();
    }
    if (ds.thgoal) {
      const [id, i] = ds.thgoal.split('|'),
        x = d.threads.find(y => y.id === id);
      x.goals[i].done = t.checked;
      X.save();
      return X.draw();
    }
    if (ds.sn) {
      d.notes[ds.sn].text = t.value;
      return X.save();
    }
    if (ds.gtn) {
      d.gens[ds.gtn].name = t.value;
      return X.save();
    }
    if (ds.gtr) {
      d.gens[ds.gtr].rows = t.value;
      return X.save();
    }
    if (ds.nrv) {
      x = d.npcs.find(y => 'n:' + y.id === X.st.cur);
      (x.reveal = x.reveal || {})[ds.nrv] = t.checked;
      return X.save();
    }
    if (ds.nf) {
      x = d.npcs.find(y => 'n:' + y.id === X.st.cur);
      x[ds.nf] =
        t.type === 'checkbox'
          ? t.checked
          : ds.nf === 'tags'
            ? t.value
                .split(',')
                .map(s => s.trim())
                .filter(Boolean)
            : t.value;
      return X.save();
    }
    if (ds.rf) {
      const [id, k] = ds.rf.split('|');
      x = d.rels.find(y => y.id === id);
      x[k] = t.type === 'checkbox' ? t.checked : t.value;
      return X.save();
    }
    if (ds.of) {
      const [oid, nid, k] = ds.of.split('|'),
        o = d.orgs.find(y => y.id === oid);
      if (!nid) {
        o[k] = t.value;
        return X.save();
      }
      x = o.nodes.find(y => y.id === nid);
      x[k] = t.type === 'checkbox' ? t.checked : t.value;
      return X.save();
    }
    if (ds.gf) {
      x = d.crews.find(y => 'g:' + y.id === X.st.cur);
      x[ds.gf] = t.value;
      return X.save();
    }
    if (ds.ff) {
      const [id, k] = ds.ff.split('|');
      x = d.favs.find(y => y.id === id);
      x[k] = t.type === 'checkbox' ? t.checked : t.value;
      return X.save();
    }
    if (t.classList.contains('ch-q')) {
      X.st.q = t.value;
      const p = t.selectionStart;
      X.draw();
      const n = $('.ch-q', X.root);
      if (n) {
        n.focus();
        n.setSelectionRange(p, p);
      }
    }
  };
  X.root.onchange = e => {
    const t = e.target,
      ds = t.dataset,
      d = X.D();
    if (t.tagName === 'SELECT' || t.type === 'checkbox' || t.type === 'date') {
      X.root.oninput(e);
    }
    if (ds.eref && t.value) {
      const x = d.events.find(y => y.id === ds.eref);
      if (!x.refs.includes(t.value)) x.refs.push(t.value);
      X.save();
      return X.draw();
    }
    if (ds.thref && t.value) {
      const x = d.threads.find(y => y.id === ds.thref);
      x.refs = [...new Set([...(x.refs || []), t.value])];
      X.save();
      return X.draw();
    }
    if (ds.gmadd && t.value) {
      const g = d.crews.find(y => 'g:' + y.id === X.st.cur);
      if (!g.members.includes(t.value)) g.members.push(t.value);
      X.save();
      return X.draw();
    }
    if (ds.rgframes !== undefined) {
      X.st.gframes = t.checked;
      return X.draw();
    }
    if (ds.rft !== undefined) {
      X.st.rf = t.value;
      return X.draw();
    }
    if (ds.tft !== undefined) {
      X.st.tf = t.value;
      return X.draw();
    }
    if (ds.rf || ds.ff || ds.of || ds.sf === 'status') X.draw();
  };
  // текущая дата общего календаря кампании (kv cal:<название>) в формате системы первого персонажа
  async function worldDate() {
    const sh = (await api.kvGet('cal:' + X.B.id, null)) || (await api.kvGet('cal:' + X.B.name, null));
    if (!sh) return '';
    const sys = X.C[0] ? await api.sysGet(X.C[0].system) : null;
    Campaign.bind(sys || {}, { calendar: sh }, () => {}, false);
    try {
      return Campaign.fmt(sh, true);
    } catch (e) {
      return '';
    }
  }
  function ownerOf(ref) {
    const [k, id] = ref.split(':');
    return k === 'c' ? X.C.find(c => c.id === id) : X.D().npcs.find(n => n.id === id);
  }
  return { ownerOf };
}
export { makeEvents };
