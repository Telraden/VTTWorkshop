import { G$, reg } from './reg.js';
import { askOk, esc, icon, toast } from './util.js';
// Автокопии: список в настройках, «Сделать сейчас», «Восстановить», «Открыть папку», включение и интервал.
// В приложении копии пишет оболочка (main.js: при запуске и по расписанию из kv «qol», папка userData/backups,
// вид файла — как у ручной резервной копии, остаются последние 10 и по одной за день за 14 дней). В браузере (заглушка api.js) расписание ведет
// этот модуль, копии лежат в localStorage. Перед восстановлением оболочка сама делает копию текущего состояния.
// VTT Workshop © Sardor Isakhodjaev
reg({ Backups: () => Backups });
const size = n => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ');
let host = null;
async function html() {
  const Q = G$.Qol,
    L = (await api.bakList()) || [],
    dir = api.desktop ? '' : ' В браузере копии лежат в памяти браузера.';
  return (
    `<label class="chk"><input type="checkbox" data-qset="bak"${Q.get('bak') ? ' checked' : ''}><span>Делать автокопии: при запуске, если данные менялись, и дальше по расписанию</span></label>` +
    `<div class="row gap wrap"><label class="f">Раз в сколько часов<input type="number" min="0.25" max="24" step="0.25" data-qset="bakHours" value="${Number(Q.get('bakHours')) || 1}"></label>` +
    `<button type="button" class="btn ghost sm" data-qol="bakNow">${icon('export')}Сделать копию сейчас</button>` +
    `<button type="button" class="btn ghost sm" data-qol="bakDir">Открыть папку</button></div>` +
    `<p class="muted small">Копия — все данные одним файлом, кроме звуков. Хранятся последние 10 и, кроме них, по одной за каждый из 14 прошлых дней.${dir}</p>` +
    (L.length
      ? `<ul class="bak-l">${L.map(
          b =>
            `<li><span><b>${Q.dt(b.t)}</b> <small class="muted">${size(b.size)}${b.auto ? '' : ' · перед восстановлением'}</small></span>` +
            `<button type="button" class="btn ghost sm" data-qol="bakRestore" data-name="${esc(b.name)}" data-when="${Q.dt(b.t)}">Восстановить</button></li>`
        ).join('')}</ul>`
      : '<p class="muted small bak-empty">Копий пока нет: первая появится при следующем запуске или по кнопке «Сделать копию сейчас».</p>')
  );
}
async function mount(el) {
  host = el || host;
  if (!host || !host.isConnected) return;
  try {
    host.innerHTML = await html();
  } catch (e) {
    host.innerHTML = '<p class="muted small">Список копий недоступен.</p>';
  }
}
async function now() {
  const n = await api.bakAuto();
  toast(n ? 'Копия сделана' : 'Копию сделать не удалось', n ? '' : 'bad');
  await mount();
  return n;
}
async function restore(b) {
  const name = b.dataset.name;
  if (
    !(await askOk(
      `Восстановить данные из копии от ${b.dataset.when}? Персонажи, лор, сцены и настройки из копии заменят текущие; созданное позже останется. Сначала будет сделана копия текущего состояния.`,
      'Восстановить'
    ))
  )
    return;
  if (G$.flushAll) await G$.flushAll({ final: false });
  const r = await api.bakRestoreFile(name);
  try {
    sessionStorage.setItem('vtt:afterReload', `Восстановлено из копии: персонажей ${r.chars}, макетов ${r.tpls}`);
  } catch (e) {
    /* сообщение не покажется, данные восстановлены */
  }
  location.reload();
}
G$.Qol.act('bakNow', now);
G$.Qol.act('bakDir', async () => {
  const r = await api.bakOpenDir();
  if (r === null) toast('В браузере папки нет: копии лежат в памяти браузера');
});
G$.Qol.act('bakRestore', restore);
// расписание в браузере (в приложении его ведет оболочка)
let lastT = 0;
function tick(start) {
  const Q = G$.Qol;
  if (api.desktop || !Q.auto() || Q.get('bak') === false) return;
  const h = Math.max(0.25, Math.min(24, Number(Q.get('bakHours')) || 1));
  if (!start && Date.now() - lastT < h * 3600e3) return;
  lastT = Date.now();
  api.bakAuto().catch(() => {});
}
if (!new URLSearchParams(location.search).get('player') && !new URLSearchParams(location.search).get('tab')) {
  G$.Qol.ready.then(() => setTimeout(() => tick(true), 2500));
  setInterval(() => tick(false), 60000);
}
const Backups = { mount, now, tick };
export { Backups };
