import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { askText, esc, icon, toast, toastUndo, uid } from './util.js';
// «Заготовки сцены»: темнота и ее оттенок, общий свет, зрение и туман, свет и зрение по умолчанию, погода и музыка сцены
// одним набором с названием. Свои заготовки — kv «scene-presets»; применяются к любой сцене (вкладка «Сцены» →
// «Настройки сцены» → «Основное» → «Заготовки сцены»). Карта, стены, свет на карте и токены не меняются.
// Встроенные наборы собраны только из существующих настроек сцены; радиусов света и других чисел правил в них нет.
// VTT Workshop © Sardor Isakhodjaev
reg({ ScenePresets: () => ScenePresets });
const KEY = 'scene-presets';
const FIELDS = [
  'darkness',
  'darkHue',
  'darkSat',
  'globalLight',
  'glThr',
  'defLight',
  'defSight',
  'fog',
  'fogExplore',
  'fogMan',
  'outdoor',
  'weather',
];
const BUILTIN = [
  {
    id: 'b-night',
    name: 'Ночь под открытым небом',
    note: 'сильная темнота синего тона, общий свет гаснет: видно только у источников света',
    v: { darkness: 0.85, darkHue: 215, darkSat: 0.6, globalLight: true, glThr: 0.5, fog: true, outdoor: false, weather: null },
  },
  {
    id: 'b-dungeon',
    name: 'Подземелье с факелами',
    note: 'полная темнота без общего света; источники света ставит ведущий (у света есть режим «мерцает (факел)»)',
    v: { darkness: 1, darkHue: null, globalLight: false, fog: true, fogExplore: 'shared', outdoor: false, weather: null },
  },
  {
    id: 'b-room',
    name: 'Помещение днем',
    note: 'светло, общий свет включен, обзор закрывают только стены',
    v: { darkness: 0, darkHue: null, globalLight: true, glThr: 0.5, fog: true, outdoor: false, weather: null },
  },
  {
    id: 'b-mist',
    name: 'Туманное утро',
    note: 'легкие лазурные сумерки и погода «туман»',
    v: {
      darkness: 0.2,
      darkHue: 198,
      darkSat: 0.6,
      globalLight: true,
      glThr: 0.5,
      fog: true,
      outdoor: false,
      weather: { kind: 'fog', n: 0.5 },
    },
  },
  {
    id: 'b-storm',
    name: 'Гроза ночью',
    note: 'темно, ливень с ветром, частые молнии',
    v: {
      darkness: 0.8,
      darkHue: 222,
      darkSat: 0.6,
      globalLight: true,
      glThr: 0.5,
      fog: true,
      outdoor: false,
      weather: { kind: 'storm', n: 0.7, wind: 0.5, freq: 0.7 },
    },
  },
  {
    id: 'b-rain',
    name: 'Пасмурный день, дождь',
    note: 'легкий сумрак и ровный дождь без ветра',
    v: {
      darkness: 0.25,
      darkHue: 205,
      darkSat: 0.3,
      globalLight: true,
      glThr: 0.5,
      fog: true,
      outdoor: false,
      weather: { kind: 'rain', n: 0.5, wind: 0.1, freq: 0.3 },
    },
  },
  {
    id: 'b-blizzard',
    name: 'Метель',
    note: 'белая мгла: сильный снег, порывистый ветер',
    v: {
      darkness: 0.3,
      darkHue: 200,
      darkSat: 0.25,
      globalLight: true,
      glThr: 0.5,
      fog: true,
      outdoor: false,
      weather: { kind: 'blizzard', n: 0.8, wind: 0.7, freq: 0.6 },
    },
  },
  {
    id: 'b-ash',
    name: 'Пепельная пустошь',
    note: 'серый сумрак и медленно падающий пепел',
    v: {
      darkness: 0.4,
      darkHue: 210,
      darkSat: 0.15,
      globalLight: true,
      glThr: 0.5,
      fog: true,
      outdoor: false,
      weather: { kind: 'ash', n: 0.6, wind: 0.2, freq: 0.3 },
    },
  },
  {
    id: 'b-glade',
    name: 'Лунная поляна',
    note: 'мягкая ночь со светлячками',
    v: {
      darkness: 0.7,
      darkHue: 205,
      darkSat: 0.5,
      globalLight: true,
      glThr: 0.8,
      fog: true,
      outdoor: false,
      weather: { kind: 'flies', n: 0.5 },
    },
  },
  {
    id: 'b-crypt',
    name: 'Склеп',
    note: 'почти полная тьма и бледные призраки',
    v: {
      darkness: 0.95,
      darkHue: 230,
      darkSat: 0.5,
      globalLight: false,
      fog: true,
      fogExplore: 'shared',
      outdoor: false,
      weather: { kind: 'ghosts', n: 0.4 },
    },
  },
];
let own = null;
async function load() {
  if (!own) own = (await api.kvGet(KEY, [])) || [];
  return own;
}
load().catch(() => (own = []));
const all = () => [...BUILTIN, ...(own || [])];
const music = sc => {
  const S = (G$.Sound && G$.Sound.data) || {};
  return { scm: (S.scm || {})[sc.id] || null, scn: (S.scn || {})[sc.id] || '' };
};
function capture(sc = TS.sc) {
  const v = {};
  for (const k of FIELDS) v[k] = sc[k] === undefined ? null : JSON.parse(JSON.stringify(sc[k]));
  v.music = music(sc);
  return v;
}
function apply(id, sc = TS.sc) {
  const p = all().find(x => x.id === id);
  if (!p || !sc) return false;
  const was = capture(sc);
  put(sc, p.v);
  toastUndo(`Заготовка «${p.name}» применена`, () => put(sc, was));
  return true;
}
function put(sc, v) {
  for (const k of FIELDS) {
    if (!(k in v)) continue;
    if (v[k] === null || v[k] === undefined) delete sc[k];
    else sc[k] = JSON.parse(JSON.stringify(v[k]));
  }
  // темнота и зрение токенов — поля, без которых сцена не рисуется
  if (sc.darkness === undefined) sc.darkness = 0;
  if (sc.fog === undefined) sc.fog = false;
  if (v.music && G$.Sound && G$.Sound.sceneMusic) G$.Sound.sceneMusic(sc.id, v.music);
  if (sc === TS.sc) TS.dirtyVis = true;
  const K = G$.Table && G$.Table.kit;
  if (K && TS.root && TS.root.isConnected) {
    K.save();
    K.panel();
    K.draw();
  }
}
// раздел «Заготовки» в настройках сцены
function html() {
  const L = all();
  return (
    '<div class="sp-box"><p class="small muted">Заготовка меняет темноту, общий свет, зрение и туман, погоду и музыку сцены. Карта, стены и токены остаются.</p>' +
    `<ul class="sp-l">${L.map(
      p =>
        `<li><span><b>${esc(p.name)}</b>${p.note ? `<small class="muted">${esc(p.note)}</small>` : '<small class="muted">своя</small>'}</span>` +
        `<button type="button" class="btn ghost sm" data-qol="spApply" data-id="${esc(p.id)}" title="Применить к этой сцене">Применить</button>` +
        (p.id.startsWith('b-')
          ? ''
          : `<button type="button" class="x" data-qol="spDel" data-id="${esc(p.id)}" title="Удалить заготовку" aria-label="Удалить заготовку">×</button>`) +
        '</li>'
    ).join('')}</ul>` +
    `<button type="button" class="btn sm" data-qol="spSave" title="Запомнить нынешние настройки этой сцены под своим названием">${icon('plus')}Сохранить текущие как заготовку</button>` +
    ((own || []).length ? '' : '<p class="small muted sp-empty">Своих заготовок пока нет: настрой сцену и сохрани ее настройки.</p>') +
    '</div>'
  );
}
const repaint = () => {
  const K = G$.Table && G$.Table.kit;
  if (K && TS.root && TS.root.isConnected) K.panel();
};
G$.Qol.act('spApply', b => apply(b.dataset.id));
G$.Qol.act('spSave', async () => {
  if (!TS.sc) return;
  const name = await askText('Название заготовки', TS.sc.name || 'Моя заготовка');
  if (!name) return;
  await load();
  own.push({ id: uid(), name, v: capture() });
  await api.kvSet(KEY, own);
  toast('Заготовка сохранена: ' + name);
  repaint();
});
G$.Qol.act('spDel', async b => {
  await load();
  const i = own.findIndex(x => x.id === b.dataset.id);
  if (i < 0) return;
  const [p] = own.splice(i, 1);
  await api.kvSet(KEY, own);
  repaint();
  toastUndo(`Заготовка «${p.name}» удалена`, async () => {
    own.splice(i, 0, p);
    await api.kvSet(KEY, own);
    repaint();
  });
});
const ScenePresets = { html, apply, capture, load, BUILTIN, all };
export { ScenePresets };
