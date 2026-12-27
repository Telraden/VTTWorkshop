// scw1 — обход всех экранов и окон замером (задание автора 15.12.2026: «пройти каждый экран и окно в 1440, 1280 и 390,
// в обеих темах и в видах листа «Старый» и «Новый»»). На каждом экране:
//   ошибки страницы и консоли; полная перерисовка без изменений (сторож ui-morph.js, window.__vttRedraw);
//   страница шире окна; видимое за правым или левым краем; обрезанный текст (без многоточия); кнопки и поля, которые
//   наезжают друг на друга (обе видны сверху); кнопка-значок без названия; битые картинки; повтор id;
//   «ё», «Пусто.», обращение на «вы», английские слова в подписях, подсказках и полях (кроме имен систем и книг).
// Экраны: главная и ее разделы, меню поверх экрана, лист всех систем (каждая страница, у GURPS и АвПП — «Старый» и «Новый»),
// вкладки персонажа, подразделы меню (Играть, Мир, Компендиум, Инструменты: стол, сцены, бой, журналы, сеть, подготовка,
// лор, бестиарий, хроника, правила, лавка, таблицы, Картограф, токены, враги, мастерская, звук, массовый бой),
// книга заклинаний, книга профессий, спутники, экран ведущего, настройки по группам, «Что нового», «Свободный бросок».
// Итог — notes/screens-check/report.txt, снимки окна (jpeg) — notes/screens-check/<ширина>-<тема>-<экран>.jpg.
// Запуск: node tools/tests/serve.js, затем node tools/tests/scw1.js [ширина] [--no-shots]
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', '..', 'notes', 'screens-check');
const SHOTS = !process.argv.includes('--no-shots');
const WS = process.argv[2] && /^\d+$/.test(process.argv[2]) ? [+process.argv[2]] : [1440, 1280, 390];
const THEMES = process.env.SCW_THEMES ? process.env.SCW_THEMES.split(',') : ['dark', 'light'];
fs.mkdirSync(OUT, { recursive: true });
const found = []; // [ширина, тема, экран, вид, подробность]
const add = (w, th, lab, kind, info) => found.push([w, th, lab, kind, info]);
const WAIT = ms => new Promise(r => setTimeout(r, ms));
// сторож отступов у рамок (правило 16.12.2026): tools/tests/box-pad.js; --pad — только его находки, итог с кодом выхода
const { EXEMPT: PAD_EX, boxPadScan } = require('./box-pad.js');
const PAD_ONLY = process.argv.includes('--pad');
const PAD_KINDS = ['у рамки', 'за рамкой'];
// виды оформления: по умолчанию «Кованый»; SCW_LOOKS=forged,quiet,soft — все три
const LOOKS = (process.env.SCW_LOOKS || 'forged').split(',');
// сверка стилей до и после правки CSS: SCW_STYLES=<папка> — на каждом экране пишется вычисленный стиль видимых элементов;
// две папки (прежняя версия на другом порту через VTT_URL и новая) сравнивает tools/tests/style-diff.js
const STYLES = process.env.SCW_STYLES || '';
if (STYLES) fs.mkdirSync(STYLES, { recursive: true });
function styleDump() {
  const P = (
    'display position float color background-color background-image background-size background-position background-repeat ' +
    'border-top-color border-right-color border-bottom-color border-left-color border-top-width border-right-width border-bottom-width border-left-width ' +
    'border-top-style border-right-style border-bottom-style border-left-style border-image-source border-top-left-radius border-top-right-radius ' +
    'border-bottom-left-radius border-bottom-right-radius box-shadow text-shadow outline-style outline-color outline-width opacity visibility ' +
    'font-family font-size font-weight font-style line-height letter-spacing text-transform text-align text-decoration-line white-space ' +
    'padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left gap flex-direction flex-wrap ' +
    'align-items justify-content grid-template-columns overflow-x overflow-y z-index transform filter backdrop-filter mask-image cursor ' +
    'min-height max-width min-width max-height box-sizing content'
  ).split(' ');
  const dict = new Map(),
    els = [];
  const id = s => (dict.has(s) || dict.set(s, dict.size), dict.get(s));
  const norm = v => v.replace(/http:\/\/localhost:\d+\//g, '/');
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') && el.tagName !== 'svg') continue;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const one = ps => {
      const c = getComputedStyle(el, ps);
      return P.map(p => norm(c.getPropertyValue(p))).join('\u0001');
    };
    const pe = [];
    for (const ps of ['::before', '::after']) {
      const c = getComputedStyle(el, ps).content;
      pe.push(c && c !== 'none' && c !== 'normal' ? id(one(ps)) : -1);
    }
    const par = el.parentElement;
    els.push([
      el.tagName.toLowerCase() + (el.id ? '#' + el.id.replace(/\d+$/, 'N') : '') + '.' + [...el.classList].sort().join('.'),
      par ? par.tagName.toLowerCase() + '.' + [...par.classList].sort().join('.') : '',
      id(one(null)),
      pe[0],
      pe[1],
    ]);
  }
  return { P, dict: [...dict.keys()], els };
}

// замер в странице
function scan() {
  const W = innerWidth,
    H = innerHeight,
    out = [];
  const nm = el => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const c = (el.getAttribute('class') || '').trim().split(/\s+/).slice(0, 2).join('.');
    if (c) s += '.' + c;
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return t ? s + ' «' + t + '»' : s;
  };
  const csCache = new Map();
  const cs = el => {
    let v = csCache.get(el);
    if (!v) csCache.set(el, (v = getComputedStyle(el)));
    return v;
  };
  const shown = el => {
    if (!el.isConnected || el.closest('[hidden],[inert],[aria-hidden="true"]')) return null;
    // содержимое закрытого <details>: у Chrome у него есть размеры, но на экране его нет
    const dt = el.closest('details:not([open])');
    if (dt && !el.closest('summary')) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    const s = cs(el);
    if (s.visibility === 'hidden' || +s.opacity === 0) return null;
    return r;
  };
  // предок с обрезкой по ширине (прокрутка или hidden) — тогда «за краем» значит «прокручивается», это не ошибка
  const clipX = el => {
    for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const s = cs(a);
      if (s.overflowX !== 'visible' || s.position === 'fixed') return true;
      if (s.transform !== 'none' && s.position !== 'static') return true;
    }
    return false;
  };
  const se = document.scrollingElement;
  if (se.scrollWidth > W + 1) out.push(['широкая страница', `ширина ${se.scrollWidth} при окне ${W}`]);
  const all = [...document.body.querySelectorAll('*')].filter(
    el => !/^(SCRIPT|STYLE|SVG|svg|use|path|g|symbol|defs|OPTION|BR|TEMPLATE)$/.test(el.tagName) && !(el instanceof SVGElement)
  );
  // 1) за краем окна
  const off = new Set();
  for (const el of all) {
    const r = shown(el);
    if (!r || r.bottom < 0 || r.top > H) continue;
    if ((r.right > W + 2 || r.left < -2) && cs(el).position !== 'fixed' && !clipX(el)) off.add(el);
  }
  for (const el of off)
    if (!off.has(el.parentElement))
      out.push(['за краем', nm(el) + ` (${Math.round(el.getBoundingClientRect().left)}…${Math.round(el.getBoundingClientRect().right)})`]);
  // 2) обрезанный текст: прямой текст в элементе, ширина содержимого больше видимой, без многоточия
  for (const el of all) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    if (/^(INPUT|TEXTAREA|SELECT|CODE|PRE)$/.test(el.tagName) || el.isContentEditable) continue;
    const r = shown(el);
    if (!r || r.bottom < 0 || r.top > H || r.width <= 2 || r.height <= 2) continue;
    const s = cs(el);
    const hx = s.overflowX === 'hidden' || s.overflowX === 'clip';
    const hy = s.overflowY === 'hidden' || s.overflowY === 'clip';
    if (hx && el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== 'ellipsis' && el.clientWidth > 0)
      out.push(['обрезан текст', nm(el) + ` (${el.scrollWidth}>${el.clientWidth})`]);
    else if (hx && el.scrollWidth > el.clientWidth + 2 && s.textOverflow === 'ellipsis' && /^(BUTTON|A|LABEL|H\d)$/.test(el.tagName))
      out.push(['многоточие в кнопке', nm(el)]);
    if (
      hy &&
      s.webkitLineClamp === 'none' &&
      el.scrollHeight > el.clientHeight + 3 &&
      el.clientHeight > 0 &&
      !/auto|scroll/.test(s.overflowY)
    )
      out.push(['обрезан по высоте', nm(el) + ` (${el.scrollHeight}>${el.clientHeight})`]);
  }
  // 3) наезды кнопок и полей: оба видны сверху в своей середине, пересечение заметное
  const ctl = [...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=tab]')]
    .map(el => [el, shown(el)])
    .filter(([el, r]) => r && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W)
    .filter(([el, r]) => {
      const x = Math.min(W - 1, Math.max(0, r.left + r.width / 2)),
        y = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
      const t = document.elementFromPoint(x, y);
      return t && (t === el || el.contains(t) || t.contains(el) || (el.labels && [...el.labels].some(l => l.contains(t))));
    });
  const layer = el => {
    for (let a = el; a && a !== document.body; a = a.parentElement) if (cs(a).position === 'fixed') return a;
    return document.body;
  };
  for (let i = 0; i < ctl.length; i++)
    for (let j = i + 1; j < ctl.length; j++) {
      const [a, A] = ctl[i],
        [b, B] = ctl[j];
      if (a.contains(b) || b.contains(a)) continue;
      // окно поверх страницы (свое закрепленное место) и страница под ним — разные слои, их пересечение не наезд
      if (layer(a) !== layer(b)) continue;
      // кнопка внутри поля («Случайное имя» в поле имени): поле с отступом под нее — так задумано
      const fld = x => /^(INPUT|TEXTAREA)$/.test(x.tagName);
      if ((fld(a) && b.parentElement && b.parentElement.contains(a)) || (fld(b) && a.parentElement && a.parentElement.contains(b)))
        continue;
      const ix = Math.min(A.right, B.right) - Math.max(A.left, B.left),
        iy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
      if (ix < 3 || iy < 3) continue;
      if (ix * iy < 0.15 * Math.min(A.width * A.height, B.width * B.height)) continue;
      out.push(['наезд', nm(a) + ' × ' + nm(b) + ` (${Math.round(ix)}×${Math.round(iy)})`]);
    }
  // крестик «Закрыть» нажимается всей площадью (замечание автора 27.12.2026): не меньше 24 px, сверху ничего не лежит
  for (const el of document.querySelectorAll('button[aria-label^="Закрыть"], button.mdl-x')) {
    const r = shown(el);
    if (!r || r.bottom <= 0 || r.top >= H || r.right <= 0 || r.left >= W) continue;
    if (r.width < 23.5 || r.height < 23.5) out.push(['крестик мал', nm(el) + ` (${Math.round(r.width)}×${Math.round(r.height)})`]);
    let miss = 0,
      by = null;
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 7; j++) {
        const t = document.elementFromPoint(r.left + 1 + ((r.width - 2) * i) / 6, r.top + 1 + ((r.height - 2) * j) / 6);
        if (!t || (t !== el && !el.contains(t))) {
          miss++;
          by = by || t;
        }
      }
    // скругленные углы кнопки — до четырех точек
    if (miss > 4) out.push(['крестик закрыт', nm(el) + ` (${miss} из 49 точек; сверху ${by ? nm(by) : 'край окна'})`]);
  }
  // 4) кнопка-значок без названия, битые картинки, повтор id
  for (const el of document.querySelectorAll('button,[role=button]')) {
    if (!shown(el)) continue;
    const t = (el.textContent || '').replace(/[\s·⋯…×✕▾▸◂▴]/g, '');
    if (!t && !el.getAttribute('aria-label') && !el.getAttribute('title') && !el.dataset.tip && !el.getAttribute('aria-labelledby'))
      out.push(['значок без названия', nm(el)]);
  }
  for (const im of document.querySelectorAll('img'))
    if (shown(im) && im.complete && !im.naturalWidth && im.getAttribute('src'))
      out.push(['битая картинка', im.getAttribute('src').slice(0, 80)]);
  const ids = {};
  for (const el of document.querySelectorAll('[id]')) ids[el.id] = (ids[el.id] || 0) + 1;
  for (const [k, n] of Object.entries(ids)) if (n > 1 && k) out.push(['повтор id', `${k} ×${n}`]);
  // 5) тексты: видимый текст и подписи
  const texts = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const s = n.textContent.trim();
    if (!s || !n.parentElement || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentElement.tagName)) continue;
    if (n.parentElement.isContentEditable) continue;
    if (!shown(n.parentElement)) continue;
    texts.push([s, n.parentElement, 'текст']);
  }
  for (const el of document.querySelectorAll('[aria-label],[data-tip],[placeholder],[title]')) {
    if (!shown(el)) continue;
    for (const a of ['aria-label', 'data-tip', 'placeholder', 'title']) {
      const v = el.getAttribute(a);
      if (v) texts.push([v, el, a]);
    }
  }
  const en = window.__scwEn;
  const seen = new Set();
  for (const [s, el, k] of texts) {
    const key = k + s;
    if (seen.has(key)) continue;
    seen.add(key);
    // пользовательские данные персонажа и лора не проверяем на язык: имена вещей D&D и PF2e — по-английски (решение 09.12.2026)
    const content =
      el.closest('[data-noen], [lang="en"], .cp-alt, .nm2 small, .cmp-res, .tr-orig, .book-view, .ref-src, code, kbd') ||
      // подсказка с английским оригиналом у русской подписи («замах» — Swung): так задумано
      (k === 'data-tip' && /^[\x20-\x7e]+$/.test(s) && /[а-я]/i.test(el.textContent || ''));
    if (/[ёЁ]/.test(s)) out.push(['буква ё', k + ': ' + s.slice(0, 80)]);
    if (/Пусто\./.test(s)) out.push(['«Пусто.»', nm(el)]);
    if (/(^|[^а-яё])(Вы|вы|Вас|вас|Вам|вам|Ваш\S*|ваш\S*)(?=[^а-яё]|$)/.test(s)) out.push(['на «вы»', k + ': ' + s.slice(0, 90)]);
    if (!content) {
      const words = (s.match(/[A-Za-z][A-Za-z'-]{2,}/g) || []).filter(w => !en.has(w.toLowerCase()));
      if (words.length)
        out.push(['английский', k + ': ' + s.slice(0, 70) + ' [' + words.slice(0, 4).join(' ') + '] @' + nm(el).slice(0, 50)]);
    }
  }
  return out;
}
// слова, которые остаются латиницей: имена систем, программ, книг, клавиш, единицы
const EN_OK = `gurps gmentor vtt workshop pdf srd orc fom fom2 pf2e pf2 wow gcs xml json foundry pathbuilder markdown obsidian notion
tab ctrl shift alt enter esc backspace del pgup pgdn home end space html url csv sha png jpg jpeg webp svg zip gif mp3 ogg wav
backstory basic set magic warcraft electron windows nsis github localtunnel tcp udp ip ipv lan wifi dnd d&d dmg phb srd5 cc-by
cc by sa lic license orc remaster pathfinder dungeons dragons the of and ttrpg api id ok sp hp ac dc gm npc pc xp
mass combat powers martial arts low-tech high-tech bio-tech tl nan inf gcs5 obs vvd world gemini game-icons net icons mrkdwn
mp lvl pts cp gp sp ep pp home uvtt flac help`.split(/\s+/);

(async () => {
  const b = await chromium.launch();
  for (const W of WS) {
    const ctx = await b.newContext({ viewport: { width: W, height: W < 500 ? 844 : 900 } });
    const p = await ctx.newPage();
    let cur = { th: '', lab: 'старт' },
      redraw0 = 0;
    p.on('pageerror', e => add(W, cur.th, cur.lab, 'ошибка страницы', e.message.slice(0, 200)));
    p.on('console', m => {
      const t = m.text();
      if (m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND|net::ERR/.test(t))
        add(W, cur.th, cur.lab, 'ошибка в консоли', t.slice(0, 200));
      if (m.type() === 'warning' && /перерисов|redraw/i.test(t)) add(W, cur.th, cur.lab, 'полная перерисовка', t.slice(0, 160));
    });
    p.on('dialog', d => d.accept('Проверка'));
    p.setDefaultTimeout(4000);
    const prep = async () => {
      await p.evaluate(en => {
        window.__scwEn = new Set(en);
        VTT.askText = async (t, d) => d || 'Проверка';
        window.print = () => {};
        const t = document.querySelector('.tour [data-tour="skip"]');
        if (t) t.click();
        document.querySelector('#wnCard')?.remove();
      }, EN_OK);
    };
    const esc = async (n = 4) => {
      for (let i = 0; i < n; i++) {
        await p.keyboard.press('Escape').catch(() => {});
        await WAIT(120);
      }
    };
    const shot = async (th, lab) => {
      if (!SHOTS) return;
      const f = path.join(OUT, `${W}-${th}-${lab.replace(/[^a-zA-Z0-9а-яА-Я_-]+/g, '_')}.jpg`);
      await p.screenshot({ path: f, type: 'jpeg', quality: 55 }).catch(() => {});
    };
    const look = async (th, lab, ms = 900) => {
      cur = { th, lab };
      await WAIT(ms);
      const r0 = await p.evaluate(() => (window.__vttRedraw || []).length).catch(() => 0);
      let res = [];
      try {
        res = await p.evaluate(scan);
      } catch (e) {
        add(W, th, lab, 'замер не прошел', e.message.slice(0, 120));
      }
      if (PAD_ONLY) res = [];
      for (const [k, i] of res) add(W, th, lab, k, i);
      try {
        for (const [k, i] of await p.evaluate(boxPadScan, { exempt: PAD_EX })) add(W, th, lab, 'рамка: ' + k, i);
      } catch (e) {
        add(W, th, lab, 'замер рамок не прошел', e.message.slice(0, 120));
      }
      const rd = await p
        .evaluate(
          n => (window.__vttRedraw || []).slice(n).map(x => (x.where || x.stack || JSON.stringify(x)).toString().slice(0, 160)),
          redraw0
        )
        .catch(() => []);
      for (const x of rd) add(W, th, lab, 'полная перерисовка', x);
      redraw0 = r0 + rd.length;
      await shot(th, lab);
      if (STYLES)
        try {
          const nm = `${W}-${th}-${lab.replace(/[^a-zA-Z0-9а-яА-Я_-]+/g, '_')}`;
          fs.writeFileSync(path.join(STYLES, nm + '.json'), JSON.stringify(await p.evaluate(styleDump)));
        } catch (e) {
          add(W, th, lab, 'стили не записаны', e.message.slice(0, 120));
        }
    };
    await p.goto((process.env.VTT_URL || 'http://localhost:8765/index.html') + '?dbg=1');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await WAIT(1500);
    await prep();
    // персонажи: по одному на систему, у GURPS и АвПП — с вещами, навыками и заклинаниями
    const ids = await p.evaluate(async () => {
      const r = {};
      for (const sys of ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e']) {
        await VTT.go('home');
        await new Promise(x => setTimeout(x, 500));
        document.querySelector('[data-pick="new"]')?.click();
        await new Promise(x => setTimeout(x, 300));
        document.querySelector(`[data-sysgo="${sys}"]`)?.click();
        await new Promise(x => setTimeout(x, 1800));
        const c = VTT.state.char;
        if (!c) continue;
        c.name = 'Обход ' + sys;
        delete c.wiz;
        if (/gurps4|avpp/.test(sys)) {
          const S = await Sys.get(sys),
            lib = await GURPS4.lib(S),
            d = c.data;
          d.phase = 'play';
          d.origin = d.origin || { race: 'человек' };
          const take = (L, f, type) => {
            const raw = L.find(x => x.name === f || x.en === f);
            if (raw) GURPS4.take(S, c, { raw, type });
            return raw;
          };
          const E =
            sys === 'avpp'
              ? ['Палаш', 'Каплевидный щит', 'Слабое лечебное зелье', 'Рюкзак', 'Льняной плащ']
              : ['Broadsword', 'Medium Shield', 'Mail Hauberk', 'Torch', 'Backpack, Frame'];
          for (const n of E) take(lib.equipment || [], n, 'item');
          for (const n of ['Broadsword', 'Shield', 'Stealth', 'First Aid', 'Палаш', 'Щит', 'Скрытность'])
            take(lib.skills || [], n, 'skill');
          for (const n of ['Light', 'Fireball', 'Ignite Fire', 'Свет', 'Огненный шар']) take(lib.spells || [], n, 'spell');
          (d.equip || []).forEach((e, i) => i < 3 && (e.worn = true));
        }
        await window.api.charSave(c);
        r[sys] = c.id;
      }
      return r;
    });
    for (const [tm, lk] of THEMES.flatMap(t => LOOKS.map(l => [t, l]))) {
      const th = LOOKS.length > 1 ? tm + '-' + lk : tm;
      await p.evaluate(([t, l]) => (localStorage.setItem('vtt:appTheme', t), localStorage.setItem('vtt:look', l)), [tm, lk]);
      await p.reload();
      // SCW_SKIN=diary-a — раскраска «Дневник» (у нее свой вид поверх вида оформления)
      if (process.env.SCW_SKIN) {
        await p.evaluate(async k => {
          const { UI_PRESETS } = await import('./util-themes.js');
          for (const t of ['dark', 'light']) localStorage.setItem('vtt:uiColors:' + t, JSON.stringify(UI_PRESETS[k][t]));
        }, process.env.SCW_SKIN);
        await p.reload();
      }
      await WAIT(1400);
      await prep();
      redraw0 = await p.evaluate(() => (window.__vttRedraw || []).length).catch(() => 0);
      // главная и ее разделы
      await p.evaluate(() => VTT.go('home'));
      await look(th, 'главная');
      for (const sec of ['hero', 'play', 'world', 'comp', 'tools', 'roster']) {
        await p.evaluate(s => VTT.MainMenu.homeShow(s), sec).catch(() => {});
        await look(th, 'главная-' + sec, 600);
      }
      // меню поверх экрана
      await p.evaluate(() => VTT.MainMenu.open());
      await look(th, 'меню', 700);
      await esc(2);
      // лист и вкладки каждой системы
      for (const [sys, id] of Object.entries(ids)) {
        const gu = /gurps4|avpp/.test(sys),
          views = gu ? ['old', 'witcher'] : ['old'];
        for (const v of views) {
          await p.evaluate(
            async ([id, v, gu]) => {
              const c = await window.api.charLoad(id);
              // «Новый» — без пометки, «Старый» — c.view = 'tabs' (app/sys-ui.js sheetNew; прежде обход дважды снимал «Новый»)
              if (gu && (v === 'witcher' ? c.view : c.view !== 'tabs')) {
                if (v === 'witcher') delete c.view;
                else c.view = 'tabs';
                await window.api.charSave(c);
              }
              await VTT.go('char', { charId: id, tab: 'sheet' });
            },
            [id, v, gu]
          );
          await WAIT(1200);
          const pages = await p.$$eval('#view [data-ptab]', L => [
            ...new Set(L.filter(x => x.offsetWidth > 0 || x.closest('.wv-nav')).map(x => x.dataset.ptab)),
          ]);
          if (!pages.length) await look(th, `${sys}-${v}-лист`);
          for (const pg of pages) {
            await p.evaluate(pg => {
              const b = [...document.querySelectorAll(`#view [data-ptab="${CSS.escape(pg)}"]`)].find(x => x.offsetWidth > 0);
              if (b) b.click();
            }, pg);
            await look(th, `${sys}-${v}-${pg}`, 700);
          }
        }
        if (W !== 390 || sys === 'avpp')
          for (const tab of ['wizard', 'texts', 'chron', 'layout', 'export']) {
            await p.evaluate(([id, tab]) => VTT.go('char', { charId: id, tab }), [id, tab]);
            await look(th, `${sys}-${tab}`, 900);
          }
      }
      // окна персонажа АвПП: книга заклинаний, книга профессий, лавка, спутники
      const av = ids.avpp;
      await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), av);
      await WAIT(900);
      await p.evaluate(id => VTT.SpellBook && VTT.SpellBook.open(id), av);
      await look(th, 'книга-заклинаний', 1100);
      await esc(2);
      await p.evaluate(id => VTT.ProfWin && VTT.ProfWin.open({ dataset: { cid: id } }), av);
      await look(th, 'книга-профессий', 1100);
      await esc(2);
      await p.evaluate(() => document.querySelector('[data-shopgo]')?.click());
      await look(th, 'лавка', 1300);
      await esc(2);
      await p
        .evaluate(() => VTT.PetsAdd && VTT.PetsAdd.open(VTT.state.char))
        .catch(e => add(W, th, 'спутник', 'замер не прошел', e.message.slice(0, 120)));
      await look(th, 'добавить-спутника', 900);
      await esc(2);
      // подразделы меню
      for (const sec of ['play', 'world', 'comp', 'tools']) {
        const subs = await p.evaluate(s => VTT.MainMenu.subsOf(s).map(x => x.k), sec);
        for (const k of subs) {
          if (k === 'trash') continue;
          await p.evaluate(
            async ([s, k]) => {
              const x = VTT.MainMenu.subsOf(s).find(x => x.k === k);
              try {
                await x.run();
              } catch (e) {
                console.error('подраздел ' + s + '/' + k + ': ' + e.message);
              }
            },
            [sec, k]
          );
          await look(th, `${sec}-${k}`, 1300);
          if (sec === 'play' && k === 'open') {
            await p.evaluate(() => VTT.GmScreen && VTT.GmScreen.open());
            await look(th, 'экран-ведущего', 1000);
            await p.evaluate(() => VTT.GmScreen && VTT.GmScreen.close());
          }
          await esc(3);
        }
      }
      // настройки по группам
      await p.evaluate(() => VTT.go('about'));
      await WAIT(1000);
      const groups = await p.$$eval('[data-setg]', L => L.map(x => x.dataset.setg)).catch(() => []);
      if (!groups.length) await look(th, 'настройки');
      for (const g of groups) {
        await p.evaluate(g => document.querySelector(`[data-setg="${CSS.escape(g)}"]`)?.click(), g);
        // «Обновления»: строка скачивания, как на снимке автора 16.12.2026 (в браузере скачивать нечего — та же разметка)
        if (g === 'upd')
          await p.evaluate(() => {
            const r = document.querySelector('#updRes');
            if (r) r.innerHTML = 'Скачиваю v0.049b… <progress max="100" value="16"></progress> 16%';
          });
        await look(th, 'настройки-' + g, 600);
      }
      // «Что нового» и «Свободный бросок»
      await p.evaluate(() => VTT.go('home'));
      await WAIT(700);
      await p.evaluate(() => VTT.Welcome && VTT.Welcome.newsCard());
      await look(th, 'что-нового-карточка', 900);
      await p.evaluate(() => document.querySelector('#wnCard')?.remove());
      await p.evaluate(() => VTT.Welcome && VTT.Welcome.whatsNew());
      await look(th, 'что-нового-список', 900);
      await esc(2);
      await p.evaluate(() => document.querySelector('#diceBtn, [data-act="tray"], #trayBtn')?.click());
      await look(th, 'свободный-бросок', 800);
      await esc(2);
    }
    await ctx.close();
  }
  await b.close();
  // свод: одинаковые находки по экранам и ширинам — одной строкой
  const by = new Map();
  for (const [w, th, lab, kind, info] of found) {
    const k = kind + ' | ' + info;
    if (!by.has(k)) by.set(k, { kind, info, at: new Set() });
    by.get(k).at.add(`${w}/${th}/${lab}`);
  }
  const rows = [...by.values()].sort((a, b) => a.kind.localeCompare(b.kind));
  const txt = rows
    .map(r => `[${r.kind}] ${r.info}\n    где: ${[...r.at].slice(0, 6).join(', ')}${r.at.size > 6 ? ` и еще ${r.at.size - 6}` : ''}`)
    .join('\n');
  fs.writeFileSync(
    PAD_ONLY
      ? path.join(OUT, '..', 'pad-shots', `scw1-pad-${WS.join('-')}${process.env.SCW_TAG ? '-' + process.env.SCW_TAG : ''}.txt`)
      : path.join(OUT, 'report.txt'),
    txt + '\n'
  );
  const kinds = {};
  for (const r of rows) kinds[r.kind] = (kinds[r.kind] || 0) + 1;
  console.log(
    Object.entries(kinds)
      .map(([k, n]) => k + ': ' + n)
      .join('\n') || 'находок нет'
  );
  console.log(`scw1: ${rows.length} разных находок`);
  const pads = rows.filter(r => r.kind.startsWith('рамка')).length;
  console.log(`scw1, рамки (box-pad): ${pads ? pads + ' нарушений' : 'нарушений нет'}`);
  if (PAD_ONLY && pads) process.exitCode = 1;
})();
