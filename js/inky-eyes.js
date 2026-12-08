// Inky – reference player with eyes that follow the cursor.
// Uses the eye-map animations (<name>_eyes.webp = [colour without pupils | U | V])
// + per-frame JSON + a flat pupil texture, composited in a WebGL2 shader.
//
//   import { createInky } from './inky-eyes.js';
//   const inky = await createInky(canvas, { base: './' });   // folder with *_eyes.webp, *.json, pupil.png
//   inky.play('idle');                // loops; non-loop clips call onEnd and hold the last frame
//   inky.play('idle_tip', { loop: false, onEnd: nextIdle });   // chain idle variants (all share start/end pose)
//   inky.play('right', { onEnd: () => inky.play('idle') });
//
// Needs ImageDecoder (Chrome/Edge 94+, Firefox 133+). Elsewhere use the plain
// <name>.webp files (pupils baked in) – see isSupported().

export const isSupported = () => 'ImageDecoder' in window && !!document.createElement('canvas').getContext('webgl2');

const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = vec2(aPos.x*0.5+0.5, 0.5-aPos.y*0.5); gl_Position = vec4(aPos,0.,1.); }`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uFrame, uPupil;
uniform vec2 uOffL, uOffR;   // pupil direction per eye, -1..1 (+y = up)
uniform float uPs;           // pupil size (1 = default)
void main(){
  vec4 C = texture(uFrame, vec2(vUv.x/3.0, vUv.y));
  if (C.a < 0.01) { o = vec4(0); return; }        // the encoder leaves alpha 1/255 around the drop
  vec4 U = texture(uFrame, vec2((vUv.x+1.0)/3.0, vUv.y));
  vec4 V = texture(uFrame, vec2((vUv.x+2.0)/3.0, vUv.y));
  float m = U.a;                                    // aperture: where a pupil may show
  vec3 col = C.rgb;
  if (m > 0.0) {
    bool isR = U.r > 0.5;                           // U encodes the eye id in its half
    float u = (U.r - (isR ? 0.75 : 0.25)) / 0.23;   // eye-local coords, unit disc
    float v = (V.r - 0.5) / 0.46;
    vec2 off = (isR ? uOffR : uOffL) * 0.40;        // max pupil travel = 0.40 eye radius
    vec2 p = (vec2(u, v) - off) / uPs;
    vec2 tc = vec2(p.x*0.5+0.5, 0.5-p.y*0.5);
    vec4 P = (tc.x < 0.0 || tc.y < 0.0 || tc.x > 1.0 || tc.y > 1.0) ? vec4(0) : texture(uPupil, tc);
    col = mix(col, P.rgb, P.a * m);
  }
  o = vec4(col * C.a, C.a);                         // premultiplied
}`;

function sh(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

export async function createInky(canvas, { base = './', hd = false, followRadius = 0.6, idleReturn = 2.5 } = {}) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true });
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const mkTex = unit => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const frameTex = mkTex(0), pupilTex = mkTex(1);
  gl.uniform1i(U('uFrame'), 0); gl.uniform1i(U('uPupil'), 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

  const pupilImg = await createImageBitmap(await (await fetch(base + 'pupil.png')).blob(), { premultiplyAlpha: 'none' });
  gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pupilImg);

  // ---- cursor tracking
  let mouse = null, lastMove = -1e9;
  const onMove = e => { mouse = [e.clientX, e.clientY]; lastMove = performance.now(); };
  window.addEventListener('pointermove', onMove);
  const offL = [0, 0], offR = [0, 0];

  // ---- clip loading
  const cache = {};
  async function loadClip(name) {
    if (cache[name]) return cache[name];
    const [meta, res] = await Promise.all([
      fetch(base + name + '.json').then(r => r.json()),
      fetch(base + (hd ? 'hd/' : '') + name + '_eyes.webp'),
    ]);
    const dec = new ImageDecoder({ data: await res.arrayBuffer(), type: 'image/webp' });
    await dec.tracks.ready;
    return (cache[name] = { meta, dec, n: dec.tracks.selectedTrack.frameCount });
  }

  let clip = null, t0 = 0, onEnd = null, ended = false, shown = -1, busy = false, raf = 0, loop = true;

  async function play(name, opts = {}) {
    const c = await loadClip(name);
    clip = c; t0 = performance.now(); onEnd = opts.onEnd || null; ended = false; shown = -1;
    loop = opts.loop ?? c.meta.loop;
  }

  function aim(eye, out, look, now) {
    let tx = look[0], ty = look[1];
    if (mouse && now - lastMove < idleReturn * 1000) {
      const r = canvas.getBoundingClientRect();
      const dx = mouse[0] - (r.left + eye[0] * r.width), dy = mouse[1] - (r.top + eye[1] * r.height);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / (r.width * followRadius));
      tx = dx / d * k; ty = -dy / d * k;
    }
    out[0] += (tx - out[0]) * 0.25; out[1] += (ty - out[1]) * 0.25;
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (!clip) return;
    const { meta, n } = clip;
    let f = Math.floor((now - t0) / 1000 * meta.fps);
    if (loop) f %= n;
    else if (f >= n - 1) { f = n - 1; if (!ended) { ended = true; onEnd && onEnd(); } }
    const fj = Math.min(f, meta.eyes.L.length - 1);           // guard against data/frame mismatch
    aim(meta.eyes.L[fj], offL, meta.look[fj], now);
    aim(meta.eyes.R[fj], offR, meta.look[fj], now);
    gl.uniform2f(U('uOffL'), offL[0], offL[1]);
    gl.uniform2f(U('uOffR'), offR[0], offR[1]);
    gl.uniform1f(U('uPs'), meta.look[fj][2]);
    if (f !== shown && !busy) {
      busy = true;
      const c = clip;
      c.dec.decode({ frameIndex: f }).then(({ image }) => {
        if (c === clip) {
          gl.activeTexture(gl.TEXTURE0);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
          shown = f;
        }
        image.close(); busy = false;
      }).catch(() => { busy = false; });
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (shown >= 0) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  raf = requestAnimationFrame(tick);

  return {
    play, preload: loadClip,
    destroy() { cancelAnimationFrame(raf); window.removeEventListener('pointermove', onMove);
                Object.values(cache).forEach(c => c.dec.close()); },
  };
}
