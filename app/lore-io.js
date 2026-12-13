import { Rules } from './rules.js';
import { HTM, cleanHTML, esc, icon, toast, uid } from './util.js';
import { Secrets } from './lore-secrets.js';
import { RichEdit } from './rich-edit.js';
// Лор: импорт Markdown (хранилище Obsidian, выгрузка Notion, отдельные файлы) и выгрузка книг архивом .zip
// (Markdown по разделам и вложенности, картинки, файл книги .vttlore.json). Файлы читает и пишет главный процесс
// (main-lore.js, api.loreMdPick / api.loreZipSave); в браузере — выбор файлов полем ввода.
// Секрет в Markdown — выноска «> [!secret]» (так его пишет архив) или цитата «> **Секрет:** …» (файл .md ведущего): при импорте он снова секрет.
// VTT Workshop © Sardor Isakhodjaev

// ---------- Markdown → HTML ----------
const NOTION_ID = /\s+[0-9a-f]{32}$/i;
// название из имени файла: без расширения и без номера Notion в конце
const titleOfFile = rel =>
  decodeURIComponent(
    String(rel || '')
      .split('/')
      .pop()
      .replace(/\.(md|markdown)$/i, '')
  )
    .replace(NOTION_ID, '')
    .trim();
const cleanSeg = s =>
  decodeURIComponent(String(s || ''))
    .replace(NOTION_ID, '')
    .trim();
const safeDec = s => {
  try {
    return decodeURIComponent(s);
  } catch (e) {
    return s;
  }
};
// простой YAML свойств (frontmatter): «ключ: значение», «ключ: [a, b]», список строками «- a»
function frontOf(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { fm: {}, body: md };
  const fm = {};
  let key = '';
  for (const line of m[1].split('\n')) {
    const li = line.match(/^\s+-\s+(.*)$/);
    if (li && key) {
      (fm[key] = Array.isArray(fm[key]) ? fm[key] : []).push(unq(li[1]));
      continue;
    }
    const kv = line.match(/^([\wЀ-ӿ-]+):\s*(.*)$/);
    if (!kv) continue;
    key = kv[1].toLowerCase();
    const v = kv[2].trim();
    fm[key] = /^\[.*\]$/.test(v)
      ? v
          .slice(1, -1)
          .split(',')
          .map(x => unq(x.trim()))
          .filter(Boolean)
      : v === ''
        ? []
        : unq(v);
  }
  return { fm, body: md.slice(m[0].length) };
}
const unq = s => String(s).replace(/^["']|["']$/g, '');
const list = v => (Array.isArray(v) ? v : v ? String(v).split(',') : []).map(x => String(x).trim().replace(/^#/, '')).filter(Boolean);
// строчное оформление: ctx.img(путь) → data:URL или '', ctx.link(путь) → название страницы или ''
function inline(s, ctx) {
  const keep = [];
  const put = h => '\u0000' + (keep.push(h) - 1) + '\u0000';
  s = esc(s)
    // код — первым: внутри него ничего не разбирается
    .replace(/`([^`]+)`/g, (m, c) => put(`<code>${c}</code>`))
    // картинки: ![[файл.png]] (Obsidian) и ![подпись](путь)
    .replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (m, f) => {
      const src = ctx.img(f.trim());
      return src ? put(`<img src="${src}" alt="">`) : put(esc(f));
    })
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, (m, alt, f) => {
      const src = ctx.img(safeDec(f.replace(/&amp;/g, '&')));
      return src ? put(`<img src="${src}" alt="${alt}">`) : alt ? put(alt) : '';
    })
    // ссылки Obsidian [[Страница#заголовок|текст]] → [[Страница|текст]]
    .replace(/\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (m, t, x) =>
      t.trim() ? put(x ? `[[${t.trim()}|${x}]]` : `[[${t.trim()}]]`) : x || ''
    )
    // [текст](адрес): на заметку из импорта — ссылка [[…]], в интернет — обычная ссылка
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, x, href) => {
      const h = href.replace(/&amp;/g, '&');
      if (/^https?:\/\//i.test(h)) return put(`<a href="${esc(h)}">${x}</a>`);
      const t = ctx.link(safeDec(h.split('#')[0]));
      return t ? put(t === x ? `[[${t}]]` : `[[${t}|${x}]]`) : x;
    })
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '<b>$2</b>')
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<i>$2</i>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>')
    .replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[Number(i)]);
}
const LI = /^(\s*)([-*+]|\d+[.)])\s+(?:\[( |x|X)\]\s+)?(.*)$/;
// блоки: заголовки, списки (вложенные, нумерованные, чек-листы), таблицы, цитаты и выноски, код, черта, абзацы
function blocks(lines, ctx) {
  const out = [];
  let i = 0;
  const para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(x => inline(x, ctx)).join('<br>')}</p>`);
    para.length = 0;
  };
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) {
      flush();
      i++;
      continue;
    }
    let m;
    if ((m = l.match(/^\s*(```|~~~)/))) {
      flush();
      const fence = m[1],
        code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) code.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
      flush();
      const n = Math.min(4, m[1].length + 1);
      out.push(`<h${n}>${inline(m[2], ctx)}</h${n}>`);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      flush();
      out.push('<hr>');
      i++;
      continue;
    }
    // <details><summary>…</summary> … </details> — так сворачиваемый блок пишет выгрузка (rich-edit.js toMd)
    if ((m = l.match(/^\s*<details>\s*<summary>(.*)<\/summary>\s*$/i))) {
      flush();
      const inner = [];
      let depth = 1;
      i++;
      while (i < lines.length) {
        if (/^\s*<details>/i.test(lines[i])) depth++;
        if (/^\s*<\/details>\s*$/i.test(lines[i]) && !--depth) break;
        inner.push(lines[i++]);
      }
      i++;
      out.push(
        `<details class="rx-tog" open><summary>${inline(m[1].replace(/<[^>]+>/g, ''), ctx)}</summary><div class="rx-tg-b">${blocks(inner, ctx) || '<p><br></p>'}</div></details>`
      );
      continue;
    }
    if (/^\s*>/.test(l)) {
      flush();
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      const call = q[0].match(/^\[!(\w+)\][+-]?\s*(.*)$/);
      if (call) {
        const head = call[2] ? `<p><b>${inline(call[2], ctx)}</b></p>` : '';
        const body = blocks(q.slice(1), ctx);
        // выноска [!secret] (и [!секрет]) — секрет страницы
        if (/^(secret|секрет)$/i.test(call[1])) out.push(`<div class="lr-sec" data-secret="new">${head}${body || '<p><br></p>'}</div>`);
        else out.push(`<div class="rx-call">${head}${body || '<p><br></p>'}</div>`);
      } else if (/^(\*\*)?Секрет:(\*\*)?\s*/.test(q[0])) {
        q[0] = q[0].replace(/^(\*\*)?Секрет:(\*\*)?\s*/, '');
        out.push(`<div class="lr-sec" data-secret="new">${blocks(q, ctx) || '<p><br></p>'}</div>`);
      } else out.push(`<blockquote>${blocks(q, ctx)}</blockquote>`);
      continue;
    }
    if (l.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      flush();
      const row = s =>
        s
          .trim()
          .replace(/^\||\|$/g, '')
          .split(/(?<!\\)\|/)
          .map(c => inline(c.trim().replace(/\\\|/g, '|'), ctx).replace(/&lt;br&gt;/g, '<br>'));
      const head = row(l);
      i += 2;
      const body = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) body.push(row(lines[i++]));
      out.push(
        `<table class="rx-tbl"><thead><tr>${head.map(c => `<th>${c || '<br>'}</th>`).join('')}</tr></thead><tbody>${body
          .map(r => `<tr>${head.map((_, k) => `<td>${r[k] || '<br>'}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      );
      continue;
    }
    if (LI.test(l)) {
      flush();
      const items = [];
      while (i < lines.length && (LI.test(lines[i]) || (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length))) {
        const mm = lines[i].match(LI);
        if (mm) items.push({ ind: mm[1].replace(/\t/g, '    ').length, ol: /\d/.test(mm[2]), chk: mm[3], text: mm[4] });
        else items[items.length - 1].text += ' ' + lines[i].trim();
        i++;
      }
      out.push(listHtml(items, 0, ctx).html);
      continue;
    }
    para.push(l.trim());
    i++;
  }
  flush();
  return out.join('');
}
// вложенный список по отступам
function listHtml(items, k, ctx) {
  const base = items[k].ind,
    first = items[k],
    tag = first.ol ? 'ol' : 'ul',
    chk = first.chk != null && !first.ol;
  let html = `<${tag}${chk ? ' class="rx-chk"' : ''}>`;
  while (k < items.length && items[k].ind >= base) {
    const it = items[k];
    if (it.ind > base) {
      const sub = listHtml(items, k, ctx);
      html = html.replace(/<\/li>$/, sub.html + '</li>');
      k = sub.k;
      continue;
    }
    html += `<li${chk ? ` data-chk="${/x/i.test(it.chk || '') ? 1 : 0}"` : ''}>${inline(it.text, ctx)}</li>`;
    k++;
  }
  return { html: html + `</${tag}>`, k };
}
// Markdown страницы → { title, html, aliases, tags, gm, ptype, cat, cover }
function mdToPage(rel, md, ctx) {
  const { fm, body } = frontOf(String(md || '').replace(/\r\n?/g, '\n'));
  let title = String(fm.title || '').trim() || titleOfFile(rel),
    lines = body.split('\n');
  // Notion и выгрузка Forge начинают страницу заголовком «# Название»
  const h1 = lines.findIndex(x => x.trim());
  if (h1 >= 0) {
    const m = lines[h1].match(/^#\s+(.*?)\s*$/);
    if (m && (!fm.title || m[1].replace(/\s*\(ведущему\)$/, '') === title)) {
      if (!fm.title) title = m[1].replace(/\s*\(ведущему\)$/, '').trim() || title;
      lines = lines.slice(h1 + 1);
    }
  }
  const html = cleanHTML(blocks(lines, ctx));
  const cover = fm.cover || fm.image || fm.banner;
  return {
    title: title.slice(0, 200) || 'Без названия',
    html,
    aliases: list(fm.aliases || fm.alias).slice(0, 20),
    tags: list(fm.tags || fm.tag).slice(0, 40),
    gm: fm.gm === 'true' || fm.gm === true,
    ptype: String(fm['vtt-type'] || ''),
    cat: String(fm.category || fm['раздел'] || '').trim(),
    cover: cover ? ctx.img(String(cover).replace(/^\[\[|\]\]$/g, '')) : '',
  };
}

// ---------- импорт ----------
// files: [{ rel, text }], imgs: { путь: data:URL }; B — книга, куда идут страницы. Возвращает число страниц
function importInto(B, files, imgs, PT) {
  const norm = p =>
    String(p || '')
      .replace(/\\/g, '/')
      .replace(/^\.\//, '');
  // общая верхняя папка (выгрузка Notion, папка книги) снимается
  const tops = new Set(files.map(f => (norm(f.rel).includes('/') ? norm(f.rel).split('/')[0] : '')));
  const strip = tops.size === 1 && [...tops][0] && files.every(f => norm(f.rel).includes('/')) ? [...tops][0] + '/' : '';
  const rels = files.map(f => (strip && norm(f.rel).startsWith(strip) ? norm(f.rel).slice(strip.length) : norm(f.rel)));
  const imgByName = new Map(),
    imgByPath = new Map();
  for (const [k, v] of Object.entries(imgs || {})) {
    const n = norm(k),
      s = strip && n.startsWith(strip) ? n.slice(strip.length) : n;
    imgByPath.set(s.toLowerCase(), v);
    imgByName.set(s.split('/').pop().toLowerCase(), v);
  }
  const titles = rels.map((r, i) => ({ r, t: titleOfFile(r), i }));
  const byPath = new Map(titles.map(x => [x.r.toLowerCase(), x])),
    byName = new Map(titles.map(x => [x.t.toLowerCase(), x]));
  const join = (dir, p) => {
    const st = (dir ? dir.split('/') : []).concat(p.split('/'));
    const o = [];
    for (const s of st) s === '..' ? o.pop() : s && s !== '.' && o.push(s);
    return o.join('/');
  };
  const pages = [];
  rels.forEach((rel, i) => {
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    const ctx = {
      img: f => {
        const k = f.replace(/^\.\//, '');
        return (
          imgByPath.get(join(dir, k).toLowerCase()) ||
          imgByPath.get(k.toLowerCase()) ||
          imgByName.get(k.split('/').pop().toLowerCase()) ||
          ''
        );
      },
      link: h => {
        if (!/\.(md|markdown)$/i.test(h)) return '';
        const x = byPath.get(join(dir, h).toLowerCase()) || byName.get(titleOfFile(h).toLowerCase());
        return x ? mdTitle[x.i] || x.t : '';
      },
    };
    pages.push({ rel, dir, ctx });
  });
  // названия страниц — сначала (из свойств и «# Заголовка»), чтобы ссылки [текст](файл.md) писались ими
  const mdTitle = files.map((f, i) => mdToPage(rels[i], f.text, { img: () => '', link: () => '' }).title);
  const have = new Set((B.pages || []).map(p => String(p.title).toLowerCase()));
  const made = [];
  pages.forEach(({ rel, dir, ctx }, i) => {
    const o = mdToPage(rel, files[i].text, ctx);
    let title = o.title;
    for (let k = 2; have.has(title.toLowerCase()); k++) title = `${o.title} (${k})`;
    have.add(title.toLowerCase());
    if (title !== mdTitle[i]) mdTitle[i] = title;
    // раздел: свойство «category», иначе первая папка, иначе первый раздел книги
    const cat = (o.cat || cleanSeg(dir.split('/')[0]) || B.cats[0] || 'Заметки').slice(0, 80);
    if (!B.cats.includes(cat)) B.cats.push(cat);
    const p = {
      id: uid(),
      title,
      cat,
      html: '',
      tags: o.tags,
      img: o.cover || '',
      gm: o.gm,
      updated: new Date().toISOString(),
    };
    if (o.aliases.length) p.aliases = o.aliases;
    if (o.ptype && PT[o.ptype]) p.ptype = o.ptype;
    // секреты: метки data-secret="new" получают свои номера, текст уходит в p.secrets
    const d = document.createElement('div');
    d.innerHTML = o.html;
    d.querySelectorAll('[data-secret="new"]').forEach(el => (el.dataset.secret = uid()));
    Secrets.store(p, d);
    made.push({ p, rel, dir });
  });
  // вложенность: страница в папке «X/», рядом с которой есть «X.md» (Notion) или «X/X.md» (заметка папки Obsidian)
  const byRel = new Map(made.map(x => [x.rel.toLowerCase().replace(/\.(md|markdown)$/i, ''), x.p]));
  for (const x of made) {
    if (!x.dir) continue;
    const last = x.dir.split('/').pop();
    const par = byRel.get(x.dir.toLowerCase()) || byRel.get((x.dir + '/' + last).toLowerCase());
    if (par && par !== x.p) {
      x.p.parent = par.id;
      x.p.cat = par.cat;
    }
  }
  // раздел без страниц (папка стала вложенностью) убирается
  B.cats = B.cats.filter(c => c === B.cats[0] || made.some(x => x.p.cat === c) || (B.pages || []).some(p => p.cat === c));
  B.pages.push(...made.map(x => x.p));
  return made.length;
}

// ---------- выгрузка ----------
const fileSafe = s =>
  String(s || 'Без названия')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 100) || 'Без названия';
const yq = s => (/^[\wЀ-ӿ][\wЀ-ӿ .,()-]*$/.test(s) ? s : JSON.stringify(String(s)));
// books — книги; opt.players — для игроков (без страниц «только ведущему», записок и закрытых секретов, без файла книги);
// opt.img — с картинками. Возвращает записи архива [{ path, text } | { path, img }]
function zipEntries(books, opt = {}) {
  const out = [],
    usedTop = new Set();
  for (const b of books) {
    let top = fileSafe(b.name);
    for (let k = 2; usedTop.has(top); k++) top = fileSafe(b.name) + ' ' + k;
    usedTop.add(top);
    const imgs = new Map(),
      imgPath = src => {
        if (!imgs.has(src)) {
          const ext = (String(src).match(/\.(png|jpeg|webp|gif)$/) ||
            String(src).match(/^data:image\/(png|jpeg|webp|gif)/) || [0, 'png'])[1];
          imgs.set(src, `images/${imgs.size + 1}.${ext}`);
        }
        return imgs.get(src);
      };
    const P = (b.pages || []).filter(p => !(opt.players && (p.gm || p.own)));
    const ids = new Set(P.map(p => p.id));
    const used = new Set();
    // путь страницы: раздел / родители / страница; у родителя рядом — его файл (как в Notion)
    const pathOf = p => {
      const chain = [],
        seen = new Set();
      for (let x = p; x && x.parent && ids.has(x.parent) && !seen.has(x.parent);) {
        seen.add(x.parent);
        x = P.find(y => y.id === x.parent);
        if (x) chain.unshift(fileSafe(x.title));
      }
      const base = [top, fileSafe(p.cat || 'Заметки'), ...chain].join('/');
      let f = base + '/' + fileSafe(p.title) + '.md';
      for (let k = 2; used.has(f.toLowerCase()); k++) f = base + '/' + fileSafe(p.title) + ' ' + k + '.md';
      used.add(f.toLowerCase());
      return f;
    };
    for (const p of P) {
      const d = document.createElement('div');
      d.innerHTML = opt.players ? Secrets.expand(p, 'players') : secretsMd(p);
      d.querySelectorAll('img').forEach(im => {
        const src = im.getAttribute('src') || '';
        im.replaceWith(opt.img && /^(vttimg:|data:image\/)/.test(src) ? `![](${depthUp(pathOf0(p))}${imgPath(src)})` : '');
      });
      const fm = [
        '---',
        `title: ${yq(p.title)}`,
        ...((p.aliases || []).length && !opt.players ? ['aliases:', ...p.aliases.map(a => `  - ${yq(a)}`)] : []),
        ...((p.tags || []).length ? ['tags:', ...p.tags.map(a => `  - ${yq(a)}`)] : []),
        `category: ${yq(p.cat || 'Заметки')}`,
        ...(p.ptype ? [`vtt-type: ${p.ptype}`] : []),
        ...(p.gm ? ['gm: true'] : []),
        ...(opt.img && p.img && /^(vttimg:|data:image\/)/.test(p.img) ? [`cover: "${depthUp(pathOf0(p))}${imgPath(p.img)}"`] : []),
        '---',
        '',
      ].join('\n');
      out.push({ path: pathOf0(p), text: fm + `# ${p.title}\n\n` + RichEdit.toMd(d.innerHTML, -1) + '\n' });
    }
    // пути считаются один раз на страницу (pathOf помнит занятые имена)
    function pathOf0(p) {
      if (!p.__zp) Object.defineProperty(p, '__zp', { value: pathOf(p), configurable: true, enumerable: false });
      return p.__zp;
    }
    for (const p of P) delete p.__zp;
    if (opt.img) for (const [src, f] of imgs) out.push({ path: top + '/' + f, img: src });
    if (!opt.players)
      out.push({ path: top + '/' + fileSafe(b.name) + '.vttlore.json', text: JSON.stringify({ format: 'vtt-lore', ...b }, null, 1) });
  }
  return out;
}
// текст ведущего: открытый секрет — обычным текстом, закрытый — выноской «> [!secret]» (Obsidian покажет ее рамкой,
// импорт снова сделает секретом)
function secretsMd(p) {
  const d = document.createElement('div');
  d.innerHTML = p.html || '';
  d.querySelectorAll('[data-secret]').forEach(el => {
    const s = (p.secrets || {})[el.dataset.secret],
      x = document.createElement('div');
    if (!s) return el.remove();
    x.innerHTML = s.open ? s.html || '' : `<blockquote><p>[!secret]</p>${s.html || ''}</blockquote>`;
    x.querySelectorAll('[data-secret]').forEach(n => n.remove());
    el.replaceWith(...x.childNodes);
  });
  return d.innerHTML;
}
// от файла страницы до корня книги: «../../»
const depthUp = f => '../'.repeat(Math.max(0, f.split('/').length - 2));

// ---------- окна ----------
// выбор файлов в браузере (без приложения): поле ввода; папка — webkitdirectory
function pickBrowser(kind) {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.multiple = true;
    if (kind === 'folder') inp.webkitdirectory = true;
    else inp.accept = '.md,.markdown,.png,.jpg,.jpeg,.webp,.gif';
    inp.onchange = async () => {
      const files = [],
        imgs = {};
      for (const f of inp.files) {
        const rel = f.webkitRelativePath || f.name;
        if (/\.(md|markdown)$/i.test(rel)) files.push({ rel, text: await f.text() });
        else if (/\.(png|jpe?g|webp|gif)$/i.test(rel))
          imgs[rel] = await new Promise(r => {
            const fr = new FileReader();
            fr.onload = () => r(fr.result);
            fr.readAsDataURL(f);
          });
      }
      res({ name: kind === 'folder' && files[0] ? files[0].rel.split('/')[0] : '', files, imgs, skipped: 0 });
    };
    inp.click();
  });
}
// окно импорта: откуда (папка, архив, файлы) и куда (новая книга или эта). X — набор лора (lore.js: db, PT, book, scrub, persist, st, go)
function importDialog(X) {
  const cur = X.book && X.book();
  const box = Rules.modal(
    HTM`<h2>Импорт Markdown</h2><p class="muted small">Заметки из Obsidian, выгрузка Notion (Markdown & CSV) или отдельные файлы .md. Папки становятся разделами и вложенными страницами, ссылки [[…]] и [текст](файл.md) — ссылками лора, картинки переносятся. Свойства в начале файла: title, aliases (другие имена), tags, category. Цитата «> **Секрет:** …» и выноска «> [!secret]» станут секретом.</p>\
      <fieldset class="lio-k"><legend>Откуда</legend><label class="chk"><input type="radio" name="lio-k" value="folder" checked><span>Папка (хранилище Obsidian)</span></label>\
      <label class="chk"><input type="radio" name="lio-k" value="zip"${window.api && api.loreMdPick ? '' : ' disabled'}><span>Архив .zip (выгрузка Notion)${window.api && api.loreMdPick ? '' : ' — в приложении для Windows'}</span></label>\
      <label class="chk"><input type="radio" name="lio-k" value="files"><span>Файлы .md</span></label></fieldset>\
      <fieldset class="lio-t"><legend>Куда</legend><label class="chk"><input type="radio" name="lio-t" value="setting" checked><span>Новый мир</span></label>\
      <label class="chk"><input type="radio" name="lio-t" value="campaign"><span>Новая кампания</span></label>${
        cur ? HTM`<label class="chk"><input type="radio" name="lio-t" value="here"><span>В книгу «${esc(cur.name)}»</span></label>` : ''
      }</fieldset><div class="row gap"><span class="sp"></span><button type="button" class="btn" data-lio="go">${icon('import')}Выбрать и перенести</button></div>`,
    'lio'
  );
  box.onclick = async e => {
    if (!e.target.closest('[data-lio="go"]')) return;
    const kind = box.querySelector('[name="lio-k"]:checked').value,
      to = box.querySelector('[name="lio-t"]:checked').value;
    const r = window.api && api.loreMdPick ? await api.loreMdPick(kind) : await pickBrowser(kind);
    if (!r) return;
    if (r.err) return toast('Не получилось: ' + r.err, 'bad');
    if (!r.files || !r.files.length) return toast('В выбранном нет файлов Markdown (.md)', 'bad');
    let B = to === 'here' ? cur : null;
    if (!B) {
      B = {
        id: uid(),
        name: cleanSeg(r.name || '') || (to === 'setting' ? 'Мир из Markdown' : 'Кампания из Markdown'),
        kind: to,
        desc: '',
        cats: [],
        pages: [],
      };
      X.db.books.push(B);
    }
    const was = B.cats.length;
    const n = importInto(B, r.files, r.imgs || {}, X.PT);
    X.scrub(B);
    X.persist();
    Rules.close();
    toast(
      `Перенесено страниц: ${n}${B.cats.length > was ? `, разделов: ${B.cats.length - was}` : ''}${r.skipped ? `; пропущено файлов: ${r.skipped} (большие или сверх предела)` : ''}`
    );
    X.st.book = B.id;
    X.st.home = false;
    X.go(null);
  };
}
// окно выгрузки: books — что выгружать; where — папка сохранения
function zipDialog(books, where) {
  const one = books.length === 1;
  const box = Rules.modal(
    HTM`<h2>Лор в архив .zip</h2><p class="muted small">${one ? `Книга «${esc(books[0].name)}»` : `Книг: ${books.length}`}: каждая страница — файл Markdown со свойствами (название, другие имена, метки, раздел), папки — разделы и вложенность; рядом — файл книги .vttlore.json, его можно открыть в «Лоре» кнопкой «Из файла». Архив открывается в Obsidian как хранилище.</p>\
      <label class="chk"><input type="checkbox" data-lz="img" checked><span>С картинками (обложки и картинки в тексте)</span></label>\
      <label class="chk"><input type="checkbox" data-lz="pl"><span>Для игроков: без страниц ведущему, записок партии и закрытых секретов, без файла книги</span></label>\
      <div class="row gap"><span class="sp"></span><button type="button" class="btn" data-lz="go">${icon('export')}Сохранить архив</button></div>`,
    'lio'
  );
  box.onclick = async e => {
    if (!e.target.closest('[data-lz="go"]')) return;
    const opt = { img: box.querySelector('[data-lz="img"]').checked, players: box.querySelector('[data-lz="pl"]').checked };
    const E = zipEntries(books, opt),
      name = (one ? fileSafe(books[0].name) : 'Лор') + (opt.players ? ' (игрокам)' : '') + '.zip';
    if (!window.api || !api.loreZipSave) return toast('Архив сохраняется в приложении для Windows', 'bad');
    const r = await api.loreZipSave(name, E, where);
    if (!r) return;
    Rules.close();
    toast(`Архив сохранен: файлов ${r.n}`);
  };
}
const LoreIo = { mdToPage, importInto, zipEntries, importDialog, zipDialog, titleOfFile };
export { LoreIo };
