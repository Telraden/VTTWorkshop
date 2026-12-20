// Экран «Сетевая игра»: карточки ведущего (запуск, туннель, игроки и разрешения, что видят игроки) и игрока (подключение,
// свой персонаж, партия), переключатель частей экрана, кнопки и галочки. Ленивый модуль netScreen (app/lazy.js): net.js
// собирает его при первом открытии экрана или окна партии на столе и передает свое состояние (I) и функции (X).
// Прием сообщений сети, запросы к ведущему и правки персонажей — в net.js.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { $, HTM, esc, icon, toast, askOk, askText } from './util.js';
import { Morph } from './ui-morph.js';
import { SHARE } from './net-lore.js';

export function makeNetScreen(I, X) {
  const {
    pref,
    remember,
    has,
    PERMS,
    COLORS,
    okCol,
    dot,
    qBadge,
    colorPick,
    colVal,
    refresh,
    copyBtn,
    invBtn,
    camps,
    shareOf,
    loreTick,
    endSession,
    startSession,
    partyChanged,
    journalHtml,
    scope,
    req,
    TUN_NAME,
  } = X;
  // ---------- ведущий ----------
  function permChips(p, name) {
    return `<span class="net-perm">${PERMS.map(
      ([k, label, tip]) =>
        `<label class="chk small" data-tip="${esc(tip)}"><input type="checkbox" data-netperm="${k}" data-netpk="${esc(name)}"${p && p[k] ? ' checked' : ''}><span>${esc(label)}</span></label>`
    ).join('')}</span>`;
  }
  function hostHtml() {
    const H = I.st.host,
      P = pref();
    if (!H.on)
      return HTM`<section class="blk net-card" data-netpart="host"><h2>${icon('u-table')}Провести игру</h2>
        <label class="f">Кампания<select data-netf="campId"><option value="">Все персонажи</option>${camps()
          .map(b => `<option value="${esc(b.id)}"${P.campId === b.id ? ' selected' : ''}>${esc(b.name)}</option>`)
          .join('')}</select></label>
        <div class="grid2"><label class="f">Имя ведущего<input data-netf="gmName" value="${esc(P.gmName || 'Ведущий')}"></label>\
        <label class="f">Пароль игры<input data-netf="pw" type="text" value="${esc(P.pw || '')}" placeholder="без пароля — не советую"></label></div>
        <div class="f"><span>Твой цвет</span>${colorPick('gmColor', okCol(P.gmColor) || COLORS[0][0])}</div>
        <details class="net-more"><summary>Порт</summary><label class="f">Порт<input data-netf="port" type="number" min="1024" max="65535" value="${esc(P.port || 30777)}"></label>\
        <p class="muted small">Обычно менять не нужно. Для прямого подключения через интернет этот порт пробрасывают на роутере.</p></details>
        <div class="row gap"><button type="button" class="btn" data-net="host"${I.busy ? ' disabled' : ''}>${icon('u-play')}Запустить игру</button>\
        ${G$.Qol && G$.Qol.get('oldUi') ? '<button type="button" class="btn ghost" data-net="prep">Подготовка</button>' : ''}</div></section>`;
    const t = H.tunnel,
      camp = H.campId && camps().find(b => b.id === H.campId),
      def = (H.perms && H.perms.def) || {},
      hp = I.hostParty || { members: [], stash: [] };
    return HTM`<section class="blk net-card on" data-netpart="host"><h2>${icon('u-table')}Игра идет${camp ? ': ' + esc(camp.name) : ''}</h2>
      <div class="row gap"><button type="button" class="btn" data-net="table">${icon('u-table')}Открыть стол${camp ? ' кампании' : ''}</button>\
      <button type="button" class="btn ghost" data-net="stop">Закончить игру</button></div>
      <p class="muted small">Дай игрокам адрес и пароль. Они подключаются через «Сетевая игра» → «Подключиться к игре».</p>
      <h3>Способ 1. Без белого IP — через интернет</h3>
      ${
        t && t.url
          ? HTM`<div class="net-addr"><code>${esc(t.url)}</code>${copyBtn(t.url)}${invBtn(t.url)}<button type="button" class="btn ghost sm" data-net="tunoff">Выключить</button></div>\
            <p class="muted small">Ссылка работает, пока игра идет. При следующем запуске она будет новой.</p>`
          : HTM`<div class="row gap wrap">\
            <button type="button" class="btn sm" data-nettun="cloudflare"${I.busy ? ' disabled' : ''}>Cloudflare (рекомендую)</button>\
            <button type="button" class="btn ghost sm" data-nettun="localtunnel"${I.busy ? ' disabled' : ''}>localtunnel (запасной)</button>\
            <button type="button" class="btn ghost sm" data-nettun="ngrok"${I.busy ? ' disabled' : ''}>ngrok</button></div>\
            ${I.busy ? `<p class="muted small net-busy" role="status">${esc(I.busy)}${I.cfPct ? ` ${I.cfPct}%` : ''}</p>` : '<p class="muted small">Работает за любым роутером: игроки подключаются по ссылке.</p>'}`
      }
      <h3>Способ 2. Напрямую — локальная сеть, VPN или белый IP</h3>
      ${(H.lan || []).map(ip => `<div class="net-addr"><code>${esc(ip)}:${H.port}</code>${copyBtn(ip + ':' + H.port)}${invBtn(ip + ':' + H.port)}</div>`).join('') || '<p class="muted small">Сетевых адресов не найдено.</p>'}
      <p class="muted small">Подходит, если вы с игроками в одной сети или VPN, либо порт ${H.port} открыт на роутере.</p>
      </section>
      <section class="blk net-card on" data-netpart="players"><h2>${icon('u-party')}За столом</h2>
      <h3>Игроки <small class="muted">${(H.players || []).length}</small></h3>
      ${
        (H.players || []).length
          ? `<ul class="net-pl">${H.players
              .map(
                p =>
                  HTM`<li><div class="net-pl-h">${dot(p.color)}<b>${esc(p.name)}</b><span class="muted">${p.charName ? esc(p.charName) : 'выбирает персонажа'}</span>${qBadge(p)}\
                    ${p.own ? `<button type="button" class="btn ghost sm" data-netpreset="${esc(p.pkey || p.name)}">Как у всех</button>` : ''}\
                    <button type="button" class="x" data-netkick="${esc(p.id)}" data-tip="Отключить игрока" aria-label="Отключить игрока">×</button></div>${permChips(p.perms, p.pkey || p.name)}</li>`
              )
              .join('')}</ul>`
          : '<p class="muted small">Пока никто не подключился.</p>'
      }
      ${I.st.host.campId ? shareHtml() : '<p class="muted small">Лор и хроника уходят игрокам, когда игра запущена для кампании.</p>'}
      <details class="net-more"><summary>Разрешения для всех игроков</summary>${permChips(def, '')}\
      <p class="muted small">Галочки у игрока выше меняют разрешения только ему. Разрешения запоминаются до следующей игры.</p></details>
      <h3>Партия</h3>
      <p class="small">${hp.members.length ? hp.members.map(m => (G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco({ system: m.system, peek: { acls: m.acls } }) : '') + esc(m.name)).join(', ') : '<span class="muted">В партии пока никого.</span>'}</p>
      <p class="muted small">Общий инвентарь: ${hp.stash.length ? hp.stash.map(x => esc(x.name) + (x.qty > 1 ? ' ×' + x.qty : '')).join(', ') : 'пусто'}. Положить, взять и убрать участника можно на столе — у токена «Партия».</p></section>`;
  }
  function shareHtml() {
    const S = shareOf();
    return HTM`<details class="net-more"><summary>Лор и хроника для игроков</summary>    <p class="muted small">Отмеченное получат игроки. Записи «только ведущему» и закрытые секреты им не уходят.</p>    <span class="net-perm">${SHARE.map(([k, n]) => `<label class="chk small"><input type="checkbox" data-netshare="${k}"${S[k] ? ' checked' : ''}><span>${esc(n)}</span></label>`).join('')}</span></details>`;
  }
  function clientHtml() {
    const C = I.st.client,
      P = pref();
    if (!C.on)
      return HTM`<section class="blk net-card" data-netpart="join"><h2>${icon('u-party')}Подключиться к игре</h2>
        <label class="f">Ссылка или адрес ведущего<input data-netf="url" value="${esc(P.url || '')}" placeholder="https://….trycloudflare.com или 192.168.1.5:30777"></label>
        <div class="grid2"><label class="f">Твое имя<input data-netf="name" value="${esc(P.name || '')}" placeholder="как тебя зовут за столом"></label>\
        <label class="f">Пароль игры<input data-netf="cpw" type="password" value=""></label></div>
        <div class="f"><span>Твой цвет</span>${colorPick('color', okCol(P.color) || COLORS[1][0])}</div>
        <div class="row gap"><button type="button" class="btn" data-net="join"${I.busy ? ' disabled' : ''}>${icon('u-play')}Подключиться</button></div></section>`;
    const me = C.charId && (C.chars || []).find(x => x.id === C.charId),
      live = C.live,
      perms = C.perms || {},
      off = PERMS.filter(([k]) => !perms[k]).map(x => x[2].charAt(0).toLowerCase() + x[2].slice(1));
    return HTM`<section class="blk net-card on" data-netpart="join"><h2>${icon('u-party')}В игре</h2>
      <p class="net-state ${live ? 'ok' : 'bad'}">${
        live
          ? 'Связь есть' + (C.unsent ? ' · правки отправляются…' : '')
          : 'Нет связи — переподключаюсь сам. Правки листа сохранятся и уйдут ведущему, когда связь вернется.'
      }</p>
      <p class="muted small">Ведущий — ${dot(C.gmColor)}${esc(C.gm || 'без имени')}, ты — ${dot(C.color)}${esc(C.name)}. Адрес: ${esc(C.url)}</p>
      ${live ? `<p class="small">${qBadge((C.players || []).find(p => p.name === C.name))}</p>` : ''}
      <details class="net-more"><summary>Ник и цвет</summary><div class="net-me-ed"><label class="f">Ник<input data-netf="myname" value="${esc(C.name || '')}" maxlength="40"></label>      <button type="button" class="btn sm" data-net="me"${live ? '' : ' disabled'}>Сохранить</button></div>${colorPick('mycolor', okCol(C.color))}      <p class="muted small">Ник и цвет видят ведущий и другие игроки. Метку на карте ставит двойной щелчок или Ctrl+щелчок в окне стола.</p></details>
      ${
        me
          ? HTM`<p>Твой персонаж: <b>${esc(me.name)}</b>. ${perms.sheet === false ? 'Ведущий закрыл правку листа: смотреть можно, менять — нет.' : 'Правки листа сразу уходят ведущему; его правки приходят сюда.'}</p>\
            <div class="row gap"><button type="button" class="btn" data-net="sheet">${icon('sheet')}Открыть лист</button>\
            <button type="button" class="btn ghost" data-net="tablewin">${icon('u-table')}Окно стола</button>\
            <button type="button" class="btn ghost" data-net="unpick">Сменить персонажа</button></div>\
            ${off.length ? `<p class="muted small">Ведущий не разрешил: ${esc(off.join('; '))}.</p>` : ''}\
            `
          : HTM`<h3>Выбери персонажа</h3><ul class="net-ch">${(C.chars || [])
              .filter(x => !x.limited)
              .map(
                x =>
                  HTM`<li><button type="button" class="btn ghost" data-netpick="${esc(x.id)}"${x.taken ? ' disabled' : ''}>${esc(x.name)}${
                    x.taken ? `<small class="muted"> — взял ${esc(x.taken)}</small>` : ''
                  }</button></li>`
              )
              .join(
                ''
              )}</ul>${(C.chars || []).filter(x => !x.limited).length ? '' : '<p class="muted small">У ведущего нет персонажей для этой игры — попроси его создать или добавить тебя в кампанию.</p>'}`
      }
      <div class="row gap"><button type="button" class="btn ghost sm" data-net="leave">Отключиться</button></div></section>${me ? journalHtml(C) : ''}`;
  }
  function draw() {
    if (!I.root || !I.root.isConnected) return;
    if (!has()) {
      I.root.innerHTML =
        '<section class="blk"><h2>Сетевая игра</h2><p class="muted">Сетевая игра работает в приложении для Windows, а не в браузере.</p></section>';
      return;
    }
    // во время ввода в поле экран не перерисовывается (событие сети не сбивает набор)
    const a = document.activeElement;
    if (a && I.root.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) {
      a.addEventListener('blur', draw, { once: true });
      return;
    }
    // в игре — только своя роль: ведущему не нужен вход игрока, игроку — запуск своей игры
    const C = I.st.client,
      H = I.st.host,
      cards = H.on ? hostHtml() : C.on ? clientHtml() : hostHtml() + clientHtml();
    // часть экрана из общего меню (app-menu.js, подразделы «Играть»): «Провести игру» (с игроками за столом), «Подключиться» —
    // показывается только она (решение автора 13.12.2026); без части и в «Старом интерфейсе» — весь экран, как раньше
    const S = G$.state,
      part = S && S.view === 'net' && G$.Qol && !G$.Qol.get('oldUi') ? S.netPart || '' : '',
      // у выбранной части нет своей панели в нынешнем положении игры — пояснение, что делать
      miss =
        part === 'players' && !H.on
          ? HTM`<section class="blk net-card" data-netpart="players"><h2>${icon('u-party')}Игроки</h2>          <p class="muted small">Здесь будут игроки за столом и их разрешения, когда ты запустишь игру: «Играть» → «Провести игру».</p></section>`
          : part === 'join' && H.on
            ? HTM`<section class="blk net-card" data-netpart="join"><h2>${icon('u-party')}Подключиться к игре</h2>            <p class="muted small">Ты сейчас ведешь свою игру. Чтобы подключиться к игре другого ведущего, сначала закончи свою: «Играть» → «Провести игру» → «Закончить игру».</p></section>`
            : part === 'host' && C.on && !H.on
              ? HTM`<section class="blk net-card" data-netpart="host"><h2>${icon('u-table')}Провести игру</h2>              <p class="muted small">Ты подключен к игре другого ведущего. Чтобы провести свою, сначала отключись: «Играть» → «Подключиться» → «Отключиться».</p></section>`
              : '';
    // раскрытые разделы остаются раскрытыми после перерисовки (события сети перерисовывают экран)
    const open = new Set([...I.root.querySelectorAll('details[open] > summary')].map(x => x.textContent));
    // переключатель частей экрана — на самом экране (в виде «Б» и без полосы разделов иначе не перейти к другой части)
    const PARTS = [
        ['', 'Все'],
        ['host', 'Провести игру'],
        ['join', 'Подключиться'],
      ],
      tabs =
        S && S.view === 'net' && G$.Qol && !G$.Qol.get('oldUi') && !(C.on && !H.on && !part)
          ? `<div class="net-parts" role="tablist" aria-label="Части экрана сетевой игры">${PARTS.map(
              ([k, n]) =>
                `<button type="button" class="tab${k === part ? ' on' : ''}" role="tab" data-netgo="${k}" aria-selected="${k === part}" tabindex="${k === part ? 0 : -1}">${n}</button>`
            ).join('')}</div>`
          : '';
    Morph.html(
      I.root,
      HTM`${tabs}<div class="net"${part ? ` data-part="${part}"` : ''}>${cards}${miss}
      <details class="blk net-help"><summary>Как это работает</summary><ul class="small">
        <li>Ведущий выбирает кампанию и запускает игру. Персонажи кампании и партия хранятся у него.</li>
        <li>Игрок подключается по ссылке, выбирает своего персонажа и играет в своем приложении: лист, броски, чат — все как обычно.</li>
        <li>Правки персонажа расходятся в обе стороны сразу. Если обе стороны поменяли лист одновременно, остается версия ведущего — у игрока ничего не раздваивается.</li>
        <li>Связь пропала — приложение переподключается само, правки игрока уходят после восстановления.</li>
        <li>Партия: игроки сами вступают в нее, кладут и берут общий лут, передают вещи друг другу. Что можно — решает ведущий галочками у игрока.</li>
        <li>Без белого IP — «Cloudflare» или «localtunnel». Программа Cloudflare (cloudflared) скачивается один раз с официальной страницы Cloudflare на GitHub по кнопке.</li>
      </ul></details></div>`
    );
    for (const d of I.root.querySelectorAll('details'))
      if (open.has((d.querySelector(':scope > summary') || {}).textContent)) d.open = true;
  }
  const val = k => ($(`[data-netf="${k}"]`, I.root) || {}).value || '';
  const pickItem = sel => {
    const s = $(sel, scope()),
      o = s && s.selectedOptions[0];
    return o ? { idx: Number(s.value), name: o.dataset.n || '' } : null;
  };
  async function onClick(e) {
    const b = e.target.closest('button');
    if (!b || !((I.root && I.root.contains(b)) || b.closest('.netp-pop'))) return;
    const ds = b.dataset;
    try {
      // готовый вариант цвета — в палитру
      if (ds.netsw) {
        const [nm, c] = ds.netsw.split('|'),
          inp = I.root.querySelector(`input[data-netcol="${nm}"]`);
        if (inp) inp.value = c;
        b.parentElement.querySelectorAll('.net-csw').forEach(x => x.classList.toggle('on', x === b));
        return;
      }
      if (ds.netcopy) {
        await navigator.clipboard.writeText(ds.netcopy);
        return toast('Скопировано: ' + ds.netcopy);
      }
      if (ds.netinv) {
        const pw = pref().pw;
        await navigator.clipboard.writeText(
          `Игра в VTT Workshop. Открой «Сетевая игра» → «Подключиться к игре». Адрес: ${ds.netinv}${pw ? '. Пароль: ' + pw : ''}`
        );
        return toast('Приглашение скопировано — отправь его игрокам');
      }
      if (ds.net === 'host') {
        const campId = val('campId'),
          camp = camps().find(x => x.id === campId);
        remember({ campId, gmName: val('gmName'), gmColor: colVal('gmColor'), pw: val('pw'), port: val('port') || 30777 });
        // без пароля спрашивается один раз на кампанию: ответ «Запустить» запоминается
        const noPw = pref().noPw || {};
        if (!val('pw') && !noPw[campId]) {
          if (
            !(await askOk(
              'Запустить игру без пароля? Подключиться сможет любой, у кого есть ссылка. Для этой кампании я больше не спрошу.'
            ))
          )
            return;
          remember({ noPw: { ...noPw, [campId]: 1 } });
        }
        // незакрытая сессия кампании (ведущий вылетел или закрыл приложение, не закончив игру): продолжить или начать новую
        const run = api.netRunInfo ? await api.netRunInfo(campId) : null;
        const newRun =
          !!run &&
          !(await askOk(
            `Прошлая сессия этой кампании не закончена (игра шла ${new Date(run.seen || run.t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}). Продолжить ее? Тогда у вернувшихся игроков останется твоя версия их персонажей. Иначе начнется новая сессия, и главной будет версия игрока.`,
            'Продолжить'
          ));
        I.busy = 'Запуск…';
        draw();
        await api.netHostStart({
          port: val('port') || 30777,
          pw: val('pw'),
          name: val('gmName') || 'Ведущий',
          color: colVal('gmColor'),
          campId,
          campName: camp ? camp.name : '',
          newRun,
        });
        I.busy = '';
        const sn = await startSession(campId);
        toast('Игра запущена. Дай игрокам адрес и пароль.' + (sn ? ` Сессия ${sn} в хронике отмечена как идущая.` : ''));
        await refresh();
        return partyChanged();
      }
      if (ds.nettun) {
        if (ds.nettun === 'cloudflare' && !(await api.netCfHave())) {
          if (
            !(await askOk(
              'Для туннеля Cloudflare нужна их программа cloudflared (около 60 МБ, официальная страница Cloudflare на GitHub). Скачать сейчас? Это делается один раз.'
            ))
          )
            return;
          I.busy = 'Скачивание cloudflared…';
          draw();
          await api.netCfGet();
        }
        I.busy = 'Открываю доступ через ' + TUN_NAME[ds.nettun] + '… Обычно это 5–15 секунд.';
        I.cfPct = 0;
        draw();
        const r = await api.netTunnel(ds.nettun);
        I.busy = '';
        toast(r.tunFall || 'Ссылка для игроков готова', r.tunFall ? 'bad' : '');
        return refresh();
      }
      if (ds.net === 'tunoff') return (await api.netTunnelStop(), refresh());
      if (ds.netkick) return (await api.netKick(ds.netkick), refresh());
      if (ds.netpreset) return (await api.netPerms(ds.netpreset, null), refresh());
      if (ds.net === 'stop') {
        const camp = I.st.host.campId || '';
        if (
          !(await askOk(
            'Закончить игру? Игроки отключатся, сессия закроется: при следующем входе главной станет версия игрока.' +
              (camp ? ' Потом откроется черновик итогов сессии: игроки получат итоги при следующем входе в игру.' : '')
          ))
        )
          return;
        await api.netHostStop();
        await refresh();
        if (camp) await endSession(camp);
        return;
      }
      if (ds.net === 'table') return G$.go('table', I.st.host.campId ? { tableCamp: I.st.host.campId } : {});
      // «Подготовка» (prep.js): стол кампании из списка выше, сервер не запускается
      if (ds.net === 'prep') {
        const s = document.querySelector('[data-netf="campId"]');
        return G$.Prep && G$.Prep.start(s ? s.value : '');
      }
      if (ds.net === 'join') {
        remember({ url: val('url'), name: val('name'), color: colVal('color') });
        if (!val('name').trim()) return toast('Напиши свое имя — его увидит ведущий', 'bad');
        I.busy = 'Подключение…';
        draw();
        await api.netConnect({ url: val('url'), pw: val('cpw'), name: val('name').trim(), color: colVal('color') });
        I.busy = '';
        return refresh();
      }
      if (ds.netpick) return void (await api.netPick(ds.netpick));
      if (ds.net === 'unpick') {
        if (I.st.client.unsent && !(await askOk('Последние правки листа еще не дошли до ведущего. Все равно сменить персонажа?'))) return;
        I.giveTo = '';
        return void (await api.netPick(''));
      }
      if (ds.net === 'sheet' && I.st.client.charId) return G$.go('char', { charId: I.st.client.charId, tab: 'sheet', char: null });
      if (ds.net === 'tablewin') return api.tableOpenPlayer();
      if (ds.net === 'leave') return (await api.netLeave(), refresh());
      if (ds.net === 'me') {
        const name = val('myname').trim(),
          color = colVal('mycolor');
        if (!name) return toast('Ник не может быть пустым', 'bad');
        remember({ name, color: color || pref().color });
        await api.netMe({ name, color });
        return toast('Ник и цвет отправлены ведущему');
      }
      // журнал партии
      if (ds.netgto !== undefined) {
        I.giveTo = I.giveTo === ds.netgto ? '' : ds.netgto;
        return draw();
      }
      if (ds.netgive) {
        const it = pickItem('[data-netgi]');
        if (!it) return;
        await req({ op: 'give', to: ds.netgive, ...it, n: val2('[data-netgn]') }, 'Передано');
        I.giveTo = '';
        return refresh();
      }
      if (ds.netreq) return (await req({ op: ds.netreq }), refresh());
      if (ds.netput) {
        const it = pickItem('[data-netpi]');
        if (it) await req({ op: 'put', ...it, n: val2('[data-netpn]') }, 'Положено');
        return refresh();
      }
      if (ds.nettake !== undefined) {
        const have = Number(ds.q) || 1;
        let n = 1;
        if (have > 1) {
          const s = await askText(`Сколько взять (из ${have})?`, String(have));
          if (s === null || s === undefined) return;
          n = Number(s) || 1;
        }
        await req({ op: 'take', k: Number(ds.nettake), name: ds.n, n }, 'Взято');
        return refresh();
      }
    } catch (err) {
      I.busy = '';
      I.cfPct = 0;
      const msg = String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      toast(msg === 'NO_CLOUDFLARED' ? 'Не найдена программа cloudflared' : msg, 'bad');
      refresh();
    }
  }
  const val2 = sel => Number(($(sel, scope()) || {}).value) || 1;
  // галочки разрешений у ведущего
  async function onChange(e) {
    const t = e.target;
    if (I.root && I.root.contains(t) && t.dataset && t.dataset.netshare) {
      remember({ share: { ...shareOf(), [t.dataset.netshare]: t.checked } });
      return loreTick();
    }
    if (!I.root || !I.root.contains(t) || !t.dataset || !t.dataset.netperm) return;
    I.st.host = await api.netPerms(t.dataset.netpk || '', { [t.dataset.netperm]: t.checked });
    draw();
  }

  return { draw, onClick, onChange };
}
