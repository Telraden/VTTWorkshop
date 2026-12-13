// Поля токена для старых проверок стола. Раньше имя, хиты, зрение, цель, атака и другие поля выбранного токена жили во вкладке
// «Токен» боковой панели (.tb-r). С 0.041 они в двух окнах у токена: «Настройки токена» (app/token-cfg.js; вкладки Основное, Вид,
// Зрение, Свет и ауры, Ресурсы и бой) и мини-лист (app/mini-sheet.js; ресурсы, состояния, цель и атака).
// tokUI(p) оборачивает методы страницы Playwright: если селектор — поле токена (data-tt, data-thp, data-ttgt…) и такого поля
// сейчас не видно, для выбранного токена (TS.sel) по очереди открываются вкладки окна настроек, а потом мини-лист, пока поле
// не найдется. Приставка «.tb-r » у таких селекторов снимается. Сами проверки остаются прежними: те же поля, те же действия.
// VTT Workshop © Sardor Isakhodjaev
const FIELD =
  /data-(tt|th|thp|tb2|tb3|tv[a-z]*|tl[a-z]*|tau[a-z]*|taura|tatt|timg|timglib|ttok|tsnd|tboss|tanon|txp|ttags|tlayer|thid|tfcov|tloot|tlt|ttgt|tatk|tman|tdef|tloc|tcov|tshots|tres|tgive|tgv[a-z]*|tuse|tmook|cnd|cndadd|tdel|tquick|topen|tpc)\b/;
const METHODS = [
  '$',
  '$$',
  '$eval',
  '$$eval',
  'click',
  'dblclick',
  'fill',
  'selectOption',
  'check',
  'uncheck',
  'focus',
  'dispatchEvent',
  'type',
  'press',
  'waitForSelector',
  'hover',
  'inputValue',
  'isVisible',
  'isChecked',
  'textContent',
  'getAttribute',
];
// игровые поля боковой панели теперь в окнах: «.tb-r [data-tt=…]» → «[data-tt=…]»
const fix = sel => (typeof sel === 'string' && FIELD.test(sel) ? sel.replace(/^\s*\.tb-r\s+/, '') : sel);
async function ensure(p, sel) {
  if (typeof sel !== 'string' || !FIELD.test(sel) || /^\s*\.(tb-l|tb-cb|tb-scp|tb-hud|hud|tb-pop|qwin|mdl)\b/.test(sel)) return;
  const ok = await p
    .evaluate(async sel => {
      const seen = () => {
        try {
          return [...document.querySelectorAll(sel)].some(e => e.offsetParent !== null || e.getClientRects().length);
        } catch (e) {
          return false; // селектор Playwright (text=, >>): проверим после открытия окна
        }
      };
      const { TS } = await import('./table-state.js'),
        K = window.VTT && VTT.Table && VTT.Table.kit,
        t = TS.sel;
      const wait = ms => new Promise(r => setTimeout(r, ms));
      // мини-лист показывает выбранный токен и уже дорисован (содержимое считается асинхронно)
      if (K && K.mini && t && K.mini.tid && K.mini.tid !== t.id) K.mini.open(t);
      for (let i = 0; i < 40 && K && K.mini && K.mini.busy; i++) await wait(25);
      if (seen()) return 'есть';
      if (!K || !t || !TS.sc || !TS.sc.tokens.includes(t)) return 'нет токена';
      for (const tab of ['main', 'look', 'sight', 'light', 'res']) {
        if (K.tokCfg && !K.tokCfg.open(t, tab)) break;
        await wait(30);
        if (seen()) return 'окно ' + tab;
      }
      if (K.tokCfg) K.tokCfg.close();
      if (K.mini) {
        K.mini.open(t);
        for (let i = 0; i < 20 && !seen(); i++) await wait(50);
        if (seen()) return 'мини-лист';
      }
      return 'не найдено';
    }, sel)
    .catch(() => '');
  return ok;
}
function tokUI(p) {
  // кнопка стола (не в окне у токена), которую закрыло окно у токена: окно закрывается, как его отодвинул бы человек
  const unCoverEl = sel =>
    typeof sel !== 'string'
      ? null
      : p
          .evaluate(sel => {
            let el;
            try {
              el = document.querySelector(sel);
            } catch (e) {
              return;
            }
            if (!el || el.closest('.mns, .tkc') || !el.getClientRects().length) return;
            const r = el.getBoundingClientRect(),
              top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
              w = top && top.closest && top.closest('.mns, .tkc'),
              K = window.VTT && VTT.Table && VTT.Table.kit;
            if (!w || !K) return;
            if (w.classList.contains('mns') && K.mini) K.mini.close();
            if (w.classList.contains('tkc') && K.tokCfg) K.tokCfg.close();
          }, sel)
          .catch(() => {});
  for (const m of METHODS) {
    const orig = p[m];
    if (typeof orig !== 'function') continue;
    p[m] = async function (sel, ...rest) {
      const s = fix(sel);
      await ensure(p, s);
      if (m === 'click' || m === 'dblclick') await unCoverEl(s);
      return orig.call(p, s, ...rest);
    };
  }
  // щелчок мышью по месту, которое закрыло окно у токена (мини-лист открывается рядом с выбранным токеном): прежние проверки
  // щелкают по карте вслепую, поэтому окно, оказавшееся под курсором, закрывается — как его отодвинул бы человек
  const unCover = (x, y) =>
    p
      .evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x, y),
            w = el && el.closest && el.closest('.mns, .tkc'),
            K = window.VTT && VTT.Table && VTT.Table.kit;
          if (!w || !K) return;
          if (w.classList.contains('mns') && K.mini) K.mini.close();
          if (w.classList.contains('tkc') && K.tokCfg) K.tokCfg.close();
        },
        [x, y]
      )
      .catch(() => {});
  for (const m of ['click', 'dblclick', 'down', 'move']) {
    const orig = p.mouse[m];
    if (typeof orig !== 'function') continue;
    p.mouse[m] = async function (...a) {
      if (m === 'down') {
        const c = p.__lastMouse;
        if (c) await unCover(c[0], c[1]);
      } else {
        p.__lastMouse = [a[0], a[1]];
        await unCover(a[0], a[1]);
      }
      return orig.apply(p.mouse, a);
    };
  }
  return p;
}
// подписи полей окна «Настройки токена» выбранного токена по вкладкам — для проверок, которые раньше перечисляли поля боковой
// панели (размер, высота, зрение, свет, ауры, теги, звук с 0.041 живут в этом окне)
const cfgFields = p =>
  p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      K = VTT.Table.kit,
      out = [];
    for (const tab of ['main', 'look', 'sight', 'light', 'res']) {
      K.tokCfg.open(TS.sel, tab);
      await new Promise(r => setTimeout(r, 60));
      out.push(tab + ': ' + [...document.querySelectorAll('.tkc-b label.f')].map(y => y.firstChild.textContent.trim()).join(' | '));
    }
    K.tokCfg.close();
    return out.join(' / ');
  });
module.exports = { tokUI, ensure, fix, cfgFields };
