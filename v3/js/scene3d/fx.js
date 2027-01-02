// Rendu « jeu vidéo » de la vue 3D : ciel dégradé avec soleil (étoiles la nuit), reflets de l'environnement,
// halo lumineux (gyrophares, flammes, fenêtres éclairées), étalonnage des couleurs, vignette,
// et qualité qui s'adapte toute seule si l'appareil a du mal (la vue reste fluide).
// Tout est calculé sur place : aucun fichier à télécharger.
import * as T from '../vendor/three.module.min.js';

const SUN = new T.Vector3(30, 50, 25).normalize();

function skyMaterial(night, fog) {
  return new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new T.Color(night ? '#060c22' : fog ? '#aeb5bd' : '#2f6fc4') },
      hor: { value: new T.Color(night ? '#27314c' : fog ? '#cdd2d6' : '#cfe2ef') },
      gnd: { value: new T.Color(night ? '#0b0e14' : fog ? '#9aa097' : '#7d8c72') },
      sun: { value: SUN.clone() },
      sunC: { value: new T.Color(night ? '#c9d6ff' : '#fff0cc') },
      night: { value: night ? 1 : 0 }, fog: { value: fog ? 1 : 0 },
    },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 top, hor, gnd, sun, sunC; uniform float night, fog; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main(){
        float y = vD.y;
        vec3 c = y > 0.0 ? mix(hor, top, pow(clamp(y, 0.0, 1.0), 0.5)) : mix(hor, gnd, clamp(-y * 5.0, 0.0, 1.0));
        float s = max(dot(vD, sun), 0.0), f = 1.0 - fog;
        c += sunC * f * (pow(s, 1400.0) * (night > 0.5 ? 2.0 : 18.0) + pow(s, 10.0) * (night > 0.5 ? 0.04 : 0.22));
        if (night > 0.5 && y > 0.04) { vec3 q = floor(vD * 280.0); c += vec3(step(0.9968, h(q))) * (0.5 + 0.5 * h(q + 1.0)) * clamp(y * 3.0, 0.0, 1.0); }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Ciel + reflets. Renvoie { follow(cam), dispose() }.
export function dressSky(renderer, scene, { night = false, fog = false } = {}) {
  const mat = skyMaterial(night, fog);
  const dome = new T.Mesh(new T.SphereGeometry(420, 40, 20), mat); dome.frustumCulled = false; dome.renderOrder = -10;
  scene.add(dome); scene.background = null;
  if (scene.fog) scene.fog.color.copy(mat.uniforms.hor.value);
  // reflets : l'environnement (ciel + sol) est « cuit » une fois pour toutes les matières métalliques et vitrées
  let env = null;
  try {
    const pm = new T.PMREMGenerator(renderer), es = new T.Scene();
    es.add(new T.Mesh(new T.SphereGeometry(100, 32, 16), mat));
    env = pm.fromScene(es, 0.03); pm.dispose();
    scene.environment = env.texture; scene.environmentIntensity = night ? 0.22 : fog ? 0.55 : 0.75;
    scene.traverse((o) => { if (o.isHemisphereLight) o.intensity *= night ? 0.85 : 0.6; });
  } catch { /* pas de reflets sur cet appareil */ }
  return {
    follow(cam) { dome.position.copy(cam.position); },
    dispose() { dome.geometry.dispose(); mat.dispose(); env?.dispose(); },
  };
}

// Post-traitement : halo (bloom), couleurs plus vivantes, vignette, anticrénelage (MSAA).
export function makePost(renderer, { night = false } = {}) {
  const HF = T.HalfFloatType;
  const main = new T.WebGLRenderTarget(1, 1, { type: HF, samples: 4 });
  const lv = [0, 1, 2, 3].map(() => [new T.WebGLRenderTarget(1, 1, { type: HF, depthBuffer: false }), new T.WebGLRenderTarget(1, 1, { type: HF, depthBuffer: false })]);
  const qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; qs.add(quad);
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const base = { vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false };
  const bright = new T.ShaderMaterial({ ...base, uniforms: { t: { value: null }, th: { value: night ? 0.75 : 1.05 } },
    fragmentShader: 'uniform sampler2D t; uniform float th; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(max(c.r, c.g), c.b); gl_FragColor = vec4(min(c, vec3(40.0)) * smoothstep(th, th + 0.7, l), 1.0); }' });
  const blur = new T.ShaderMaterial({ ...base, uniforms: { t: { value: null }, d: { value: new T.Vector2() } },
    fragmentShader: 'uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb * 0.2270; c += (texture2D(t, vUv + d * 1.3846).rgb + texture2D(t, vUv - d * 1.3846).rgb) * 0.3162; c += (texture2D(t, vUv + d * 3.2308).rgb + texture2D(t, vUv - d * 3.2308).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }' });
  const comp = new T.ShaderMaterial({
    vertexShader: VS, depthTest: false, depthWrite: false,
    uniforms: { t: { value: main.texture }, b0: { value: lv[0][0].texture }, b1: { value: lv[1][0].texture }, b2: { value: lv[2][0].texture }, b3: { value: lv[3][0].texture },
      k: { value: night ? 0.85 : 0.4 }, bloomOn: { value: 1 }, sat: { value: night ? 1.08 : 1.16 }, vig: { value: night ? 0.55 : 0.38 }, warm: { value: night ? 0 : 1 } },
    fragmentShader: `uniform sampler2D t, b0, b1, b2, b3; uniform float k, bloomOn, sat, vig, warm; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(t, vUv).rgb;
        if (bloomOn > 0.5) c += (texture2D(b0, vUv).rgb * 0.45 + texture2D(b1, vUv).rgb * 0.35 + texture2D(b2, vUv).rgb * 0.28 + texture2D(b3, vUv).rgb * 0.22) * k;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, sat);
        c *= mix(vec3(1.0), vec3(1.035, 1.0, 0.955), warm * smoothstep(0.0, 0.8, l)); // lumières chaudes, ombres un peu froides
        c = mix(c, c * vec3(0.93, 0.97, 1.06), warm * (1.0 - smoothstep(0.0, 0.35, l)));
        vec2 q = vUv - 0.5; c *= 1.0 - vig * dot(q, q) * 1.5;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const draw = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qs, qc); };
  const P = {
    bloom: true,
    setSize(w, h, pr) {
      const W = Math.max(1, Math.round(w * pr)), H = Math.max(1, Math.round(h * pr)); main.setSize(W, H);
      lv.forEach(([a, b], i) => { const s = 2 ** (i + 1), x = Math.max(1, Math.round(W / s)), y = Math.max(1, Math.round(H / s)); a.setSize(x, y); b.setSize(x, y); });
    },
    render(scene, cam) {
      renderer.setRenderTarget(main); renderer.render(scene, cam);
      comp.uniforms.bloomOn.value = P.bloom ? 1 : 0;
      if (P.bloom) {
        bright.uniforms.t.value = main.texture; draw(bright, lv[0][0]);
        let src = lv[0][0].texture;
        for (const [a, b] of lv) { // flou horizontal puis vertical, de plus en plus large
          blur.uniforms.t.value = src; blur.uniforms.d.value.set(1 / a.width, 0); draw(blur, b);
          blur.uniforms.t.value = b.texture; blur.uniforms.d.value.set(0, 1 / a.height); draw(blur, a);
          src = a.texture;
        }
      }
      draw(comp, null);
    },
    dispose() { main.dispose(); lv.flat().forEach((r) => r.dispose()); [bright, blur, comp].forEach((m) => m.dispose()); quad.geometry.dispose(); },
  };
  // les textures des niveaux passent par .texture
  lv.forEach((p) => p.forEach((r) => { r.texture.name = 'bloom'; }));
  return P;
}
