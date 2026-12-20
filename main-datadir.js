// VTT Workshop — где лежат данные программы (решение автора 20.12.2026: «не в AppData, а там, где установлено приложение»).
// © Sardor Isakhodjaev. Все права защищены.
//
// Установленная программа хранит все рядом с собой, в папке data:
//   data\Служебное\  — то, что программа ведет сама: персонажи, столы, настройки, копии, профиль окна (userData Electron);
//   data\Кампании\<кампания>\Токены|Карты|Арты|Игроки\, data\Общее\Токены|Карты|Арты\ — папки файлов (main-lib.js).
// Перенос из прежней папки (%APPDATA%\VTT Workshop) — один раз, при первом запуске: копия во временную папку рядом,
// сверка каждого файла (размер и SHA-1), только потом временная папка становится data\Служебное. Прежняя папка
// не удаляется и не меняется (кроме записки «перенесено.json»). Любой сбой — программа работает из прежней папки,
// ничего не теряется, при следующем запуске перенос пробуется снова.
// Нет прав на запись рядом с программой (Program Files, папка только для чтения) — данные остаются в AppData,
// программа один раз говорит об этом.
// Без установки (npm start) и с ключом --user-data-dir (проверки) — как прежде, папка не меняется.
// Для проверок: --vtt-portable=<папка> — считать, что программа стоит в этой папке (и при npm start).
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const SYS = 'Служебное',
  MARK = 'vtt-data.json',
  MOVED = 'перенесено.json',
  // кэши Chromium и файлы блокировки: создаются заново, переносить незачем
  SKIP = new Set([
    'Cache',
    'Code Cache',
    'GPUCache',
    'DawnCache',
    'DawnGraphiteCache',
    'DawnWebGPUCache',
    'GrShaderCache',
    'GraphiteDawnCache',
    'ShaderCache',
    'GPUPersistentCache',
    'Crashpad',
    'SingletonLock',
    'SingletonCookie',
    'SingletonSocket',
    'lockfile',
    'DevToolsActivePort',
  ]);

const arg = k => {
  const a = process.argv.find(x => x.startsWith('--' + k + '='));
  return a ? a.slice(k.length + 3) : null;
};

// все файлы папки (без пропускаемых на верхнем уровне): [{ rel, size }]
function walk(root) {
  const out = [];
  const go = (rel, top) => {
    for (const d of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      if (top && SKIP.has(d.name)) continue;
      if (top && d.name === MOVED) continue;
      const r = rel ? path.join(rel, d.name) : d.name;
      if (d.isDirectory()) go(r, false);
      else if (d.isFile()) out.push({ rel: r, size: fs.statSync(path.join(root, r)).size });
    }
  };
  go('', true);
  return out;
}
const sha = p => crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex');

// копия from → to со сверкой; ошибка — исключение
function copyCheck(from, to) {
  const list = walk(from);
  let bytes = 0;
  for (const f of list) {
    const d = path.join(to, f.rel);
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.copyFileSync(path.join(from, f.rel), d);
    bytes += f.size;
  }
  // сверка: каждый файл на месте, тот же размер и то же содержимое
  for (const f of list) {
    const a = path.join(from, f.rel),
      b = path.join(to, f.rel);
    const sb = fs.statSync(b).size;
    if (sb !== fs.statSync(a).size) throw new Error('размер не совпал: ' + f.rel);
    if (sha(a) !== sha(b)) throw new Error('содержимое не совпало: ' + f.rel);
  }
  return { files: list.length, bytes };
}

const canWrite = dir => {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const p = path.join(dir, '.vtt-write-' + process.pid);
    fs.writeFileSync(p, 'ok');
    fs.unlinkSync(p);
    return true;
  } catch (e) {
    return false;
  }
};
const readJ = p => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return null;
  }
};
const isEmptyDir = p => {
  try {
    return fs.readdirSync(p).length === 0;
  } catch (e) {
    return false;
  }
};

// state — что выбрано, для окна «Папка данных» и сообщения после запуска
const state = { mode: 'appdata', sys: null, lib: null, old: null, note: null, moved: null };

// Вызывать до requestSingleInstanceLock и до whenReady: меняет userData, sessionData и logs.
function pick() {
  const old = app.getPath('userData');
  state.old = old;
  state.sys = old;
  state.lib = path.join(old, 'Файлы');
  const test = arg('vtt-portable');
  if (!test && (!app.isPackaged || app.commandLine.hasSwitch('user-data-dir') || process.env.VTT_KEEP_APPDATA)) return state;
  const base = path.join(test || path.dirname(process.execPath), 'data'),
    sys = path.join(base, SYS);
  if (!canWrite(base)) {
    state.note = 'nowrite';
    state.base = base;
    return state;
  }
  try {
    if (!fs.existsSync(path.join(sys, MARK))) migrate(old, base, sys);
  } catch (e) {
    // перенос не удался: работаем из прежней папки, она целая
    state.note = 'fail';
    state.err = String((e && e.message) || e);
    return state;
  }
  app.setPath('userData', sys);
  try {
    app.setPath('sessionData', sys);
  } catch (e) {
    /* старый Electron без sessionData — профиль и так в userData */
  }
  app.setPath('logs', path.join(sys, 'logs'));
  state.mode = 'portable';
  state.sys = sys;
  state.base = base;
  state.lib = base;
  return state;
}

function migrate(old, base, sys) {
  // откуда переносить: прежняя папка AppData; если ее уже перенесли в другую установку — оттуда (там новее)
  let from = old;
  const mv = readJ(path.join(old, MOVED));
  if (mv && mv.to && path.resolve(mv.to) !== path.resolve(sys) && fs.existsSync(path.join(mv.to, MARK))) from = mv.to;
  const has = fs.existsSync(from) && walk(from).length > 0;
  if (fs.existsSync(sys) && !isEmptyDir(sys)) throw new Error('в ' + sys + ' уже есть файлы без отметки программы');
  const tmp = path.join(base, '.перенос-' + Date.now());
  let info = { files: 0, bytes: 0 };
  try {
    fs.mkdirSync(tmp, { recursive: true });
    if (has) info = copyCheck(from, tmp);
    fs.writeFileSync(
      path.join(tmp, MARK),
      JSON.stringify({ v: 1, made: new Date().toISOString(), from: has ? from : null, ...info }, null, 1)
    );
    if (fs.existsSync(sys)) fs.rmdirSync(sys); // пустая
    fs.renameSync(tmp, sys);
  } catch (e) {
    // своя недописанная копия; исходная папка не тронута
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch (e2) {
      /* останется .перенос-*, следующий запуск начнет новую */
    }
    throw e;
  }
  // прочие недописанные копии прошлых сбоев
  for (const n of fs.readdirSync(base)) if (n.startsWith('.перенос-')) fs.rmSync(path.join(base, n), { recursive: true, force: true });
  if (has) {
    state.moved = { from, ...info };
    try {
      fs.writeFileSync(
        path.join(old, MOVED),
        JSON.stringify(
          {
            to: sys,
            at: new Date().toISOString(),
            text: 'Данные VTT Workshop перенесены в папку программы. Эта папка — прежняя копия, программа ее больше не меняет.',
          },
          null,
          1
        )
      );
    } catch (e) {
      /* записка не обязательна */
    }
  }
}

// сообщение после запуска (main.js, после первого окна): нет прав или перенос не удался
function noteText() {
  if (state.note === 'nowrite')
    return {
      title: 'Данные остаются в AppData',
      text:
        'В папку программы нельзя записывать (' +
        state.base +
        '), поэтому данные хранятся по-прежнему в ' +
        state.sys +
        '. Чтобы данные лежали рядом с программой, установи ее в папку, куда можно писать, например в свою папку пользователя.',
    };
  if (state.note === 'fail')
    return {
      title: 'Перенос данных не удался',
      text:
        'Данные не перенесены в папку программы и остаются в ' +
        state.sys +
        ', все цело. Перенос будет пробоваться при каждом запуске.\n\nПричина: ' +
        state.err,
    };
  return null;
}

// после первого окна: нет прав на запись рядом с программой (один раз на папку) или перенос не удался (при каждом запуске)
function noteLater({ dialog, BrowserWindow, readJSON, writeJSON, dir }) {
  setTimeout(() => {
    const n = noteText();
    if (!n) return;
    const f = path.join(dir(), 'datadir-note.json');
    if (state.note === 'nowrite' && (readJSON(f) || {}).base === state.base) return;
    const w = BrowserWindow.getAllWindows()[0];
    dialog.showMessageBox(w, { type: 'warning', title: n.title, message: n.title, detail: n.text, buttons: ['Понятно'] }).catch(() => {});
    if (state.note === 'nowrite') writeJSON(f, { base: state.base });
  }, 1500);
}

module.exports = { pick, state, noteText, noteLater, walk, copyCheck, SYS };
