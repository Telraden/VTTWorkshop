// Лавка АвПП после сведения дублей (tools/avpp-shop-dedupe.js) и кукла по полу (просьба автора 12.12.2026):
// дубли оружия ушли из лавки, замена по имени (alias) работает; фильтры оружия (класс, хват) и доспехов (материал, часть
// тела) вместе; пустой результат — понятная фраза; разные написания пола; кукла без переключателя, по полу персонажа.
// Снимки: tools/tests/shp1/<shop|doll>-<1440|390>-<light|dark>.png. Запуск (нужен сервер на 8765): node tools/tests/shp1.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
require('./oldview'); // лист с вкладками («Старый» вид) у персонажей без выбранного вида
const OUT = path.join(__dirname, 'shp1');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // ---------- данные ----------
  const D = await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      L = await GURPS4.lib(A),
      X = L.setting,
      ids = new Set(L.equipment.map(e => e.id)),
      by = n => L.equipment.find(e => e.name === n);
    const moon = by('Одеяние из луноткани'),
      GM = X.rules.gurpsEquip.mat || {};
    return {
      dec: {
        buck: ['e8R7Aeyi-XLcBxRRR', 'eH5da5Z6GVXJV-w6e', 'ebMHdVg1_8w2gfYk9'].filter(i => ids.has(i)).length,
        spike: ids.has('epwhFf9kvnxHuIvU_'),
        tgs: GURPS4.ruName(
          A,
          'e',
          L.equipment.find(e => e.id === 'eGaFQRUGwwvKMAC7r')
        ),
        price: [
          ['Клеймор', 'Эспадон'],
          ['Старый мушкет', 'Мушкет дворфов'],
          ['Кирбули-жилет', 'Чешуйчатый жилет'],
        ].map(([a, b]) => by(a).value === by(b).value),
        staff: (by('Боевой посох').weapons || []).length === (by('Шест').weapons || []).length,
        mat: [by('Бригантинный комплект').mat, GM['e2aCum4Em-phMWpWS'], GM['eE9YDq0au3FVMOGn_'], GM.e9Fm7uCmJf4sIInt2],
      },
      gone: ['e9G9wK59iIiHleYFE', 'eeQgU7KaAJKcO9rBW', 'eDvvL2vHAu58RLS-W', 'eVyHEXKevO0LgeoW8'].filter(i => ids.has(i)),
      bolas: L.equipment.filter(e => e.name === 'Bolas').length,
      alias: ['Shortsword', 'Small Knife', 'Sap'].map(n => X.rules.gurpsEquip.alias[n]),
      aliasFound: ['Абордажная сабля', 'Метательный нож', 'Blackjack'].every(n => L.equipment.some(e => e.name === n)),
      moon: moon && JSON.stringify(moon.dr),
      mat: ['Латный комплект', 'Кольчужная рубаха', 'Кирбули-жилет', 'Вязаная туника'].map(n => (by(n) || {}).mat),
      sex: ['ж', 'Жен', 'женский', 'Женщина', 'F', 'female', 'Woman', '♀', 'м', 'муж', 'Мужской', 'M', 'male', 'man', '♂', '', 'ящер'].map(
        GURPS4.sexWord
      ),
      gm: [
        GURPS4.genderOf({ facts: [{ k: 'Пол', v: 'жен' }] }),
        GURPS4.genderOf({ gender: 'f', facts: [] }),
        GURPS4.genderOf({ facts: [] }),
        GURPS4.genderOf({ gender: 'm', facts: [{ k: 'Пол', v: 'female' }] }),
        GURPS4.sexOf({ facts: [] }),
      ],
    };
  });
  ok('дубли ушли из лавки (Короткий меч, Малый нож, Болас B275, Мешочек с песком)', D.gone.length === 0 && D.bolas === 1, D.gone.join());
  ok(
    'замена по имени: Shortsword → Абордажная сабля, Small Knife → Метательный нож, Sap → Blackjack',
    D.aliasFound && D.alias.join() === 'Абордажная сабля,Метательный нож,Blackjack',
    D.alias.join()
  );
  ok('Одеяние из луноткани: СП 1 на торс, пах и руки, как в описании', /"n":1/.test(D.moon || '') && /arm/.test(D.moon || ''), D.moon);
  ok(
    'решения: баклеры GCS скрыты (с шипом остались), «Колющий клеймор», цены выровнены, Боевой посох как Шест, материал бригантины, сапог, меха, маски',
    D.dec.buck === 0 &&
      D.dec.spike &&
      D.dec.tgs === 'Колющий клеймор' &&
      D.dec.price.every(Boolean) &&
      D.dec.staff &&
      D.dec.mat.join() === 'plate,leather,leather,plate',
    JSON.stringify(D.dec)
  );
  ok('материал доспехов: латы, кольчуга, кожа, ткань', D.mat.join() === 'plate,mail,leather,cloth', D.mat.join());
  ok('написания пола', D.sex.join() === 'f,f,f,f,f,f,f,f,m,m,m,m,m,m,m,,', D.sex.join());
  ok(
    'кукла: поле «Пол» → пол при создании → мужская по умолчанию; поле важнее; для паха без пола — пусто',
    D.gm.join() === 'f,f,m,f,',
    D.gm.join()
  );
  // ---------- персонажи ----------
  await p.evaluate(async () => {
    const mk = async (id, name, ex) => {
      const A = await VTT.Sys.get('avpp'),
        L = await GURPS4.lib(A),
        it = JSON.parse(JSON.stringify(L.equipment.find(e => e.name === 'Кольчужная рубаха')));
      delete it.src;
      it.equipped = true;
      const d = {
        total: 150,
        tl: 3,
        attrs: {},
        traits: [],
        skills: [],
        spells: [],
        equip: [it],
        conds: [],
        origin: { race: 'человек', cls: 'воин' },
      };
      GURPS4.calc(d);
      await api.charSave({ id, name, system: 'avpp', data: d, facts: [], updated: new Date().toISOString(), ...ex });
    };
    await mk('shp1-f', 'Лавочница', { gender: 'f', facts: [{ k: 'Пол', v: 'жен' }] });
    await mk('shp1-n', 'Беспол', {});
  });
  const openChar = async id => {
    await p.reload();
    await W(1500);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.evaluate(i => VTT.go('char', { charId: i, tab: 'sheet' }), id);
    await W(1500);
  };
  const toInv = async () => {
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    for (const t of ['', ...tabs]) {
      if (t) await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(250);
      if (await p.$('.ar-dollw')) return true;
    }
    return false;
  };
  await openChar('shp1-n');
  await toInv();
  const n0 = await p.evaluate(() => ({
    t: (document.querySelector('.ar-sex') || {}).textContent || '',
    sw: document.querySelectorAll('[data-gsex]').length,
    art: (document.querySelector('.ar-art') || { getAttribute: () => '' }).getAttribute('href'),
  }));
  ok(
    'без пола: мужская кукла и подсказка, где указать пол; переключателя нет',
    /не указан/.test(n0.t) && n0.sw === 0 && /human-m/.test(n0.art),
    n0.t + ' ' + n0.art
  );
  // ---------- лавка: фильтры ----------
  await openChar('shp1-f');
  const shop = async () => {
    await p.evaluate(() => VTT.Rules.compendium('', 'item', { side: true }));
    await W(900);
  };
  await shop();
  const names = () => p.$$eval('#cpSide .cp-list .cp-nm b', L => L.map(x => x.textContent));
  const pick = async (cls, v) => {
    await p.selectOption(`#cpSide .${cls}`, v);
    await W(300);
  };
  const sels = await p.$$eval('#cpSide .cp-gear select', L =>
    L.map(x => x.className + ':' + [...x.options].map(o => o.textContent).join('|'))
  );
  ok('фильтры оружия и доспехов в лавке', sels.length === 4, sels.map(s => s.slice(0, 120)).join(' ;; '));
  await pick('cp-wc', 'sword');
  const sw = await names();
  ok(
    'Оружие: мечи — Клеймор и Палаш есть; Булавы, Шеста и Дубинки нет',
    sw.includes('Клеймор') && sw.includes('Палаш') && !sw.includes('Булава') && !sw.includes('Шест') && !sw.includes('Дубинка'),
    sw.length + ': ' + sw.slice(0, 8).join(', ')
  );
  await pick('cp-hd', 'two');
  const sw2 = await names();
  ok('мечи + двумя руками: Клеймор есть, Палаша нет', sw2.includes('Клеймор') && !sw2.includes('Палаш'), sw2.join(', '));
  await pick('cp-wc', 'axe');
  await pick('cp-hd', 'one');
  const ax = await names();
  ok('топоры одной рукой: Топорик есть, Табара нет', ax.includes('Топорик') && !ax.includes('Табар'), ax.join(', '));
  await pick('cp-wc', '');
  await pick('cp-hd', '');
  await pick('cp-mat', 'plate');
  await pick('cp-part', 'head');
  const ph = await names();
  ok(
    'латы + голова: Латный шлем есть, Кожаная шапка и Латный комплект — нет',
    ph.includes('Латный шлем') && !ph.includes('Кожаная шапка') && !ph.includes('Латный комплект'),
    ph.join(', ')
  );
  await pick('cp-part', 'leg');
  const pl = await names();
  ok(
    'латы + ноги: Латный комплект (на несколько частей) и Латные поножи',
    pl.includes('Латный комплект') && pl.includes('Латные поножи') && !pl.includes('Латный шлем'),
    pl.join(', ')
  );
  await pick('cp-mat', 'cloth');
  await pick('cp-wc', 'bow');
  const empty = await p.$eval('#cpSide .cp-list', x => x.textContent);
  ok('пустой результат — понятная фраза', /сними один из фильтров/.test(empty) && !/Пусто/.test(empty), empty);
  await pick('cp-wc', '');
  await pick('cp-part', '');
  await pick('cp-mat', '');
  // ---------- кукла по полу ----------
  await p.evaluate(() => document.querySelector('#cpSide .cp-x') && document.querySelector('#cpSide .cp-x').click());
  await toInv();
  const f0 = await p.evaluate(() => ({
    t: (document.querySelector('.ar-sex') || {}).textContent || '',
    sw: document.querySelectorAll('[data-gsex]').length,
    art: (document.querySelector('.ar-art') || { getAttribute: () => '' }).getAttribute('href'),
  }));
  ok(
    'пол «жен» при создании: женская кукла, переключателя нет',
    /женщина/.test(f0.t) && f0.sw === 0 && /human-f/.test(f0.art),
    f0.t + ' ' + f0.art
  );
  // ---------- снимки: 1440 и 390, светлая и темная ----------
  for (const theme of ['dark', 'light'])
    for (const w of [1440, 390]) {
      await p.setViewportSize({ width: w, height: w > 500 ? 900 : 844 });
      await p.evaluate(t => localStorage.setItem('vtt:appTheme', t), theme);
      await openChar('shp1-f');
      await shop();
      await pick('cp-wc', 'sword');
      await pick('cp-hd', 'two');
      const ov = await p.evaluate(() => {
        const s = document.querySelector('#cpSide');
        return s ? s.scrollWidth - s.clientWidth : -1;
      });
      ok(`лавка ${w} ${theme}: панель не шире экрана`, ov <= 1, 'лишнее ' + ov);
      await p.screenshot({ path: path.join(OUT, `shop-${w}-${theme}.png`) });
      await pick('cp-wc', '');
      await pick('cp-hd', '');
      await pick('cp-mat', 'leather');
      await pick('cp-part', 'torso');
      await p.screenshot({ path: path.join(OUT, `armor-${w}-${theme}.png`) });
      await p.evaluate(() => document.querySelector('#cpSide .cp-x') && document.querySelector('#cpSide .cp-x').click());
      await toInv();
      const dl = await p.$('.ar-dollw');
      if (dl) {
        await dl.scrollIntoViewIfNeeded();
        await dl.screenshot({ path: path.join(OUT, `doll-${w}-${theme}.png`) });
      }
    }
  ok('ошибок страницы нет', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(bad ? `ЕСТЬ ОШИБКИ: ${bad}` : `ВСЕ OK (${res.length})`);
  process.exit(bad ? 1 : 0);
})();
