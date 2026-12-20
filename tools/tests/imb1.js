// Пакетный импорт персонажей на главной: перетаскивание пачки, выбор папки, очередь вопросов (АвПП, совпадение имени),
// «Пропустить / Заменить / Добавить копию», «Пропустить все», сводка с «Открыть» и отчетом, ошибки файлов, предел 200 файлов,
// окно хода без замирания и одна перестройка списка за пачку.
// Запуск (нужен сервер на 8765): node tools/tests/imb1.js. Шаблоны АвПП берутся из dist/gmentor-avpp (24 файла gmentor),
// если их нет — из встроенного примера gmentor.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const DIR = path.join(__dirname, '..', '..', 'dist', 'gmentor-avpp');
// запасной пример: простой GURPS-персонаж gmentor (не АвПП, без вопроса)
const SAMPLE = n => `<character version="2"><profile><name>${n}</name><tech_level>3</tech_level></profile><total_points>100</total_points>
<st>11</st><dx>12</dx><iq>10</iq><ht>11</ht><advantage_list></advantage_list><skill_list>
<skill version="2"><name>Broadsword</name><difficulty>DX/A</difficulty><points>4</points></skill></skill_list></character>`;
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [],
    res = [];
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8765' });
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('.home', { timeout: 30000 });
  await W(800);
  const real = fs.existsSync(DIR)
    ? fs
        .readdirSync(DIR)
        .filter(f => f.endsWith('.xml'))
        .sort()
    : [];
  const tpl = real.length
    ? real.map(f => ({ name: f, text: fs.readFileSync(path.join(DIR, f), 'utf8') }))
    : ['Проба 1', 'Проба 2', 'Проба 3'].map(n => ({ name: n + '.xml', text: SAMPLE(n) }));
  console.log('файлов шаблонов:', tpl.length, real.length ? '(dist/gmentor-avpp)' : '(встроенный пример)');
  // перетаскивание пачки файлов на главную
  const drop = files =>
    p.evaluate(files => {
      const dt = new DataTransfer();
      for (const f of files) dt.items.add(new File([f.text], f.name));
      const v = document.querySelector('#view');
      v.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      v.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, files);
  // окно вопроса (choose): заголовок, текст, кнопки
  const ask = () =>
    p.evaluate(() => {
      const o = [...document.querySelectorAll('.mdl.hchoose:not(.held)')].pop();
      return o
        ? {
            t: o.querySelector('h3').textContent,
            p: (o.querySelector('p') || {}).textContent || '',
            b: [...o.querySelectorAll('[data-ch]')].map(x => x.textContent.trim()),
          }
        : null;
    });
  const press = txt =>
    p.evaluate(txt => {
      const o = [...document.querySelectorAll('.mdl.hchoose:not(.held)')].pop();
      const x = [...o.querySelectorAll('[data-ch]')].find(x => x.textContent.trim() === txt);
      x.click();
    }, txt);
  // ответы на очередь вопросов: fn(вопрос) → текст кнопки (null — Esc)
  const answer = async (fn, max = 200) => {
    const seen = [];
    for (let i = 0; i < max; i++) {
      await p.waitForFunction(() => document.querySelector('.mdl.hchoose:not(.held)') || document.querySelector('.himpb .hb-foot'), null, {
        timeout: 30000,
      });
      const q = await ask();
      if (!q) break;
      seen.push(q);
      const a = fn(q);
      if (a === null) await p.keyboard.press('Escape');
      else await press(a);
      await W(30);
    }
    await p.waitForSelector('.himpb .hb-foot', { timeout: 30000 });
    return seen;
  };
  const summary = () =>
    p.evaluate(() => ({
      sum: document.querySelector('.himpb .hb-sum').innerText,
      ok: [...document.querySelectorAll('.himpb .hb-ok')].map(
        x => x.querySelector('b').textContent + (x.querySelector('.badge') ? ' [' + x.querySelector('.badge').textContent + ']' : '')
      ),
      dup: [...document.querySelectorAll('.himpb .hb-dup')].map(x => x.querySelector('b').textContent),
      bad: [...document.querySelectorAll('.himpb .hb-bad')].map(
        x => x.querySelector('b').textContent + ': ' + x.querySelector('.hb-note').textContent
      ),
    }));
  const chars = () => p.evaluate(async () => (await api.charList()).map(x => ({ id: x.id, name: x.name, system: x.system })));
  // счетчик перестроек #view и кадров во время пачки
  await p.evaluate(() => {
    const v = document.querySelector('#view'),
      d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    window.__rb = 0;
    Object.defineProperty(v, 'innerHTML', {
      configurable: true,
      get() {
        return d.get.call(this);
      },
      set(x) {
        window.__rb++;
        d.set.call(this, x);
      },
    });
    // перерисовка сверкой Morph.html(#view, …) собирает новую разметку в пустой копии узла (cloneNode(false)) — тоже перестройка
    const cn = v.cloneNode;
    v.cloneNode = function (deep) {
      if (!deep) window.__rb++;
      return cn.call(this, deep);
    };
    window.__fr = 0;
    const t = () => {
      window.__fr++;
      requestAnimationFrame(t);
    };
    requestAnimationFrame(t);
  });

  // 1. пачка: шаблоны + испорченный JSON + пустой .gcs + заметка .txt + чужой XML
  ok('кнопка «Загрузить несколько» на главной', !!(await p.$('#impMany')));
  const bad = [
    { name: 'испорчен.json', text: '{ "name": "Обрыв", ' },
    { name: 'пустой.gcs', text: '   ' },
    { name: 'заметка.txt', text: 'просто текст' },
    { name: 'чужой.xml', text: '<?xml version="1.0"?><svg></svg>' },
  ];
  const L0 = await chars();
  await p.evaluate(() => ((window.__rb = 0), (window.__fr = 0)));
  await drop([...tpl, ...bad]);
  await p.waitForSelector('.himpb', { timeout: 10000 });
  ok(
    'окно хода с «N из M»',
    /из \d+/.test(await p.$eval('.himpb .hb-prog', x => x.textContent).catch(() => '')) || !!(await p.$('.himpb .hb-foot'))
  );
  let skip1 = '';
  const q1 = await answer(q => {
    if (/похож на персонажа Warcraft/.test(q.t)) {
      // один файл пропускаем, остальные — как АвПП
      if (!skip1) {
        skip1 = q.t;
        return 'Пропустить файл';
      }
      return 'Импортировать как АвПП';
    }
    return q.b[0];
  });
  const s1 = await summary();
  const avppQ = q1.filter(q => /Warcraft/.test(q.t));
  ok(
    'вопросы АвПП — после прохода, в окне есть «Пропустить файл» и «Пропустить все»',
    !real.length || (avppQ.length === tpl.length && avppQ.every(q => q.b.includes('Пропустить все') && q.b.includes('Пропустить файл'))),
    `${avppQ.length} вопросов`
  );
  ok(
    'загружено на один меньше шаблонов (один пропущен)',
    s1.ok.length === (real.length ? tpl.length - 1 : tpl.length),
    s1.ok.length + ' из ' + tpl.length
  );
  ok(
    'испорченный JSON — причина в сводке',
    s1.bad.some(x => /испорчен\.json: .*JSON/.test(x)),
    JSON.stringify(s1.bad)
  );
  ok(
    'пустой файл — причина в сводке',
    s1.bad.some(x => /пустой\.gcs: файл пустой/.test(x))
  );
  ok(
    'неподдерживаемый формат — «формат не распознан»',
    s1.bad.some(x => /заметка\.txt: формат не распознан/.test(x))
  );
  ok(
    'чужой XML — «не из gmentor»',
    s1.bad.some(x => /чужой\.xml: .*не из GMentor/.test(x))
  );
  ok('пропуск по ответу — «отказ пользователя»', !real.length || s1.bad.some(x => /отказ пользователя/.test(x)));
  ok('итог в сводке', /Загружено: \d+/.test(s1.sum) && /Пропущено: \d+/.test(s1.sum), s1.sum.replace(/\n/g, ' | '));
  const L1 = await chars();
  ok('персонажи записаны', L1.length === L0.length + s1.ok.length, `${L0.length} → ${L1.length}`);
  ok('АвПП-шаблоны записаны как АвПП', !real.length || L1.filter(x => x.system === 'avpp').length === s1.ok.length);
  const rb1 = await p.evaluate(() => [window.__rb, window.__fr]);
  ok('список за окном перестроен один раз за пачку', rb1[0] === 1, 'перестроек ' + rb1[0]);
  ok('окно не замирает: кадры шли во время пачки', rb1[1] > 20, 'кадров ' + rb1[1]);
  // отчет
  await p.click('.himpb [data-hbrep]');
  await W(300);
  const rep = await p.evaluate(() => navigator.clipboard.readText());
  ok(
    '«Скопировать отчет»: итог и строки файлов',
    /^Загружено: /.test(rep) && /испорчен\.json/.test(rep) && /^\+ /m.test(rep),
    rep.split('\n').length + ' строк'
  );
  await p.click('.himpb [data-mclose]');
  await W(300);

  // 2. повтор трех файлов: совпадение имени — «Пропустить» (по умолчанию, Esc), «Заменить», «Добавить копию»; «Пропустить все»
  const three = tpl.slice(-3);
  await p.evaluate(() => (window.__rb = 0));
  await drop(three);
  let k = 0;
  const q2 = await answer(q => {
    if (/Warcraft/.test(q.t)) return 'Импортировать как АвПП';
    if (/уже есть/.test(q.t)) {
      k++;
      return k === 1 ? null : k === 2 ? 'Заменить' : 'Добавить копию';
    }
    return q.b[0];
  });
  const dupQ = q2.filter(q => /уже есть/.test(q.t));
  ok(
    'совпадение имени: Пропустить / Заменить / Добавить копию / Пропустить все',
    dupQ.length === 3 && dupQ[0].b.join('/') === 'Пропустить/Заменить/Добавить копию/Пропустить все',
    dupQ.map(q => q.b.join('/'))[0]
  );
  const s2 = await summary();
  ok('Esc — пропуск, строка «уже есть» в сводке', s2.dup.length === 1, JSON.stringify(s2.dup));
  ok(
    'замена и копия отмечены',
    s2.ok.some(x => /\[заменен\]/.test(x)) && s2.ok.some(x => /\(копия\) \[копия\]/.test(x)),
    JSON.stringify(s2.ok)
  );
  const L2 = await chars();
  ok('замена не добавила персонажа, копия добавила', L2.length === L1.length + 1, `${L1.length} → ${L2.length}`);
  // кнопка в сводке: «Добавить копию» для пропущенного — имя «(копия)», для второго раза — «(копия 2)»
  await p.click('.himpb .hb-dup [data-hbdo="copy"]');
  await W(500);
  const s2b = await summary();
  ok(
    '«Добавить копию» из сводки — строка меняется на месте',
    s2b.dup.length === 0 && s2b.ok.length === s2.ok.length + 1,
    JSON.stringify(s2b.ok)
  );
  ok('итог сводки обновлен', /Загружено: 3/.test(s2b.sum), s2b.sum.replace(/\n/g, ' | '));
  // «Открыть» — лист персонажа
  const openId = await p.$eval('.himpb [data-hbopen]', x => x.dataset.hbopen);
  await p.click('.himpb [data-hbopen]');
  await W(1500);
  ok('«Открыть» открывает лист', await p.evaluate(id => VTT.state.view === 'char' && (VTT.state.char || {}).id === id, openId));
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('.home');
  await W(500);

  // 3. еще раз те же три: копия получает «(копия 2)»; затем «Пропустить все» снимает остальные вопросы
  await drop(three);
  let k3 = 0;
  await answer(q => {
    if (/Warcraft/.test(q.t)) return k3 ? 'Пропустить все' : 'Импортировать как АвПП';
    if (/уже есть/.test(q.t)) {
      k3++;
      return 'Добавить копию';
    }
    return q.b[0];
  });
  const s3 = await summary();
  ok(
    'вторая копия — «(копия 2)»',
    s3.ok.some(x => /\(копия 2\)/.test(x)),
    JSON.stringify(s3.ok)
  );
  ok(
    '«Пропустить все» — остальные с вопросом пропущены',
    s3.bad.filter(x => /Пропустить все|отказ пользователя/.test(x)).length === 2,
    JSON.stringify(s3.bad)
  );
  await p.click('.himpb [data-mclose]');
  await W(300);

  // 4. папка через «Загрузить несколько» (выбор папки): прочие файлы только считаются
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-imb1-'));
  fs.mkdirSync(path.join(tmp, 'вложенная'));
  const gj = n => JSON.stringify({ system: 'dnd2024', name: n, data: {}, texts: [] });
  fs.writeFileSync(path.join(tmp, 'Первый.json'), gj('Папка Первый'));
  fs.writeFileSync(path.join(tmp, 'вложенная', 'Второй.json'), gj('Папка Второй'));
  fs.writeFileSync(path.join(tmp, 'портрет.png'), 'x');
  fs.writeFileSync(path.join(tmp, 'вложенная', 'заметки.txt'), 'x');
  // «Загрузить несколько» в новом интерфейсе — в меню «⋯» строки «Персонажи»
  if (!(await p.isVisible('#impMany'))) {
    await p.click('#hRoster [data-hmore]');
    await p.click('#hRoster [data-hproxy="impMany"]');
  } else await p.click('#impMany');
  await W(200);
  const fcP = p.waitForEvent('filechooser');
  await press('Выбрать папку');
  const fc = await fcP;
  await fc.setFiles(tmp);
  await p.waitForSelector('.himpb .hb-foot', { timeout: 30000 });
  const s4 = await summary();
  ok('папка с вложенной: оба персонажа', s4.ok.length === 2, JSON.stringify(s4.ok));
  ok('прочие файлы папки — числом в итоге', /Прочие файлы в папке .*: 2/.test(s4.sum), s4.sum.replace(/\n/g, ' | '));
  await p.click('.himpb [data-mclose]');
  fs.rmSync(tmp, { recursive: true, force: true });

  // 5. предел 200 файлов: 205 маленьких персонажей
  const many = Array.from({ length: 205 }, (_, i) => ({ name: `м${String(i).padStart(3, '0')}.json`, text: gj('Много ' + i) }));
  await p.evaluate(() => ((window.__rb = 0), (window.__fr = 0)));
  await drop(many);
  await p.waitForSelector('.himpb .hb-foot', { timeout: 120000 });
  const s5 = await summary();
  ok(
    'предел 200: загружено 200, лишние 5 — в итоге',
    s5.ok.length === 200 && /Сверх предела 200 файлов не загружено: 5/.test(s5.sum),
    s5.sum.replace(/\n/g, ' | ')
  );
  const rb5 = await p.evaluate(() => [window.__rb, window.__fr]);
  ok('200 файлов: одна перестройка списка, кадры шли', rb5[0] === 1 && rb5[1] > 50, `перестроек ${rb5[0]}, кадров ${rb5[1]}`);
  await p.click('.himpb [data-mclose]');

  // 6. один файл перетаскиванием — как раньше, без окна сводки
  await drop([{ name: 'Один.json', text: gj('Один Файл') }]);
  await W(1200);
  ok('один файл — обычный импорт без сводки', !(await p.$('.himpb')) && (await chars()).some(x => x.name === 'Один Файл'));
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad2 = res.filter(x => !x).length;
  console.log(bad2 ? `ПРОВАЛОВ: ${bad2} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad2 ? 1 : 0);
})();
