// Значки по умолчанию: FoM2 — заклинаниям, предметам и трюкам без своего значка он подбирается по словам; АвПП — значки фракций у рас.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 1000 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  // персонаж FoM2 с предметами и заклинаниями без своих значков
  const id = await p.evaluate(async () => {
    const S = await Sys.get('fom2');
    const c = { id: 'fh1', system: 'fom2', name: 'Проверка значков', data: FOM2.blank(S), items: [], attacks: [] };
    const it = (n, k, cat) =>
      c.items.push({ id: 'i' + c.items.length, name: n, kind: k || '', cat: cat || 'Прочее', rating: '1', note: '' });
    it('Стальной меч', 'длинный меч', 'Оружие');
    it('Охотничий лук', '', 'Оружие');
    it('Луковый суп');
    it('Боевой топор', '', 'Оружие');
    it('Зелье исцеления', '', 'Зелья и свитки');
    it('Кинжал', '', 'Оружие');
    it('Башенный щит', '', 'Доспехи');
    it('Веревка');
    it('Неведомая штука');
    const at = (n, sk) => c.attacks.push({ id: 'a' + c.attacks.length, name: n, skill: sk, bonus: '0', rating: '0', mana: '1', note: '' });
    at('Огненный шар', 'Разрушение');
    at('Ледяная стрела', 'Разрушение');
    at('Исцеление ран', 'Восстановление');
    at('Левитация', 'Изменения');
    at('Невидимость', 'Иллюзии');
    c.data.stunts = [{ name: 'Удар щитом', text: 'Я получаю +2 к атаке при помощи драки, когда бью щитом.', source: 'custom' }];
    await api.charSave(c);
    return c.id;
  });
  await p.reload();
  await p.waitForTimeout(1200);
  await p.click('.copen >> nth=0');
  await p.waitForTimeout(1000);
  const dump = async () =>
    p.$$eval('details.card', x =>
      x.map(d => {
        const n = d.querySelector('.nm');
        const i = n && n.querySelector('img');
        return (
          (n ? n.textContent.trim() : '?') +
          ' → ' +
          (i
            ? i
                .getAttribute('src')
                .replace(/^data:.{0,30}.*/, 'data')
                .split('/')
                .slice(-2)
                .join('/')
            : '—')
        );
      })
    );
  for (const t of await p.$$eval('.stabs .stab', x => x.map(y => y.textContent))) {
    await p.click(`.stabs >> text=${t}`);
    await p.waitForTimeout(400);
    const d = await dump();
    if (d.length) console.log(t + ':', d.join(' | '));
    const st = await p.$$eval('.stunt h3', x => x.map(h => h.textContent.trim() + ' → ' + (h.querySelector('img') ? 'есть' : '—')));
    if (st.length) console.log(t + ' трюки:', st.join(' | '));
  }

  // АвПП: значки фракций
  await p.click('#goHome');
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await p.waitForTimeout(1500);
  await (await p.$('.wz-s[data-step="name"]')).click();
  await p.waitForTimeout(900);
  // значок фракции — картинка или SVG-маска (icoTag): загружен, если у картинки есть размер, а у маски — url(…)
  console.log(
    'АвПП фракции:',
    await p.$$eval(
      '.av-fc',
      x =>
        x.filter(i =>
          i.tagName === 'IMG'
            ? i.complete && i.naturalWidth > 0
            : /url\(/.test(getComputedStyle(i).webkitMaskImage || getComputedStyle(i).maskImage || '')
        ).length +
        '/' +
        x.length
    )
  );
  console.log(errs.join(';') || 'NO ERRORS');
  await b.close();
})();
