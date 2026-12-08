/* Cube Train — app logic.
 * Single source of truth: `cubeState` (CubeCore state object).
 * 3D view, trainer demos and solver Play all read/write it.
 * No external requests. Works offline.
 */
(function () {
  'use strict';

  /* ---------- guards ---------- */
  var hasCore = typeof window.CubeCore !== 'undefined';
  var hasThree = typeof window.THREE !== 'undefined';
  var errBanner = document.getElementById('core-error');
  if (!hasCore && errBanner) errBanner.hidden = false;
  if (!hasThree && errBanner) {
    errBanner.hidden = false;
    errBanner.textContent = '⚠️ 3D အင်ဂျင် (three.min.js) မတွေ့ပါ။ ဖိုင်ကို ပြန်စစ်ပေးပါ။';
  }

  function safeCore(fn, fallback) {
    if (!hasCore) return fallback;
    try { return fn(); } catch (e) { console.warn('CubeCore error:', e); return fallback; }
  }

  /* ---------- shared cube state ---------- */
  var COLOURS = { W: '#FFFFFF', Y: '#FFD500', G: '#009E60', B: '#0051BA', R: '#C41E3A', O: '#FF5800' };
  var CYCLE = ['W', 'G', 'R', 'B', 'O', 'Y'];
  var FACE_CENTRE = { U: 'W', D: 'Y', F: 'G', B: 'B', L: 'O', R: 'R' };

  function solvedNet() {
    var net = {};
    Object.keys(FACE_CENTRE).forEach(function (f) {
      net[f] = new Array(9).fill(FACE_CENTRE[f]);
    });
    return net;
  }

  var cubeState = safeCore(function () { return window.CubeCore.createSolved(); }, null);
  var historyArr = [];

  /* ---------- tabs ---------- */
  var currentTab = 'cube';
  var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));
  function switchTab(id) {
    currentTab = id;
    tabBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.tab === id); });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'tab-' + id);
    });
    if (id === 'cube') resizeRenderer();
  }
  tabBtns.forEach(function (b) {
    b.addEventListener('click', function () { switchTab(b.dataset.tab); });
  });

  /* ---------- move glosses (Burmese) ---------- */
  var FACE_MY = { U: 'အပေါ်', D: 'အောက်', F: 'အရှေ့', B: 'အနောက်', L: 'ဘယ်', R: 'ညာ' };
  function tokenize(movesStr) {
    if (!movesStr) return [];
    var m = movesStr.match(/[UDLRFBx]['2]?/g);
    return m || [];
  }
  function glossToken(tok) {
    if (tok === 'x2') return 'x2 — တုံးတစ်ခုလုံး ၁၈၀° လှည့် (အပေါ်နဲ့အောက် လဲလှယ်)';
    var face = FACE_MY[tok[0]] || tok[0];
    var suf = tok.slice(1);
    var dir = suf === "'" ? 'ဘယ်ဘက်လှည့်' : (suf === '2' ? '၂ ခါလှည့်' : 'ညာဘက်လှည့်');
    return tok + ' — ' + face + ' ' + dir;
  }
  function glossMoves(movesStr) {
    return tokenize(movesStr).map(glossToken).join(' · ');
  }

  /* ================================================================
   * 3D CUBE — high quality
   * Rounded cubies: ExtrudeGeometry over a rounded-rect shape with
   * bevel (RoundedBoxGeometry does NOT exist in r128 core).
   * Glossy stickers: MeshPhysicalMaterial, clearcoat 1, low roughness,
   * exact Rubik's colours converted sRGB -> linear so the hex values
   * render true with sRGB output encoding.
   * Shadows: PCFSoftShadowMap, key light casts, ShadowMaterial ground.
   * Lights: hemisphere + key + cool fill + rim.
   * ================================================================ */
  var renderer, scene, camera, cubeGroup, groundMesh;
  var orbit = { theta: -0.65, phi: 1.08, radius: 7.6 };
  var bodyGeo, stickerGeo, bodyMat, stickerMats = {};
  var animating = false;

  function srgb(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  function roundedRectShape(w, h, r) {
    var s = new THREE.Shape();
    var x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  function buildSharedGeometries() {
    // Cubie body: 0.86 rounded-rect extruded 0.86 with 0.04 bevel
    // -> 0.94 cube with soft rounded edges on every side.
    bodyGeo = new THREE.ExtrudeGeometry(roundedRectShape(0.86, 0.86, 0.14), {
      depth: 0.86, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04,
      bevelSegments: 3, curveSegments: 8
    });
    bodyGeo.translate(0, 0, -0.43); // centre on origin; outer face at +/-0.47
    // Sticker: rounded-rect plate, sits just proud of the body face.
    stickerGeo = new THREE.ShapeGeometry(roundedRectShape(0.80, 0.80, 0.10));
    bodyMat = new THREE.MeshPhysicalMaterial({
      color: srgb(0x181818), roughness: 0.32, metalness: 0.05,
      clearcoat: 0.6, clearcoatRoughness: 0.25
    });
    Object.keys(COLOURS).forEach(function (letter) {
      stickerMats[letter] = new THREE.MeshPhysicalMaterial({
        color: srgb(COLOURS[letter]), roughness: 0.14, metalness: 0.0,
        clearcoat: 1.0, clearcoatRoughness: 0.08
      });
    });
  }

  function initThree() {
    var container = document.getElementById('cube-canvas');
    if (!container || !hasThree) return;

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); // phone perf cap
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);

    // --- lights: key + fill + rim + hemisphere, so faces have depth ---
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7fb8, 0.55));

    var key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(5, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -4.5; key.shadow.camera.right = 4.5;
    key.shadow.camera.top = 4.5; key.shadow.camera.bottom = -4.5;
    key.shadow.camera.near = 1; key.shadow.camera.far = 25;
    key.shadow.bias = -0.0004;
    scene.add(key);

    var fill = new THREE.DirectionalLight(0xdfe8ff, 0.35);
    fill.position.set(-6, 3, -5);
    scene.add(fill);

    var rim = new THREE.DirectionalLight(0xffffff, 0.5);
    rim.position.set(-2, 5, -8);
    scene.add(rim);

    // --- soft shadow ground (invisible except for the shadow) ---
    groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.ShadowMaterial({ opacity: 0.22 })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -2.4;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    cubeGroup = new THREE.Group();
    scene.add(cubeGroup);

    buildSharedGeometries();
    if (cubeState) buildCubeFromState(cubeState);
    else buildCubeFromNet(solvedNet());

    bindOrbitAndFlick(renderer.domElement);
    resizeRenderer();
    window.addEventListener('resize', resizeRenderer);

    (function loop() {
      requestAnimationFrame(loop);
      updateCamera();
      if (timerRunning) updateTimerText();
      renderer.render(scene, camera);
    })();
  }

  function updateCamera() {
    var sp = Math.sin(orbit.phi), r = orbit.radius;
    camera.position.set(
      r * sp * Math.sin(orbit.theta),
      r * Math.cos(orbit.phi),
      r * sp * Math.cos(orbit.theta)
    );
    camera.lookAt(0, 0, 0);
  }

  function resizeRenderer() {
    if (!renderer) return;
    var container = document.getElementById('cube-canvas');
    var w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    // Fix (2026-12-08, phone-proven): the old call passed `false`
    // (updateStyle), so the canvas kept its DRAWING-BUFFER size as its
    // CSS size — on a DPR>1 phone it rendered 2x too big, cropped on
    // every side and covering the hint text. `true` sets the CSS size
    // to w x h while the buffer stays at w x DPR for crispness.
    renderer.setSize(w, h, true);
    camera.aspect = w / h;
    // Narrow/portrait container: pull the camera back so the whole
    // cube (max projected width ~4.2 units incl. turns) stays in frame.
    orbit.radius = camera.aspect >= 1 ? 7.6 : Math.min(9.5, 7.6 / camera.aspect);
    camera.updateProjectionMatrix();
  }

  // Face sticker placement on a cubie (offset 0.473 = just above the 0.47 face).
  // Net indices use the standard unfolded-net convention (row-major 0-8):
  // U row 0 = B edge, F row 0 = U edge, D row 0 = F edge,
  // B col 0 = R edge, L col 0 = B edge, R col 0 = F edge.
  var STICKER_FACES = [
    { axis: 'x', v: 1,  face: 'R', pos: [0.473, 0, 0],    rot: [0, Math.PI / 2, 0],  idx: function (x, y, z) { return (1 - y) * 3 + (z + 1); } },
    { axis: 'x', v: -1, face: 'L', pos: [-0.473, 0, 0],   rot: [0, -Math.PI / 2, 0], idx: function (x, y, z) { return (1 - y) * 3 + (1 - z); } },
    { axis: 'y', v: 1,  face: 'U', pos: [0, 0.473, 0],    rot: [-Math.PI / 2, 0, 0], idx: function (x, y, z) { return (z + 1) * 3 + (x + 1); } },
    { axis: 'y', v: -1, face: 'D', pos: [0, -0.473, 0],   rot: [Math.PI / 2, 0, 0],  idx: function (x, y, z) { return (1 - z) * 3 + (x + 1); } },
    { axis: 'z', v: 1,  face: 'F', pos: [0, 0, 0.473],    rot: [0, 0, 0],            idx: function (x, y, z) { return (1 - y) * 3 + (x + 1); } },
    { axis: 'z', v: -1, face: 'B', pos: [0, 0, -0.473],   rot: [0, Math.PI, 0],      idx: function (x, y, z) { return (1 - y) * 3 + (1 - x); } }
  ];

  function buildCubeFromNet(net) {
    if (!cubeGroup) return;
    while (cubeGroup.children.length) cubeGroup.remove(cubeGroup.children[0]);
    for (var x = -1; x <= 1; x++) for (var y = -1; y <= 1; y++) for (var z = -1; z <= 1; z++) {
      if (x === 0 && y === 0 && z === 0) continue; // 26 visible cubies, no core
      var cubie = new THREE.Group();
      cubie.position.set(x, y, z);
      cubie.userData.isCubie = true;
      var body = new THREE.Mesh(bodyGeo, bodyMat);
      body.castShadow = true; body.receiveShadow = true;
      cubie.add(body);
      STICKER_FACES.forEach(function (sf) {
        var coord = sf.axis === 'x' ? x : (sf.axis === 'y' ? y : z);
        if (coord !== sf.v) return;
        var letter = net[sf.face][sf.idx(x, y, z)];
        var st = new THREE.Mesh(stickerGeo, stickerMats[letter] || stickerMats.W);
        st.position.set(sf.pos[0], sf.pos[1], sf.pos[2]);
        st.rotation.set(sf.rot[0], sf.rot[1], sf.rot[2]);
        cubie.add(st);
      });
      cubeGroup.add(cubie);
    }
  }

  function buildCubeFromState(state) {
    var net = safeCore(function () { return window.CubeCore.netOf(state); }, solvedNet());
    buildCubeFromNet(net || solvedNet());
  }

  function snapCubie(c) {
    c.position.set(Math.round(c.position.x), Math.round(c.position.y), Math.round(c.position.z));
    var e = new THREE.Euler().setFromQuaternion(c.quaternion);
    var q = Math.PI / 2;
    e.x = Math.round(e.x / q) * q; e.y = Math.round(e.y / q) * q; e.z = Math.round(e.z / q) * q;
    c.quaternion.setFromEuler(e);
  }

  /* --- smooth eased turn animation (~180ms, 220ms for double turns) --- */
  function easeInOutCubic(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function tween(duration, onUpdate) {
    return new Promise(function (resolve) {
      var t0 = performance.now();
      function frame(now) {
        var p = Math.min(1, (now - t0) / duration);
        onUpdate(easeInOutCubic(p));
        if (p < 1) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });
  }

  var MOVE_AXIS = { U: 'y', D: 'y', R: 'x', L: 'x', F: 'z', B: 'z' };
  var MOVE_LAYER = { U: 1, D: -1, R: 1, L: -1, F: 1, B: -1 };
  // Clockwise as seen facing that face (three.js right-hand rule):
  // U -90 about Y, D +90, R -90 about X, L +90, F -90 about Z, B +90.
  var MOVE_DEG = { U: -90, D: 90, R: -90, L: 90, F: -90, B: 90 };

  function animateMove(mv) {
    if (!cubeGroup) return Promise.resolve();
    // x2 — rotate the whole cube 180° about X (the solver flips the cube
    // over between layers; the logic state flips via CubeCore.flipX2).
    if (mv === 'x2') {
      var pivot = new THREE.Group();
      cubeGroup.add(pivot);
      var all = cubeGroup.children.filter(function (c) { return c.userData.isCubie; });
      all.forEach(function (c) { pivot.attach(c); });
      animating = true;
      return tween(220, function (e) { pivot.rotation.x = Math.PI * e; })
        .then(function () {
          pivot.updateMatrixWorld(true);
          all.forEach(function (c) { cubeGroup.attach(c); snapCubie(c); });
          cubeGroup.remove(pivot);
          animating = false;
          if (hasCore && cubeState) {
            var ns = safeCore(function () { return window.CubeCore.flipX2(cubeState); }, null);
            if (ns) cubeState = ns;
          }
          historyArr.push(mv);
          if (historyArr.length > 60) historyArr = historyArr.slice(-60);
          updateHistoryUI();
        });
    }
    var face = mv[0], suffix = mv.slice(1);
    var axis = MOVE_AXIS[face], layer = MOVE_LAYER[face];
    var deg = MOVE_DEG[face];
    if (suffix === "'") deg = -deg; else if (suffix === '2') deg = 180;
    var rad = deg * Math.PI / 180;

    var pivot = new THREE.Group();
    cubeGroup.add(pivot);
    var members = cubeGroup.children.filter(function (c) {
      return c.userData.isCubie && Math.round(c.position[axis]) === layer;
    });
    members.forEach(function (c) { pivot.attach(c); });

    animating = true;
    return tween(suffix === '2' ? 220 : 180, function (e) { pivot.rotation[axis] = rad * e; })
      .then(function () {
        pivot.updateMatrixWorld(true);
        members.forEach(function (c) { cubeGroup.attach(c); snapCubie(c); });
        cubeGroup.remove(pivot);
        animating = false;
        if (hasCore && cubeState) {
          var ns = safeCore(function () { return window.CubeCore.move(cubeState, mv); }, null);
          if (ns) cubeState = ns;
        }
        historyArr.push(mv);
        if (historyArr.length > 60) historyArr = historyArr.slice(-60);
        updateHistoryUI();
      });
  }

  // Serial move queue — turns never overlap. Accepts a string or a token array.
  var moveChain = Promise.resolve();
  function queueMoves(movesStr) {
    var tokens = Array.isArray(movesStr) ? movesStr.slice() : tokenize(movesStr);
    tokens.forEach(function (t) { moveChain = moveChain.then(function () { return animateMove(t); }); });
    return moveChain;
  }

  /* --- drag to orbit; quick flick turns a face --- */
  function bindOrbitAndFlick(el) {
    var startX = 0, startY = 0, startT = 0, startTheta = 0, startPhi = 0, dragging = false;
    el.addEventListener('pointerdown', function (e) {
      dragging = true;
      startX = e.clientX; startY = e.clientY; startT = performance.now();
      startTheta = orbit.theta; startPhi = orbit.phi;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      orbit.theta = startTheta - (e.clientX - startX) * 0.005;
      orbit.phi = Math.min(2.9, Math.max(0.15, startPhi - (e.clientY - startY) * 0.005));
    });
    function endGesture(e) {
      if (!dragging) return;
      dragging = false;
      var dx = e.clientX - startX, dy = e.clientY - startY;
      var dt = performance.now() - startT;
      var dist = Math.hypot(dx, dy);
      if (dt < 280 && dist > 60 && hasCore) {
        orbit.theta = startTheta; orbit.phi = startPhi; // undo the flick's orbit
        var mv;
        if (Math.abs(dx) > Math.abs(dy)) mv = dx > 0 ? "U'" : 'U';
        else mv = dy < 0 ? 'R' : "R'";
        queueMoves(mv);
      }
    }
    el.addEventListener('pointerup', endGesture);
    el.addEventListener('pointercancel', function () { dragging = false; });
  }

  /* ---------- cube tab UI ---------- */
  var historyEl = document.getElementById('move-history');
  var solvedBadge = document.getElementById('solved-badge');
  function updateHistoryUI() {
    if (historyEl) historyEl.textContent = historyArr.length ? historyArr.slice(-30).join(' ') : '—';
    if (solvedBadge) {
      var solved = hasCore && cubeState && safeCore(function () { return window.CubeCore.isSolved(cubeState); }, false);
      solvedBadge.hidden = !solved;
    }
  }
  document.querySelectorAll('#move-grid button').forEach(function (b) {
    b.addEventListener('click', function () { if (hasCore) queueMoves(b.dataset.mv); });
  });
  document.getElementById('btn-scramble').addEventListener('click', function () {
    if (!hasCore) return;
    var scr = safeCore(function () { return window.CubeCore.scramble(20); }, '');
    if (scr) queueMoves(scr);
  });
  document.getElementById('btn-reset').addEventListener('click', function () {
    if (!hasCore) return;
    moveChain.then(function () {
      cubeState = safeCore(function () { return window.CubeCore.createSolved(); }, cubeState);
      buildCubeFromState(cubeState);
      historyArr = [];
      updateHistoryUI();
    });
  });

  /* ---------- trainer ---------- */
  var STEPS = [
    { n: 1, title: 'အဖြူ Cross', desc: 'အဖြူအလယ်ကို အပေါ်မှာထားပါ။ အဖြူအစွန်းအကွက်တွေကို အလယ်အရောင်နဲ့ ကိုက်အောင် ရွှေ့ပါ။ သေချာတဲ့ အယ်လဂိုရီသမ် မရှိပါ — ကိုယ်တိုင် စဉ်းစားပြီး လုပ်ကြည့်ပါ။', algs: [], demoCross: true },
    { n: 2, title: 'အဖြူ ထောင့်', desc: 'အဖြူထောင့်ကို အောက်ညာဘက်မှာ ထားပြီး ဒီအယ်လဂိုရီသမ်နဲ့ အပေါ်တက်အောင် လုပ်ပါ။ ၄ ထောင့်လုံး ပြီးအောင် ထပ်လုပ်ပါ။', algs: [{ moves: "R' D' R D" }] },
    { n: 3, title: 'အလယ်အလွှာ', desc: 'အပေါ်မျက်နှာက အစွန်းအကွက်ကို သွားရမယ့် ဘက်ကို ကြည့်ပြီး ရွေးပါ — ညာဘက်သွားရင် ညာအယ်လဂိုရီသမ်၊ ဘယ်ဘက်သွားရင် ဘယ်အယ်လဂိုရီသမ်။', algs: [{ moves: "U R U' R' U' F' U F", label: 'ညာဘက်' }, { moves: "U' L' U L U F U' F'", label: 'ဘယ်ဘက်' }] },
    { n: 4, title: 'အဝါ Cross', desc: 'အပေါ်မျက်နှာမှာ အဝါအကွက်တွေ ကြည့်ပါ။ အဝါ cross ဖြစ်အောင် ဒီအယ်လဂိုရီသမ်ကို ထပ်ခါထပ်ခါ လုပ်ပါ။', algs: [{ moves: "F R U R' U' F'" }] },
    { n: 5, title: 'အဝါ အစွန်း', desc: 'အဝါ cross ပြီးရင် အစွန်းအကွက်တွေကို နေရာမှန်အောင် လဲလှယ်ပါ။', algs: [{ moves: "R U R' U R U2 R'" }] },
    { n: 6, title: 'အဝါ ထောင့် နေရာ', desc: 'အဝါထောင့်တွေ နေရာမှန်အောင် လဲပါ။ ထောင့်တွေ နေရာမှန်ပြီဆိုရင် နောက်အဆင့်ကို သွားပါ။', algs: [{ moves: "U R U' L' U R' U' L" }] },
    { n: 7, title: 'အဝါ ထောင့် လှည့်', desc: 'ထောင့်တစ်ခု အရောင်မှန်အောင် လှည့်ပါ။ ပြီးရင် အပေါ်မျက်နှာကို လှည့်ပြီး နောက်ထောင့်ကို ဆက်လုပ်ပါ — အလယ်အလွှာ မပျက်ပါဘူး။', algs: [{ moves: "R' D' R D" }] }
  ];

  function renderTrainer() {
    var wrap = document.getElementById('trainer-steps');
    if (!wrap) return;
    STEPS.forEach(function (st) {
      var card = document.createElement('div');
      card.className = 'step-card';
      var h = '<h3><span class="step-num">' + st.n + '</span>' + st.title + '</h3>';
      h += '<p class="step-desc">' + st.desc + '</p>';
      if (st.algs.length) {
        st.algs.forEach(function (alg) {
          h += '<div class="alg-box"><div class="alg-moves">' + alg.moves + '</div>' +
            '<div class="alg-gloss">' + glossMoves(alg.moves) + '</div></div>';
        });
      } else {
        h += '<p class="no-alg">ဒီအဆင့်မှာ အယ်လဂိုရီသမ် မရှိပါ — လက်တွေ့ စဉ်းစားပြီး လုပ်ပါ။</p>';
      }
      card.innerHTML = h;
      if (st.demoCross) {
        var b = document.createElement('button');
        b.className = 'btn primary try-btn';
        b.textContent = '🧊 ကျူ့ဘ်ပေါ် စမ်းကြည့် (Cross)';
        b.addEventListener('click', function () {
          if (!hasCore) return;
          var res = safeCore(function () { return window.CubeCore.solve(cubeState); }, null);
          if (res && res.ok && res.steps && res.steps[0] && res.steps[0].moves) {
            switchTab('cube');
            queueMoves(res.steps[0].moves);
          }
        });
        card.appendChild(b);
      } else {
        st.algs.forEach(function (alg) {
          var b2 = document.createElement('button');
          b2.className = 'btn primary try-btn';
          b2.style.marginTop = '6px';
          b2.textContent = '🧊 ကျူ့ဘ်ပေါ် စမ်းကြည့်' + (alg.label ? ' (' + alg.label + ')' : '');
          b2.addEventListener('click', function () {
            if (!hasCore) return;
            switchTab('cube');
            queueMoves(alg.moves);
          });
          card.appendChild(b2);
        });
      }
      wrap.appendChild(card);
    });
  }

  /* ---------- solver (unfolded net) ---------- */
  var net = solvedNet();
  var lastSolutionMoves = '';
  var NET_LAYOUT = [
    { face: 'U', r: 0, c: 1 }, { face: 'L', r: 1, c: 0 }, { face: 'F', r: 1, c: 1 },
    { face: 'R', r: 1, c: 2 }, { face: 'B', r: 1, c: 3 }, { face: 'D', r: 2, c: 1 }
  ];

  function renderNet() {
    var wrap = document.getElementById('net-wrap');
    if (!wrap) return;
    wrap.innerHTML = '';
    var grid = document.createElement('div');
    grid.className = 'net-grid';
    NET_LAYOUT.forEach(function (lay) {
      for (var i = 0; i < 9; i++) {
        (function (face, i) {
          var cell = document.createElement('button');
          cell.className = 'net-cell';
          cell.style.gridColumn = (lay.c * 3 + (i % 3) + 1);
          cell.style.gridRow = (lay.r * 3 + Math.floor(i / 3) + 1);
          var letter = net[face][i];
          cell.style.background = COLOURS[letter];
          if (i === 4) {
            cell.classList.add('locked');
            cell.title = 'အလယ်အကွက် — သော့ခတ်ထားတယ်';
          } else {
            cell.addEventListener('click', function () {
              var cur = CYCLE.indexOf(net[face][i]);
              net[face][i] = CYCLE[(cur + 1) % CYCLE.length];
              renderNet();
            });
          }
          grid.appendChild(cell);
        })(lay.face, i);
      }
    });
    wrap.appendChild(grid);
    updateNetStatus();
  }

  function updateNetStatus() {
    var el = document.getElementById('net-status');
    if (!el || !hasCore) { if (el) el.textContent = 'အခြေအနေ: —'; return; }
    try {
      var st = window.CubeCore.stateFromNet(net);
      var solved = window.CubeCore.isSolved(st);
      el.textContent = solved ? 'အခြေအနေ: ✅ ဖြေရှင်းပြီး!' : 'အခြေအနေ: မဖြေရှင်းရသေးပါ';
      el.className = 'net-status ' + (solved ? 'ok' : 'bad');
    } catch (e) {
      el.textContent = 'အခြေအနေ: အရောင်များ မမှန်ပါ';
      el.className = 'net-status bad';
    }
  }

  document.getElementById('btn-sample').addEventListener('click', function () {
    if (!hasCore) return;
    var scr = safeCore(function () { return window.CubeCore.scramble(20); }, '');
    var st = safeCore(function () {
      return window.CubeCore.applyMoves(window.CubeCore.createSolved(), scr);
    }, null);
    if (st) {
      net = safeCore(function () { return window.CubeCore.netOf(st); }, net);
      document.getElementById('solve-result').innerHTML = '';
      document.getElementById('btn-play-solution').disabled = true;
      renderNet();
    }
  });
  document.getElementById('btn-clear-net').addEventListener('click', function () {
    net = solvedNet();
    lastSolutionMoves = '';
    document.getElementById('solve-result').innerHTML = '';
    document.getElementById('solve-errors').hidden = true;
    document.getElementById('btn-play-solution').disabled = true;
    renderNet();
  });

  document.getElementById('btn-solve').addEventListener('click', function () {
    if (!hasCore) return;
    var errBox = document.getElementById('solve-errors');
    var resBox = document.getElementById('solve-result');
    var playBtn = document.getElementById('btn-play-solution');
    errBox.hidden = true; resBox.innerHTML = '';
    var v = safeCore(function () { return window.CubeCore.validateNet(net); }, null);
    if (!v || !v.ok) {
      errBox.hidden = false;
      errBox.innerHTML = (v && v.errors && v.errors.length ? v.errors : ['အရောင်များ မမှန်ပါ']).map(function (e) { return '• ' + e; }).join('<br>');
      playBtn.disabled = true;
      return;
    }
    var res = safeCore(function () { return window.CubeCore.solve(window.CubeCore.stateFromNet(net)); }, null);
    if (!res || !res.ok) {
      errBox.hidden = false;
      errBox.textContent = 'ဖြေရှင်းချက် ရှာမရပါ — အရောင်တွေ ပြန်စစ်ပေးပါ။';
      playBtn.disabled = true;
      return;
    }
    // CubeCore.solve returns each step's moves as a token array and
    // res.moves as the flat token array; normalise to strings here.
    var html = '';
    (res.steps || []).forEach(function (step) {
      var mvStr = (step.moves || []).join(' ');
      if (!mvStr.trim()) return; // skip already-done steps
      var n = parseInt((step.id || '').replace('step', ''), 10) || 0;
      var stInfo = STEPS[n - 1] || {};
      html += '<div class="solve-step"><h4>' + n + '. ' + (stInfo.title || '') + '</h4>' +
        (stInfo.desc ? '<p class="note">' + stInfo.desc + '</p>' : '') +
        '<div class="moves">' + mvStr + '</div></div>';
    });
    html += '<div class="solve-total">စုစုပေါင်း လှည့်ချက်: ' + (res.moves ? res.moves.length : 0) + '</div>';
    resBox.innerHTML = html;
    lastSolutionMoves = (res.steps || []).map(function (s) { return (s.moves || []).join(' '); })
      .filter(function (m) { return m.trim(); }).join(' ');
    playBtn.disabled = !lastSolutionMoves;
  });

  document.getElementById('btn-play-solution').addEventListener('click', function () {
    if (!hasCore || !lastSolutionMoves) return;
    moveChain.then(function () {
      cubeState = safeCore(function () { return window.CubeCore.stateFromNet(net); }, cubeState);
      buildCubeFromState(cubeState);
      historyArr = [];
      updateHistoryUI();
      switchTab('cube');
      queueMoves(lastSolutionMoves);
    });
  });

  /* ---------- timer ---------- */
  var TIMES_KEY = 'cube-train-times';
  var times = [];
  try { times = JSON.parse(localStorage.getItem(TIMES_KEY) || '[]') || []; } catch (e) { times = []; }
  var timerRunning = false, timerStart = 0;
  var timeEl = document.getElementById('timer-time');
  var stateEl = document.getElementById('timer-state');
  var displayEl = document.getElementById('timer-display');

  function fmtTime(ms) {
    var s = ms / 1000;
    if (s < 60) return s.toFixed(2);
    var m = Math.floor(s / 60);
    return m + ':' + (s % 60).toFixed(2).padStart(5, '0');
  }
  function saveTimes() {
    try { localStorage.setItem(TIMES_KEY, JSON.stringify(times)); } catch (e) {}
  }
  function newTimerScramble() {
    var el = document.getElementById('timer-scramble');
    if (!el) return;
    el.textContent = hasCore ? (safeCore(function () { return window.CubeCore.scramble(20); }, '') || '—') : '—';
  }
  function updateTimerText() {
    if (timerRunning && timeEl) timeEl.textContent = fmtTime(performance.now() - timerStart);
  }
  function renderTimerStats() {
    var best = times.length ? Math.min.apply(null, times) : null;
    var last5 = times.slice(-5);
    var avg5 = last5.length ? last5.reduce(function (a, b) { return a + b; }, 0) / last5.length : null;
    document.getElementById('stat-best').textContent = best === null ? '—' : fmtTime(best);
    document.getElementById('stat-avg5').textContent = avg5 === null ? '—' : fmtTime(avg5);
    document.getElementById('stat-count').textContent = String(times.length);
    var list = document.getElementById('times-list');
    list.innerHTML = '';
    times.slice(-12).reverse().forEach(function (t) {
      var li = document.createElement('li');
      li.innerHTML = '<span>ကြိမ် ' + (times.indexOf(t) + 1) + '</span><b>' + fmtTime(t) + '</b>' +
        (best !== null && t === best ? '<span class="best-tag">🏆 အမြန်ဆုံး</span>' : '');
      list.appendChild(li);
    });
  }
  function toggleTimer() {
    if (timerRunning) {
      timerRunning = false;
      var elapsed = performance.now() - timerStart;
      times.push(Math.round(elapsed));
      saveTimes();
      renderTimerStats();
      displayEl.classList.remove('running');
      stateEl.textContent = 'ပြီးပါပြီ — ထပ်နှိပ်ပြီး စတင်ပါ';
      newTimerScramble();
    } else {
      timerRunning = true;
      timerStart = performance.now();
      displayEl.classList.add('running');
      stateEl.textContent = 'ဖြေနေတယ်… ထပ်နှိပ်ရင် ရပ်မယ်';
    }
  }
  displayEl.addEventListener('click', toggleTimer);
  document.getElementById('btn-new-scramble').addEventListener('click', newTimerScramble);
  document.getElementById('btn-clear-times').addEventListener('click', function () {
    if (confirm('အချိန်မှတ်များ အားလုံး ဖျက်မလား?')) {
      times = []; saveTimes(); renderTimerStats();
      if (timeEl) timeEl.textContent = '0.00';
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.code === 'Space' && currentTab === 'timer') {
      var ae = document.activeElement;
      if (ae === document.body || ae === displayEl) {
        e.preventDefault();
        toggleTimer();
      }
    }
  });

  /* ---------- init ---------- */
  renderTrainer();
  renderNet();
  renderTimerStats();
  newTimerScramble();
  updateHistoryUI();
  if (!hasCore) {
    document.querySelectorAll('#move-grid button, #btn-scramble, #btn-reset, #btn-solve, #btn-play-solution, #btn-sample')
      .forEach(function (b) { b.disabled = true; });
  }
  initThree();

  if ('serviceWorker' in navigator) {
    try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {}
  }
})();
