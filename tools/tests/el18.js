const { _electron } = require('playwright');
const O = __dirname + '/el18/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const app = await _electron.launch({
    executablePath: '/home/claude/forge/node_modules/electron/dist/electron',
    args: ['/home/claude/forge', '--no-sandbox'],
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
  });
  const p = await app.firstWindow();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  await p.waitForTimeout(2500);
  const step = async (n, f) => {
    try {
      p.setDefaultTimeout(5000);
      await f();
      await p.waitForTimeout(400);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  const r = await p.evaluate(async () => {
    const out = {};
    const cv = document.createElement('canvas');
    cv.width = cv.height = 200;
    const g = cv.getContext('2d');
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `hsl(${i * 7},70%,50%)`;
      g.fillRect(Math.random() * 200, Math.random() * 200, 20, 20);
    }
    const url = cv.toDataURL('image/png');
    out.len = url.length;
    const l = await api.charList();
    const c = await api.charLoad(l[0].id);
    c.portrait = url;
    c.texts = c.texts || [];
    await api.charSave(c);
    const c2 = await api.charLoad(c.id);
    out.portrait = String(c2.portrait).slice(0, 60);
    await api.kvSet('imgtest', { html: `<p>x</p><img src="${url}" alt="">`, a: [url] });
    const k = await api.kvGet('imgtest');
    out.kv = k.html.slice(0, 70) + ' | ' + k.a[0].slice(0, 30);
    const im = imgX();
    const ok = await new Promise(res => {
      im.onload = () => res(true);
      im.onerror = () => res(false);
      im.src = c2.portrait;
    });
    out.load = ok + ' ' + im.naturalWidth;
    try {
      const c3 = document.createElement('canvas');
      c3.width = c3.height = 50;
      c3.getContext('2d').drawImage(im, 0, 0, 50, 50);
      out.canvas = c3.toDataURL().length > 100;
    } catch (e) {
      out.canvas = 'TAINT ' + e.message;
    }
    out.inline = (await api.imgInline(c2.portrait)) === url;
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  await p.reload();
  await p.waitForTimeout(2000);
  await step('open', () => p.click('.copen >> nth=0'));
  await p.waitForTimeout(1200);
  console.log(
    'portrait shown:',
    await p.evaluate(() => {
      const i = document.querySelector('.portrait img');
      return i ? i.naturalWidth + ' ' + i.src.slice(0, 40) : 'none';
    })
  );
  await p.screenshot({ path: O + 'char.png' });
  await step('home', () => p.click('#goHome'));
  await step('tokens', () => p.click('[data-go2="tokens"]'));
  await p.waitForTimeout(600);
  console.log('ls images:', require('fs').readdirSync(require('os').homedir() + '/.config/VTT Workshop/images').length);
  console.log(errs.length ? errs.join('\n') : 'OK');
  await app.close();
})();
