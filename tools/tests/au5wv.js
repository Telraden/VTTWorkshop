// Аудит 5, лист GURPS и АвПП в виде «Новый» (C.view = 'witcher', решения автора 14.12.2026):
// 1) шапка листа и «Избранное» в оформлении нового вида (#view.sh-wv, css/sheet-new.css), в «Старом» — прежние;
// 2) в «Новом» нет вкладки «Снаряжение»: деньги, нагрузка (ремесла нет — оно в книге профессий), «Своя запись», «Добавить или купить
//    предмет», поиск и порядок, действия предмета — в «Инвентаре»; сохраненная вкладка «Снаряжение» открывает «Инвентарь»;
// 3) в боковой колонке листа («Токен», «Лавка») — «Профессии» (книга профессий АвПП) и «Книга заклинаний», в обоих видах.
// 1440 и 390 (на 390 колонка скрыта, как и прежде: кнопки проверяются нажатием из кода). Снимки — notes/audit-5-shots/.
// Запуск (нужен сервер на 8765): node tools/tests/au5wv.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'audit-5-shots');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  for (const vw of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: vw, height: vw === 390 ? 844 : 1000 } })).newPage();
    p.on('pageerror', e => errs.push(vw + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    // персонаж АвПП: оружие, щит, шлем, зелья, руда; три заклинания; профессия «Алхимия». И персонаж GURPS без заклинаний
    const [id, gid] = await p.evaluate(async () => {
      const S = await Sys.get('avpp'),
        lib = await GURPS4.lib(S),
        d = GURPS4.blank(S),
        c = {
          id: 'au5-1',
          system: 'avpp',
          name: 'Гаррошка',
          data: d,
          texts: [],
          facts: [{ k: 'Пол', v: 'женский' }],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        };
      d.origin = { race: 'орк' };
      d.raceName = 'Орк';
      for (const n of ['Палаш', 'Каплевидный щит', 'Бригантинный шлем', 'Слабое лечебное зелье', 'Медная руда'])
        GURPS4.take(S, c, { raw: lib.equipment.find(x => x.name === n), type: 'item' });
      for (const s of (lib.spells || []).slice(0, 3)) GURPS4.take(S, c, { raw: s, type: 'spell' });
      const sk = lib.skills.find(s => s.name === 'Алхимия' || s.en === 'Alchemy');
      GURPS4.take(S, c, { raw: sk, type: 'skill' });
      d.skills[d.skills.length - 1].points = 6;
      // проверка начинает со «Старого» вида листа («Новый» — по умолчанию)
      c.view = 'tabs';
      await api.charSave(c);
      const S2 = await Sys.get('gurps4'),
        g = {
          id: 'au5-g',
          view: 'tabs',
          system: 'gurps4',
          name: 'Гурпсович',
          data: GURPS4.blank(S2),
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        };
      await api.charSave(g);
      return [c.id, g.id];
    });
    const open = async cid => {
      await p.click('#goHome').catch(() => {});
      await p.waitForTimeout(500);
      await p.click(`[data-open="${cid}"]`);
      await p.waitForTimeout(1100);
    };
    const load = () => p.evaluate(i => api.charLoad(i), id);
    const look = () =>
      p.evaluate(() => {
        const h = document.querySelector('.shead'),
          f = document.querySelector('.fav-box'),
          nm = h && h.querySelector('.sh-nm b'),
          cs = x => (x ? getComputedStyle(x) : {});
        return {
          on: document.querySelector('#view').classList.contains('sh-wv'),
          hbg: cs(h).backgroundImage + '|' + cs(h).backgroundColor + '|' + cs(h).borderTopColor,
          nmT: cs(nm).textTransform + '|' + cs(nm).color + '|' + cs(nm).fontFamily,
          fav: f ? cs(f).borderTopColor + '|' + cs(f).backgroundImage : '',
          star: !!document.querySelector('.shead .sh-fav'),
        };
      });
    // окно открывается кнопкой колонки (на 390 колонка скрыта — нажатие из кода), закрывается Esc
    const winBy = async (sel, book) => {
      const vis = await p.$eval(sel, x => !!x.offsetParent).catch(() => false);
      if (vis) await p.click(sel);
      else await p.$eval(sel, x => x.click());
      await p.waitForTimeout(900);
      const w = await p.$(`.bf-win[data-book="${book}"]`);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(400);
      if (await p.$('.bf-win')) {
        await p.keyboard.press('Escape');
        await p.waitForTimeout(300);
      }
      return !!w;
    };
    const setView = async v => {
      // кнопка «Макет» в шапке может уйти в «⋯»: нажатие из кода
      await p.evaluate(() => document.querySelector('#topAct [data-tab="layout"], [data-tab="layout"]').click());
      await p.waitForTimeout(700);
      await p.click(`[data-tview="${v}"]`);
      await p.waitForTimeout(300);
      await p.click('#topAct [data-tab="sheet"], [data-tab="sheet"]');
      await p.waitForTimeout(1000);
    };

    // ---------- старый вид ----------
    await open(id);
    const old0 = await look();
    ok(`${vw}: старый вид — без метки .sh-wv`, !old0.on && !(await p.$('.sheet.wv')));
    ok(`${vw}: старый вид — вкладка «Снаряжение» на месте`, await p.$('.stabs .stab[data-ptab="eq"]'));
    const rail = async () => ({
      prof: await p.$('.srail [data-qol="profs"]'),
      book: await p.$('.srail [data-sbook]'),
      txt: await p.$$eval('.srail button', x => x.map(b => b.textContent.trim())),
    });
    let r = await rail();
    ok(
      `${vw}: старый вид — в колонке «Токен», «Лавка», «Профессии», «Книга заклинаний»`,
      r.txt.join('|') === 'Токен|Лавка|Профессии|Книга заклинаний',
      r.txt.join('|')
    );
    ok(`${vw}: старый вид — «Профессии» открывают книгу профессий`, await winBy('.srail [data-qol="profs"]', 'prof'));
    ok(`${vw}: старый вид — «Книга заклинаний» открывает книгу заклинаний`, await winBy('.srail [data-sbook]', 'spells'));
    if (vw === 1440) await p.screenshot({ path: path.join(SHOTS, `au5-old-${vw}.png`) });

    // ---------- новый вид ----------
    await setView('new');
    const nw = await look();
    ok(`${vw}: новый вид — метка .sh-wv у листа`, nw.on);
    ok(`${vw}: шапка в оформлении нового вида (фон и рамка другие)`, nw.hbg !== old0.hbg && /gradient/.test(nw.hbg), nw.hbg);
    ok(`${vw}: имя в шапке — шрифтом заголовков, без капса`, /^none.*Cormorant/.test(nw.nmT) && nw.nmT !== old0.nmT, nw.nmT);
    ok(`${vw}: пустое «Избранное» — звезда в шапке`, nw.star && !nw.fav, nw.fav);
    const pts = await p.$('.shead .sh-pts-t');
    if (pts) ok(`${vw}: полоса очков — заголовок без капса`, (await pts.evaluate(x => getComputedStyle(x).textTransform)) === 'none');
    const titles = await p.$$eval('.wv-tab', x => x.map(d => d.textContent.trim()));
    ok(
      `${vw}: в новом виде нет раздела «Снаряжение»`,
      !titles.some(t => /снаряж/i.test(t)) && titles.includes('Инвентарь'),
      titles.join(',')
    );
    ok(`${vw}: открыт «Инвентарь»`, (await p.$eval('.wv-cur', x => x.textContent)) === 'Инвентарь');
    const inv = await p.evaluate(() => {
      const q = s => document.querySelector('.wv-page ' + s);
      return {
        money: !!q('.wv-top [data-wvmoney]'),
        load: /нагрузка/.test((q('.wv-top') || {}).textContent || ''),
        // ремесло — в книге профессий, в инвентаре его нет (замечание автора 15.12.2026); книга — кнопкой «Профессии» справа
        craft: !q('.craft, .wv-craft') && !!document.querySelector('.srail [data-qol="profs"], .wv-acts [data-qol="profs"]'),
        own: !!q('.wv-tools [data-gnew="e"]'),
        add: /Добавить или купить предмет/.test((q('.wv-tools [data-gadd="item"]') || {}).textContent || ''),
        find: !!q('.wv-tools [data-gefind]'),
        sort: document.querySelectorAll('.wv-page .wv-tools [data-gesort]').length,
        dr: document.querySelectorAll('.wv-page .wv-drs > div, .wv-page .wv-drs > button').length,
      };
    });
    ok(`${vw}: «Инвентарь» — деньги и нагрузка`, inv.money && inv.load, JSON.stringify(inv));
    ok(`${vw}: «Инвентарь» — без раздела «Ремесло», «Профессии» — кнопкой`, inv.craft);
    ok(`${vw}: «Инвентарь» — «Своя запись» и «Добавить или купить предмет»`, inv.own && inv.add);
    ok(`${vw}: «Инвентарь» — поиск и порядок (4 кнопки)`, inv.find && inv.sort === 4);
    ok(`${vw}: «Инвентарь» — СП по частям тела (9 частей, с ЖВО)`, inv.dr === 9, String(inv.dr));
    // поиск
    const all = await p.$$eval('.wv-inv .wv-cell', x => x.length);
    await p.fill('.wv-tools [data-gefind]', 'шлем');
    await p.waitForTimeout(900);
    const found = await p.$$eval('.wv-inv .wv-cell', x => x.map(c => c.getAttribute('aria-label')));
    ok(`${vw}: поиск «шлем» — только шлем`, found.length === 1 && /шлем/i.test(found[0]), JSON.stringify(found));
    ok(
      `${vw}: после поиска фокус остается в поле`,
      await p.evaluate(() => document.activeElement && document.activeElement.matches('[data-gefind]'))
    );
    await p.fill('.wv-tools [data-gefind]', '');
    await p.waitForTimeout(900);
    ok(`${vw}: пустой поиск возвращает все вещи`, (await p.$$eval('.wv-inv .wv-cell', x => x.length)) === all);
    // порядок по названию
    await p.click('.wv-tools [data-gesort="name"]');
    await p.waitForTimeout(700);
    const names = (await load()).data.equip.map(e => e.name);
    ok(
      `${vw}: «А–Я» упорядочил вещи`,
      names.length > 2 && names.every((n, i) => !i || names[i - 1].localeCompare(n, 'ru') <= 0),
      names.join(',')
    );
    // действия предмета в подсказке: количество, продать, убрать
    await p.click('.wv-inv .wv-cell');
    await p.waitForTimeout(400);
    ok(`${vw}: подсказка предмета — «½» и «×»`, (await p.$('.wv-tip [data-gesell]')) && (await p.$('.wv-tip [data-gedel]')));
    // карточка по щелчку открыта у вещи и может закрывать кнопки над сеткой — закрыть
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    // «Своя запись» открывает окно правки
    await p.click('.wv-tools [data-gnew="e"]');
    await p.waitForTimeout(800);
    const dlg = await p.$('.gx-ov');
    ok(`${vw}: «Своя запись» открывает окно правки`, !!dlg);
    const nEq = (await load()).data.equip.length;
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    if (await p.$('.gx-ov')) {
      await p.keyboard.press('Escape');
      await p.waitForTimeout(300);
    }
    await p.waitForTimeout(400);
    ok(`${vw}: Esc закрыл окно, пустая запись не осталась`, !(await p.$('.gx-ov')) && (await load()).data.equip.length <= nEq);
    // «Добавить или купить предмет» открывает компендиум сбоку (лавку)
    await p.click('.wv-tools [data-gadd="item"]');
    await p.waitForTimeout(900);
    ok(`${vw}: «Добавить или купить предмет» открывает компендиум`, !!(await p.$('.cp-side')));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    // сохраненная вкладка «Снаряжение» открывает «Инвентарь»
    await p.evaluate(async i => {
      const c = await api.charLoad(i);
      c.lastTab = 'eq';
      await api.charSave(c);
    }, id);
    await open(id);
    ok(`${vw}: C.lastTab «Снаряжение» → «Инвентарь»`, (await p.$eval('.wv-cur', x => x.textContent)) === 'Инвентарь');
    // клавиши ] и [
    await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await p.keyboard.press(']');
    await p.waitForTimeout(700);
    const nx = await p.$eval('.wv-cur', x => x.textContent);
    await p.keyboard.press('[');
    await p.waitForTimeout(700);
    ok(`${vw}: ] и [ листают разделы (${nx})`, nx !== 'Инвентарь' && (await p.$eval('.wv-cur', x => x.textContent)) === 'Инвентарь');
    // кнопки всех разделов (отзыв игрока 15.12.2026): каждая открывает свой раздел, «Снаряжения» среди них нет
    const dotTab = nm => p.$$eval('.wv-tab', (l, nm) => (l.find(x => x.textContent.trim() === nm) || {}).dataset.ptab, nm);
    await p.click(`.wv-tab[data-ptab="${await dotTab('Бой')}"]`);
    await p.waitForTimeout(700);
    ok(
      `${vw}: кнопка «Бой» открывает «Бой», шапка в новом виде`,
      (await p.$eval('.wv-cur', x => x.textContent)) === 'Бой' && (await look()).on
    );
    r = await rail();
    ok(`${vw}: новый вид (Бой) — в колонке те же 4 кнопки`, r.txt.join('|') === 'Токен|Лавка|Профессии|Книга заклинаний', r.txt.join('|'));
    // «⋯» (какие разделы показывать) не наложен на кнопки разделов и на экране; у кнопок с подписью нет всплывающей подсказки
    const nav = await p.evaluate(() => {
      const R = s => {
          const e = document.querySelector(s);
          return e ? e.getBoundingClientRect().toJSON() : null;
        },
        cross = (a, b) => !!(a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
      const m = R('.wv-nav .stabs-m > summary'),
        tabs = [...document.querySelectorAll('.wv-nav .wv-tab')],
        // на узком экране вкладки прокручиваются: считается видимая часть, обрезанная рядом
        box = R('.wv-nav .wv-tabs'),
        dots = tabs.map(d => {
          const r = d.getBoundingClientRect().toJSON();
          return { ...r, right: Math.min(r.right, box.right), left: Math.min(r.left, box.right) };
        });
      return {
        m: !!m,
        hit: dots.some(d => cross(m, d)),
        size: m && dots[0] ? [Math.round(m.height), Math.round(dots[0].height)] : null,
        inView: m ? m.right <= innerWidth + 0.5 && m.left >= 0 : false,
        title: tabs.map(b => b.getAttribute('title') || b.dataset.tip || '').join(''),
        aria: tabs.every(b => b.textContent.trim()),
      };
    });
    ok(`${vw}: «⋯» не перекрывает кнопки разделов`, nav.m && !nav.hit && nav.inView, JSON.stringify(nav));
    ok(
      `${vw}: «⋯» почти той же высоты, что кнопки разделов`,
      nav.size && Math.abs(nav.size[0] - nav.size[1]) <= 4,
      JSON.stringify(nav.size)
    );
    ok(`${vw}: у кнопок разделов подпись, всплывающей подсказки нет`, nav.title === '' && nav.aria, nav.title);
    const mt = await p.$$eval('.wv-nav .stabs-l [data-ptabh]', x => x.map(i => i.closest('label').textContent.trim()));
    ok(`${vw}: в «⋯» разделы макета, «Снаряжения» нет`, mt.length > 3 && !mt.some(t => /снаряж/i.test(t)), mt.join(','));
    await p.click(`.wv-tab[data-ptab="${await dotTab('Инвентарь')}"]`);
    await p.waitForTimeout(700);
    r = await rail();
    ok(
      `${vw}: новый вид (Инвентарь) — в колонке те же 4 кнопки`,
      r.txt.join('|') === 'Токен|Лавка|Профессии|Книга заклинаний',
      r.txt.join('|')
    );
    ok(`${vw}: новый вид — «Профессии» открывают книгу профессий`, await winBy('.srail [data-qol="profs"]', 'prof'));
    ok(`${vw}: новый вид — «Книга заклинаний» открывает книгу заклинаний`, await winBy('.srail [data-sbook]', 'spells'));
    await p.screenshot({ path: path.join(SHOTS, `au5-new-${vw}.png`) });

    // ---------- обратно в старый ----------
    await setView('');
    const old1 = await look();
    ok(
      `${vw}: «Старый» — шапка и «Избранное» как прежде`,
      !old1.on && old1.hbg === old0.hbg && old1.nmT === old0.nmT && old1.fav === old0.fav,
      JSON.stringify([old0, old1])
    );
    ok(`${vw}: «Старый» — вкладка «Снаряжение» и лист без .wv`, (await p.$('.stabs .stab[data-ptab="eq"]')) && !(await p.$('.sheet.wv')));
    await p.click('.stabs .stab[data-ptab="eq"]').catch(() => p.$eval('.stabs .stab[data-ptab="eq"]', x => x.click()));
    await p.waitForTimeout(800);
    ok(
      `${vw}: «Старый» — «Снаряжение» с прежним списком, без раздела «Ремесло»`,
      (await p.$('.g-inv .g-addrow [data-gadd="item"]')) && !(await p.$('.g-inv .craft'))
    );

    // задача 4: акценты листа — из цветовой схемы персонажа (c.theme), золото — только без своей схемы
    const acc = () =>
      p.evaluate(() => {
        const wv = document.querySelector('.sheet.wv'),
          h = document.querySelector('.shead'),
          ti = document.querySelector('.sheet .blk > h3, .sheet .wv-cur'),
          v = (e, k) => (e ? getComputedStyle(e).getPropertyValue(k).trim() : '');
        return {
          sh: getComputedStyle(document.body).getPropertyValue('--sh-accent').trim(),
          wv: v(wv, '--wv-gold'),
          hd: v(h, '--wv-gold'),
          ac: v(wv, '--ac'),
          tc: ti ? getComputedStyle(ti).color : '',
        };
      });
    const setTh = th =>
      p.evaluate(
        async ([i, th]) => {
          const c = await api.charLoad(i);
          if (th) {
            c.theme = th;
            c.themeSet = 1;
          } else {
            delete c.theme;
            delete c.themeSet;
          }
          c.view = 'witcher';
          await api.charSave(c);
        },
        [id, th]
      );
    await setTh('depth');
    await open(id);
    let A = await acc();
    ok(
      `${vw}: схема «Глубина», новый вид — акцент листа и шапки = акцент схемы`,
      A.sh === '#2bb3c9' && A.wv === A.sh && A.hd === A.sh && A.ac === A.sh,
      JSON.stringify(A)
    );
    ok(
      `${vw}: схема «Глубина» — заголовок раздела не золотой (синий канал выше красного)`,
      (() => {
        const n = (A.tc.match(/[\d.]+/g) || []).map(Number),
          [r, , b] = /^color\(/.test(A.tc) ? n.map(x => x * 255) : n;
        return b > r;
      })(),
      A.tc
    );
    await setView('');
    A = await acc();
    ok(`${vw}: схема «Глубина», старый вид — акцент схемы`, A.sh === '#2bb3c9' && !(await look()).on, JSON.stringify(A));
    await setTh('');
    await open(id);
    A = await acc();
    ok(`${vw}: без своей схемы новый вид — золото`, /^#c8a55e$|^#d6b24c$/.test(A.wv), JSON.stringify(A));

    // GURPS без заклинаний и ремесла: в колонке только «Токен» и «Лавка»
    await open(gid);
    r = await rail();
    ok(`${vw}: GURPS без заклинаний — без «Профессий» и «Книги заклинаний»`, r.txt.join('|') === 'Токен|Лавка', r.txt.join('|'));
    ok(`${vw}: другой персонаж — метки .sh-wv нет`, !(await look()).on);
    await p.close();
  }
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
