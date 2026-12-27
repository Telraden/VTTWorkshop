import { reg } from './reg.js';
import { $, HTM, esc, icon, sfx, toast, uid, askOk } from './util.js';
import { TS } from './table-state.js';
import { Modal } from './modal.js';
import { Net } from './data-io.js';
import { Morph } from './ui-morph.js';
import { Queue } from './sound-queue.js';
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
  // lists — плейлисты музыки; ch — громкость по видам: музыка, обстановка (окружение), эффекты и звуки интерфейса
  const blank = () => ({
    vol: 0.8,
    mute: false,
    fade: 2,
    files: [],
    sets: [],
    fx: [],
    lists: [],
    // папки плейлистов, порядок списка ('' — как расставлены, 'name' — по названию), «закрепить играющий внизу»
    lfolders: [],
    lsort: '',
    lpin: false,
    // музыка сцены: id сцены → { list, track } — плейлист (и дорожка), который включается вместе со сценой
    scm: {},
    ch: { music: 0.8, env: 0.8, ui: 0.8 },
    // «Звуки приложения» (кубы, атаки, щелчки, звон хода; sfx в util-base.js): отдельно от «Общей», по умолчанию 100%
    app: 1,
    combat: '',
    scn: {},
  });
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
  const chv = k => clamp((S.ch || {})[k] ?? 0.8);
  // множитель звуков приложения: «Выключить звук» глушит и их, «Общая» — нет
  const appGain = () => (S.mute ? 0 : clamp(S.app ?? 1));
  const file = id => S.files.find(f => f.id === id);
  const setOf = id => S.sets.find(s => s.id === id);
  const fxOf = id => S.fx.find(f => f.id === id);

  // ---------- хранение ----------
  async function load() {
    S = { ...blank(), ...((await api.kvGet(KEY, null)) || {}) };
    S.lists = S.lists || [];
    S.lfolders = S.lfolders || [];
    S.scm = S.scm || {};
    S.ch = { music: 0.8, env: 0.8, ui: 0.8, ...(S.ch || {}) };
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
  const apply = L => L.a && (L.a.volume = clamp(L.g * clamp(trNow(L).vol ?? 1) * gain() * chv('env')));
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
    netPush();
  }
  // короткий эффект: каждый раз новый звук, можно наложить несколько
  async function fire(fx) {
    const f = file(fx.fid);
    last = { id: fx.id, t: Date.now() };
    if (!f) return toast(`У эффекта «${fx.name || 'без названия'}» нет файла`, 'bad');
    const a = new Audio(await urlOf(f));
    a._v = clamp(fx.vol ?? 1);
    a.volume = a._v * gain() * chv('ui');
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
    // свой эффект в сетевой игре — и у игроков (файл игрок докачивает у ведущего)
    else if (Net.has('sfx')) Net.send('sfx', { a: srcName(f.src), vol: a._v });
  }
  // ---------- сетевая игра: музыка, обстановка и саундпад ведущего звучат у игроков ----------
  // ведущий: что играет сейчас (имена файлов звука, громкость дорожки, место в музыке) — игрокам при каждой смене
  const srcName = s => String(s || '').replace(/^.*\//, '');
  let netKey = '',
    netT = 0;
  function netPush() {
    if (PLAYER || TS.netp || !Net.has('music')) return;
    const env = [...live.values()]
        .map(L => {
          const f = file(L.tr.fid);
          return f && { a: srcName(f.src), vol: clamp(trNow(L).vol ?? 1) * chv('env') };
        })
        .filter(Boolean),
      l = listOf(mus.lid),
      tr = l && l.tracks.find(t => t.id === mus.tid),
      f = tr && file(tr.fid),
      m =
        f && mus.a
          ? { a: srcName(f.src), vol: clamp(l.vol ?? 0.8) * chv('music'), loop: l.mode === 'one', t: mus.a.currentTime || 0 }
          : null,
      key = JSON.stringify([env, m && [m.a, m.vol, m.loop]]);
    if (key === netKey && Date.now() - netT < 15000) return;
    netKey = key;
    netT = Date.now();
    Net.send('music', { env, mus: m });
  }
  // игрок: свои громкость, выключение и громкость по видам (музыка, обстановка, эффекты) — к звуку ведущего
  const net = { env: new Map(), mus: null, musA: '' };
  const netUrl = n => (api.audioUrl ? api.audioUrl('vttaudio://a/' + n) : 'vttaudio://a/' + n);
  const netVol = () => {
    net.env.forEach(x => x.au && (x.au.volume = clamp(x.v * gain() * chv('env'))));
    if (net.mus && net.mus.au) net.mus.au.volume = clamp(net.mus.v * gain() * chv('music'));
  };
  const netOff = au => {
    if (!au) return;
    au.pause();
    au.removeAttribute('src');
  };
  async function netApply(st) {
    const want = new Map(((st && st.env) || []).map(x => [x.a, x]));
    for (const [k, x] of [...net.env])
      if (!want.has(k)) {
        net.env.delete(k);
        netOff(x.au);
      }
    for (const [k, x] of want) {
      let N = net.env.get(k);
      if (!N) {
        N = { au: null, v: clamp(x.vol) };
        net.env.set(k, N);
        const u = await netUrl(k);
        if (net.env.get(k) !== N) continue;
        N.au = new Audio(u);
        N.au.loop = true;
        start(N.au, 'обстановка ведущего');
      }
      N.v = clamp(x.vol);
    }
    const m = st && st.mus;
    if (!m) {
      if (net.mus) netOff(net.mus.au);
      net.mus = null;
      net.musA = '';
    } else if (net.musA !== m.a) {
      if (net.mus) netOff(net.mus.au);
      net.musA = m.a;
      const u = await netUrl(m.a);
      if (net.musA !== m.a) return;
      const au = new Audio(u);
      au.loop = !!m.loop;
      net.mus = { au, v: clamp(m.vol) };
      au.addEventListener('loadedmetadata', () => (au.currentTime = Math.max(0, Number(m.t) || 0)), { once: true });
      start(au, 'музыка ведущего');
    } else if (net.mus) {
      net.mus.v = clamp(m.vol);
      net.mus.au.loop = !!m.loop;
    }
    net.st = st;
    netVol();
    redraw();
  }
  // саундпад ведущего у игрока: встроенный звук или свой файл ведущего
  async function netFx(e) {
    const v = clamp((Number.isFinite(Number(e.vol)) ? Number(e.vol) : 1) * gain() * chv('ui'));
    if (!v) return;
    if (e.b) return sfx(e.b, v);
    if (!e.a) return;
    const au = new Audio(await netUrl(e.a));
    au.volume = v;
    au.play().catch(() => {});
  }
  // панель игрока: громкость и выключение звука ведущего, что играет
  function netPanel() {
    const L = net.st || {};
    return HTM`<h3>${icon('u-music')} Звук ведущего</h3><p class="muted small">Музыку, обстановку и звуки саундпада включает ведущий; громкость здесь — только у тебя.</p>      ${chans()}<div class="snd-row">${btn('mute', '', S.mute ? icon('u-sound-off') + 'Включить звук' : icon('u-sound-off') + 'Выключить звук', S.mute ? 'on' : 'ghost')}</div>      <p class="small">${L.mus ? icon('u-music') + ' Играет музыка' : 'Музыка не играет'}${(L.env || []).length ? ` · обстановка: дорожек ${L.env.length}` : ''}</p>`;
  }
  // общая громкость и выключение действуют сразу на все, что звучит
  function applyAll() {
    netVol();
    live.forEach(apply);
    shots.forEach(a => (a.volume = a._v * gain() * chv('ui')));
    ambs.forEach(ambApply);
    musVol();
  }
  // ---------- звуки на карте ----------
  // Стол (table-amb.js) раз за разом сообщает, какие звуки карты сейчас слышны и с какой громкостью (0…1):
  // слышимые играют по кругу, остальные замолкают. Громкость — канал «Обстановка».
  const ambs = new Map();
  const ambApply = A => A.a && (A.a.volume = clamp(A.v * gain() * chv('env')));
  function ambStop(id) {
    const A = ambs.get(id);
    if (!A) return;
    ambs.delete(id);
    if (A.a) {
      A.a.pause();
      A.a.removeAttribute('src');
    }
  }
  function ambSet(L) {
    const want = new Map((L || []).filter(x => x.vol > 0.005 && file(x.fid)).map(x => [x.id, x]));
    for (const [id, A] of [...ambs]) if (!want.has(id) || want.get(id).fid !== A.fid) ambStop(id);
    for (const [id, x] of want) {
      let A = ambs.get(id);
      if (!A) {
        const N = (A = { a: null, fid: x.fid, v: clamp(x.vol) }),
          f = file(x.fid);
        ambs.set(id, N);
        urlOf(f).then(u => {
          if (ambs.get(id) !== N) return;
          N.a = new Audio(u);
          N.a.loop = true;
          ambApply(N);
          start(N.a, f.name);
        });
      }
      A.v = clamp(x.vol);
      ambApply(A);
    }
  }

  // ---------- музыка: плейлисты ----------
  // играет один плейлист: по порядку, вперемешку или одна дорожка; «Список по кругу» — после последней снова первая. Что следующее — sound-queue.js
  const listOf = id => (S.lists || []).find(l => l.id === id);
  const mus = { lid: '', a: null, tid: '', at: -1, left: [], n: 0 };
  const musVol = () => {
    const l = listOf(mus.lid);
    if (mus.a) mus.a.volume = clamp(clamp(l ? (l.vol ?? 0.8) : 0.8) * gain() * chv('music'));
  };
  function musStop(keep) {
    mus.n++;
    if (mus.a) {
      mus.a.onended = mus.a.onerror = null;
      mus.a.pause();
      mus.a.removeAttribute('src');
    }
    mus.a = null;
    mus.tid = '';
    if (!keep) mus.lid = '';
    redraw();
    netPush();
  }
  async function musPlay(lid, tid) {
    const l = listOf(lid);
    if (!l || !l.tracks.length) return toast('В плейлисте нет дорожек: добавь файлы', 'bad');
    musStop(true);
    mus.lid = lid;
    return musTrack(Queue.first(l, mus, tid));
  }
  async function musTrack(tid) {
    const l = listOf(mus.lid);
    if (!l) return musStop();
    Queue.mark(l, mus, tid);
    const n = ++mus.n,
      f = file((l.tracks[mus.at] || {}).fid);
    if (!f) return musNext(true);
    const a = new Audio(await urlOf(f));
    // пока файл открывался, включили другую дорожку или остановили
    if (mus.n !== n) return;
    // «дальше» посреди дорожки: прежняя замолкает
    if (mus.a) ((mus.a.onended = mus.a.onerror = null), mus.a.pause());
    mus.a = a;
    a.loop = l.mode === 'one';
    musVol();
    a.onended = () => musNext();
    a.onerror = () => musNext(true);
    start(a, f.name);
    redraw();
    netPush();
  }
  let musErr = 0;
  function musNext(err) {
    const l = listOf(mus.lid);
    if (!l) return musStop();
    musErr = err ? musErr + 1 : 0;
    // все дорожки не читаются — остановиться, а не перебирать их без конца
    if (musErr > l.tracks.length) return musStop();
    const tid = Queue.next(l, mus);
    return tid ? musTrack(tid) : musStop();
  }
  async function musAdd(lid) {
    const l = listOf(lid);
    if (!l) return;
    const L = await api.audioPick();
    if (!L || !L.length) return;
    for (const f of L) {
      const id = uid();
      S.files.push({ id, name: f.name, src: f.src });
      l.tracks.push({ id: uid(), fid: id });
    }
    save();
    redraw();
    toast(`В плейлист «${l.name}» добавлено дорожек: ${L.length}`);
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
      // музыка сцены: ее плейлист (и дорожка) включается вместе со сценой, если уже не играет
      const m = (S.scm || {})[sc.id];
      if (m && listOf(m.list) && !(mus.lid === m.list && mus.a && (!m.track || mus.tid === m.track))) musPlay(m.list, m.track || '');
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
    if (!f || !(await askOk(`Убрать файл «${f.name}»? Дорожки и эффекты с ним останутся без звука.`))) return;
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
    delset: async id => {
      if (!(await askOk('Убрать набор обстановки?'))) return;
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
    // встроенный звук саундпада: здесь и, в сетевой игре, у игроков
    bfx: f => {
      sfx(f, Math.min(1, gain() * chv('ui')));
      if (Net.has('sfx')) Net.send('sfx', { b: f, vol: 1 });
    },
    delfx: id => {
      S.fx = S.fx.filter(f => f.id !== id);
      save();
      redraw();
    },
    open: () => panel(),
    newlist: () => {
      S.lists.push({ id: uid(), name: 'Плейлист ' + (S.lists.length + 1), mode: 'seq', loop: true, vol: 0.8, tracks: [] });
      save();
      redraw();
    },
    lplay: (id, tid) => (mus.lid === id && !tid && mus.a ? musStop() : musPlay(id, tid)),
    lstop: () => musStop(),
    lnext: () => mus.lid && musNext(),
    ladd: id => musAdd(id),
    ldel: async id => {
      const l = listOf(id);
      if (!l || !(await askOk(`Убрать плейлист «${l.name}»? Файлы останутся в списке файлов.`))) return;
      if (mus.lid === id) musStop();
      S.lists = S.lists.filter(x => x !== l);
      save();
      redraw();
    },
    ltrdel: (id, tid) => {
      const l = listOf(id);
      if (!l) return;
      l.tracks = l.tracks.filter(t => t.id !== tid);
      if (mus.lid === id && mus.tid === tid) musNext();
      save();
      redraw();
    },
    lfold: id => {
      const l = listOf(id);
      if (l) l.fold = !l.fold;
      save();
      redraw();
    },
    // папки плейлистов
    newfolder: () => {
      S.lfolders.push({ id: uid(), name: 'Папка ' + (S.lfolders.length + 1) });
      save();
      redraw();
    },
    delfolder: async id => {
      const f = folderOf(id);
      if (!f || !(await askOk(`Убрать папку «${f.name}»? Плейлисты из нее останутся в общем списке.`))) return;
      S.lists.forEach(l => l.folder === id && delete l.folder);
      S.lfolders = S.lfolders.filter(x => x !== f);
      save();
      redraw();
    },
    ffold: id => {
      const f = folderOf(id);
      if (f) f.fold = !f.fold;
      save();
      redraw();
    },
    // свой порядок: плейлист выше или ниже среди соседей по папке
    lmove: (id, d) => {
      const l = listOf(id);
      if (!l) return;
      const sib = S.lists.filter(x => (x.folder || '') === (l.folder || '')),
        o = sib[sib.indexOf(l) + Number(d)];
      if (!o) return;
      const i = S.lists.indexOf(l),
        j = S.lists.indexOf(o);
      [S.lists[i], S.lists[j]] = [S.lists[j], S.lists[i]];
      save();
      redraw();
    },
    // дорожки плейлиста — по названию файла
    ltrsort: id => {
      const l = listOf(id);
      if (!l) return;
      const nm = t => (file(t.fid) || {}).name || '';
      l.tracks.sort((a, b) => nm(a).localeCompare(nm(b), 'ru', { numeric: true }));
      save();
      redraw();
    },
    scmplay: () => {
      const m = TS.sc && (S.scm || {})[TS.sc.id];
      if (m && listOf(m.list)) musPlay(m.list, m.track || '');
      else toast('У сцены не выбран плейлист', 'bad');
    },
  };
  const folderOf = id => (S.lfolders || []).find(f => f.id === id);
  // поля панели: data-sv — что меняется; ползунки двигают звук сразу, сохранение — с задержкой
  // процент справа у ползунка: ищется в его строке (.snd-r), а не соседним элементом
  function showPct(t) {
    const v = pct(t.value) + '%',
      o = t.closest('.snd-r') && t.closest('.snd-r').querySelector('.snd-pc');
    if (o) o.textContent = v;
    t.title = v;
    t.setAttribute('aria-valuetext', v);
  }
  // тот же ползунок в других открытых панелях (окно «Звук», вкладка «Музыка», настройки приложения) — то же значение
  function syncSame(t) {
    const q = `input[type=range][data-sv="${t.dataset.sv}"][data-id="${t.dataset.id || ''}"][data-id2="${t.dataset.id2 || ''}"]`;
    for (const el of mounts)
      if (el.isConnected)
        el.querySelectorAll(q).forEach(r => {
          if (r === t || r.value === t.value) return;
          r.value = t.value;
          showPct(r);
        });
  }
  function onInput(t) {
    if (t.type === 'range') {
      showPct(t);
      syncSame(t);
    }
    const k = t.dataset.sv,
      id = t.dataset.id,
      tr = id && t.dataset.id2 ? (setOf(id) || { tracks: [] }).tracks.find(x => x.id === t.dataset.id2) : null;
    if (k === 'vol') S.vol = clamp(t.value);
    if (k === 'ch') S.ch = { ...S.ch, [t.dataset.id2]: clamp(t.value) };
    if (k === 'app') S.app = clamp(t.value);
    const L = id && listOf(id);
    if (L && k === 'lname') L.name = t.value;
    if (L && k === 'lvol') L.vol = clamp(t.value);
    if (L && k === 'lloop') L.loop = t.checked;
    if (L && k === 'lmode') {
      L.mode = t.value;
      if (mus.lid === id) Queue.round(L, mus, mus.tid);
      if (mus.a && mus.lid === id) mus.a.loop = L.mode === 'one';
      redraw();
    }
    if (k === 'lfind') {
      lfind = t.value.trim().toLowerCase();
      // поиск без перерисовки поля ввода: прячем лишние плейлисты
      for (const el of mounts)
        el.querySelectorAll('[data-lrow]').forEach(r => (r.hidden = !!lfind && !r.dataset.lrow.toLowerCase().includes(lfind)));
    }
    if (L && k === 'lfolder') {
      if (t.value) L.folder = t.value;
      else delete L.folder;
    }
    if (k === 'fname' && folderOf(id)) folderOf(id).name = t.value;
    if (k === 'lsort') S.lsort = t.value;
    if (k === 'lpin') S.lpin = t.checked;
    // музыка сцены: плейлист и дорожка, с которой начинать
    if ((k === 'scml' || k === 'scmt') && TS.sc) {
      const m = { ...((S.scm || {})[TS.sc.id] || {}) };
      if (k === 'scml') {
        m.list = t.value;
        m.track = '';
      } else m.track = t.value;
      S.scm = { ...S.scm };
      if (m.list) S.scm[TS.sc.id] = m;
      else delete S.scm[TS.sc.id];
    }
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
    if (fx && k === 'fxcat') fx.cat = t.value;
    if (fx && k === 'fxkey') {
      S.fx.forEach(o => o !== fx && o.key === t.value && (o.key = ''));
      fx.key = t.value;
    }
    applyAll();
    save();
  }

  // ---------- разметка ----------
  const pct = v => Math.round(clamp(v) * 100);
  // ползунок громкости с процентом справа (шаг 1%). data-nopct — без общей подписи ползунков (util-base.js): число одно, справа;
  // щелчок по числу — ввод числом (numEdit в util-base.js)
  const range = (sv, v, id = '', id2 = '') =>
    `<span class="snd-r" data-numbox><input type="range" min="0" max="1" step="0.01" value="${clamp(v)}" data-nopct data-rngt="pct" data-sv="${sv}" data-id="${id}" data-id2="${id2}" data-tip="${pct(v)}%" aria-label="${pct(v)}%" aria-valuetext="${pct(v)}%"><output class="snd-pc" data-numed="pct" tabindex="0" role="button" data-tip="Щелчок — ввести число: 45, +10 или −10">${pct(v)}%</output></span>`;
  // строка громкости: подпись слева, ползунок, процент — у всех одинаковой ширины
  const volRow = (name, sv, v, id = '', id2 = '', tip = '') =>
    `<label class="snd-vol snd-line"${tip ? ` data-tip="${esc(tip)}"` : ''}><small>${name}</small>${range(sv, v, id, id2)}</label>`;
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
  // кнопки: выключить звук и тишина
  const btns = () =>
    `<div class="snd-row">${btn('mute', '', S.mute ? icon('u-sound-off') + 'Включить звук' : icon('u-sound-off') + 'Выключить звук', S.mute ? 'on' : 'ghost')}${btn('stop', '', icon('u-stop') + 'Тишина')}<button type="button" class="btn ghost sm" data-qol="yt">${icon('u-play')}YouTube…</button></div>`;
  const head = () =>
    HTM`<div class="snd-ch">${volRow('Общая', 'vol', S.vol)}</div><div class="snd-row">\
      ${btn('mute', '', S.mute ? icon('u-sound-off') + 'Включить звук' : icon('u-sound-off') + 'Выключить звук', S.mute ? 'on' : 'ghost')}\
      ${btn('stop', '', icon('u-stop') + 'Тишина')}</div>`;
  // саундпад: группы звуков — встроенные (assets/sfx, есть у всех игроков) и свои эффекты (группа у эффекта, поле cat)
  const GROUPS = [
    ['amb', 'Эмбиент и обстановка'],
    ['melee', 'Холодное оружие'],
    ['gun', 'Огнестрельное оружие'],
    ['bow', 'Луки и арбалеты'],
    ['boom', 'Взрывы'],
    ['magic', 'Магия'],
    ['beast', 'Существа'],
    ['ui', 'Броски и интерфейс'],
    ['misc', 'Прочее'],
  ];
  const BUILTIN = [
    ['ui', 'dice.mp3', 'Кубы'],
    ['ui', 'fail.mp3', 'Провал'],
    ['ui', 'click.wav', 'Щелчок'],
    ['melee', 'swing-sword.mp3', 'Удар мечом'],
    ['melee', 'swing-knife.mp3', 'Удар ножом'],
    ['melee', 'swing-axe.mp3', 'Удар топором, палицей'],
    ['gun', 'shot-pistol.mp3', 'Выстрел: пистолет'],
    ['gun', 'shot-revolver.mp3', 'Выстрел: револьвер'],
    ['gun', 'shot-rifle.mp3', 'Выстрел: винтовка'],
    ['gun', 'shot-burst.mp3', 'Очередь: автомат'],
    ['gun', 'shot-shotgun.mp3', 'Выстрел: дробовик'],
    ['gun', 'reload-pistol.mp3', 'Перезарядка: пистолет'],
    ['gun', 'reload-revolver.mp3', 'Перезарядка: револьвер'],
    ['gun', 'reload-rifle.mp3', 'Перезарядка: автомат'],
    ['gun', 'reload-shotgun.mp3', 'Перезарядка: дробовик'],
    ['bow', 'shot-bow.mp3', 'Выстрел: лук'],
    ['bow', 'shot-crossbow.mp3', 'Выстрел: арбалет'],
    ['boom', 'explosion.mp3', 'Взрыв'],
    ['boom', 'nuke.mp3', 'Ядерный взрыв'],
    ['magic', 'spell-fire.mp3', 'Огненное заклинание'],
    ['magic', 'spell-lightning.mp3', 'Молния'],
    ['magic', 'spell-ice.mp3', 'Ледяное заклинание'],
    ['magic', 'spell-water.mp3', 'Водное заклинание'],
    ['magic', 'spell-earth.mp3', 'Заклинание земли'],
    ['magic', 'spell-air.mp3', 'Заклинание воздуха'],
    ['magic', 'spell-arcane.mp3', 'Тайная магия, сила'],
    ['magic', 'spell-holy.mp3', 'Святая магия'],
    ['magic', 'spell-dark.mp3', 'Темная магия, тень, бездна'],
  ];
  const groupSel = (cur, id) =>
    `<select data-sv="fxcat" data-id="${id}" data-tip="Группа в саундпаде" aria-label="Группа в саундпаде">${GROUPS.map(([k, n]) => `<option value="${k}"${(cur || 'misc') === k ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
  // наборы обстановки (эмбиент) — в первой группе; в каждой группе — встроенные и свои вместе
  const pad = () =>
    HTM`<details class="snd-pad" open><summary>Саундпад</summary>${GROUPS.map(([k, n]) => {
      const B = BUILTIN.filter(x => x[0] === k).map(([, f, t]) => btn('bfx', f, icon('u-play') + esc(t))),
        U = S.fx
          .filter(x => (x.cat || 'misc') === k)
          .map(x => btn('fx', x.id, icon('u-music') + esc(x.name || 'Эффект') + (x.key ? ` <kbd>Alt+${x.key}</kbd>` : ''))),
        A =
          k === 'amb'
            ? S.sets.map(x =>
                btn('set', x.id, (playing === x.id ? icon('u-pause') : icon('u-play')) + esc(x.name), playing === x.id ? 'on' : 'ghost')
              )
            : [];
      const L = [...A, ...B, ...U];
      return L.length ? HTM`<div class="snd-pg"><small>${esc(n)}</small><div class="snd-board">${L.join('')}</div></div>` : '';
    }).join(
      ''
    )}<p class="muted small">Свои звуки добавляются в «Настроить звук» → «Эффекты». В сетевой игре их слышат и игроки.</p></details>`;
  // inMusic — внутри вкладки «Музыка»: громкость там уже есть выше
  function compact(inMusic) {
    const empty = !S.sets.length && !S.fx.length;
    return HTM`${inMusic ? '' : head()}${pad()}${empty ? '<p class="muted small">Своих наборов и эффектов пока нет: загрузи файлы в «Настроить звук».</p>' : ''}\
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
      ${btn('set', s.id, playing === s.id ? icon('u-pause') + 'Остановить' : icon('u-play') + 'Включить', playing === s.id ? 'on' : 'ghost')}\
      ${btn('delset', s.id, icon('delete'))}</div>${s.tracks
        .map(
          t =>
            HTM`<div class="snd-row snd-tr">${fileSel('trfile', t.fid, s.id, t.id)}${range('trvol', t.vol, s.id, t.id)}\
              ${btn('deltr', s.id, '×', 'ghost', t.id)}</div>`
        )
        .join('')}${btn('addtr', s.id, icon('plus') + 'Дорожка')}</section>`;
  const fxRow = f =>
    HTM`<div class="snd-row"><input data-sv="fxname" data-id="${f.id}" value="${esc(f.name)}">${fileSel('fxfile', f.fid, f.id)}\
      ${range('fxvol', f.vol ?? 1, f.id)}<select data-sv="fxkey" data-id="${f.id}" data-tip="Клавиша" aria-label="Клавиша"><option value="">без клавиши</option>${KEYS.map(
        k => `<option value="${k}"${f.key === k ? ' selected' : ''}>Alt+${k}</option>`
      ).join('')}\
      </select>${groupSel(f.cat, f.id)}${btn('fx', f.id, icon('u-play'))}${btn('delfx', f.id, icon('delete'))}</div>`;
  // громкость по видам звука (как у каждого пользователя в Foundry: музыка, окружение, интерфейс)
  const chans = () =>
    HTM`<div class="snd-ch">${volRow('Общая', 'vol', S.vol, '', '', 'Вся громкость приложения')}${[
      ['music', 'Музыка', 'Плейлисты'],
      ['env', 'Обстановка', 'Наборы обстановки: дождь, таверна, лес'],
      ['ui', 'Эффекты', 'Короткие звуки по кнопке и Alt+цифра'],
    ]
      .map(([k, n, t]) => volRow(n, 'ch', (S.ch || {})[k] ?? 0.8, '', k, t))
      .join('')}</div>`;
  // настройки приложения: те же громкости по видам, что в окне «Звук», и отдельный регулятор звуков приложения
  const appPanel = () =>
    HTM`${chans()}<div class="snd-ch">${volRow(
      'Звуки приложения',
      'app',
      S.app ?? 1,
      '',
      '',
      'Кубы, провал, атаки, заклинания, перезарядка, щелчки, звон хода. От «Общей» не зависит; «Выключить звук» глушит и их'
    )}</div><div class="snd-row">${btn('mute', '', S.mute ? icon('u-sound-off') + 'Включить звук' : icon('u-sound-off') + 'Выключить звук', S.mute ? 'on' : 'ghost')}</div>`;
  let lfind = '';
  const MODES = [
    ['seq', 'По порядку'],
    ['shuffle', 'Вперемешку'],
    ['one', 'Одна дорожка по кругу'],
  ];
  const listBlock = l => {
    const on = mus.lid === l.id && mus.a;
    return HTM`<section class="snd-set snd-list${on ? ' on' : ''}" data-lrow="${esc(l.name)}"${lfind && !l.name.toLowerCase().includes(lfind) ? ' hidden' : ''}>\
      <div class="snd-row"><button type="button" class="x" data-sk="lfold" data-id="${l.id}" data-tip="${l.fold ? 'Развернуть' : 'Свернуть'}" aria-label="${l.fold ? 'Развернуть' : 'Свернуть'}">${icon(l.fold ? 'u-chevron-right' : 'u-chevron-down')}</button>\
      <input data-sv="lname" data-id="${l.id}" value="${esc(l.name)}" aria-label="Название плейлиста">\
      ${btn('lplay', l.id, on ? icon('u-stop') + 'Стоп' : icon('u-play') + 'Играть', on ? 'on' : 'ghost')}</div>${
        l.fold
          ? ''
          : HTM`<div class="snd-row"><select data-sv="lmode" data-id="${l.id}" data-tip="Порядок дорожек" aria-label="Порядок дорожек">${MODES.map(
              ([k, n]) => `<option value="${k}"${(l.mode || 'seq') === k ? ' selected' : ''}>${n}</option>`
            ).join(
              ''
            )}</select>${l.mode === 'one' ? '' : `<label class="chk small"><input type="checkbox" data-sv="lloop" data-id="${l.id}"${l.loop !== false ? ' checked' : ''}><span>Список по кругу</span></label>`}\
            <label class="snd-vol" data-tip="Громкость плейлиста">${icon('u-volume')}${range('lvol', l.vol ?? 0.8, l.id)}</label></div>\
            <div class="snd-row snd-lopt"><select data-sv="lfolder" data-id="${l.id}" data-tip="Папка плейлиста" aria-label="Папка плейлиста"><option value="">Без папки</option>${(
              S.lfolders || []
            )
              .map(f => `<option value="${f.id}"${l.folder === f.id ? ' selected' : ''}>${esc(f.name)}</option>`)
              .join('')}</select>${
              S.lsort === 'name'
                ? ''
                : `<button type="button" class="x" data-sk="lmove" data-id="${l.id}" data-id2="-1" data-tip="Плейлист выше" aria-label="Плейлист выше">${icon('u-arrow-up')}</button><button type="button" class="x" data-sk="lmove" data-id="${l.id}" data-id2="1" data-tip="Плейлист ниже" aria-label="Плейлист ниже">${icon('u-arrow-down')}</button>`
            }<button type="button" class="btn ghost sm" data-sk="ltrsort" data-id="${l.id}">${icon('u-sort')}Дорожки по названию</button></div>\
            <ol class="snd-trs">${
              l.tracks
                .map(t => {
                  const f = file(t.fid);
                  return HTM`<li class="${mus.tid === t.id ? 'on' : ''}"><button type="button" class="x" data-sk="lplay" data-id="${l.id}" data-id2="${t.id}" data-tip="Играть с этой дорожки" aria-label="Играть с этой дорожки">${icon(mus.tid === t.id ? 'u-music' : 'u-play')}</button>\
                    <span class="snd-n">${esc(f ? f.name : 'файл убран')}</span><button type="button" class="x" data-sk="ltrdel" data-id="${l.id}" data-id2="${t.id}" data-tip="Убрать из плейлиста" aria-label="Убрать из плейлиста">×</button></li>`;
                })
                .join('') || '<li class="muted small">Дорожек нет</li>'
            }</ol>\
            <div class="snd-row">${btn('ladd', l.id, icon('u-upload') + 'Добавить файлы…')}${btn('ldel', l.id, icon('delete'))}</div>`
      }</section>`;
  };
  // плейлисты: вкладка «Музыка» на столе и раздел полной панели
  // порядок показа: как расставлены или по названию
  const sorted = L => (S.lsort === 'name' ? [...L].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ru', { numeric: true })) : L);
  const folderBlock = f => {
    const L = sorted((S.lists || []).filter(l => l.folder === f.id));
    return HTM`<section class="snd-folder" data-frow="${esc(f.id)}"><div class="snd-row"><button type="button" class="x" data-sk="ffold" data-id="${f.id}" data-tip="${f.fold ? 'Развернуть папку' : 'Свернуть папку'}" aria-label="${f.fold ? 'Развернуть папку' : 'Свернуть папку'}">${icon(f.fold ? 'u-chevron-right' : 'u-chevron-down')}</button>${icon('u-folder')}\
      <input data-sv="fname" data-id="${f.id}" value="${esc(f.name)}" aria-label="Название папки"><small class="muted">${L.length}</small>\
      <button type="button" class="x" data-sk="delfolder" data-id="${f.id}" data-tip="Убрать папку (плейлисты останутся)" aria-label="Убрать папку">${icon('delete')}</button></div>${
        f.fold
          ? ''
          : L.map(listBlock).join('') || '<p class="muted small">Папка пуста. Перенеси сюда плейлист: список «Папка» в его настройках.</p>'
      }</section>`;
  };
  const listsHTML = () =>
    sorted(S.lfolders || [])
      .map(folderBlock)
      .join('') +
    sorted((S.lists || []).filter(l => !folderOf(l.folder)))
      .map(listBlock)
      .join('');
  // музыка сцены для вкладки «Сцены» стола: плейлист и дорожка, которые включаются вместе со сценой, и ее обстановка
  function sceneMusicHtml(sc) {
    const m = (S.scm || {})[sc.id] || {},
      l = listOf(m.list);
    return HTM`<div class="tb-scmus"><label class="f">Плейлист сцены<select data-sv="scml"><option value="">— не менять музыку —</option>${(
      S.lists || []
    )
      .map(x => `<option value="${x.id}"${x.id === m.list ? ' selected' : ''}>${esc(x.name)}</option>`)
      .join('')}</select></label>${
      l
        ? HTM`<label class="f">Начать с дорожки<select data-sv="scmt"><option value="">с первой (или как задано порядком плейлиста)</option>${l.tracks
            .map(
              t => `<option value="${t.id}"${t.id === m.track ? ' selected' : ''}>${esc((file(t.fid) || {}).name || 'файл убран')}</option>`
            )
            .join('')}</select></label>`
        : ''
    }<label class="f">Обстановка сцены${setSel('scn', (S.scn || {})[sc.id], '— не менять —')}</label>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-scmplay="1"${l ? '' : ' disabled'}>${icon('u-play')}Включить сейчас</button>\
      <button type="button" class="btn ghost sm" data-ttab="music">${icon('u-music')}Плейлисты</button></div>${
        (S.lists || []).length ? '' : '<p class="small muted">Плейлистов пока нет: создай их во вкладке «Музыка».</p>'
      }</div>`;
  }
  function music() {
    const l = listOf(mus.lid),
      tr = l && l.tracks.find(t => t.id === mus.tid),
      f = tr && file(tr.fid);
    return HTM`<h3>${icon('u-music')} Музыка и звук</h3>${chans()}${btns()}\
      <p><button type="button" class="btn ghost sm" data-sndopen="1">${icon('settings')}Все настройки звука</button></p>\
      <div class="snd-row"><input type="search" data-sv="lfind" value="${esc(lfind)}" placeholder="Найти плейлист" aria-label="Найти плейлист">${btn('newlist', '', icon('plus') + 'Плейлист', '')}${btn('newfolder', '', icon('u-folder') + 'Папка')}</div>\
      <div class="snd-row snd-opts"><select data-sv="lsort" data-tip="Порядок плейлистов и папок" aria-label="Порядок плейлистов"><option value="">Порядок: как расставлены</option><option value="name"${S.lsort === 'name' ? ' selected' : ''}>Порядок: по названию</option></select>\
      <label class="chk small"><input type="checkbox" data-sv="lpin"${S.lpin ? ' checked' : ''}><span>Закрепить играющий внизу</span></label></div>\
      ${listsHTML() || '<p class="muted small">Плейлистов пока нет. Создай плейлист и добавь в него свои файлы: mp3, ogg, wav, flac, m4a.</p>'}\
      <div class="snd-now${S.lpin ? ' pin' : ''}"${f ? '' : ' hidden'}>${icon('u-music')}<span class="snd-n">${S.lpin && l ? `<b>${esc(l.name)}</b> ` : ''}${esc(f ? f.name : '')}</span>${
        S.lpin && l ? `<label class="snd-vol" data-tip="Громкость плейлиста">${range('lvol', l.vol ?? 0.8, l.id)}</label>` : ''
      }${btn('lnext', '', icon('u-chevron-right') + 'Дальше')}${btn('lstop', '', icon('u-stop'))}</div>\
      <details class="tb-menu"><summary>Обстановка и эффекты</summary><div>${compact(true)}</div></details>`;
  }
  function full() {
    const sc = TS.sc;
    return HTM`<h2>${icon('u-music')} Звук</h2>${chans()}${btns()}<div class="snd-row"><label class="f">Плавный вход и уход, секунд\
      <input type="number" min="0" max="30" step="0.5" value="${S.fade}" data-sv="fade"></label>\
      <label class="f">Обстановка в бою${setSel('combat', S.combat, '— как была —')}</label>${
        sc
          ? `<label class="f">Обстановка сцены «${esc(sc.name || 'Сцена')}»${setSel('scn', (S.scn || {})[sc.id], '— не менять —')}</label>`
          : ''
      }\
      </div>
      <h3>Музыка: плейлисты</h3>\
      <div class="snd-row">${btn('newlist', '', icon('plus') + 'Плейлист', '')}${btn('newfolder', '', icon('u-folder') + 'Папка')}</div>${listsHTML()}
      <h3>Файлы</h3>${fileRows()}<p>${btn('files', '', icon('u-upload') + 'Добавить файлы')}</p>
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
    // сверкой, а не записью innerHTML: неизменные части панели не покидают документ (без мигания)
    Morph.html(
      el,
      isFull === 'net' ? netPanel() : isFull === 'app' ? appPanel() : isFull === 'music' ? music() : isFull ? full() : compact()
    );
    if (el._snd) return el;
    el._snd = true;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-sk]');
      if (b && el.contains(b) && CLICK[b.dataset.sk]) CLICK[b.dataset.sk](b.dataset.id, b.dataset.id2);
    });
    // ползунки и текст — без перерисовки (иначе ползунок теряется под мышью); выбор из списка — с перерисовкой
    el.addEventListener('input', e => e.target.dataset.sv && onInput(e.target));
    el.addEventListener('change', e => e.target.dataset.sv && (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') && redraw());
    return el;
  }
  function redraw() {
    for (const el of [...mounts]) {
      if (!el.isConnected) mounts.delete(el);
      // поле, в котором набирают или двигают ползунок, не перерисовывается; галочка — можно
      else if (
        !el.contains(document.activeElement) ||
        document.activeElement.tagName !== 'INPUT' ||
        document.activeElement.type === 'checkbox'
      )
        mount(el, el._sndFull);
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
    mount($('.snd', Modal.open('<div class="snd"></div>', 'wide')), true);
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
  const state = () => ({
    playing,
    live: [...live.keys()],
    last,
    vol: S.vol,
    mute: S.mute,
    gain: gain(),
    music: { list: mus.lid, track: mus.tid, playing: !!mus.a, vol: mus.a ? mus.a.volume : 0 },
    // звуки карты: id → громкость 0…1 (до общей громкости)
    amb: Object.fromEntries([...ambs].map(([k, A]) => [k, A.v])),
    ch: { ...S.ch },
  });

  if (!PLAYER) {
    // громкость ведущего могла поменяться ползунком — раз в 2 секунды сверка, уходит только перемена
    load().then(() => {
      setInterval(watch, 1000);
      setInterval(netPush, 2000);
    });
    document.addEventListener('click', e => e.target.closest('[data-sndopen]') && panel());
    document.addEventListener('click', e => e.target.closest('[data-scmplay]') && CLICK.scmplay());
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
  // звук по имени (команда /sound): свой эффект, набор обстановки или встроенный звук саундпада; «стоп» — тишина
  async function playName(q) {
    await load();
    const s = String(q || '')
        .trim()
        .toLowerCase(),
      hit = L =>
        L.find(x => String(x.name || '').toLowerCase() === s) ||
        L.find(x =>
          String(x.name || '')
            .toLowerCase()
            .includes(s)
        );
    if (!s) return '';
    if (/^(стоп|stop|тишина)$/.test(s)) return (playSet(''), 'тишина');
    const f = hit(S.fx);
    if (f) return (fire(f), f.name);
    const st = hit(S.sets);
    if (st) return (playSet(st.id), st.name);
    const b = hit(BUILTIN.map(([, file, name]) => ({ file, name })));
    if (b) {
      sfx(b.file, Math.min(1, gain() * chv('ui')));
      if (Net.has('sfx')) Net.send('sfx', { b: b.file, vol: 1 });
      return b.name;
    }
    return '';
  }
  return {
    load,
    play,
    playName,
    playSet,
    sets: () => (S.sets || []).map(s => ({ id: s.id, name: s.name })),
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
    appGain,
    // у игрока в сетевой игре — панель громкости звука ведущего
    mountMusic: el => mount(el, TS.netp ? 'net' : 'music'),
    netApply,
    netFx,
    // для проверок: что играет от ведущего
    _netText: () => [net.mus ? 'Играет музыка' : '', net.env.size ? 'обстановка ' + net.env.size : ''].filter(Boolean).join(' · '),
    playList: musPlay,
    // звуки на карте (table-amb.js): какие слышны сейчас; файлы для списка выбора; добавить свои файлы
    ambSet,
    get files() {
      return S.files;
    },
    pickFiles: async () => {
      const L = await api.audioPick();
      if (!L || !L.length) return [];
      const ids = L.map(f => {
        const id = uid();
        S.files.push({ id, name: f.name, src: f.src });
        return id;
      });
      save();
      redraw();
      return ids;
    },
    // музыка сцены одним значением (заготовки сцены): { scm: плейлист и дорожка, scn: набор обстановки }
    sceneMusic(id, m) {
      S.scm = { ...S.scm };
      S.scn = { ...S.scn };
      if (m && m.scm && m.scm.list) S.scm[id] = { ...m.scm };
      else delete S.scm[id];
      if (m && m.scn) S.scn[id] = m.scn;
      else delete S.scn[id];
      save();
    },
    // музыка сцены: разметка для вкладки «Сцены» и поле из нее (true — поле наше)
    sceneMusicHtml,
    sceneField(t) {
      if (!t.dataset.sv || !t.closest('.tb-scmus')) return false;
      onInput(t);
      return true;
    },
    zoneField,
    state,
    get data() {
      return S;
    },
  };
})();

export { Sound };
