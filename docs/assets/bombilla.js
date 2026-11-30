(function () {
  'use strict';
  // 3D light bulb (plain WebGL). Its brightness follows the yearly cost shown by the calculator.
  var box = document.querySelector('.bulb');
  if (!box || !window.requestAnimationFrame) return;
  var canvas = box.querySelector('canvas'), label = box.querySelector('[data-bulb]');
  var form = document.querySelector('form.calc');
  var target = 0.6, power = 0.6;

  function readCost() {
    if (!form) return;
    var v = parseFloat(form.getAttribute('data-ano'));
    if (!isFinite(v) || v < 0) v = 0;
    target = Math.min(1, Math.log(1 + v) / Math.log(301));
    box.style.setProperty('--p', target.toFixed(3));
    var out = form.querySelector('[data-out="ano"]');
    if (label && out) label.textContent = out.textContent;
  }
  readCost();
  document.addEventListener('vm:calc', function () { readCost(); if (wake) wake(); });

  var wake = null, still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var conn = navigator.connection || {};
  if (conn.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2)) return; // keep the static picture

  function start() {
    var gl = canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!gl) return;

    var VS = 'attribute vec3 p;attribute vec3 n;uniform mat4 M;uniform float A;varying vec3 N;varying vec3 V;' +
      'void main(){vec4 w=M*vec4(p,1.);N=mat3(M)*n;V=w.xyz;float z=w.z-6.2;' +
      'gl_Position=vec4(w.x*3.35/A,w.y*3.35,(-z*1.02)-.202,-z);}';
    var FS = 'precision mediump float;varying vec3 N;varying vec3 V;uniform float K;uniform float W;' +
      'void main(){vec3 e=normalize(vec3(0.,0.,6.2)-V);vec3 n=normalize(N);if(dot(n,e)<0.)n=-n;' +
      'vec3 l=normalize(vec3(-.5,.8,.75));float d=max(dot(n,l),0.);float f=1.-max(dot(n,e),0.);' +
      'vec3 h=normalize(l+e);float s=max(dot(n,h),0.);vec3 warm=mix(vec3(1.,.9,.45),vec3(1.,.73,.14),W);' +
      'if(K<.5){vec3 c=vec3(.55,.6,.7)*(.35+.75*d)+pow(s,28.)*.8+warm*W*.28*max(n.y+.4,0.)+f*f*.2;gl_FragColor=vec4(min(c,1.),1.);}' +
      'else if(K<1.5){vec3 c=vec3(.1,.11,.15)*(.5+d)+pow(s,20.)*.3;gl_FragColor=vec4(c,1.);}' +
      'else if(K<2.5){vec3 c=mix(vec3(.45,.4,.4),mix(warm,vec3(1.,.98,.85),.7),min(1.,W*1.5+.1));gl_FragColor=vec4(c,1.);}' +
      'else{float g=W*.9*pow(1.-f,1.15);float r=.06+.42*pow(f,2.2);float sp=pow(s,70.)*.95;' +
      'vec3 c=vec3(.86,.93,1.)*r+warm*g+vec3(sp);float a=clamp(r+g+sp,0.,1.);gl_FragColor=vec4(min(c,vec3(a)),a);}}';
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
    var v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, FS);
    if (!v || !f) return;
    var pr = gl.createProgram();
    gl.attachShader(pr, v); gl.attachShader(pr, f);
    gl.bindAttribLocation(pr, 0, 'p'); gl.bindAttribLocation(pr, 1, 'n');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    var uM = gl.getUniformLocation(pr, 'M'), uA = gl.getUniformLocation(pr, 'A'), uK = gl.getUniformLocation(pr, 'K'), uW = gl.getUniformLocation(pr, 'W');

    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function unit(a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
    // Surface from fn(u, w) with u, w in 0..1; normals by finite differences.
    function mesh(fn, nu, nw) {
      var data = [], idx = [], e = 0.002, i, j;
      for (i = 0; i <= nu; i++) for (j = 0; j <= nw; j++) {
        var u = i / nu, w = j / nw, un = Math.min(Math.max(u, 0.004), 0.996);
        var pt = fn(u, w);
        var n = unit(cross(sub(fn(un, w + e), fn(un, w - e)), sub(fn(un + e, w), fn(un - e, w))));
        data.push(pt[0], pt[1], pt[2], n[0], n[1], n[2]);
      }
      for (i = 0; i < nu; i++) for (j = 0; j < nw; j++) {
        var a = i * (nw + 1) + j, b = a + nw + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
      var vb = gl.createBuffer(), ib = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      return { vb: vb, ib: ib, n: idx.length };
    }
    function lathe(profile) {
      return function (u, w) { var t = w * Math.PI * 2, q = profile(u, t); return [q[0] * Math.cos(t), q[1], q[0] * Math.sin(t)]; };
    }
    function glass(u) {
      if (u < 0.75) { var a = u / 0.75 * 2.2; return [0.95 * Math.sin(a), 0.35 + 0.95 * Math.cos(a)]; }
      var t = (u - 0.75) / 0.25, m = 1 - t;
      function bz(p0, p1, p2, p3) { return m * m * m * p0 + 3 * m * m * t * p1 + 3 * m * t * t * p2 + t * t * t * p3; }
      return [bz(0.768, 0.562, 0.38, 0.36), bz(-0.209, -0.492, -0.55, -0.8)];
    }
    function screw(u, t) {
      var edge = Math.min(1, Math.min(u, 1 - u) * 8);
      return [0.37 + 0.035 * edge * Math.cos(u * Math.PI * 8 + t), -0.76 - 0.6 * u];
    }
    function tube(curve, rad) {
      return function (u, w) {
        var c = curve(u), tg = unit(sub(curve(u + 0.001), curve(u - 0.001)));
        var s = unit(cross(tg, Math.abs(tg[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(tg, s), t = w * Math.PI * 2;
        return [0, 1, 2].map(function (k) { return c[k] + rad * (s[k] * Math.cos(t) + b[k] * Math.sin(t)); });
      };
    }
    function coil(u) {
      var t = u * Math.PI * 2 * 11;
      return [-0.34 + 0.68 * u, 0.32 + 0.09 * Math.sin(u * Math.PI) + 0.055 * Math.sin(t), 0.055 * Math.cos(t)];
    }
    function wire(k) { return function (u) { return [k * (0.13 + 0.21 * u * u), -0.78 + 1.1 * u, 0]; }; }

    var parts = [
      [mesh(lathe(screw), 64, 40), 0],
      [mesh(lathe(function (u) { return [0.36 - 0.22 * u, -1.35 - 0.14 * u]; }), 4, 32), 1],
      [mesh(lathe(function (u) { return [0.14 * Math.cos(u * Math.PI / 2), -1.49 - 0.06 * Math.sin(u * Math.PI / 2)]; }), 8, 24), 0],
      [mesh(tube(wire(1), 0.016), 20, 6), 1],
      [mesh(tube(wire(-1), 0.016), 20, 6), 1],
      [mesh(tube(coil, 0.02), 320, 6), 2]
    ];
    var shell = mesh(lathe(glass), 56, 56);

    function draw(part, kind) {
      gl.uniform1f(uK, kind);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.ib);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.drawElements(gl.TRIANGLES, part.n, gl.UNSIGNED_SHORT, 0);
    }
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);

    var ry = 0.5, rx = 0.12, tx = 0, ty = 0, spin = 0, drag = null, raf = 0, last = 0, seen = true, lost = false;
    function size() {
      var dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.5 : 2);
      var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h); gl.uniform1f(uA, w / Math.max(1, h));
    }
    function frame(now) {
      raf = 0;
      if (lost) return;
      var dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      if (still) power = target;
      else {
        power += (target - power) * Math.min(1, dt * 4);
        if (!drag) { spin *= Math.pow(0.08, dt); ry += dt * (0.45 + spin); rx += (0.12 - rx) * Math.min(1, dt * 2); }
      }
      var a = ry + tx * 0.5, b = rx + ty * 0.3, lean = -0.16 + tx * 0.12;
      var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cl = Math.cos(lean), sl = Math.sin(lean);
      // Rz(lean) * Rx(b) * Ry(a), column-major, shifted up a little to centre the bulb
      var m10 = sb * sa, m12 = -sb * ca, m20 = -cb * sa, m22 = cb * ca;
      gl.uniformMatrix4fv(uM, false, new Float32Array([
        cl * ca - sl * m10, sl * ca + cl * m10, m20, 0,
        -sl * cb, cl * cb, sb, 0,
        cl * sa - sl * m12, sl * sa + cl * m12, m22, 0,
        0, 0.1, 0, 1]));
      size();
      gl.uniform1f(uW, power);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      parts.forEach(function (q) { draw(q[0], q[1]); });
      gl.enable(gl.BLEND); gl.depthMask(false); gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT); draw(shell, 3);
      gl.cullFace(gl.BACK); draw(shell, 3);
      if (!still) wake();
    }
    wake = function () { if (!raf && seen && !document.hidden && !lost) raf = requestAnimationFrame(frame); };

    var hero = box.closest('.hero') || box;
    if (!still) hero.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || drag) return;
      var r = box.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / 500));
      ty = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / 400));
    });
    canvas.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      ry += dx * 0.012; rx = Math.max(-0.7, Math.min(0.7, rx + dy * 0.008));
      spin = Math.max(-8, Math.min(8, dx * 0.5)); drag = { x: e.clientX, y: e.clientY };
      if (still) wake();
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { canvas.addEventListener(t, function () { drag = null; }); });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; box.classList.remove('on'); });
    document.addEventListener('visibilitychange', function () { wake(); });
    window.addEventListener('resize', function () { wake(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { seen = en[en.length - 1].isIntersecting; wake(); }).observe(box);
    box.classList.add('on');
    wake();
  }
  function idle() { if (window.requestIdleCallback) requestIdleCallback(start, { timeout: 2500 }); else setTimeout(start, 300); }
  if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle);
})();
