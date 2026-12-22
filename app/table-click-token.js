import { TS, dropToken, tField } from './table-state.js';
import { Basket, toast } from './util.js';
import { G$ } from './reg.js';
import { charSide } from './token-side.js';
import { Conds } from './conds.js';
import { Chars } from './data-io.js';
import { postOn } from './combat.js';
import { HouseGen } from './house-gen.js';
// Стол, нажатия в панелях — токены и выбранное: добавление на сцену, статисты, картинка, состояния, атака, вещи и добыча, обстановка, дом в области.
// Правило: on(ключ data-* кнопки или список ключей, обработчик(b, e, бой), условие). Порядок правил важен только для кнопки
// с несколькими ключами: срабатывает первое подходящее; обработчик, вернувший NEXT, пропускает нажатие дальше.
// X — доступ к функциям стола (table-events.js). Собирает таблицу table-click.js.
// VTT Workshop © Sardor Isakhodjaev
export function tokenRules(X, on, NEXT) {
  on('taddc', b => {
    return (async () => {
      await X.need([b.dataset.taddc]);
      const c = X.chars[b.dataset.taddc];
      if (!c) return toast('Персонаж не найден');
      return X.addToken({ name: c.name || 'Персонаж', charId: c.id, size: Number((c.token || {}).size) || 1, ...charSide(c) });
    })();
  });
  // токен партии: один на сцене; если уже есть — просто выбрать его
  on('tfoe', b => {
    return G$.FoeMaker && G$.FoeMaker.open();
  });
  on('taddp', b => {
    const have = TS.sc.tokens.find(q => q.party);
    if (have) {
      TS.sel = have;
      X.panel();
      X.draw();
      return toast('Токен партии уже на сцене');
    }
    return X.addToken({ name: 'Партия', party: true, size: 1, vision: { dark: 0 }, light: { dim: 0 } });
  });
  // часы прогресса кампании
  on(
    'tck',
    b => {
      const [id, d] = b.dataset.tck.split('|'),
        c = G$.Chron.clocks(TS.store.camp).find(x => x.id === id);
      if (!c) return;
      G$.Chron.clockSet(TS.store.camp, id, Math.max(0, Math.min(c.seg, (Number(c.fill) || 0) + Number(d))));
      X.ui.clocks = true; // блок остается раскрытым после перерисовки
      return X.panel();
    },
    b => b.dataset.tck && G$.Chron
  );
  on(
    'tckshow',
    b => {
      const c = G$.Chron.clocks(TS.store.camp).find(x => x.id === b.dataset.tckshow);
      if (c)
        X.T.handout({ title: c.name, img: '', html: `<p class="ck-ho">${G$.Chron.clockSVG(c, 160)}</p><p>${c.fill || 0} из ${c.seg}</p>` });
      return toast('Часы показаны игрокам');
    },
    b => b.dataset.tckshow && G$.Chron
  );
  on(
    'tv',
    b => {
      return X.T.travel.click(b);
    },
    b => b.dataset.tv !== undefined
  );
  on(
    'tpc',
    b => {
      return G$.PartyMoney.click(b, { panel: X.panel });
    },
    b => b.dataset.tpc && G$.PartyMoney
  );
  on(
    'tpput',
    b => {
      return X.T.partyPut();
    },
    b => b.dataset.tpput && TS.sel
  );
  on('tpmadd', b => {
    return X.T.partyMember((tField('[data-tpmw]') || {}).value, true);
  });
  on('tpmdel', b => {
    return X.T.partyMember(b.dataset.tpmdel, false);
  });
  on(
    'tptake',
    b => {
      return X.T.partyTake(Number(b.dataset.tptake));
    },
    b => b.dataset.tptake !== undefined && TS.sel
  );
  // статисты: сколько — из поля «×», хиты и защита — из «Новые статисты этой сцены», номер — следующий после самого большого
  on('taddn', b => {
    return X.T.multi.addMooks(TS.addN || 1);
  });
  on('tmook', b => {
    const m = (TS.mooks || []).find(x => x.id === b.dataset.tmook);
    return m ? X.T.multi.addMooks(TS.addN || 1, null, m) : null;
  });
  on('tmookx', b => {
    return X.T.multi.dropMook(b.dataset.tmookx);
  });
  on(
    'tmooksave',
    b => {
      return X.T.multi.saveMook(TS.sel);
    },
    b => b.dataset.tmooksave && TS.sel
  );
  on(
    'tmooksync',
    b => {
      const n = X.T.multi.syncMook(TS.sel);
      if (n < 0) return toast('Заготовка этого статиста не найдена: сохрани токен заготовкой заново', 'bad');
      X.save();
      X.panel();
      X.draw();
      return toast(n ? `Обновлено из заготовки: полей ${n}` : 'Статист уже совпадает с заготовкой');
    },
    b => b.dataset.tmooksync && TS.sel
  );
  on('tgm', b => {
    return X.T.multi.groupAct(b.dataset.tgm);
  });
  on('tundolast', b => {
    return X.T.undoLast();
  });
  on('tcpick', b => {
    const q = TS.sc.tokens.find(x => x.id === b.dataset.tcpick);
    if (!q) return;
    // строка выбранного токена повторно — снять выбор (ui-select.js, решение автора 15.12.2026)
    if (TS.sel === q && !(TS.multi || []).length) {
      TS.sel = null;
      X.draw();
      return X.panel();
    }
    TS.sel = q;
    TS.multi = [];
    X.centerOn(q);
    return X.panel();
  });
  on(
    'tdel',
    b => {
      dropToken(TS.sel);
      TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    },
    b => b.dataset.tdel && TS.sel
  );
  // «Убрать выбранные» у группы света или стен — как Delete на столе (table-input.js)
  on('tgrpdel', b => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    return;
  });
  on(
    'tldel',
    b => {
      TS.sc.lights = TS.sc.lights.filter(l => l !== TS.selLight);
      TS.selLight = null;
      TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    },
    b => b.dataset.tldel && TS.selLight
  );
  on(
    'timg',
    b => {
      return (async () => {
        const src0 = await api.imgPick();
        // игрок по сети: картинка уменьшается до 256 точек, иначе правка не пройдет к ведущему (предел сообщения 64 КБ)
        const src = src0 && TS.netp ? await X.shrinkImg(src0, 256) : src0;
        if (src) {
          TS.sel.img = src;
          X.save();
          X.draw();
        }
        return;
      })();
    },
    b => b.dataset.timg && TS.sel
  );
  on('topen', b => {
    return (async () => {
      // лист из ростера и партии — вкладкой в фоне: стол остается на месте (Ctrl+Shift+щелчок — перейти сразу)
      if (G$.Tabs && G$.Tabs.openBg) {
        if (G$.flushAll) await G$.flushAll({ final: false });
        return G$.Tabs.openBg({ view: 'char', charId: b.dataset.topen, tab: 'sheet' });
      }
      return G$.go('char', { charId: b.dataset.topen, tab: 'sheet', char: null });
    })();
  });
  on(
    ['cnd', 'cndadd'],
    b => {
      const ch = TS.sel.charId && X.chars[TS.sel.charId];
      Conds.click(b, Conds.eng(ch ? ch.system : TS.sc.csys), ch ? ch.data : TS.sel, async () => {
        if (ch) await Chars.save(ch);
        X.save();
        X.panel();
        X.draw();
        X.push();
      });
      return;
    },
    b => TS.sel && (b.dataset.cnd || b.dataset.cndadd !== undefined)
  );
  on(
    'timglib',
    b => {
      return (async () => {
        const png = await X.pickLib();
        if (png) {
          TS.sel.img = png;
          X.save();
          X.panel();
          X.draw();
        }
        return;
      })();
    },
    b => b.dataset.timglib && TS.sel
  );
  on(
    'tlgive',
    b => {
      return (async () => {
        const [i, pay] = b.dataset.tlgive.split('|').map(Number),
          x = TS.sel.loot[i],
          ch = X.chars[TS.sel.lootWho || (tField('[data-tlwho]') || {}).value];
        if (!ch) return toast('Выбери, кому отдать: персонаж должен стоять на сцене', 'bad');
        const S = await G$.Sys.get(ch.system),
          E = G$.Sys.eng(S);
        if (!E || !E.addItem) return toast('Для этой системы предмет добавь на листе вручную', 'bad');
        if (pay) {
          if (!G$.Shop.can(S)) return toast('В этой системе деньги не считаются: отдай бесплатно', 'bad');
          const r = G$.Shop.pay(S, ch.data, Number(x.price) || 0);
          if (!r.ok) return toast(r.text, 'bad');
        }
        E.addItem(S, ch, { name: x.name, qty: 1, price: Number(x.price) || 0 });
        await Chars.save(ch);
        x.qty = (Number(x.qty) || 1) - 1;
        if (x.qty <= 0) TS.sel.loot.splice(i, 1);
        X.save();
        X.panel();
        if (G$.CampLog)
          G$.CampLog.add(
            'loot',
            `${ch.name || 'Персонаж'} получает: ${x.name}${pay ? ' (куплено за ' + x.price + ' ' + G$.Shop.unit(S) + ')' : ''}`,
            { who: ch.name, item: x.name }
          );
        return toast(`${ch.name || 'Персонаж'} получает: ${x.name}${pay ? ', оплачено ' + x.price + ' ' + G$.Shop.unit(S) : ''}`);
      })();
    },
    b => b.dataset.tlgive && TS.sel
  );
  on(
    'ttb',
    b => {
      const r = X.targetCalc(TS.sel);
      if (!r) return;
      const nm = r.g.name || 'цель';
      if (b.dataset.ttb === 'r') {
        Basket.add(`Дальность до «${nm}»`, r.range);
        if (r.sm) Basket.add('Размер цели', r.sm);
        // поза цели — только по торсу, паху и ногам (Basic Set, с. 548)
        if (r.post && postOn(TS.sel.tloc)) Basket.add('Цель ' + r.post[0], r.post[1]);
      } else Basket.add(TS.sc.relSM ? 'Разница размеров' : 'Размер цели', r.smM);
      return toast('Модификаторы по цели добавлены к следующему броску');
    },
    b => b.dataset.ttb && TS.sel
  );
  on(
    'tatk',
    b => {
      return (async () => {
        // цели, отмеченные клавишей T, — атака по каждой; без них — по цели из списка
        const A = TS.sel,
          M = X.T.markedTargets(A);
        if (!M.length) return X.attack(A, Number(b.dataset.tatk));
        const keep = A.tgt;
        for (const g of M) {
          A.tgt = g.id;
          await X.attack(A, Number(b.dataset.tatk));
        }
        A.tgt = M.length === 1 ? M[0].id : keep || M[0].id;
        X.save();
        return X.panel();
      })();
    },
    b => b.dataset.tatk !== undefined && TS.sel
  );
  on('tundo', b => {
    return X.undoAttack(b.dataset.tundo);
  });
  on('tfadj', b => {
    return X.fateAdjust(...b.dataset.tfadj.split('|'));
  });
  on('talclr', b => {
    TS.sc.atkLog = [];
    X.save();
    return X.panel();
  });
  on(
    'tzreset',
    b => {
      TS.selDraw.tdone = false;
      X.save();
      return X.panel();
    },
    b => b.dataset.tzreset && TS.selDraw
  );
  on('tquick', b => {
    return X.T.mini && TS.sel && TS.sel.charId === b.dataset.tquick ? X.T.mini.open(TS.sel) : G$.Quick.openFor(b.dataset.tquick);
  });
  on(
    'tmini',
    b => {
      return X.T.mini && X.T.mini.open(TS.sel);
    },
    b => b.dataset.tmini && TS.sel
  );
  on(
    'tcfg',
    b => {
      return X.T.tokCfg && X.T.tokCfg.open(TS.sel);
    },
    b => b.dataset.tcfg && TS.sel
  );
  on('ttok', b => {
    return G$.go('tokens');
  });
  on('tgroup', b => {
    return X.groupRoll(b);
  });
  on(
    'tmag',
    b => {
      return X.swapMag(TS.sel, b.dataset.tmag);
    },
    b => b.dataset.tmag && TS.sel
  );
  on(
    'tmagnow',
    b => {
      return (async () => {
        toast(await X.reloadDone(TS.sel));
        X.save();
        X.panel();
        return X.draw();
      })();
    },
    b => b.dataset.tmagnow && TS.sel && TS.sel.reload
  );
  on(
    'tvs',
    b => {
      return X.versus(TS.sel, b);
    },
    b => b.dataset.tvs && TS.sel
  );
  on('txp', b => {
    return X.xpDialog(b);
  });
  on(
    'tgive',
    b => {
      // на пол или в контейнер рядом — table-items.js
      const w = (tField('[data-tgvw]') || {}).value || '';
      if (w === '@floor' || w.startsWith('@c:'))
        return X.T.items.give(
          TS.sel,
          TS.chars[TS.sel.charId],
          Number((tField('[data-tgvi]') || {}).value),
          Number((tField('[data-tgvn]') || {}).value) || 1,
          w === '@floor' ? '@floor' : w.slice(3)
        );
      return X.give(TS.sel);
    },
    b => b.dataset.tgive && TS.sel
  );
  // перевернуть или поставить стол, лавку, стул
  on(
    'tflip',
    b => {
      TS.sel.prop.flip = !TS.sel.prop.flip;
      if (!TS.sel.prop.flip) delete TS.sel.prop.flip;
      X.save(true);
      X.push();
      X.panel();
      toast(TS.sel.prop.flip ? `${TS.sel.name} перевернут: низкое укрытие` : `${TS.sel.name} снова стоит`);
      return X.draw();
    },
    b => b.dataset.tflip && TS.sel && TS.sel.prop
  );
  // вещь из контейнера — убрать
  on(
    'tcontx',
    b => {
      TS.sel.items.splice(Number(b.dataset.tcontx), 1);
      X.save();
      X.push();
      return X.panel();
    },
    b => b.dataset.tcontx && TS.sel && TS.sel.items
  );
  // предмет обстановки — в центр видимой части карты, на слой карты
  on('tpropadd', b => {
    const [cx, cy] = X.T.viewCenter(),
      c = X.cell(),
      t = X.T.props.make(b.dataset.tpropadd, Math.round(cx / c) * c, Math.round(cy / c) * c);
    if (!t) return;
    TS.sc.tokens.push(t);
    TS.layer = 'map';
    TS.root.querySelectorAll('[data-tlayer]').forEach(x => x.classList.toggle('on', x.dataset.tlayer === 'map'));
    TS.sel = t;
    X.save();
    X.push();
    X.panel();
    toast(`${t.name}: на слое карты`);
    return X.draw();
  });
  // построить дом в выбранной области: комнаты, стены с дверями, полы и мебель
  on(
    'thouse',
    b => {
      const B = X.T.bbox(TS.selDraw),
        Hh = HouseGen.buildHouse(TS.houseK || 'house', B, X.cell(), {
          style: TS.furnS || 'wood',
          wall: TS.houseW || 'wood',
          seed: Date.now(),
        });
      if (!Hh.rooms.length) return toast('Область мала для дома', 'bad');
      TS.sc.drawings = TS.sc.drawings.filter(d => d !== TS.selDraw);
      TS.sc.drawings.unshift(...Hh.drawings);
      TS.sc.walls.push(...Hh.walls);
      TS.sc.tokens.push(...Hh.tokens);
      TS.selDraw = null;
      TS.dirtyVis = true;
      X.save();
      X.push();
      X.panel();
      X.draw();
      return toast(
        `Построено: комнат ${Hh.rooms.length} (${Hh.rooms.map(r => HouseGen.TYPES[r.type][0].toLowerCase()).join(', ')}), предметов ${Hh.tokens.length}`
      );
    },
    b => b.dataset.thouse && TS.selDraw
  );
  // расставить обстановку в выбранной области по правилам типа комнаты
  on(
    'tfurn',
    b => {
      const B = X.T.bbox(TS.selDraw),
        doors = TS.sc.walls.filter(w => w.door).map(w => ({ x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 })),
        L = HouseGen.furnishRoom(TS.furnK || 'hall', B, X.cell(), { style: TS.furnS || 'wood', doors, seed: Date.now() });
      if (!L.length) return toast('Не поместилось: комната слишком мала', 'bad');
      TS.sc.tokens.push(...L);
      X.save();
      X.push();
      X.draw();
      return toast(`Расставлено: ${L.length}. Предметы — на слое карты`);
    },
    b => b.dataset.tfurn && TS.selDraw
  );
  on('tflgo', b => {
    const s = X.floorNext(Number(b.dataset.tflgo));
    return s ? X.goScene(s) : null;
  });
  on(
    'tres',
    b => {
      const [k, d] = b.dataset.tres.split(':');
      return X.resCharTrack(X.chars[TS.sel.charId], k, Number(d));
    },
    b => b.dataset.tres && TS.sel
  );
}
