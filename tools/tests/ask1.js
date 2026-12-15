// Все окна подтверждения (askOk) открываются в браузере: тексты достаются из кода (все вызовы askOk в app/*.js,
// подстановки ${…} заменяются примером), каждое окно открывается своим окном приложения на 1440 и 390.
// Проверяется: главная кнопка названа действием (не «Да» и не «ОК», кроме вопросов без глагола — они перечислены),
// окно целиком на экране, Enter подтверждает, Esc отменяет, после закрытия окна не остается.
// Запуск (нужен сервер на 8765): node tools/tests/ask1.js
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';

// вызовы askOk(текст[, кнопка]) из кода: первый аргумент — строка или шаблон
function calls() {
  const out = [];
  const dir = path.join(__dirname, '..', '..', 'app');
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js'))) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /askOk\(\s*(?:(['"`])((?:\\.|(?!\1)[\s\S])*?)\1)(?:\s*,\s*(['"])([^'"]*)\3)?/g;
    let m;
    while ((m = re.exec(s))) {
      if (/function askOk/.test(s.slice(Math.max(0, m.index - 9), m.index + 6))) continue;
      // подстановки шаблона — пример (вложенные шаблоны и выражения в ${…} целиком)
      let t = m[2],
        k;
      while ((k = t.indexOf('${')) >= 0) {
        let d = 0,
          i = k + 2;
        for (; i < t.length; i++) {
          if (t[i] === '{') d++;
          else if (t[i] === '}') {
            if (!d) break;
            d--;
          }
        }
        t = t.slice(0, k) + 'Пример' + t.slice(i + 1);
      }
      out.push({ f, text: t.replace(/\\n/g, '\n').replace(/\\(['"`])/g, '$1'), ok: m[4] || '' });
    }
  }
  return out;
}

(async () => {
  const L = calls();
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    if (!cond) console.log('FAIL', name, info);
  };
  console.log('вызовов askOk в коде:', L.length);
  for (const W of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: W, height: W < 800 ? 844 : 900 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(BASE);
    await p.waitForTimeout(1000);
    await p.evaluate(() => (window.__ownDialogs = true));
    let n = 0;
    for (const c of L) {
      const r = await p.evaluate(
        async ({ text, okt, key }) => {
          const { askOk } = await import('./util.js');
          const pr = askOk(text, okt);
          await new Promise(r => setTimeout(r, 30));
          const o = document.querySelector('.ask-ok .mdl-b');
          if (!o) return { open: false };
          const R = o.getBoundingClientRect(),
            yes = o.querySelector('[data-ask="1"]'),
            btn = yes.textContent.trim(),
            danger = yes.classList.contains('danger'),
            // опасное действие — фокус на «Отмена», иначе на кнопке действия
            foc = document.activeElement === o.querySelector(danger ? '[data-ask="0"]' : '[data-ask="1"]'),
            modal = o.getAttribute('aria-modal') === 'true';
          // Enter у опасного действия — после Tab к кнопке действия (как с клавиатуры)
          if (danger && key === 'Enter') yes.focus();
          document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          const v = await pr;
          return {
            open: true,
            btn,
            fits: R.left >= 0 && R.top >= 0 && R.right <= innerWidth && R.bottom <= innerHeight,
            v,
            danger,
            foc,
            modal,
            left: !!document.querySelector('.ask-ok'),
          };
        },
        { text: c.text, okt: c.ok, key: n % 2 ? 'Escape' : 'Enter' }
      );
      const tag = `${W} ${c.f}: ${c.text.slice(0, 60)}`;
      ok(tag + ' — открылось', r.open);
      if (!r.open) continue;
      // исключение по решению автора 15.12.2026: перенос содержимого сумки — дословно «Вы уверены…?» с «Да / Нет»
      const yesNo = /^Вы уверены, что хотите перенести все содержимое/.test(c.text);
      ok(tag + ' — кнопка названа действием', yesNo || !/^(Да|ОК|OK)$/i.test(r.btn), r.btn);
      ok(tag + ' — окно на экране', r.fits);
      ok(tag + (r.danger ? ' — фокус на «Отмена»' : ' — фокус на кнопке действия') + ', aria-modal', r.foc && r.modal);
      ok(tag + (n % 2 ? ' — Esc отменяет' : ' — Enter подтверждает'), r.v === !(n % 2));
      ok(tag + ' — окно закрылось', !r.left);
      n++;
    }
    await p.close();
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(`ask1: ${res.length - bad.length} из ${res.length}`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
