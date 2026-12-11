// Обновление приложения из выпусков на GitHub: проверка (по кнопке и раз в сутки при запуске), скачивание установщика
// с полосой хода, установка поверх и перезапуск. Сеть и запуск установщика — в главном процессе (main.js, app:upd*).
// Настройки (kv 'upd'): repo — «владелец/репозиторий» с выпусками, auto — проверять при запуске, last — время проверки,
// skip — версия, о которой не напоминать.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { $, esc, toast } from './util.js';

const DEF = { repo: 'Telraden/VTTWorkshop', auto: true, last: 0, skip: '' };
let S = { ...DEF },
  found = null, // { tag, url, size, sha }
  file = '', // скачанный установщик
  busy = false;
const load = async () => (S = { ...DEF, ...((await api.kvGet('upd', null)) || {}) });
const save = () => api.kvSet('upd', S);

// сравнение версий вида 0.039b / v0.039b: числа по точкам, буква — следующая сборка
function newer(a, b) {
  const p = v =>
    String(v || '')
      .replace(/^v/i, '')
      .split('.')
      .map(x => {
        const m = /^(\d+)([a-z]?)/i.exec(x) || [0, '0', ''];
        return Number(m[1]) * 100 + (m[2] ? m[2].toLowerCase().charCodeAt(0) - 96 : 0);
      });
  const A = p(a),
    B = p(b);
  for (let i = 0; i < Math.max(A.length, B.length); i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) > (B[i] || 0);
  return false;
}
const mb = n => (n / 1048576).toFixed(1).replace('.', ',') + ' МБ';

// раздел в «Настройках»
function html() {
  const desk = !!(window.api && window.api.desktop);
  return `<section class="blk upd-box" id="updBox"><h2>Обновления</h2>${
    desk
      ? `<p class="muted small">Новая версия скачивается и ставится поверх этой; персонажи, кампании и настройки остаются на месте.</p>`
      : `<p class="muted small">В браузере обновлять нечего: обновляется только установленное приложение.</p>`
  }<div class="row gap wrap"><button type="button" class="btn sm" data-upd="check">Проверить обновления</button>\
<label class="chk"><input type="checkbox" data-updauto="1"${S.auto ? ' checked' : ''}><span>Проверять при запуске (раз в сутки)</span></label></div>\
<label class="f small" title="Где лежат выпуски: владелец/репозиторий на GitHub" style="max-width:20rem">Выпуски на GitHub<input data-updrepo="1" value="${esc(S.repo)}" placeholder="владелец/репозиторий"></label>\
<div id="updRes" class="upd-res" aria-live="polite"></div></section>`;
}
function show(h) {
  const el = $('#updRes');
  if (el) el.innerHTML = h;
}
async function check(quiet) {
  if (busy) return null;
  busy = true;
  if (!quiet) show('<span class="muted">Проверяю…</span>');
  let r;
  try {
    r = await api.checkUpdate(S.repo);
  } finally {
    busy = false;
  }
  S.last = Date.now();
  save();
  if (r.error) return quiet ? null : (show(esc(r.error)), null);
  if (r.none)
    return quiet
      ? null
      : (show('Выпусков не найдено. Репозиторий закрыт или в нем нет выпусков: обновления приходят из открытых выпусков с установщиком.'),
        null);
  const cur = G$.APP.version;
  if (!newer(r.tag, cur)) return quiet ? null : (show(`У тебя последняя версия (${esc(cur)}).`), null);
  found = r;
  panel();
  return r;
}
// найдено обновление: кнопка скачать; скачано — установить и перезапустить
function panel(pct) {
  if (!found) return;
  const r = found;
  show(
    file
      ? `Версия <b>${esc(r.tag)}</b> скачана. <button type="button" class="btn sm" data-upd="install">Установить и перезапустить</button>`
      : pct != null
        ? `Скачиваю ${esc(r.tag)}… <progress max="100" value="${pct}"></progress> ${pct}%`
        : `Есть версия <b>${esc(r.tag)}</b>${r.size ? ` (${mb(r.size)})` : ''}. <button type="button" class="btn sm" data-upd="get">Скачать и обновить</button>${
            r.notes
              ? `<details class="small"><summary>Что нового</summary><div class="muted">${esc(r.notes).replace(/\n/g, '<br>')}</div></details>`
              : ''
          }`
  );
}
async function download() {
  if (!found || busy) return;
  busy = true;
  panel(0);
  const off = api.onUpdProgress ? api.onUpdProgress(p => panel(Math.round((p.got / Math.max(1, p.total)) * 100))) : null;
  try {
    const r = await api.downloadUpdate({ url: found.url, size: found.size, sha: found.sha, tag: found.tag });
    if (r.error) {
      show(esc(r.error));
      return;
    }
    file = r.file;
    panel();
  } finally {
    busy = false;
    if (off) off();
  }
}
async function install() {
  if (!file) return;
  show('Закрываю приложение и ставлю обновление…');
  const r = await api.installUpdate(file);
  if (r && r.error) show(esc(r.error));
}
function onClick(b) {
  const k = b.dataset.upd;
  if (k === 'check') return (check(false), true);
  if (k === 'get') return (download(), true);
  if (k === 'install') return (install(), true);
  return false;
}
function onChange(t) {
  if (t.dataset.updauto) {
    S.auto = t.checked;
    save();
    return true;
  }
  if (t.dataset.updrepo) {
    const v = t.value
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/\/+$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(v)) return (toast('Нужен вид «владелец/репозиторий»', 'bad'), true);
    S.repo = v;
    t.value = v;
    save();
    return true;
  }
  return false;
}
// при запуске: раз в сутки, тихо; о новой версии — сообщение со ссылкой в настройки
async function boot() {
  await load();
  if (!(window.api && window.api.desktop) || !S.auto || Date.now() - (S.last || 0) < 864e5) return;
  const r = await check(true);
  if (r && r.tag !== S.skip) toast(`Есть обновление ${r.tag}: «Настройки → Обновления»`);
}
document.addEventListener('vtt-ready', () => setTimeout(boot, 4000));
load();

const Updates = { html, onClick, onChange, check, newer };
reg({ Updates: () => Updates });
export { Updates };
