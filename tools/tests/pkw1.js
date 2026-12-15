// Окно выбора с превью (app/pick-win.js, 15.12.2026): тема листа во вкладке «Экспорт» и на первом шаге создания —
// кнопка с текущей темой, по щелчку окно карточек по группам с поиском; выбор ставит тему, Esc закрывает без выбора.
// Настройки: «Вид оформления» — окно со снимками, выбор через window.uiLook.
// 1440 и 390: окно на экране, карточки не вылезают за окно. Запуск: node tools/tests/pkw1.js (сервер на 8765).
// Снимки — tools/tests/pkw1/ (не в git).
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const SHOTS = path.join(__dirname, 'pkw1');
fs.mkdirSync(SHOTS, { recursive: true });
const out = [],
  errs = [];
const ok = (n, c, d) => out.push((c ? 'OK   ' : 'FAIL ') + n + (d !== undefined && !c ? ' ' + d : ''));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(w + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(async () => {
      const x = document.querySelector('#wnCard');
      if (x) x.remove();
      const S = await VTT.Sys.get('gurps4'),
        d = GURPS4.blank(S);
      await api.charSave({
        id: 'pkw1',
        system: 'gurps4',
        name: 'Окно выбора',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      });
    });
    // «Макет» → «Оформление» (разметка — exportTab в режиме 'look')
    await p.evaluate(() => VTT.go('char', { charId: 'pkw1', tab: 'layout' }));
    await p.waitForTimeout(1200);
    await p.click('.ted-seg [data-kind="look"]');
    await p.waitForTimeout(800);
    // ---------- «Оформление»: тема листа ----------
    const btn = await p.$('#cv .pkw-btn, .pkw-btn');
    ok(`${w} «Оформление»: тема листа — кнопка с окном, выпадающего списка нет`, !!btn && !(await p.$('.thm-menu')));
    if (!btn) continue;
    const cur0 = await p.$eval('.pkw-btn', x => x.textContent.trim());
    await btn.click();
    await p.waitForTimeout(400);
    const win = await p.evaluate(() => {
      const box = document.querySelector('#mdl .pkw-win');
      if (!box) return null;
      const R = box.getBoundingClientRect(),
        cards = [...box.querySelectorAll('.chs-card')],
        out = cards.filter(c => {
          const r = c.getBoundingClientRect();
          return r.width && (r.right > R.right + 1 || r.left < R.left - 1);
        });
      return {
        n: cards.length,
        groups: [...box.querySelectorAll('.pkw-g > b')].map(x => x.textContent),
        on: (box.querySelector('.chs-card.on') || {}).textContent || '',
        focus: document.activeElement && document.activeElement.classList.contains('chs-card'),
        inView: R.left >= 0 && R.right <= innerWidth + 1 && R.top >= 0 && R.bottom <= innerHeight + 1,
        out: out.length,
        all: VTT.allThemes ? VTT.allThemes().length : -1,
      };
    });
    ok(`${w} окно выбора открылось, карточки по группам`, !!win && win.n > 5 && win.groups.length >= 2, JSON.stringify(win));
    if (!win) continue;
    ok(`${w} текущая тема отмечена, фокус на ней`, !!win.on && cur0.includes(win.on.trim()) && win.focus, JSON.stringify([cur0, win.on]));
    ok(`${w} окно на экране, карточки не вылезают`, win.inView && !win.out, JSON.stringify(win));
    await p.screenshot({ path: path.join(SHOTS, `export-${w}.png`) });
    // поиск
    const first = await p.$$eval('#mdl .chs-card', L => L.map(x => x.textContent.trim()));
    const word = (first.find(x => x !== win.on.trim()) || first[1]).split(/\s+/)[0];
    await p.fill('#mdl .pkw-q', word);
    await p.waitForTimeout(200);
    const vis = await p.$$eval('#mdl .chs-card:not([hidden])', L => L.map(x => x.textContent.trim()));
    ok(
      `${w} поиск «${word}» оставляет подходящие`,
      vis.length >= 1 && vis.length < first.length && vis.every(x => x.toLowerCase().includes(word.toLowerCase())),
      vis.join(', ')
    );
    // Esc — без выбора
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok(
      `${w} Esc закрывает окно, тема прежняя`,
      !(await p.$('#mdl .pkw-win')) && (await p.$eval('.pkw-btn', x => x.textContent.trim())) === cur0
    );
    // выбор
    await p.click('.pkw-btn');
    await p.waitForTimeout(300);
    const pick = await p.evaluate(() => {
      const c = [...document.querySelectorAll('#mdl .chs-card')].find(x => !x.classList.contains('on'));
      return c ? { id: c.dataset.themePick, name: c.textContent.trim() } : null;
    });
    await p.click(`#mdl .chs-card[data-theme-pick="${pick.id}"]`);
    await p.waitForTimeout(700);
    const after = await p.evaluate(async () => ({
      theme: (await api.charLoad('pkw1')).theme,
      open: !!document.querySelector('#mdl .pkw-win'),
      btn: document.querySelector('.pkw-btn').textContent.trim(),
    }));
    ok(
      `${w} щелчок по карточке ставит тему и закрывает окно`,
      after.theme === pick.id && !after.open && after.btn.includes(pick.name.replace('×', '').trim()),
      JSON.stringify([pick, after])
    );
    // ---------- первый шаг создания: та же кнопка ----------
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(500);
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="gurps4"]');
    await p.waitForTimeout(1500);
    await p.evaluate(() => {
      const d = document.querySelector('.wz-theme');
      if (d) d.open = true;
    });
    const wb = await p.$('.wz-theme .pkw-btn');
    ok(`${w} создание: «Цветовая схема листа» — та же кнопка с окном`, !!wb);
    if (wb) {
      await wb.click();
      await p.waitForTimeout(300);
      const id = await p.evaluate(() => {
        const c = [...document.querySelectorAll('#mdl .chs-card')].find(x => !x.classList.contains('on'));
        return c && c.dataset.wtheme;
      });
      await p.click(`#mdl .chs-card[data-wtheme="${id}"]`);
      await p.waitForTimeout(500);
      const t = await p.evaluate(() => VTT.state.char && VTT.state.char.theme);
      ok(`${w} создание: выбор в окне ставит схему персонажу`, t === id, JSON.stringify([id, t]));
      const bs = await p.evaluate(() => document.body.dataset.sheet);
      ok(`${w} создание: мастер сразу в выбранной схеме, не в желтой по умолчанию`, bs === id, JSON.stringify([id, bs]));
      await p.screenshot({ path: path.join(SHOTS, `wizard-${w}.png`) });
    }
    // ---------- настройки: вид оформления — окно со снимками (ui-look.js через window.uiLook) ----------
    await p.evaluate(() => VTT.go('about'));
    await p.waitForTimeout(1200);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll && VTT.SetUi.revealAll());
    await p.waitForTimeout(300);
    const lb = await p.$('.pkw[data-pkw-title="Вид оформления"] .pkw-btn');
    ok(`${w} настройки: «Вид оформления» — кнопка с окном превью`, !!lb);
    if (lb) {
      await lb.scrollIntoViewIfNeeded();
      await lb.click();
      await p.waitForTimeout(800);
      const lw = await p.evaluate(() =>
        [...document.querySelectorAll('#mdl [data-qlookpick]')].map(x => ({
          id: x.dataset.qlookpick,
          img: (x.querySelector('img') || {}).naturalWidth || 0,
          on: x.classList.contains('on'),
        }))
      );
      ok(
        `${w} окно вида: три снимка загружены, текущий отмечен`,
        lw.length === 3 && lw.every(x => x.img > 0) && lw.some(x => x.on && x.id === 'forged'),
        JSON.stringify(lw)
      );
      await p.screenshot({ path: path.join(SHOTS, `look-${w}.png`) });
      await p.click('#mdl [data-qlookpick="quiet"]');
      await p.waitForTimeout(500);
      const lk = await p.evaluate(() => ({
        look: window.uiLook.get(),
        body: document.body.classList.contains('look-quiet'),
        btn: document.querySelector('.pkw[data-pkw-title="Вид оформления"] .pkw-btn').textContent.trim(),
        radio: (document.querySelector('select[data-qlook] ~ .qch-row .qch-o.on') || {}).dataset?.qch,
      }));
      ok(
        `${w} выбор в окне ставит вид через uiLook, ряд и кнопка обновлены`,
        lk.look === 'quiet' && lk.body && lk.radio === 'quiet' && /Строгий/.test(lk.btn),
        JSON.stringify(lk)
      );
      await p.evaluate(() => window.uiLook.set('forged'));
    }
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  const f = out.filter(x => x.startsWith('FAIL')).length;
  console.log(`pkw1: ${out.length - f} из ${out.length}`);
  await b.close();
  process.exit(f ? 1 : 0);
})();
