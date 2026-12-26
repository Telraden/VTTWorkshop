// 3D карты: небо по времени суток и размытие нижних этажей (части map-3d.js; находки по 3D Canvas и Depth Blur, решение
// автора 26.12.2026, код свой). Ниже горизонта небо гаснет в прежний темный фон: в виде сверху край карты выглядит как раньше.
// VTT Workshop © Sardor Isakhodjaev
const VOID = 0x070c10;
// час: [зенит, горизонт]
const HOURS = [
  [0, 0x050b18, 0x14233a],
  [4.5, 0x0a1428, 0x24344e],
  [6, 0x35527e, 0xd99a78],
  [8, 0x3f78b4, 0xb4cfe0],
  [13, 0x3a7cc4, 0xc2dcea],
  [17.5, 0x3a6aa4, 0xd8c0a4],
  [19.5, 0x2a3f6c, 0xd07c5c],
  [21, 0x0c1730, 0x2c3856],
  [24, 0x050b18, 0x14233a],
];
function makeSky(T, scene) {
  const mat = new T.ShaderMaterial({
      uniforms: { a: { value: new T.Color() }, b: { value: new T.Color() }, c: { value: new T.Color(VOID) } },
      vertexShader:
        'varying vec3 p; void main() { p = position; vec4 q = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = q.xyww; }',
      fragmentShader: `uniform vec3 a, b, c; varying vec3 p;
void main() { float y = normalize(p).y; vec3 k = y > 0.0 ? mix(b, a, pow(min(1.0, y * 1.6), 0.6)) : mix(b, c, min(1.0, -y * 14.0));
gl_FragColor = vec4(k, 1.0);
#include <colorspace_fragment>
}`,
      side: T.BackSide,
      depthWrite: false,
    }),
    dome = new T.Mesh(new T.SphereGeometry(10, 24, 16), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.visible = false;
  scene.add(dome);
  return {
    dome,
    // час 0…24; пусто — помещение или время не задано: неба нет
    set(h) {
      dome.visible = h != null;
      if (h == null) return;
      const i = Math.max(
          1,
          HOURS.findIndex(q => q[0] >= h)
        ),
        [t0, a0, b0] = HOURS[i - 1],
        [t1, a1, b1] = HOURS[i],
        k = (h - t0) / (t1 - t0);
      mat.uniforms.a.value.set(a0).lerp(new T.Color(a1), k);
      mat.uniforms.b.value.set(b0).lerp(new T.Color(b1), k);
    },
    end() {
      dome.geometry.dispose();
      mat.dispose();
    },
  };
}
// Этажи ниже рисуются на отдельный холст от самого глубокого: каждый следующий ложится поверх уже размытого, поэтому чем
// глубже этаж, тем сильнее он размыт. Потом поверх рисуется открытый этаж — четко.
function makeDepth(T, R, scene, cam) {
  const opt = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter },
    A = new T.WebGLRenderTarget(2, 2, { ...opt, stencilBuffer: true }),
    B = new T.WebGLRenderTarget(2, 2, { ...opt, depthBuffer: false }),
    dot = new T.WebGLRenderTarget(1, 1),
    size = new T.Vector2(),
    flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    quad = new T.PlaneGeometry(2, 2),
    shader = f =>
      new T.ShaderMaterial({
        uniforms: { map: { value: null }, d: { value: new T.Vector2() } },
        vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D map; uniform vec2 d; varying vec2 u; void main() { ${f} }`,
        depthTest: false,
        depthWrite: false,
      }),
    blur = shader(
      `vec4 s = texture2D(map, u) * 0.227; s += (texture2D(map, u + d * 1.385) + texture2D(map, u - d * 1.385)) * 0.316;
s += (texture2D(map, u + d * 3.231) + texture2D(map, u - d * 3.231)) * 0.0705; gl_FragColor = s;`
    ),
    copy = shader('gl_FragColor = vec4(texture2D(map, u).rgb, 1.0);\n#include <colorspace_fragment>\n'),
    page = new T.Scene(),
    mesh = new T.Mesh(quad, copy);
  page.add(mesh);
  const pass = (mat, from, to, dx = 0, dy = 0) => {
    mesh.material = mat;
    mat.uniforms.map.value = from.texture;
    mat.uniforms.d.value.set(dx, dy);
    R.setRenderTarget(to);
    R.render(page, flat);
  };
  return {
    // L — группы этажей от верхнего к нижнему; dome — небо: ложится под самый нижний
    render(L, dome) {
      R.getDrawingBufferSize(size);
      const w = Math.max(2, size.x >> 1),
        h = Math.max(2, size.y >> 1);
      if (A.width !== w || A.height !== h) for (const q of [A, B]) q.setSize(w, h);
      // тени считаются один раз и по всем этажам сразу
      if (R.shadowMap.needsUpdate) {
        R.setRenderTarget(dot);
        R.render(scene, cam);
      }
      const main = scene.children.filter(q => q.visible && !q.isLight && !L.includes(q) && q !== dome),
        air = dome.visible;
      for (const q of main) q.visible = false;
      for (const q of L) q.visible = false;
      R.autoClear = false;
      R.setRenderTarget(A);
      R.clear();
      for (const q of [...L].reverse()) {
        q.visible = true;
        R.setRenderTarget(A);
        R.clear(false, true, true);
        R.render(scene, cam);
        q.visible = dome.visible = false;
        pass(blur, A, B, 0.7 / w, 0);
        pass(blur, B, A, 0, 0.7 / h);
      }
      for (const q of main) q.visible = true;
      R.setRenderTarget(null);
      R.clear();
      pass(copy, A, null);
      R.render(scene, cam);
      R.autoClear = true;
      dome.visible = air;
      for (const q of L) q.visible = true;
    },
    end() {
      for (const q of [A, B, dot, quad, blur, copy]) q.dispose();
    },
  };
}
export { makeSky, makeDepth, VOID };
