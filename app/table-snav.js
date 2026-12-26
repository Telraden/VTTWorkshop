import { TS, enterScene } from './table-state.js';
import { HTM, esc, icon, toast } from './util.js';
import { Pop } from './table-pop.js';
import { TabLinks } from './table-links.js';
// Панель сцен слева сверху (как навигация сцен в Foundry): короткий список сцен кампании, текущая выделена,
// значок у сцены, которую видят игроки. Щелчок — перейти. Правый щелчок — меню сцены:
// открыть, сделать сценой игроков, позвать всех, настройки, загрузить заранее, убрать из этой панели.
// Кнопка с названием сцены сверху открывает и сворачивает панель.
// VTT Workshop © Sardor Isakhodjaev
let T = null;
const inCamp = s => (s.camp || '') === (TS.store.camp || '');
const plScene = () => (TS.store.plScene && TS.store.scenes.find(s => s.id === TS.store.plScene)) || TS.sc;
// партия разделилась: чьи игроки видят эту сцену
const own = s => {
  const L = TabLinks.who(s).join(', ');
  return L ? `<i class="tb-snp" data-tip="Здесь сейчас: ${esc(L)}" aria-label="Здесь сейчас: ${esc(L)}">${icon('u-party')}</i>` : '';
};
function html() {
  const L = TS.store.scenes.filter(s => inCamp(s) && (s.nav !== false || s === TS.sc)),
    P = plScene();
  return HTM`<ul class="tb-snl">${L.map(
    s =>
      `<li><button type="button" class="tb-sn${s === TS.sc ? ' on' : ''}" data-snav="${esc(s.id)}" data-tip="Перейти. Правый щелчок — меню сцены">${s === P ? `<i class="tb-snp" data-tip="Эту сцену видят игроки" aria-label="Эту сцену видят игроки">${icon('u-show-players')}</i>` : ''}<span>${esc(s.name)}</span>${own(s)}${
        s.plVis
          ? ''
          : `<i class="tb-snh" data-tip="Игроки не могут выбрать ее сами" aria-label="Игроки не могут выбрать ее сами">${icon('u-hide')}</i>`
      }</button></li>`
  ).join('')}</ul>`;
}
function paint() {
  const el = TS.root && TS.root.querySelector('.tb-snav');
  if (!el) return;
  el.hidden = !TS.ui.snav;
  if (TS.ui.snav) el.morphHTML = html();
}
function go(s) {
  if (!s) return;
  enterScene(s);
  T.save();
  T.panel();
  T.needThen();
  T.fit();
  T.syncSun();
  paint();
}
function menu(s, at) {
  const it = (k, ic, n) => `<button type="button" class="tb-pm" data-snm="${k}">${icon(ic)}${n}</button>`;
  const box = Pop.open(
    at,
    `<div class="tb-pml">${it('open', 'u-show', 'Открыть')}${it('act', 'u-show-players', 'Сделать сценой игроков')}${it('pull', 'u-teleport', 'Позвать всех сюда')}${it('set', 'u-settings', 'Настройки сцены')}${it('pre', 'u-download', 'Загрузить заранее')}${it('nav', 'u-hide', s.nav === false ? 'Показывать в этой панели' : 'Убрать из этой панели')}</div>`,
    { title: s.name, id: 'snm-' + s.id, cls: 'tb-snm' }
  );
  if (!box) return;
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-snm]');
    if (!b) return;
    const k = b.dataset.snm;
    Pop.close();
    if (k === 'open') return go(s);
    if (k === 'act' || k === 'pull') {
      TS.store.plScene = s === TS.sc && k === 'act' ? '' : s.id;
      if (k === 'pull') TS.store.plPull = Date.now();
      T.need(s.tokens.map(t => t.charId).filter(Boolean)).then(() => {
        T.save();
        T.push();
        T.panel();
        paint();
      });
      return toast(k === 'pull' ? `Все переходят на «${s.name}»` : `Игроки видят «${s.name}»`);
    }
    if (k === 'set') {
      TS.ui.scView = 'set';
      if (s !== TS.sc) go(s);
      T.side.show('scenes');
      return T.panel();
    }
    if (k === 'pre') {
      // картинки карты и токенов — в память заранее, чтобы переход был без задержки
      if (s.map) T.img(s.map);
      for (const t of s.tokens || []) if (t.img) T.img(t.img);
      return toast(`«${s.name}»: картинки загружаются`);
    }
    if (k === 'nav') {
      if (s.nav === false) delete s.nav;
      else s.nav = false;
      T.save();
      return paint();
    }
  });
}
function mount(t) {
  T = t;
  const top = TS.root && TS.root.querySelector('.tb-top');
  if (!top || TS.player) return;
  let el = TS.root.querySelector('.tb-snav');
  if (!el) {
    el = document.createElement('div');
    el.className = 'tb-snav';
    top.insertAdjacentElement('afterend', el);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-snav]');
      if (b) go(TS.store.scenes.find(s => s.id === b.dataset.snav));
    });
    el.addEventListener('contextmenu', e => {
      const b = e.target.closest('[data-snav]');
      if (!b) return;
      e.preventDefault();
      const s = TS.store.scenes.find(q => q.id === b.dataset.snav);
      if (s) menu(s, { x: e.clientX, y: e.clientY });
    });
  }
  paint();
}
function toggle() {
  TS.ui.snav = !TS.ui.snav;
  paint();
  const b = TS.root && TS.root.querySelector('.tb-scb');
  if (b) b.classList.toggle('on', !!TS.ui.snav);
}
const SNav = { mount, paint, toggle, go };
export { SNav };
