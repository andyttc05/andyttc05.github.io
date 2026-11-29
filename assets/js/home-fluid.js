/* ============================================================================
   home-fluid.js — 首页背景：可被鼠标搅动的「流体墨迹」
   ----------------------------------------------------------------------------
   2026-10-17（主人「移除主页背景，主页背景重新设计。主页背景做成可以使用鼠标
   滑动的特效。参考 https://lusion.co」）：
     首页不再用 canvas-nest 粒子网 + canvas-ribbons 飘带，改用这套
     **全站唯一的动态背景**（GPU 流体模拟）：
       · 鼠标 / 手指划过 = 往流体里注入速度与颜料，墨迹会顺着速度场回旋、扩散、
         慢慢褪去（stable fluids：平流 → 涡量约束 → 压力投影）；
       · 光标带一盏**延迟跟随**的柔光（指针位置每帧向目标缓动），surface 才有
         "湿" 的质感；
       · 没有鼠标时，每隔 0.9~2.3 秒落下一滴墨（雨点），轻轻推开周围的水面 ——
         呼应站名 rain.meow，也让静止页面仍有呼吸；
       · 亮色 = 冷白纸面上的水彩蓝墨；暗色 = 深海军蓝底上的夜光蓝青。配色全部
         取自站内 --color-accent 系 token（JS 里是同一支蓝的 RGB 副本，切换主题
         时由 script.js 调 window.RainFluid.setTheme 同步，瞬切、与全站主题节奏一致）。
     实现参考 Pavel Dobryakov 的 WebGL-Fluid-Simulation（MIT）的经典结构：
     half-float 双缓冲速度 / 染料场 + Jacobi 迭代压力求解；为了适配本站做了
     裁减与改写（无 bloom / sunrays，显示端用「纸面混墨」而不是加色）。
     兼容策略：WebGL2 → WebGL1(half float) → 静态 CSS 渐变兜底（canvas 上默认
     带 .is-static，只有整套 GL 初始化成功才摘掉）。prefers-reduced-motion 时
     直接保留静态渐变，不启动动画。
   ⚠️ 只在 index.html 引用。2026-10-17 起粒子网 / 飘带已全站退役，
      其他页面就是 --color-canvas 静态底，没有第二套动态背景。
   ⚠️ 画布 fixed / z-index:-1 / pointer-events:none —— 不参与布局、不抢指针，
      指针事件统一在 window 上监听。
   ========================================================================== */
(function () {
  'use strict';

  var canvas = document.getElementById('homeFluid');
  if (!canvas) return;

  var reducedMotion = false;
  try {
    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}
  if (reducedMotion) return; /* 保留 .is-static 的 CSS 渐变 */

  /* ------------------------------------------------------------------ 上下文 */
  var config = {
    SIM_RESOLUTION: 132,
    DYE_RESOLUTION: 620,
    PRESSURE_ITERATIONS: 18,
    CURL: 24,
    SPLAT_FORCE: 3000,
    PRESSURE: 0.82,
    VELOCITY_DISSIPATION: 0.22,
    DENSITY_DISSIPATION: 0.30
  };
  var isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (isCoarse) {
    config.SIM_RESOLUTION = 96;
    config.DYE_RESOLUTION = 448;
    config.PRESSURE_ITERATIONS = 14;
    /* 手指滑动的位移比鼠标大得多，同样 force 会在手机上泼出整屏墨。
       粗指针设备统一收一档：速度减半、颜料减淡、笔触更细。 */
    config.SPLAT_FORCE = 1900;
  }

  var params = { alpha: false, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false };
  var gl = canvas.getContext('webgl2', params);
  var isWebGL2 = !!gl;
  if (!gl) gl = canvas.getContext('webgl', params) || canvas.getContext('experimental-webgl', params);
  if (!gl) return; /* 保留静态渐变 */

  var halfFloat = null;
  var supportLinearFiltering = null;
  if (isWebGL2) {
    gl.getExtension('EXT_color_buffer_float');
    /* WebGL2 里 half-float 纹理本身是可过滤的（OES_texture_float_linear 是给 32F 用的，
       不需要）。WebGL1 才要单独查 OES_texture_half_float_linear。 */
    supportLinearFiltering = true;
    halfFloat = gl.HALF_FLOAT;
  } else {
    var halfFloatExt = gl.getExtension('OES_texture_half_float');
    gl.getExtension('EXT_color_buffer_half_float');
    supportLinearFiltering = gl.getExtension('OES_texture_half_float_linear');
    halfFloat = halfFloatExt ? halfFloatExt.HALF_FLOAT_OES : null;
  }
  if (halfFloat == null) return; /* 没有 half-float 纹理：退回静态渐变 */

  var internalFormat = isWebGL2 ? gl.RGBA16F : gl.RGBA;
  var textureFormat = gl.RGBA;
  var textureType = halfFloat;

  /* 确认当前格式真的能当渲染目标（部分老驱动 half-float 只可采样不可渲染） */
  function framebufferFormatSupported() {
    var texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, textureFormat, textureType, null);
    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(texture);
    return ok;
  }
  if (!framebufferFormatSupported()) return;

  var filterParam = supportLinearFiltering ? gl.LINEAR : gl.NEAREST;
  var blit;

  /* ------------------------------------------------------------------ 着色器 */
  function compileShader(type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  var baseVertexShader = compileShader(gl.VERTEX_SHADER, `
    precision highp float;
    attribute vec2 aPosition;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform vec2 texelSize;
    void main () {
      vUv = aPosition * 0.5 + 0.5;
      vL = vUv - vec2(texelSize.x, 0.0);
      vR = vUv + vec2(texelSize.x, 0.0);
      vT = vUv + vec2(0.0, texelSize.y);
      vB = vUv - vec2(0.0, texelSize.y);
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `);

  function createProgram(fragmentSource) {
    var program = gl.createProgram();
    gl.attachShader(program, baseVertexShader);
    gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('program: ' + gl.getProgramInfoLog(program));
    }
    var uniforms = {};
    var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < count; i++) {
      var name = gl.getActiveUniform(program, i).name;
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return {
      program: program,
      uniforms: uniforms,
      bind: function () { gl.useProgram(program); }
    };
  }

  var clearProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uTexture;
    uniform float value;
    void main () { gl_FragColor = value * texture2D(uTexture, vUv); }
  `);

  var splatProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uTarget;
    uniform float aspectRatio;
    uniform vec3 color;
    uniform vec2 point;
    uniform float radius;
    void main () {
      vec2 p = vUv - point.xy;
      p.x *= aspectRatio;
      vec3 splat = exp(-dot(p, p) / radius) * color;
      vec3 base = texture2D(uTarget, vUv).xyz;
      gl_FragColor = vec4(base + splat, 1.0);
    }
  `);

  var advectionProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uVelocity;
    uniform sampler2D uSource;
    uniform vec2 texelSize;
    uniform float dt;
    uniform float dissipation;
    ${supportLinearFiltering ? '' : `
      vec4 bilerp (sampler2D sam, vec2 uv, vec2 tsize) {
        vec2 st = uv / tsize - 0.5;
        vec2 iuv = floor(st);
        vec2 fuv = fract(st);
        vec4 a = texture2D(sam, (iuv + vec2(0.5, 0.5)) * tsize);
        vec4 b = texture2D(sam, (iuv + vec2(1.5, 0.5)) * tsize);
        vec4 c = texture2D(sam, (iuv + vec2(0.5, 1.5)) * tsize);
        vec4 d = texture2D(sam, (iuv + vec2(1.5, 1.5)) * tsize);
        return mix(mix(a, b, fuv.x), mix(c, d, fuv.x), fuv.y);
      }
    `}
    void main () {
      vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
      ${supportLinearFiltering
        ? 'gl_FragColor = dissipation * texture2D(uSource, coord);'
        : 'gl_FragColor = dissipation * bilerp(uSource, coord, texelSize);'}
      gl_FragColor.a = 1.0;
    }
  `);

  var divergenceProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uVelocity, vL).x;
      float R = texture2D(uVelocity, vR).x;
      float T = texture2D(uVelocity, vT).y;
      float B = texture2D(uVelocity, vB).y;
      vec2 C = texture2D(uVelocity, vUv).xy;
      if (vL.x < 0.0) { L = -C.x; }
      if (vR.x > 1.0) { R = -C.x; }
      if (vT.y > 1.0) { T = -C.y; }
      if (vB.y < 0.0) { B = -C.y; }
      float div = 0.5 * (R - L + T - B);
      gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
    }
  `);

  var curlProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uVelocity, vL).y;
      float R = texture2D(uVelocity, vR).y;
      float T = texture2D(uVelocity, vT).x;
      float B = texture2D(uVelocity, vB).x;
      float vorticity = R - L - T + B;
      gl_FragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
    }
  `);

  var vorticityProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uVelocity;
    uniform sampler2D uCurl;
    uniform float curl;
    uniform float dt;
    void main () {
      float L = texture2D(uCurl, vL).x;
      float R = texture2D(uCurl, vR).x;
      float T = texture2D(uCurl, vT).x;
      float B = texture2D(uCurl, vB).x;
      float C = texture2D(uCurl, vUv).x;
      vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
      force /= length(force) + 0.0001;
      force *= curl * C;
      force.y *= -1.0;
      vec2 velocity = texture2D(uVelocity, vUv).xy;
      velocity += force * dt;
      velocity = min(max(velocity, -1000.0), 1000.0);
      gl_FragColor = vec4(velocity, 0.0, 1.0);
    }
  `);

  var pressureProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uPressure;
    uniform sampler2D uDivergence;
    void main () {
      float L = texture2D(uPressure, vL).x;
      float R = texture2D(uPressure, vR).x;
      float T = texture2D(uPressure, vT).x;
      float B = texture2D(uPressure, vB).x;
      float C = texture2D(uPressure, vUv).x;
      float divergence = texture2D(uDivergence, vUv).x;
      float pressure = (L + R + B + T - divergence) * 0.25;
      gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);
    }
  `);

  var gradientSubtractProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    varying vec2 vL;
    varying vec2 vR;
    varying vec2 vT;
    varying vec2 vB;
    uniform sampler2D uPressure;
    uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uPressure, vL).x;
      float R = texture2D(uPressure, vR).x;
      float T = texture2D(uPressure, vT).x;
      float B = texture2D(uPressure, vB).x;
      vec2 velocity = texture2D(uVelocity, vUv).xy;
      velocity.xy -= vec2(R - L, T - B);
      gl_FragColor = vec4(velocity, 0.0, 1.0);
    }
  `);

  /* 显示端：把染料场当成「纸面上的墨」。
     亮色 = 纸色被墨色**减色**染过去（水彩）；暗色 = 在黑蓝底上**加色**发光。
     这样同一套模拟在两种主题里都成立，不需要两套渲染。 */
  var displayProgram = createProgram(`
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uDye;
    uniform vec2 uPointer;
    uniform float uTime;
    uniform float uAspect;
    uniform vec3 uPaper;
    uniform vec3 uHalo;
    uniform float uDark;
    uniform float uOpacity;
    float hash (vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    void main () {
      vec3 dye = texture2D(uDye, vUv).rgb;
      float density = max(dye.r, max(dye.g, dye.b));
      vec3 hue = dye / max(density, 0.0001);
      /* 密度压缩：e/(1+1.45e) 把「无限叠加」压到 0.69 ——
         鼠标连续画圈时每帧都在泼墨，线性叠加会让整屏变成实心蓝；
         压缩后最浓也只到中档水彩，永远不会读作一块死色。 */
      float capped = density / (1.0 + density * 1.45);
      float d = smoothstep(0.012, 0.95, capped);
      float core = smoothstep(0.30, 1.25, capped);

      vec3 base = uPaper;

      /* 静态底韵：染料褪尽时画面也不是一块死平涂 ——
         左上与右下各一层极淡的 accent 光，随主题换色。 */
      vec2 g1p = (vUv - vec2(0.20, 0.74)) * vec2(0.85, 1.25);
      vec2 g2p = (vUv - vec2(0.76, 0.28)) * vec2(0.75, 1.15);
      float g1 = exp(-dot(g1p, g1p) * 5.2);
      float g2 = exp(-dot(g2p, g2p) * 6.2);
      base += uHalo * mix(0.045, 0.075, uDark) * (g1 + 0.8 * g2);

      /* 亮色公式：墨把纸染深，浓处再压一层，读作「水彩叠色」；
         暗色公式：墨是光，直接叠在纸面上。
         两条**同时算、再按 uDark 插值** —— 主题切换时 uDark 是渐变量，
         若用 if 分支会在 0.5 处硬切、闪一帧。 */
      vec3 lightCol = mix(base, hue * 0.88, d * uOpacity);
      lightCol = mix(lightCol, hue * 0.66, core * uOpacity * 0.55);
      vec3 darkCol = base + hue * (pow(d, 1.15) * 0.50 + core * 0.12) * uOpacity;
      vec3 col = mix(lightCol, darkCol, uDark);

      /* 延迟跟随光标的柔光：让表面读作「有厚度的水」而不是平涂 */
      vec2 rel = (vUv - uPointer) * vec2(uAspect, 1.0);
      float halo = exp(-dot(rel, rel) * 24.0);
      col += mix(vec3(1.0) * 0.05, uHalo * 0.10, uDark) * halo;

      /* 暗色收一点边角，把注意力留在中间 */
      vec2 q = (vUv - 0.5) * vec2(1.0, 0.82);
      float vig = smoothstep(0.92, 0.22, length(q));
      col *= mix(1.0, vig, uDark * 0.45);

      /* 细颗粒：消除大面积渐变在 8-bit 屏上的色带 */
      float n = hash(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5;
      col += n * 0.012;

      gl_FragColor = vec4(col, 1.0);
    }
  `);

  /* ------------------------------------------------------------------ 帧缓冲 */
  var dye, velocity, divergence, curl, pressure;

  blit = (function () {
    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    var elementBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elementBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
    return function (target) {
      if (target == null) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else {
        gl.viewport(0, 0, target.width, target.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      }
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    };
  })();

  function createFBO(w, h) {
    gl.activeTexture(gl.TEXTURE0);
    var texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterParam);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterParam);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, textureFormat, textureType, null);

    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    return {
      texture: texture,
      fbo: fbo,
      width: w,
      height: h,
      texelSizeX: 1 / w,
      texelSizeY: 1 / h,
      attach: function (unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        return unit;
      }
    };
  }

  function createDoubleFBO(w, h) {
    var fbo1 = createFBO(w, h);
    var fbo2 = createFBO(w, h);
    return {
      width: w,
      height: h,
      texelSizeX: fbo1.texelSizeX,
      texelSizeY: fbo1.texelSizeY,
      get read() { return fbo1; },
      get write() { return fbo2; },
      swap: function () { var tmp = fbo1; fbo1 = fbo2; fbo2 = tmp; }
    };
  }

  function getResolution(resolution) {
    var aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    if (aspect < 1) aspect = 1 / aspect;
    var min = Math.round(resolution);
    var max = Math.round(resolution * aspect);
    return (gl.drawingBufferWidth > gl.drawingBufferHeight)
      ? { width: max, height: min }
      : { width: min, height: max };
  }

  function destroyFBO(fbo) {
    if (!fbo) return;
    gl.deleteTexture(fbo.texture);
    gl.deleteFramebuffer(fbo.fbo);
  }
  function destroyDoubleFBO(doubleFBO) {
    if (!doubleFBO) return;
    destroyFBO(doubleFBO.read);
    destroyFBO(doubleFBO.write);
  }

  function initFramebuffers() {
    /* resize 时重建纹理：旧的一套先删，避免窗口反复拖动时泄漏 GPU 显存 */
    destroyDoubleFBO(dye);
    destroyDoubleFBO(velocity);
    destroyDoubleFBO(pressure);
    destroyFBO(divergence);
    destroyFBO(curl);

    var simRes = getResolution(config.SIM_RESOLUTION);
    var dyeRes = getResolution(config.DYE_RESOLUTION);
    dye = createDoubleFBO(dyeRes.width, dyeRes.height);
    velocity = createDoubleFBO(simRes.width, simRes.height);
    divergence = createFBO(simRes.width, simRes.height);
    curl = createFBO(simRes.width, simRes.height);
    pressure = createDoubleFBO(simRes.width, simRes.height);
  }

  /* ------------------------------------------------------------------ 画布尺寸 */
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  function resizeCanvas() {
    /* 拖到不同 DPI 的显示器时 devicePixelRatio 会变，跟着重新取一次 */
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.floor(window.innerWidth * dpr);
    var h = Math.floor(window.innerHeight * dpr);
    if (canvas.width === w && canvas.height === h) return false;
    canvas.width = w;
    canvas.height = h;
    return true;
  }

  var resizeTimer = 0;
  function handleResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = 0;
      if (resizeCanvas()) {
        initFramebuffers();
        seed(8, 0.35);
      }
    }, 180);
  }

  /* ------------------------------------------------------------------ 主题配色 */
  /* RGB 与 assets/css/style.css 的 --color-accent / glyph 系同源：
     亮色 #0066cc / #009298 / #796ae5；暗色 #2997ff / #1bc3f3 / #b0adff。
     底色与 --color-canvas 一致（亮 #eef3fb / 暗 #131a26）——
     不是 --color-paper（亮色下纸是纯白，右栏玻璃才用纸色）。 */
  var palettes = {
    light: {
      paper: [238 / 255, 243 / 255, 251 / 255],
      halo: [0.24, 0.55, 0.9],
      inks: [[0.0, 0.40, 0.80], [0.0, 0.52, 0.58], [0.42, 0.36, 0.85], [0.12, 0.44, 0.74]],
      /* 2026-10-18 主人「主页的墨可以明显一点点，不要太明显也不要太浅」：
         上一档 0.42 在浅纸上几乎读不出墨，调到 0.50 是「一眼看得见、
         但仍然像水彩底层」的位置。再往上到 0.58 左右就会盖住 hero 的正文对比度，
         别再随手加。 */
      opacity: 0.50,
      dark: 0
    },
    dark: {
      paper: [19 / 255, 26 / 255, 38 / 255],
      halo: [0.16, 0.59, 1.0],
      inks: [[0.16, 0.59, 1.0], [0.11, 0.76, 0.95], [0.56, 0.52, 1.0], [0.36, 0.62, 0.96]],
      /* 暗色同步 +0.07：底色本身深，同样幅度在暗色里显得更克制，
         两档视觉重量才对齐（亮 0.50 / 暗 0.55）。 */
      opacity: 0.55,
      dark: 1
    }
  };

  var theme = document.documentElement.classList.contains('theme-dark') ? 'dark' : 'light';

  /* 主题切换是**瞬切**，与全站一致：script.js 的 applyTheme 先给 html 加
     .theme-switching 禁掉过渡，页面底色一帧换掉；背景若自己做几百毫秒渐变，
     中间会露出一段发灰的过渡色（实测 80ms 时整页灰蓝），反而像闪了一下。
     所以这里只记录主题，显示端每帧直接取对应调色板。 */
  function setTheme(isDark) {
    var next = !!isDark ? 'dark' : 'light';
    if (next === theme) return;
    theme = next;
  }

  /* v28（2026-10-18 v28）曾在目录开合期间把这里降到 ~30fps，理由是「全屏 GPU 模拟
     抢合成资源，卡片动画会抖」。v29（2026-10-19 主人「提升 menu 打开菜单的动画流畅度」
     +「恢复满帧 60fps」）撤掉：卡片那边已经把强制布局、首帧栅格化、整屏重绘全拆干净，
     不再需要靠牺牲背景帧率换余量。
     ⚠️ 副作用也一并消失 —— dt 被 clamp 在 16.6ms，33ms 降到的不只是**帧率**，
        连模拟速度都只有一半（雨滴 / 墨迹流动看起来慢半拍）。别再加回来。 */
  window.RainFluid = { setTheme: setTheme };

  function colorForSplat(speed) {
    var inks = palettes[theme].inks;
    /* 颜色按时间缓慢轮换，并把鼠标速度映射成色相偏移 ——
       快速划过时会从品牌蓝滑到青 / 紫，慢速时停留在蓝。 */
    var idx = (Math.floor(performance.now() / 2600) + Math.floor(speed * 3000)) % inks.length;
    var c = inks[idx];
    return { r: c[0], g: c[1], b: c[2] };
  }

  /* ------------------------------------------------------------------ 泼墨 */
  function bindSplat(x, y, radius) {
    splatProgram.bind();
    gl.uniform1f(splatProgram.uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(splatProgram.uniforms.point, x, y);
    gl.uniform1f(splatProgram.uniforms.radius, radius);
  }

  /* 只推速度、不上色：给「暗流」用 —— 让已经存在的墨迹慢慢漂移，
     而不是每几秒再砸一团新颜色。 */
  function velocitySplat(x, y, dx, dy, radius) {
    bindSplat(x, y, radius);
    gl.uniform1i(splatProgram.uniforms.uTarget, velocity.read.attach(0));
    gl.uniform3f(splatProgram.uniforms.color, dx, dy, 0);
    blit(velocity.write);
    velocity.swap();
  }

  function dyeSplat(x, y, color, radius, intensity) {
    bindSplat(x, y, radius);
    gl.uniform1i(splatProgram.uniforms.uTarget, dye.read.attach(0));
    gl.uniform3f(splatProgram.uniforms.color, color.r * intensity, color.g * intensity, color.b * intensity);
    blit(dye.write);
    dye.swap();
  }

  function splat(x, y, dx, dy, color, radius, intensity) {
    velocitySplat(x, y, dx, dy, radius);
    dyeSplat(x, y, color, radius, intensity);
  }

  function seed(count, strength) {
    var aspect = canvas.width / canvas.height;
    for (var i = 0; i < count; i++) {
      var x = 0.12 + Math.random() * 0.76;
      var y = 0.16 + Math.random() * 0.68;
      var c = colorForSplat(Math.random());
      var radius = (0.006 + Math.random() * 0.018) * (aspect > 1 ? 1 : 0.75);
      /* 种子带一点初速度：开屏就是缓慢流动的墨，而不是十块静止的色斑 */
      splat(x, y, (Math.random() - 0.5) * 170, (Math.random() - 0.5) * 170, c, radius, strength);
    }
  }

  /* ------------------------------------------------------------------ 指针 */
  var pointer = {
    x: 0.5, y: 0.5,
    dx: 0, dy: 0,
    moved: false
  };
  var lagPointer = { x: 0.5, y: 0.5 };
  var lastMoveTime = 0;

  function onPointerMove(e) {
    var x = e.clientX / window.innerWidth;
    var y = 1 - e.clientY / window.innerHeight;
    var dx = x - pointer.x;
    var dy = y - pointer.y;
    /* 指针从窗口外跳进来 / devtools 切换时会产生巨大的单帧位移，丢掉这一帧 */
    if (Math.abs(dx) > 0.3 || Math.abs(dy) > 0.3) {
      pointer.x = x; pointer.y = y;
      return;
    }
    pointer.dx += dx;
    pointer.dy += dy;
    pointer.x = x;
    pointer.y = y;
    pointer.moved = true;
    lastMoveTime = performance.now();
  }

  function onPointerDown(e) {
    onPointerMove(e);
    var c = colorForSplat(0.5);
    splat(pointer.x, pointer.y, pointer.dx * 700, pointer.dy * 700, c, 0.0045, 0.30);
    pointer.moved = false;
    pointer.dx = 0;
    pointer.dy = 0;
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });

  /* ------------------------------------------------------------------ 雨滴 / 暗流 */
  var dropTimer = 700;
  function spawnDrop() {
    var x = 0.08 + Math.random() * 0.84;
    var y = 0.2 + Math.random() * 0.72;
    var c = colorForSplat(Math.random());
    var radius = 0.003 + Math.random() * 0.005;
    var intensity = 0.50 + Math.random() * 0.30;
    /* 三成概率是一滴「大墨」：半径大、浓度低，落下来是一整片很淡的晕染，
       保证背景在长期静止时仍有颜色，不会慢慢退回一块白纸。 */
    if (Math.random() < 0.30) {
      radius = 0.018 + Math.random() * 0.028;
      intensity = 0.34 + Math.random() * 0.16;
    }
    /* 向下的速度 + 一点点横向 —— 像一滴墨落进水面后轻轻推开的涟漪 */
    splat(x, y, (Math.random() - 0.5) * 26, -36 - Math.random() * 54, c, radius, intensity);
  }

  /* 偶尔来一股很宽的暗流：只推速度、不上色。它的半径是雨滴的十倍量级，
     会把整片已经存在的墨迹缓慢带起来（lusion 那种"背景自己在呼吸"的来源）。 */
  var currentTimer = 2400;
  function spawnCurrent() {
    var x = 0.25 + Math.random() * 0.5;
    var y = 0.25 + Math.random() * 0.5;
    velocitySplat(
      x, y,
      (Math.random() - 0.5) * 140,
      (Math.random() - 0.5) * 140,
      0.025 + Math.random() * 0.025
    );
  }

  /* ------------------------------------------------------------------ 步进 */
  var time = 0;
  var lastTime = performance.now();

  function step(dt) {
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    /* 涡量 */
    curlProgram.bind();
    gl.uniform2f(curlProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(curlProgram.uniforms.uVelocity, velocity.read.attach(0));
    blit(curl);

    vorticityProgram.bind();
    gl.uniform2f(vorticityProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(vorticityProgram.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(vorticityProgram.uniforms.uCurl, curl.attach(1));
    gl.uniform1f(vorticityProgram.uniforms.curl, config.CURL);
    gl.uniform1f(vorticityProgram.uniforms.dt, dt);
    blit(velocity.write);
    velocity.swap();

    /* 散度 */
    divergenceProgram.bind();
    gl.uniform2f(divergenceProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(divergenceProgram.uniforms.uVelocity, velocity.read.attach(0));
    blit(divergence);

    /* 压力：先按 PRESSURE 衰减上一次的解，再做 Jacobi 迭代 */
    clearProgram.bind();
    gl.uniform1i(clearProgram.uniforms.uTexture, pressure.read.attach(0));
    gl.uniform1f(clearProgram.uniforms.value, config.PRESSURE);
    blit(pressure.write);
    pressure.swap();

    pressureProgram.bind();
    gl.uniform2f(pressureProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(pressureProgram.uniforms.uDivergence, divergence.attach(0));
    for (var i = 0; i < config.PRESSURE_ITERATIONS; i++) {
      gl.uniform1i(pressureProgram.uniforms.uPressure, pressure.read.attach(1));
      blit(pressure.write);
      pressure.swap();
    }

    /* 减去压力梯度，速度场回到无散状态 */
    gradientSubtractProgram.bind();
    gl.uniform2f(gradientSubtractProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(gradientSubtractProgram.uniforms.uPressure, pressure.read.attach(0));
    gl.uniform1i(gradientSubtractProgram.uniforms.uVelocity, velocity.read.attach(1));
    blit(velocity.write);
    velocity.swap();

    /* 平流（速度场与染料场分别平流） */
    advectionProgram.bind();
    gl.uniform2f(advectionProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    var velocityId = velocity.read.attach(0);
    gl.uniform1i(advectionProgram.uniforms.uVelocity, velocityId);
    gl.uniform1i(advectionProgram.uniforms.uSource, velocityId);
    gl.uniform1f(advectionProgram.uniforms.dt, dt);
    gl.uniform1f(advectionProgram.uniforms.dissipation, 1 / (1 + config.VELOCITY_DISSIPATION * dt));
    blit(velocity.write);
    velocity.swap();

    if (!supportLinearFiltering) {
      gl.uniform2f(advectionProgram.uniforms.texelSize, dye.texelSizeX, dye.texelSizeY);
    }
    gl.uniform1i(advectionProgram.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(advectionProgram.uniforms.uSource, dye.read.attach(1));
    gl.uniform1f(advectionProgram.uniforms.dissipation, 1 / (1 + config.DENSITY_DISSIPATION * dt));
    blit(dye.write);
    dye.swap();
  }

  function render() {
    var palette = palettes[theme];
    displayProgram.bind();
    gl.uniform1i(displayProgram.uniforms.uDye, dye.read.attach(0));
    gl.uniform2f(displayProgram.uniforms.uPointer, lagPointer.x, lagPointer.y);
    gl.uniform1f(displayProgram.uniforms.uTime, time);
    gl.uniform1f(displayProgram.uniforms.uAspect, canvas.width / canvas.height);
    gl.uniform3f(displayProgram.uniforms.uPaper, palette.paper[0], palette.paper[1], palette.paper[2]);
    gl.uniform3f(displayProgram.uniforms.uHalo, palette.halo[0], palette.halo[1], palette.halo[2]);
    gl.uniform1f(displayProgram.uniforms.uDark, palette.dark);
    gl.uniform1f(displayProgram.uniforms.uOpacity, palette.opacity);
    blit(null);
  }

  function frame() {
    var now = performance.now();
    var dt = Math.min((now - lastTime) / 1000, 0.016666);
    lastTime = now;
    time += dt;

    /* 指针光晕延迟跟随（lusion 那种「灯比手慢半拍」的质感） */
    lagPointer.x += (pointer.x - lagPointer.x) * Math.min(1, dt * 7.5);
    lagPointer.y += (pointer.y - lagPointer.y) * Math.min(1, dt * 7.5);

    /* 鼠标速度：每帧累积的位移换成一次泼墨 */
    if (pointer.moved) {
      var speed = Math.sqrt(pointer.dx * pointer.dx + pointer.dy * pointer.dy);
      /* 阈值 0.0008：鼠标几乎没动时不加颜料（光晕照常跟随），
         避免"停在原地微抖"也一帧一帧地往同一点叠墨。 */
      if (speed > 0.0008) {
        var c = colorForSplat(speed);
        var radius = 0.0011 + Math.min(speed * (isCoarse ? 0.016 : 0.024), isCoarse ? 0.0018 : 0.0022);
        splat(pointer.x, pointer.y, pointer.dx * config.SPLAT_FORCE, pointer.dy * config.SPLAT_FORCE, c, radius, isCoarse ? 0.09 : 0.12);
        pointer.moved = false;
        pointer.dx = 0;
        pointer.dy = 0;
      }
    }

    /* 环境动效只在鼠标停手 1.7s 后启动，避免和用户操作抢戏；
       雨滴负责添新墨，暗流负责让旧墨继续漂。 */
    if (now - lastMoveTime > 1700) {
      dropTimer -= dt * 1000;
      if (dropTimer <= 0) {
        spawnDrop();
        if (Math.random() < 0.28) spawnDrop();
        dropTimer = 900 + Math.random() * 1400;
      }
      currentTimer -= dt * 1000;
      if (currentTimer <= 0) {
        spawnCurrent();
        currentTimer = 2600 + Math.random() * 2600;
      }
    }

    step(dt);
    render();

    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ 启动 */
  resizeCanvas();
  initFramebuffers();
  seed(14, 0.55);
  canvas.classList.remove('is-static');
  lastTime = performance.now();
  requestAnimationFrame(frame);

  window.addEventListener('resize', handleResize, { passive: true });
  window.addEventListener('orientationchange', handleResize, { passive: true });

  /* 页面进入后台再回来时，不要把停摆期间的时间一次性补进模拟 */
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) lastTime = performance.now();
  });
})();
