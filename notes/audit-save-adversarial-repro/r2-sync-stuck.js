// Значок синхронизации остается «Синхронизация…» (крутится), если окно теряет фокус в первые 400 мс после правки листа.
// Отдельный профиль Playwright (свой localStorage), данные приложения в %APPDATA% не трогаются.
// Запуск: NODE_PATH=<forge>/node_modules node r2-sync-stuck.js  (сервер app на 8765)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://localhost:8765/index.html?dbg=1');
  await p.waitForFunction(() => window.VTT && window.VTT.newChar && window.state, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  const id = await p.evaluate(async () => {
    await VTT.newChar('fom2', null, c => {
      c.name = 'Проверка';
      c.wiz = false;
    });
    const c = state.char;
    c.wiz = false;
    await api.charSave(c);
    await VTT.go('char', { charId: c.id, tab: 'sheet', char: null });
    return c.id;
  });
  await p.waitForTimeout(1500);
  if (process.argv[2] === 'noblur') await p.evaluate(() => (window.__noblur = 1));
  const r = await p.evaluate(async cid => {
    const inp = [...document.querySelectorAll('#cv input:not([type=checkbox]):not([type=file]):not([type=range]), #cv textarea')].find(
      i => i.offsetParent && !i.readOnly && !i.disabled
    );
    if (!inp) return { err: 'нет поля', view: state.view };
    inp.focus();
    inp.value = inp.type === 'number' ? String((Number(inp.value) || 0) + 1) : (inp.value || '') + 'x';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    const before = document.getElementById('syncDot').className;
    if (!window.__noblur) window.dispatchEvent(new Event('blur')); // окно ушло на задний план (Alt+Tab) в первые 400 мс
    await new Promise(r => setTimeout(r, 3000));
    const saved = await api.charLoad(cid);
    const d = document.getElementById('syncDot');
    return { field: inp.outerHTML.slice(0, 90), before, after3s: d.className, label: d.getAttribute('aria-label'), savedUpdated: saved && saved.updated };
  }, id);
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})().catch(e => (console.error(e), process.exit(1)));
