import { G$ } from './reg.js';
// Мост к главному процессу. В обычном браузере (для проверки) — заглушка на localStorage.
(function () {
  if (window.api && window.api.desktop) return;
  const LS = 'forge:';
  const get = (k, d) => {
    try {
      const v = localStorage.getItem(LS + k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  };
  const set = (k, v) => {
    try {
      localStorage.setItem(LS + k, JSON.stringify(v));
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
  };
  const BUILTIN = ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e'];
  const sysCache = {};
  async function loadSys(id) {
    if (sysCache[id]) return sysCache[id];
    const u = get('usys', {});
    if (u[id]) return (sysCache[id] = u[id]);
    const r = await fetch('systems/' + id + '/system.json');
    let j = await r.json();
    // сеттинг поверх другой системы: шаблоны, кубы и прочее берутся у основы, свои поля замещают
    if (j.base) {
      const b = await loadSys(j.base);
      j = { ...b, ...j, lib: undefined };
    }
    return (sysCache[id] = j);
  }
  // пример персонажа (Сартас) подкладывается только в браузерной заглушке — для тестов; в приложение он не входит
  async function seed() {
    if (get('seeded', false)) return;
    try {
      const r = await fetch('samples/sartas.json');
      if (r.ok) {
        const c = await r.json();
        // отметка — вместе с записью: страница, закрытая посреди загрузки примера, загрузит его в следующий раз
        if (get('seeded', false)) return;
        const all = get('chars', {});
        all[c.id] = c;
        set('chars', all);
        set('seeded', true);
      }
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
  }
  // автокопии заглушки
  const bakAll = () => get('bak', []) || [];
  function bakPut(kind) {
    const store = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS + 'kv:')) store[k.slice(LS.length + 3)] = get(k.slice(LS.length), null);
    }
    const data = {
        app: 'VTT Workshop',
        kind: 'backup',
        created: new Date().toISOString(),
        chars: Object.values(get('chars', {})),
        templates: Object.values(get('tpl', {})),
        fragments: get('frag', []),
        store,
      },
      d = new Date(),
      z = n => String(n).padStart(2, '0'),
      stamp = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
    let name = kind + '-' + stamp + '.json',
      L = bakAll();
    // две копии в одну секунду: имя не повторяется
    for (let n = 2; L.some(x => x.name === name); n++) name = kind + '-' + stamp + '-' + n + '.json';
    L.push({ name, t: Date.now(), size: JSON.stringify(data).length, auto: kind === 'auto', data });
    const cut = () => {
      const a = L.filter(x => x.auto),
        p = L.filter(x => !x.auto);
      L = [...a.slice(-10), ...p.slice(-3)].sort((x, y) => x.t - y.t);
    };
    cut();
    for (;;) {
      try {
        localStorage.setItem(LS + 'bak', JSON.stringify(L));
        break;
      } catch (e) {
        if (L.length <= 1) return null;
        L.shift();
      }
    }
    return name;
  }
  const pickFile = accept =>
    new Promise(res => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = accept;
      i.onchange = () => res(i.files[0] || null);
      i.click();
    });
  // звук ведущего в браузере: файлы лежат в IndexedDB (localStorage для них мал), ссылка idb:<id>
  const idb = (mode, fn) =>
    new Promise((res, rej) => {
      const o = indexedDB.open('forge-audio', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('files');
      o.onerror = () => rej(o.error);
      o.onsuccess = () => {
        const tx = o.result.transaction('files', mode),
          r = fn(tx.objectStore('files'));
        tx.oncomplete = () => res(r && r.result);
        tx.onerror = () => rej(tx.error);
      };
    });
  const pickFiles = accept =>
    new Promise(res => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = accept;
      i.multiple = true;
      i.onchange = () => res([...i.files]);
      i.click();
    });
  window.api = {
    desktop: false,
    async audioPick() {
      const out = [];
      for (const f of await pickFiles('audio/*')) {
        const id = Math.random().toString(36).slice(2, 12);
        await idb('readwrite', s => s.put(f, id));
        out.push({ name: f.name.replace(/\.[a-z0-9]+$/i, ''), src: 'idb:' + id });
      }
      return out;
    },
    async audioUrl(src) {
      if (!String(src).startsWith('idb:')) return src;
      const b = await idb('readonly', s => s.get(src.slice(4)));
      return b ? URL.createObjectURL(b) : '';
    },
    async audioDelete(src) {
      if (String(src).startsWith('idb:')) await idb('readwrite', s => s.delete(src.slice(4)));
      return true;
    },
    // вкладка в новом окне браузера (в приложении — отдельное окно Electron)
    async winOpen(snap) {
      window.open(location.pathname + '?tab=' + encodeURIComponent(JSON.stringify(snap || {})), '_blank', 'width=1320,height=900');
      return true;
    },
    onAppKey() {},
    onFlush() {},
    async dataStale() {
      return false;
    },
    async sysList() {
      const out = [];
      for (const id of BUILTIN) {
        const s = await loadSys(id);
        out.push({
          id: s.id,
          name: s.name,
          version: s.version,
          engine: s.engine,
          base: s.base || '',
          caps: s.caps || [],
          lore: s.lore || [],
          loreRef: s.loreRef || '',
          builtin: true,
        });
      }
      for (const s of Object.values(get('usys', {})))
        out.push({
          id: s.id,
          name: s.name,
          version: s.version,
          engine: s.engine,
          base: s.base || '',
          caps: s.caps || [],
          lore: s.lore || [],
          loreRef: s.loreRef || '',
          builtin: false,
        });
      return out;
    },
    sysGet: loadSys,
    async sysInstall() {
      const f = await pickFile('.json');
      if (!f) return null;
      const j = JSON.parse(await f.text());
      const u = get('usys', {});
      u[j.id] = j;
      set('usys', u);
      return { id: j.id, name: j.name };
    },
    async sysRemove(id) {
      const u = get('usys', {});
      delete u[id];
      set('usys', u);
      return true;
    },
    async charList() {
      await seed();
      return Object.values(get('chars', {}))
        .map(c => ({
          id: c.id,
          name: c.name,
          system: c.system,
          updated: c.updated,
          campaign: c.campaign || '',
          campId: c.campId || '',
          concept: (c.data && c.data.aspects && c.data.aspects[0] && c.data.aspects[0].name) || '',
          peek: (d => ({
            lvl: Array.isArray(d.hist) ? d.hist.length : Number(d.level) || 0,
            cls: Array.isArray(d.hist) ? [...new Set(d.hist.map(h => h && h.cls).filter(Boolean))] : d.cls ? [d.cls] : [],
            race: d.species || d.anc || d.race || (d.origin && d.origin.race) || '',
            pts: Number(d.total) || 0,
            acls: (d.origin && d.origin.cls) || '',
          }))(c.data || {}),
          wiz: !!c.wiz,
          ...(c.netAccess ? { netAccess: c.netAccess } : {}),
          ...(c.pet && c.pet.owner ? { petOf: String(c.pet.owner) } : {}),
        }))
        .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
    },
    async charLoad(id) {
      return get('chars', {})[id] || null;
    },
    async charSave(c) {
      c.updated = new Date().toISOString();
      const all = get('chars', {});
      all[c.id] = c;
      set('chars', all);
      return c.updated;
    },
    async charDelete(id) {
      const all = get('chars', {});
      delete all[id];
      set('chars', all);
      return true;
    },
    async charExport(c) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(c, null, 1)], { type: 'application/json' }));
      a.download = (c.name || 'персонаж') + '.json';
      a.click();
      return a.download;
    },
    async charImport() {
      const f = await pickFile('.json');
      return f ? JSON.parse(await f.text()) : null;
    },
    async fragLoad() {
      return get('frag', []);
    },
    async fragSave(l) {
      set('frag', l);
      return true;
    },
    // картинка по ссылке скачивается только в приложении (главный процесс)
    async imgUrl() {
      return { err: 'скачивание по ссылке — только в приложении' };
    },
    async imgPick() {
      const f = await pickFile('image/*');
      if (!f) return null;
      return await new Promise(r => {
        const fr = new FileReader();
        fr.onload = () => r(fr.result);
        fr.readAsDataURL(f);
      });
    },
    async printPdf() {
      window.print();
      return null;
    },
    async saveDataUrl(name, url) {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      return name;
    },
    // книга правил открывается только в приложении: браузеру файл с диска недоступен. Адрес http(s) (проверки)
    // открывается новой вкладкой; последний вызов запоминается в api.bookLast
    async bookPick() {
      return null;
    },
    async bookPickDir() {
      return null;
    },
    async bookExists(file) {
      return /^(https?|blob):/i.test(String(file || ''));
    },
    // статья книги: в браузере PDF с диска не читается. Проверки (spx1) подставляют window.vttBookArticle — извлечение
    // тем же book-text.js на стороне Node
    async bookArticle(q) {
      return typeof window.vttBookArticle === 'function' ? window.vttBookArticle(q) : null;
    },
    async bookArticles(list) {
      return typeof window.vttBookArticles === 'function' ? window.vttBookArticles(list) : {};
    },
    async bookOpen(file, page, opt) {
      if (opt && opt.only) return false;
      this.bookLast = { file, page };
      if (!/^(https?|blob):/i.test(String(file || ''))) return false;
      window.open(String(file).split('#')[0] + '#page=' + Math.max(1, Math.round(Number(page) || 1)), '_blank');
      return true;
    },
    async saveText(name, text) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      a.download = name;
      a.click();
      return name;
    },
    // пакетный импорт: несколько файлов или папка (webkitdirectory), как file:openTexts в main.js
    async openTexts(exts, dir, max) {
      const L = await new Promise(res => {
        const i = document.createElement('input');
        i.type = 'file';
        i.multiple = true;
        if (dir) i.webkitdirectory = true;
        else i.accept = exts.map(e => '.' + e).join(',');
        i.onchange = () => res([...i.files]);
        i.click();
      });
      if (!L.length) return null;
      const ok = new RegExp('\\.(' + exts.join('|') + ')$', 'i'),
        lim = max || 200;
      const want = dir ? L.filter(f => ok.test(f.name)) : L;
      const files = [];
      // метка порядка байтов в начале файла снимается
      const noBom = t => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);
      for (const f of want.slice(0, lim))
        files.push(ok.test(f.name) ? { name: f.name, text: noBom(await f.text()) } : { name: f.name, err: 'формат не распознан' });
      return { files, over: Math.max(0, want.length - lim), other: L.length - want.length };
    },
    async openText(exts) {
      const f = await pickFile(exts.map(e => '.' + e).join(','));
      return f ? { name: f.name, text: (await f.text()).replace(/^\ufeff/, '') } : null;
    },
    async hbList() {
      return [];
    },
    async assetJson(rel) {
      return (await fetch(rel)).json();
    },
    async icoList() {
      return { base: '', icons: get('icons', []) };
    },
    async icoImport() {
      const fs = await new Promise(res => {
        const i = document.createElement('input');
        i.type = 'file';
        i.accept = 'image/*';
        i.multiple = true;
        i.onchange = () => res([...i.files]);
        i.click();
      });
      const l = get('icons', []);
      for (const f of fs) {
        const d = await new Promise(r => {
          const fr = new FileReader();
          fr.onload = () => r(fr.result);
          fr.readAsDataURL(f);
        });
        l.push({ id: Math.random().toString(36).slice(2), file: d, cat: 'Свои', name: f.name.replace(/\.[a-z]+$/i, '') });
      }
      set('icons', l);
      return { added: fs.length, total: l.length };
    },
    async icoUpdate(id, p) {
      const l = get('icons', []),
        i = l.find(x => x.id === id);
      if (i) Object.assign(i, p);
      set('icons', l);
      return i;
    },
    async icoDelete(id) {
      set(
        'icons',
        get('icons', []).filter(x => x.id !== id)
      );
      return true;
    },
    async icoClear() {
      set('icons', []);
      return true;
    },
    async hbOpen() {
      G$.toast('Папка своих правил есть только в приложении');
      return null;
    },
    async netGet(url) {
      const r = await fetch(url);
      if (!r.ok) throw new Error('Ответ ' + r.status);
      return await r.text();
    },
    async kvGet(k, d) {
      return get('kv:' + k, d ?? null);
    },
    async kvSet(k, v) {
      if (v === null || v === undefined) localStorage.removeItem('forge:kv:' + k);
      else set('kv:' + k, v);
      return true;
    },
    // оглавление и части одной операцией (main.js kv:parts; здесь без журнала — localStorage пишется сразу)
    async kvParts(key, o = {}) {
      let n = 0;
      for (const [id, v] of Object.entries(o.put || {})) (set('kv:' + key + '-' + id, v), n++);
      if (o.ix) {
        const ix = { ...o.ix, parts: [...(o.ix.parts || [])] };
        if (o.merge) {
          const gone = new Set([...(o.gone || []), ...(o.del || [])]),
            disk = get('kv:' + key, null);
          if (disk && Array.isArray(disk.parts))
            for (const id of disk.parts) if (!ix.parts.includes(id) && !gone.has(id)) ix.parts.push(id);
        }
        set('kv:' + key, ix);
        n++;
      }
      for (const id of o.del || []) (localStorage.removeItem('forge:kv:' + key + '-' + id), n++);
      return n;
    },
    // связанные записи (main.js data:tx): персонажи и ключи хранилища
    async dataTx(ops = []) {
      const out = [];
      for (const o of ops)
        if (o && o.char) out.push({ id: o.char.id, updated: await this.charSave(o.char), rev: Number(o.char.rev) || 0 });
        else if (o && typeof o.kv === 'string') await this.kvSet(o.kv, o.v);
      return out;
    },
    async backupMake() {
      const d = {
        app: 'VTT Workshop',
        kind: 'backup',
        created: new Date().toISOString(),
        chars: Object.values(get('chars', {})),
        templates: Object.values(get('tpl', {})),
        fragments: get('frag', []),
      };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' }));
      a.download = 'VTT Workshop копия.json';
      a.click();
      return a.download;
    },
    async backupRestore() {
      const f = await pickFile('.json');
      if (!f) return null;
      const j = JSON.parse(await f.text());
      if (j.kind !== 'backup') throw new Error('Это не резервная копия');
      const all = get('chars', {});
      (j.chars || []).forEach(c => (all[c.id] = c));
      set('chars', all);
      const t = get('tpl', {});
      (j.templates || []).forEach(x => (t[x.id] = x));
      set('tpl', t);
      return { chars: (j.chars || []).length, tpls: (j.templates || []).length };
    },
    // автокопии в браузере: тот же вид, что у копии (плюс хранилища kv), лежат в localStorage «forge:bak», остаются последние 10;
    // при нехватке места старые убираются раньше
    async bakList() {
      return bakAll()
        .map(b => ({ name: b.name, size: b.size, t: b.t, auto: b.auto }))
        .sort((a, b) => b.t - a.t);
    },
    async bakAuto() {
      return bakPut('auto');
    },
    async bakRestoreFile(name) {
      const b = bakAll().find(x => x.name === name);
      if (!b) throw new Error('Нет такой копии');
      const j = b.data;
      bakPut('before-restore');
      const all = get('chars', {});
      (j.chars || []).forEach(c => (all[c.id] = c));
      set('chars', all);
      const t = get('tpl', {});
      (j.templates || []).forEach(x => (t[x.id] = x));
      set('tpl', t);
      if (Array.isArray(j.fragments)) set('frag', j.fragments);
      for (const [k, v] of Object.entries(j.store || {})) set('kv:' + k, v);
      return { chars: (j.chars || []).length, tpls: (j.templates || []).length, tplSkip: 0 };
    },
    async bakOpenDir() {
      return null;
    },
    // история версий персонажа — отдельно от самого персонажа
    async histGet(id) {
      return get('hist:' + id, []) || [];
    },
    async histAdd(id, v) {
      const L = (get('hist:' + id, []) || []).filter(x => x && x.j);
      if (!(L.length && L[L.length - 1].j === v.j && v.kind !== 'manual')) L.push(v);
      set('hist:' + id, L.slice(-30));
      return L.slice(-30);
    },
    async histDel(id, verId) {
      const L = (get('hist:' + id, []) || []).filter(x => x && x.j && x.id !== verId);
      if (L.length) set('hist:' + id, L);
      else localStorage.removeItem(LS + 'hist:' + id);
      return L;
    },
    async histSet(id, list) {
      if (!Array.isArray(list) || !list.length) localStorage.removeItem(LS + 'hist:' + id);
      else set('hist:' + id, list.slice(-30));
      return true;
    },
    // масштаб окна: в браузере его нет — интерфейс берет запасной путь (CSS zoom)
    async zoom() {
      return null;
    },
    async tplList() {
      return Object.values(get('tpl', {}));
    },
    async tplSave(t) {
      const a = get('tpl', {});
      a[t.id] = t;
      set('tpl', a);
      return true;
    },
    async tplDelete(id) {
      const a = get('tpl', {});
      delete a[id];
      set('tpl', a);
      return true;
    },
    async tplExport(t) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(t, null, 1)], { type: 'application/json' }));
      a.download = (t.name || 'шаблон') + '.vttsheet.json';
      a.click();
      return a.download;
    },
    async tplImport() {
      const f = await pickFile('.json');
      return f ? JSON.parse(await f.text()) : null;
    },
    async printPaper() {
      window.print();
      return true;
    },
    async dataDir() {
      return 'память браузера';
    },
    // установленные шрифты: в браузере — через Local Font Access, если он разрешен, иначе пусто
    async fonts() {
      try {
        if (!window.queryLocalFonts) return [];
        return [...new Set((await window.queryLocalFonts()).map(f => f.family))].sort((a, b) => a.localeCompare(b));
      } catch (e) {
        return [];
      }
    },
    async openData() {
      return null;
    },
    // в браузере обновлений нет: приложение — сама страница
    async checkUpdate() {
      return { error: 'проверка обновлений есть только в установленном приложении' };
    },
    async downloadUpdate() {
      return { error: 'обновление есть только в установленном приложении' };
    },
    async installUpdate() {
      return { error: 'обновление есть только в установленном приложении' };
    },
    onUpdProgress() {
      return () => {};
    },
  };
})();
