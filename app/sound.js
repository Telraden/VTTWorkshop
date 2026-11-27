import { reg } from './reg.js';
import { $, HTM, esc, icon, toast, uid } from './util.js';
import { TS } from './table-state.js';
import { Rules } from './rules.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Sound: () => Sound });
// Звук ведущего: обстановка (наборы зацикленных дорожек со своей громкостью, плавный вход и уход), панель эффектов
// (короткие звуки по кнопке или Alt+цифра), общая громкость и выключение, своя обстановка на время боя и у сцены стола,
// действие «Звук» у зоны-триггера. Файлы выбирает ведущий (api.audioPick): в приложении они лежат в userData/audio
// (ссылка vttaudio://a/<имя>), в браузере — в IndexedDB (ссылка idb:<id>). Настройки — kv «sound».
// VTT Workshop © Sardor Isakhodjaev
const Sound = (() => {
  const KEY = 'sound',
    PLAYER = /[?&]player=/.test(location.search),
    KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const blank = () => ({ vol: 0.8, mute: false, fade: 2, files: [], sets: [], fx: [], combat: '', scn: {} });
  let S = blank(),
    playing = '',
    calm = '',
    last = null,
    saveT,
    loaded = false;
  // играющие дорожки обстановки: id дорожки → { a: Audio, tr, g: множитель плавности 0…1, t: таймер }
  const live = new Map(),
    shots = new Set(),
    urls = new Map(),
    mounts = new Set();
  const clamp = v => Math.max(0, Math.min(1, Number(v) || 0));
  const gain = () => (S.mute ? 0 : clamp(S.vol));
  const file = id => S.files.find(f => f.id === id);
  const setOf = id => S.sets.find(s => s.id === id);
  const fxOf = id => S.fx.find(f => f.id === id);

  // ---------- хранение ----------
  async function load() {
    S = { ...blank(), ...((await api.kvGet(KEY, null)) || {}) };
    loaded = true;
    return S;
  }
  // пока настройки не прочитаны, писать нечего: иначе пустые настройки затерли бы сохраненные
  const save = () => {
    if (!loaded) return;
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      saveT = null;
      api.kvSet(KEY, S);
    }, 200);
  };
  // ссылка для <audio>: idb:… в браузере превращается в адрес объекта, vttaudio:// идет как есть
  async function urlOf(f) {
    if (!urls.has(f.src)) urls.set(f.src, api.audioUrl ? await api.audioUrl(f.src) : f.src);
    return urls.get(f.src);
  }

  // ---------- воспроизведение ----------
  // (дорожка, у которой еще грузится адрес, без Audio — ей нечего менять)
  // громкость дорожки — из текущих настроек (панель могла их перечитать, у играющей осталась старая копия)
  const trNow = L => ((setOf(playing) || { tracks: [] }).tracks || []).find(x => x.id === L.tr.id) || L.tr;
  const apply = L => L.a && (L.a.volume = clamp(L.g * clamp(trNow(L).vol ?? 1) * gain()));
  // плавно довести множитель дорожки до цели за sec секунд; done — по окончании
  function ramp(L, to, sec, done) {
    clearInterval(L.t);
    const from = L.g,
      n = Math.max(1, Math.round((Number(sec) || 0) * 20));
    let i = 0;
    L.t = setInterval(() => {
      i++;
      L.g = from + (to - from) * Math.min(1, i / n);
      apply(L);
      if (i < n) return;
      clearInterval(L.t);
      if (done) done();
    }, 50);
  }
  // начало звука: ошибку (нет файла, формат не поддерживается) показываем один раз, работа идет дальше
  // (вернет false, если звук не начался)
  const start = (a, name) =>
    a.play().then(
      () => true,
      e => {
        if (e && e.name === 'AbortError') return false;
        if (last) last.err = e && e.message;
        toast(`Не удалось включить «${name}»`, 'bad');
        return false;
      }
    );
  async function startTrack(tr) {
    const f = file(tr.fid);
    if (!f) return;
    // место в live занимается до ожидания адреса: «Тишина» или смена файла за это время отменяют запуск
    const L = { a: null, tr, g: 0 };
    live.set(tr.id, L);
    const url = await urlOf(f);
    if (live.get(tr.id) !== L) return;
    L.a = new Audio(url);
    L.a.loop = true;
    apply(L);
    start(L.a, f.name);
    ramp(L, 1, S.fade);
  }
  function stopTrack(id) {
    const L = live.get(id);
    if (!L) return;
    live.delete(id);
    if (!L.a) return; // еще не началась: запуск отменится сам (место в live уже занято не ей)
    ramp(L, 0, S.fade, () => {
      L.a.pause();
      L.a.removeAttribute('src');
    });
  }
  // включить набор обстановки (пустой id — тишина): лишние дорожки уходят, новые входят
  function playSet(id) {
    const set = setOf(id);
    playing = set ? set.id : '';
    const want = new Set(set ? set.tracks.map(t => t.id) : []);
    for (const k of [...live.keys()]) if (!want.has(k)) stopTrack(k);
    if (set) for (const tr of set.tracks) if (!live.has(tr.id)) startTrack(tr);
    redraw();
  }
  // короткий эффект: каждый раз новый звук, можно наложить несколько
  async function fire(fx) {
    const f = file(fx.fid);
    last = { id: fx.id, t: Date.now() };
    if (!f) return toast(`У эффекта «${fx.name || 'без названия'}» нет файла`, 'bad');
    const a = new Audio(await urlOf(f));
    a._v = clamp(fx.vol ?? 1);
    a.volume = a._v * gain();
    shots.add(a);
    // отзвучал, не начался или файл не читается — звук убирается из списка и отпускает файл
    const drop = () => {
      a.onended = a.onerror = null;
      shots.delete(a);
      a.removeAttribute('src');
    };
    a.onended = drop;
    a.onerror = drop;
    if (!(await start(a, fx.name || f.name))) drop();
  }
  // общая громкость и выключение действуют сразу на все, что звучит
  function applyAll() {
    live.forEach(apply);
    shots.forEach(a => (a.volume = a._v * gain()));
  }
  // одно действие по ссылке: «fx:<id>», «set:<id>», «stop» или просто id эффекта или набора (зона-триггер, другие модули)
  function play(ref) {
    const r = String(ref || ''),
      [k, id] = r.includes(':') ? r.split(':') : ['', r];
    if (r === 'stop') return playSet('');
    if (k !== 'set' && fxOf(id)) return fire(fxOf(id));
    if (k !== 'fx' && setOf(id)) return playSet(playing === id && !k ? '' : id);
  }

  // ---------- бой и сцена стола ----------
  // раз в секунду: новая сцена — ее обстановка; начало боя — обстановка боя, конец — та, что была до него
  let scene = null,
    fight = false;
  function watch() {
    const sc = TS.sc;
    if (!sc || TS.player) return;
    const on = !!(sc.combat && sc.combat.on);
    if (sc.id !== scene) {
      scene = sc.id;
      fight = on;
      const b = (S.scn || {})[sc.id];
      if (b && setOf(b) && b !== playing && !on) playSet(b);
      return;
    }
    if (on === fight) return;
    fight = on;
    if (!setOf(S.combat)) return;
    if (on) {
      calm = playing;
      playSet(S.combat);
    } else playSet(calm);
  }

  // ---------- правка ----------
  async function addFiles() {
    const L = await api.audioPick();
    if (!L || !L.length) return;
    L.forEach(f => S.files.push({ id: uid(), name: f.name, src: f.src }));
    save();
    redraw();
    toast(`Добавлено файлов: ${L.length}`);
  }
  async function delFile(id) {
    const f = file(id);
    if (!f || !confirm(`Убрать файл «${f.name}»? Дорожки и эффекты с ним останутся без звука.`)) return;
    S.files = S.files.filter(x => x !== f);
    S.sets.forEach(s => s.tracks.forEach(t => t.fid === id && (t.fid = '')));
    S.fx.forEach(x => x.fid === id && (x.fid = ''));
    // одинаковые файлы хранятся одной копией: удалять с диска, только если на нее больше никто не ссылается
    if (api.audioDelete && !S.files.some(x => x.src === f.src)) await api.audioDelete(f.src);
    save();
    redraw();
  }
  const firstFile = () => (S.files[0] || {}).id || '';
  // нажатия на кнопки панели: data-sk — действие, data-id и data-id2 — что именно
  const CLICK = {
    files: addFiles,
    delfile: delFile,
    tryfile: id => file(id) && fire({ id: 'try', fid: id, name: file(id).name, vol: 1 }),
    mute: () => {
      S.mute = !S.mute;
      applyAll();
      save();
      redraw();
    },
    stop: () => playSet(''),
    newset: () => {
      S.sets.push({ id: uid(), name: 'Обстановка ' + (S.sets.length + 1), tracks: [] });
      save();
      redraw();
    },
    set: id => playSet(playing === id ? '' : id),
    delset: id => {
      if (!confirm('Убрать набор обстановки?')) return;
      if (playing === id) playSet('');
      S.sets = S.sets.filter(s => s.id !== id);
      save();
      redraw();
    },
    addtr: id => {
      setOf(id).tracks.push({ id: uid(), fid: firstFile(), vol: 0.7 });
      save();
      if (playing === id) playSet(id);
      redraw();
    },
    deltr: (id, tid) => {
      const s = setOf(id);
      s.tracks = s.tracks.filter(t => t.id !== tid);
      stopTrack(tid);
      save();
      redraw();
    },
    newfx: () => {
      S.fx.push({ id: uid(), name: 'Эффект ' + (S.fx.length + 1), fid: firstFile(), vol: 1, key: '' });
      save();
      redraw();
    },
    fx: id => fxOf(id) && fire(fxOf(id)),
    delfx: id => {
      S.fx = S.fx.filter(f => f.id !== id);
      save();
      redraw();
    },
    open: () => panel(),
  };
  // поля панели: data-sv — что меняется; ползунки двигают звук сразу, сохранение — с задержкой
  function onInput(t) {
    const k = t.dataset.sv,
      id = t.dataset.id,
      tr = id && t.dataset.id2 ? (setOf(id) || { tracks: [] }).tracks.find(x => x.id === t.dataset.id2) : null;
    if (k === 'vol') S.vol = clamp(t.value);
    if (k === 'fade') S.fade = Math.max(0, Math.min(30, Number(t.value) || 0));
    if (k === 'combat') S.combat = t.value;
    if (k === 'scn' && TS.sc) S.scn = { ...S.scn, [TS.sc.id]: t.value };
    if (k === 'setname') setOf(id).name = t.value;
    if (k === 'trvol' && tr) tr.vol = clamp(t.value);
    if (k === 'trfile' && tr) {
      tr.fid = t.value;
      stopTrack(tr.id);
      if (playing === id) startTrack(tr);
    }
    const fx = fxOf(id);
    if (fx && k === 'fxname') fx.name = t.value;
    if (fx && k === 'fxfile') fx.fid = t.value;
    if (fx && k === 'fxvol') fx.vol = clamp(t.value);
    if (fx && k === 'fxkey') {
      S.fx.forEach(o => o !== fx && o.key === t.value && (o.key = ''));
      fx.key = t.value;
    }
    applyAll();
    save();
  }

  // ---------- разметка ----------
  const pct = v => Math.round(clamp(v) * 100);
  const range = (sv, v, id = '', id2 = '') =>
    `<input type="range" min="0" max="1" step="0.05" value="${clamp(v)}" data-sv="${sv}" data-id="${id}" data-id2="${id2}" title="${pct(v)}%">`;
  const fileSel = (sv, cur, id, id2 = '') =>
    `<select data-sv="${sv}" data-id="${id}" data-id2="${id2}"><option value="">— файл —</option>${S.files
      .map(f => `<option value="${f.id}"${f.id === cur ? ' selected' : ''}>${esc(f.name)}</option>`)
      .join('')}</select>`;
  const setSel = (sv, cur, empty) =>
    `<select data-sv="${sv}"><option value="">${empty}</option>${S.sets
      .map(s => `<option value="${s.id}"${s.id === cur ? ' selected' : ''}>${esc(s.name)}</option>`)
      .join('')}</select>`;
  const btn = (sk, id, text, cls = 'ghost', id2 = '') =>
    `<button type="button" class="btn sm ${cls}" data-sk="${sk}" data-id="${id}" data-id2="${id2}">${text}</button>`;
  // общая строка: громкость, выключение, тишина
  const head = () =>
    HTM`<div class="snd-row"><label class="snd-vol">${icon('u-sound-on')}Громкость${range('vol', S.vol)}</label>\
      ${btn('mute', '', S.mute ? icon('u-sound-off') + 'Включить звук' : icon('u-sound-off') + 'Выключить звук', S.mute ? 'on' : 'ghost')}\
      ${btn('stop', '', icon('u-stop') + 'Тишина')}</div>`;
  // кнопки наборов и эффектов — общие для панели и карточки экрана ведущего
  const board = () =>
    HTM`<div class="snd-board">${S.sets
      .map(s => btn('set', s.id, (playing === s.id ? icon('u-pause') : icon('u-play')) + esc(s.name), playing === s.id ? 'on' : 'ghost'))
      .join('')}</div><div class="snd-board">${S.fx
      .map(f => btn('fx', f.id, icon('u-music') + esc(f.name || 'Эффект') + (f.key ? ` <kbd>Alt+${f.key}</kbd>` : ''), 'ghost'))
      .join('')}</div>`;
  function compact() {
    const empty = !S.sets.length && !S.fx.length;
    return HTM`${head()}${empty ? '<p class="muted small">Наборов и эффектов пока нет.</p>' : board()}\
      <p>${btn('open', '', icon('settings') + 'Настроить звук')}</p>`;
  }
  const fileRows = () =>
    S.files
      .map(
        f =>
          HTM`<div class="snd-row"><span class="snd-n">${esc(f.name)}</span>${btn('tryfile', f.id, icon('u-play') + 'Проба')}\
            ${btn('delfile', f.id, icon('delete'), 'ghost')}</div>`
      )
      .join('') || '<p class="muted small">Файлов нет. Добавь свои звуки: mp3, ogg, wav, flac, m4a.</p>';
  const setBlock = s =>
    HTM`<section class="snd-set"><div class="snd-row"><input data-sv="setname" data-id="${s.id}" value="${esc(s.name)}">\
      ${btn('set', s.id, playing === s.id ? icon('u-pause') + 'Остановить' : icon('u-play') + 'Включить', playing === s.id ? 'on' : '')}\
      ${btn('delset', s.id, icon('delete'))}</div>${s.tracks
        .map(
          t =>
            HTM`<div class="snd-row snd-tr">${fileSel('trfile', t.fid, s.id, t.id)}${range('trvol', t.vol, s.id, t.id)}\
              ${btn('deltr', s.id, '×', 'ghost', t.id)}</div>`
        )
        .join('')}${btn('addtr', s.id, icon('plus') + 'Дорожка')}</section>`;
  const fxRow = f =>
    HTM`<div class="snd-row"><input data-sv="fxname" data-id="${f.id}" value="${esc(f.name)}">${fileSel('fxfile', f.fid, f.id)}\
      ${range('fxvol', f.vol ?? 1, f.id)}<select data-sv="fxkey" data-id="${f.id}" title="Клавиша"><option value="">без клавиши</option>${KEYS.map(
        k => `<option value="${k}"${f.key === k ? ' selected' : ''}>Alt+${k}</option>`
      ).join('')}\
      </select>${btn('fx', f.id, icon('u-play'))}${btn('delfx', f.id, icon('delete'))}</div>`;
  function full() {
    const sc = TS.sc;
    return HTM`<h2>${icon('u-music')} Звук</h2>${head()}<div class="snd-row"><label class="f">Плавный вход и уход, секунд\
      <input type="number" min="0" max="30" step="0.5" value="${S.fade}" data-sv="fade"></label>\
      <label class="f">Обстановка в бою${setSel('combat', S.combat, '— как была —')}</label>${
        sc
          ? `<label class="f">Обстановка сцены «${esc(sc.name || 'Сцена')}»${setSel('scn', (S.scn || {})[sc.id], '— не менять —')}</label>`
          : ''
      }\
      </div>
      <h3>Файлы</h3>${fileRows()}<p>${btn('files', '', icon('u-upload') + 'Добавить файлы', '')}</p>
      <h3>Обстановка</h3><p class="muted small">Набор из нескольких дорожек по кругу. У каждой своя громкость.</p>${S.sets
        .map(setBlock)
        .join('')}<p>${btn('newset', '', icon('plus') + 'Набор')}</p>
      <h3>Эффекты</h3><p class="muted small">Короткий звук по кнопке. Клавиша Alt+цифра работает на любом экране, кроме полей ввода.</p>${S.fx
        .map(fxRow)
        .join('')}<p>${btn('newfx', '', icon('plus') + 'Эффект')}</p>`;
  }

  // ---------- места показа ----------
  // el — куда рисовать; full — полная панель или кнопки для карточки
  function mount(el, isFull = false) {
    el._sndFull = isFull;
    mounts.add(el);
    el.innerHTML = isFull ? full() : compact();
    if (el._snd) return el;
    el._snd = true;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-sk]');
      if (b && el.contains(b) && CLICK[b.dataset.sk]) CLICK[b.dataset.sk](b.dataset.id, b.dataset.id2);
    });
    // ползунки и текст — без перерисовки (иначе ползунок теряется под мышью); выбор из списка — с перерисовкой
    el.addEventListener('input', e => e.target.dataset.sv && onInput(e.target));
    el.addEventListener('change', e => e.target.dataset.sv && e.target.tagName === 'SELECT' && redraw());
    return el;
  }
  function redraw() {
    for (const el of [...mounts]) {
      if (!el.isConnected) mounts.delete(el);
      else if (!el.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') mount(el, el._sndFull);
    }
  }
  // перед показом настройки перечитываются: их могло поменять другое окно (вкладка, вынесенная в окно)
  async function panel() {
    if (PLAYER) return;
    // недописанная правка пишется до перечитывания, иначе пропала бы
    if (saveT && loaded) {
      clearTimeout(saveT);
      saveT = null;
      await api.kvSet(KEY, S);
    }
    await load();
    mount($('.snd', Rules.modal('<div class="snd"></div>', 'wide')), true);
  }
  // поле зоны-триггера на столе: какой звук включить
  function zoneField(d) {
    const opt = (v, n) => `<option value="${v}"${d.tsnd === v ? ' selected' : ''}>${esc(n)}</option>`;
    return HTM`<label class="f">Звук<select data-td="tsnd">${opt('', '— выбрать —')}${S.fx
      .map(f => opt('fx:' + f.id, 'Эффект: ' + (f.name || 'без названия')))
      .join('')}${S.sets.map(s => opt('set:' + s.id, 'Обстановка: ' + s.name)).join('')}${opt('stop', 'Остановить обстановку')}</select>\
      </label>`;
  }
  // состояние для проверок и других модулей
  const state = () => ({ playing, live: [...live.keys()], last, vol: S.vol, mute: S.mute, gain: gain() });

  if (!PLAYER) {
    load().then(() => setInterval(watch, 1000));
    document.addEventListener('click', e => e.target.closest('[data-sndopen]') && panel());
    // Alt+цифра — эффект с этой клавишей; в полях ввода не мешает
    document.addEventListener('keydown', e => {
      const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      if (!m || !e.altKey || e.ctrlKey || e.metaKey) return;
      const a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
      const fx = S.fx.find(f => f.key === m[1]);
      if (!fx) return;
      e.preventDefault();
      fire(fx);
    });
  }
  return {
    load,
    play,
    playSet,
    fire,
    panel,
    // записать недописанное сразу (уход из окна)
    flush: async () => {
      if (!saveT || !loaded) return;
      clearTimeout(saveT);
      saveT = null;
      await api.kvSet(KEY, S);
    },
    mount,
    zoneField,
    state,
    get data() {
      return S;
    },
  };
})();

export { Sound };
