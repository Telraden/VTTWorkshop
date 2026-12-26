// 3D-кубы: отрисовка через three.js (app/vendor/three, MIT, грузится только при первом броске). Камера смотрит на стол
// сверху; кубы — многогранники из dice3d-geo.js, числа — картинки на гранях (рисуются один раз и хранятся).
// Освещение простое (рассеянный и один направленный свет, материал Фонга), тени — мягкие пятна под кубами:
// так быстро и на слабой видеокарте. Часть dice3d.js.
// VTT Workshop © Sardor Isakhodjaev
import { solid, qMul, qSlerp } from './dice3d-geo.js';
import { faceUV, faceArt } from './dice3d-art.js';

let T = null;
const three = async () => T || (T = await import('./vendor/three/three.module.js'));
// программная отрисовка WebGL (без аппаратного ускорения): тогда в режиме «Сам» — 2D
const SOFT = /swiftshader|llvmpipe|software|basic render|microsoft basic/i;

export async function makeGL(canvas, { force = false } = {}) {
  await three();
  let R;
  try {
    R = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: (window.devicePixelRatio || 1) < 2,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: !force,
    });
  } catch (e) {
    return null;
  }
  const gl = R.getContext();
  if (!gl) return null;
  if (!force) {
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info'),
        name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (SOFT.test(name)) {
        R.dispose();
        return null;
      }
    } catch (e) {
      /* имя видеокарты не узнать — считаем, что ускорение есть */
    }
  }
  let lost = false;
  canvas.addEventListener('webglcontextlost', e => (e.preventDefault(), (lost = true)));
  R.setClearColor(0x000000, 0);
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(30, 1, 1, 600);
  scene.add(new T.AmbientLight(0xffffff, 0.62));
  const sun = new T.DirectionalLight(0xffffff, 1.15);
  sun.position.set(-6, 20, 8);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xbfd8ff, 0.35);
  fill.position.set(8, 10, -6);
  scene.add(fill);
  // мягкое пятно тени
  const sc = document.createElement('canvas');
  sc.width = sc.height = 64;
  const sx = sc.getContext('2d'),
    gr = sx.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  sx.fillStyle = gr;
  sx.fillRect(0, 0, 64, 64);
  const shTex = new T.CanvasTexture(sc),
    shGeo = new T.PlaneGeometry(1, 1);
  const GEO = {},
    MAT = {},
    TEX = {};
  // геометрия многогранника: по треугольникам, у каждой грани своя группа (свой материал с числом)
  function geo(n) {
    if (GEO[n]) return GEO[n];
    const S = solid(n),
      pos = [],
      nrm = [],
      uv = [],
      g = new T.BufferGeometry();
    let at = 0;
    S.F.forEach((f, fi) => {
      const U = faceUV(S, fi),
        P = f.ids.map(i => S.V[i]);
      for (let k = 1; k < P.length - 1; k++)
        for (const j of [0, k, k + 1]) {
          pos.push(...P[j]);
          nrm.push(...f.n);
          uv.push(...U[j]);
        }
      const cnt = (P.length - 2) * 3;
      g.addGroup(at, cnt, fi);
      at += cnt;
    });
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return (GEO[n] = g);
  }
  // материалы граней куба: по картинке на грань; dim — бледные (отброшенный куб в 4d6kh3)
  function mats(d, look, dim) {
    const key = d.kind + '|' + d.n + '|' + [look.color, look.mat, look.ink, look.font].join('|') + '|' + (dim ? 1 : 0);
    if (MAT[key]) return MAT[key];
    const S = solid(d.n);
    return (MAT[key] = S.F.map((f, fi) => {
      const art = faceArt(S, fi, d.kind, look),
        tk = art.key;
      if (!TEX[tk]) {
        TEX[tk] = new T.CanvasTexture(art.canvas);
        TEX[tk].colorSpace = T.SRGBColorSpace;
        TEX[tk].anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy());
      }
      const m = look.mat,
        o = {
          map: TEX[tk],
          shininess: { metal: 140, glass: 110, gem: 70, marble: 90, stone: 6, wood: 14 }[m] || 55,
          specular: new T.Color(
            { metal: 0x77828c, glass: 0x7c7c7c, gem: 0x5a5a5a, marble: 0x6a6a6a, stone: 0x151515, wood: 0x1c1712 }[m] || 0x3a3a3a
          ),
          flatShading: true,
        };
      if (m === 'glow' || m === 'stars')
        Object.assign(o, { emissive: new T.Color(0xffffff), emissiveMap: TEX[tk], emissiveIntensity: m === 'glow' ? 0.75 : 0.35 });
      if (m === 'glass' || m === 'gem' || dim) Object.assign(o, { transparent: true, opacity: dim ? 0.4 : m === 'gem' ? 0.9 : 0.8 });
      return new T.MeshPhongMaterial(o);
    }));
  }
  let set = []; // [{mesh, sh, d}]
  const view = { W: 10, D: 8, H: 50, w: 1, h: 1 };
  return {
    kind: '3d',
    lost: () => lost,
    resize(w, h, px, ppu) {
      // ppu — точек экрана на единицу мира у стола
      const dpr = Math.min(window.devicePixelRatio || 1, px);
      R.setPixelRatio(dpr);
      R.setSize(w, h, false);
      const hh = h / 2 / ppu;
      view.H = hh / Math.tan((15 * Math.PI) / 180);
      view.W = w / 2 / ppu;
      view.D = hh;
      view.w = w;
      view.h = h;
      cam.aspect = w / h;
      cam.position.set(0, view.H, 0);
      cam.up.set(0, 0, -1);
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
    },
    pixelRatio: px => R.setPixelRatio(Math.min(window.devicePixelRatio || 1, px)),
    start(th, look) {
      this.clear();
      set = th.dice.map(d => {
        const mesh = new T.Mesh(geo(d.n), mats(d, look, false)),
          sh = new T.Mesh(shGeo, new T.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
        sh.rotation.x = -Math.PI / 2;
        scene.add(sh);
        scene.add(mesh);
        return { mesh, sh, d, look, dimmed: false };
      });
    },
    frame(f) {
      for (const x of set) {
        const fr = x.d.fr,
          i = Math.min(Math.floor(f), fr.length - 1),
          j = Math.min(i + 1, fr.length - 1),
          u = Math.min(1, Math.max(0, f - i)),
          a = fr[i],
          b = fr[j];
        const q = qMul(qSlerp(a.slice(3), b.slice(3), u), x.d.fix);
        x.mesh.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
        x.mesh.quaternion.set(q[0], q[1], q[2], q[3]);
        const y = x.mesh.position.y,
          s = solid(x.d.n).r * 2.3 * (1 + y * 0.05);
        x.sh.position.set(x.mesh.position.x + y * 0.25, 0.01, x.mesh.position.z + y * 0.12);
        x.sh.scale.set(s, s, 1);
        x.sh.material.opacity = Math.max(0.15, 1 - y * 0.12);
        if (x.d.dim && !x.dimmed && f >= fr.length - 1) ((x.mesh.material = mats(x.d, x.look, true)), (x.dimmed = true));
      }
      R.render(scene, cam);
    },
    // точка мира → точка экрана (подпись итога)
    project(p) {
      const v = new T.Vector3(p[0], p[1], p[2]).project(cam);
      return [((v.x + 1) / 2) * view.w, ((1 - v.y) / 2) * view.h];
    },
    dispose() {
      this.clear();
      R.dispose();
      R.forceContextLoss();
    },
    clear() {
      for (const x of set) {
        scene.remove(x.mesh);
        scene.remove(x.sh);
        x.sh.material.dispose();
      }
      set = [];
      R.clear();
    },
  };
}
