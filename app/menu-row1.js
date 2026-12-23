// Шапка на узком экране (до 700 px) одним рядом: значки шапки и кнопки экрана в строке «Меню», не влезшие — в «⋯»
// (решение автора 17.12.2026, аудит 6). Часть app-menu.js: Bar, qFit и barMenu приходят оттуда; barIcons — общая.
// VTT Workshop © Sardor Isakhodjaev
// подпись вкладки или кнопки без чисел значка
const barLab = k =>
  [...k.childNodes]
    .filter(n => n.nodeType === 3 || (n.nodeType === 1 && !n.matches('svg, .i, .badge')))
    .map(n => n.textContent)
    .join('')
    .trim();
// кнопки экрана значками: подпись — в aria-label и подсказку ui-tip (on), снять — без on
export function barIcons(kids, on) {
  for (const k of kids) {
    if (!k.matches('.tab, .btn.f-ic')) continue;
    if (!on) {
      if (k.dataset.tipAuto) {
        delete k.dataset.tip;
        delete k.dataset.tipAuto;
        k.removeAttribute('aria-label');
      }
      continue;
    }
    const lab = barLab(k);
    if (!lab || k.getAttribute('aria-label')) continue;
    k.setAttribute('aria-label', lab);
    if (!k.dataset.tip) {
      k.dataset.tip = lab;
      k.dataset.tipAuto = '1';
    }
  }
}
export const makeRow1 = ({ Bar, $, qFit, barMenu }) => {
  // кнопки шапки справа (поиск, кубы, чат, экран ведущего, справка, настройки, тема): на узком экране уходят в «⋯» первыми
  const HDR_IDS = ['compBtn', 'quickBtn', 'bskBtn', 'trayBtn', 'chatBtn', 'gmsBtn', 'helpBtn', 'setBtn', 'appTheme'];
  const hdrBtns = () => HDR_IDS.map(id => document.getElementById(id)).filter(Boolean);
  const moreEl = () => {
    if (!Bar.more) {
      Bar.more = document.createElement('span');
      Bar.more.className = 'mnu-bmore';
      Bar.more.morphHTML =
        '<button type="button" class="btn ghost mnu-bmb" data-mnuovf="1" aria-haspopup="menu" aria-expanded="false" aria-label="Еще действия экрана" data-tip="Еще действия экрана">⋯</button><span class="mnu-bmenu" role="menu" hidden></span>';
    }
    return Bar.more;
  };
  // узкий экран: значки шапки и кнопки экрана в одном ряду; не влезшие — в «⋯» (сначала кнопки шапки справа, с конца,
  // потом кнопки экрана, с конца; первая кнопка экрана остается). Полоса вкладок — своим рядом ниже, ее не считаем
  function row1Fit(t, kids) {
    const top = t.closest('header.top') || $('header.top');
    document.body.classList.add('ui-row1');
    const H = hdrBtns();
    [...kids, ...H].forEach(k => k.classList.remove('mnu-ovh'));
    barIcons(kids, true);
    t.classList.add('ta-ic');
    const more = moreEl();
    // «⋯» — в конце ряда значков, перед полосой вкладок
    if (top) {
      const tb = [...top.children].find(k => k.matches('.tabs, .top-fold'));
      if (tb ? more.nextElementSibling !== tb : more !== top.lastElementChild) tb ? tb.before(more) : top.append(more);
    }
    more.hidden = true;
    qFit();
    if (!top) return barMenu(false);
    const row = () =>
      [...top.children].filter(k => !k.matches('.tabs, .top-fold, .mnu-bmore[hidden]') && k.getClientRects().length && k.offsetWidth > 0);
    const base = $('#menuBtn', top) || row()[0];
    const wrapped = () => {
      const y = base.getBoundingClientRect().top;
      return (
        row().some(k => k.getBoundingClientRect().top > y + 8) ||
        [...t.children].some(k => k.getClientRects().length && k.getBoundingClientRect().top > y + 8)
      );
    };
    if (wrapped()) {
      more.hidden = false;
      const cand = [
        ...H.filter(k => k.offsetWidth > 0).reverse(),
        ...kids
          .filter(k => k.offsetWidth > 0)
          .slice(1)
          .reverse(),
      ];
      for (const k of cand) {
        if (!wrapped()) break;
        k.classList.add('mnu-ovh');
      }
    }
    if (more.hidden) barMenu(false);
  }
  return { hdrBtns, moreEl, row1Fit };
};
