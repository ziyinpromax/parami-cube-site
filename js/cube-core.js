// cube-core.js — Rubik's Cube logic for Cube Train (no dependencies).
// Works in the browser (window.CubeCore) and in Node (module.exports).
//
// CONVENTION — state is {U:[9], D:[9], F:[9], B:[9], L:[9], R:[9]}, colour
// letters W Y G B R O (U=white, D=yellow, F=green, B=blue, R=red, L=orange).
// Each face array is row-major (0 1 2 / 3 4 5 / 6 7 8) in the unfolded-net
// convention: each face viewed with U toward the top; U row 0 = B edge,
// F row 0 = U edge, D row 0 = F edge, B col 0 = R edge, L col 0 = B edge,
// R col 0 = F edge. Centres never move.
// Moves are standard Singmaster: U U' U2 D D' D2 F F' F2 B B' B2 L L' L2
// R R' R2, clockwise as seen looking directly at that face.
// Internally moves are 90-degree rotations of 3D coordinates, so they are
// correct by construction (no hand-written permutation tables).
(function (global) {
  'use strict';

  var FACES = ['U', 'D', 'F', 'B', 'L', 'R'];
  var COLOURS = { U: 'W', D: 'Y', F: 'G', B: 'B', R: 'R', L: 'O' };
  var NORM = {
    U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1],
    B: [0, 0, -1], L: [-1, 0, 0], R: [1, 0, 0]
  };
  // Clockwise turn (seen looking at the face): axis + base direction.
  // U -90 about Y, D +90 about Y, F -90 about Z, B +90 about Z,
  // L +90 about X, R -90 about X. (Matches the 3D view's signs.)
  var AXIS = { U: 'y', D: 'y', F: 'z', B: 'z', L: 'x', R: 'x' };
  var BASEDIR = { U: -1, D: 1, F: -1, B: 1, L: 1, R: -1 };
  var LAYER = { U: 1, D: -1, F: 1, B: -1, L: -1, R: 1 };

  // (x,y,z) position of a facelet: F is z=+1, B z=-1, R x=+1, L x=-1,
  // U y=+1, D y=-1. Index row/col follow the net convention above.
  function posOf(face, i) {
    var r = Math.floor(i / 3), c = i % 3;
    if (face === 'U') return [c - 1, 1, r - 1];
    if (face === 'D') return [c - 1, -1, 1 - r];
    if (face === 'F') return [c - 1, 1 - r, 1];
    if (face === 'B') return [1 - c, 1 - r, -1];
    if (face === 'L') return [-1, 1 - r, c - 1];
    return [1, 1 - r, 1 - c]; // R
  }

  var STICKERS = [];
  FACES.forEach(function (f) {
    for (var i = 0; i < 9; i++) {
      STICKERS.push({ face: f, index: i, pos: posOf(f, i), nrm: NORM[f] });
    }
  });
  var KEY2SLOT = {};
  STICKERS.forEach(function (s) {
    KEY2SLOT[s.pos.join(',') + '|' + s.nrm.join(',')] = { face: s.face, index: s.index };
  });

  function rotateVec(v, axis, dir) {
    var x = v[0], y = v[1], z = v[2];
    if (axis === 'x') return dir === 1 ? [x, -z, y] : [x, z, -y];
    if (axis === 'y') return dir === 1 ? [z, y, -x] : [-z, y, x];
    return dir === 1 ? [-y, x, z] : [y, -x, z];
  }

  function createSolved() {
    var s = {};
    FACES.forEach(function (f) {
      s[f] = [];
      for (var i = 0; i < 9; i++) s[f].push(COLOURS[f]);
    });
    return s;
  }

  function clone(state) {
    var s = {};
    FACES.forEach(function (f) { s[f] = state[f].slice(); });
    return s;
  }

  function turnOnce(state, face, dir) {
    var axis = AXIS[face], layerVal = LAYER[face], ai = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    var ns = clone(state);
    STICKERS.forEach(function (st) {
      if (st.pos[ai] !== layerVal) return;
      var np = rotateVec(st.pos, axis, dir);
      var nn = rotateVec(st.nrm, axis, dir);
      var slot = KEY2SLOT[np.join(',') + '|' + nn.join(',')];
      ns[slot.face][slot.index] = state[st.face][st.index];
    });
    return ns;
  }

  function move(state, mv) {
    if (!mv) return clone(state);
    var face = mv[0], suf = mv.slice(1);
    if (FACES.indexOf(face) < 0) throw new Error('Bad move: ' + mv);
    var times = suf === '2' ? 2 : 1;
    var dir = suf === "'" ? -BASEDIR[face] : BASEDIR[face];
    var cur = state;
    for (var t = 0; t < times; t++) cur = turnOnce(cur, face, dir);
    return cur;
  }

  function applyMoves(state, movesStr) {
    var cur = state;
    (movesStr || '').split(/\s+/).forEach(function (m) {
      if (m) cur = move(cur, m);
    });
    return cur;
  }

  function isSolved(state) {
    for (var k = 0; k < FACES.length; k++) {
      var f = FACES[k], c = state[f][4];
      for (var i = 0; i < 9; i++) if (state[f][i] !== c) return false;
    }
    return true;
  }

  function scramble(count) {
    count = count || 20;
    var faces = ['U', 'D', 'F', 'B', 'L', 'R'];
    var sufs = ['', "'", '2'];
    var out = [], prev = '';
    for (var i = 0; i < count; i++) {
      var f;
      do { f = faces[Math.floor(Math.random() * 6)]; } while (f === prev);
      prev = f;
      out.push(f + sufs[Math.floor(Math.random() * 3)]);
    }
    return out.join(' ');
  }

  function netOf(state) { return clone(state); }

  function stateFromNet(net) {
    var s = {};
    FACES.forEach(function (f) { s[f] = (net[f] || []).slice(0, 9); });
    return s;
  }

  function validateNet(net) {
    var errors = [];
    var counts = { W: 0, Y: 0, G: 0, B: 0, R: 0, O: 0 };
    FACES.forEach(function (f) {
      var face = net[f] || [];
      if (face.length !== 9) {
        errors.push('မျက်နှာ ' + f + ' မှာ အကွက် ၉ ကွက် ပြည့်စုံမှု မရှိပါ');
        return;
      }
      for (var i = 0; i < 9; i++) {
        var c = face[i];
        if (counts[c] === undefined) errors.push('မသိသော အရောင်: ' + c);
        else counts[c]++;
      }
      if (face[4] !== COLOURS[f]) {
        errors.push('မျက်နှာ ' + f + ' ရဲ့ အလယ်အကွက်က ' + COLOURS[f] + ' ဖြစ်ရမယ်');
      }
    });
    var names = { W: 'အဖြူ', Y: 'အဝါ', G: 'အစိမ်း', B: 'အပြာ', R: 'အနီ', O: 'လိမ္မော်' };
    Object.keys(counts).forEach(function (c) {
      if (counts[c] !== 9) {
        errors.push(names[c] + ' အရောင် ' + counts[c] + ' ကွက် တွေ့တယ် — ၉ ကွက် အတိအကျ ဖြစ်ရမယ်');
      }
    });
    return { ok: errors.length === 0, errors: errors };
  }

  var CubeCore = {
    FACES: FACES, COLOURS: COLOURS,
    createSolved: createSolved, clone: clone, move: move,
    applyMoves: applyMoves, isSolved: isSolved, scramble: scramble,
    netOf: netOf, stateFromNet: stateFromNet, validateNet: validateNet
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CubeCore;
  global.CubeCore = CubeCore;
})(typeof window !== 'undefined' ? window : globalThis);

// ---- Solver (beginner method, appended in a second IIFE) ----
// White cross + white corners are solved on D (white on the bottom), so the
// yellow face ends up on U for the last layer and no whole-cube flip is
// needed anywhere in the move list.
(function (global) {
  'use strict';
  var CubeCore = global.CubeCore;

  var EDGE_SLOTS = {
    UF: { s: [['U', 7], ['F', 1]], c: ['W', 'G'] },
    UR: { s: [['U', 5], ['R', 1]], c: ['W', 'R'] },
    UB: { s: [['U', 1], ['B', 1]], c: ['W', 'B'] },
    UL: { s: [['U', 3], ['L', 1]], c: ['W', 'O'] },
    DF: { s: [['D', 1], ['F', 7]], c: ['W', 'G'] },
    DR: { s: [['D', 5], ['R', 7]], c: ['W', 'R'] },
    DB: { s: [['D', 7], ['B', 7]], c: ['W', 'B'] },
    DL: { s: [['D', 3], ['L', 7]], c: ['W', 'O'] },
    FR: { s: [['F', 5], ['R', 3]], c: ['G', 'R'] },
    FL: { s: [['F', 3], ['L', 5]], c: ['G', 'O'] },
    BR: { s: [['B', 3], ['R', 5]], c: ['B', 'R'] },
    BL: { s: [['B', 5], ['L', 3]], c: ['B', 'O'] }
  };
  var CORNER_SLOTS = {
    UFR: { s: [['U', 8], ['F', 2], ['R', 0]], c: ['W', 'G', 'R'] },
    UFL: { s: [['U', 6], ['F', 0], ['L', 2]], c: ['W', 'G', 'O'] },
    UBR: { s: [['U', 2], ['B', 0], ['R', 2]], c: ['W', 'B', 'R'] },
    UBL: { s: [['U', 0], ['B', 2], ['L', 0]], c: ['W', 'B', 'O'] },
    DFR: { s: [['D', 2], ['F', 8], ['R', 6]], c: ['W', 'G', 'R'] },
    DFL: { s: [['D', 0], ['F', 6], ['L', 8]], c: ['W', 'G', 'O'] },
    DBR: { s: [['D', 8], ['B', 6], ['R', 8]], c: ['W', 'B', 'R'] },
    DBL: { s: [['D', 6], ['B', 8], ['L', 6]], c: ['W', 'B', 'O'] }
  };

  function slotOk(state, slot) {
    for (var i = 0; i < slot.s.length; i++) {
      if (state[slot.s[i][0]][slot.s[i][1]] !== slot.c[i]) return false;
    }
    return true;
  }
  function allOk(state, names, table) {
    for (var i = 0; i < names.length; i++) if (!slotOk(state, table[names[i]])) return false;
    return true;
  }

  // IDDFS: find a short sequence that reaches goalFn. Same-face pruning.
  function iddfs(start, goalFn, maxDepth, nodeCap) {
    var ORDER = ['D', "D'", 'D2', 'F', "F'", 'F2', 'R', "R'", 'R2',
                 'B', "B'", 'B2', 'L', "L'", 'L2', 'U', "U'", 'U2'];
    var nodes = 0, capped = false;
    function dfs(state, depth, prevFace, path) {
      if (goalFn(state)) return path;
      if (depth === maxDepth) return null;
      if (++nodes > nodeCap) { capped = true; return 'CAP'; }
      for (var i = 0; i < ORDER.length; i++) {
        var mv = ORDER[i];
        if (mv[0] === prevFace) continue;
        var r = dfs(CubeCore.move(state, mv), depth + 1, mv[0], path.concat([mv]));
        if (r) return r;
      }
      return null;
    }
    for (var d = 1; d <= maxDepth; d++) {
      nodes = 0; capped = false;
      var res = dfs(start, 0, '', []);
      if (res === 'CAP') return null;
      if (res) return res;
    }
    return null;
  }

  // BFS over action-sequences (each action is a move string, e.g. an
  // algorithm). Goal checked after every action. Returns move list or null.
  function bfsSeq(start, actions, goalFn, maxDepth) {
    var seen = {};
    var startKey = JSON.stringify(start);
    seen[startKey] = true;
    var queue = [{ state: start, moves: [] }];
    while (queue.length) {
      var cur = queue.shift();
      if (goalFn(cur.state)) return cur.moves;
      if (cur.moves.length >= maxDepth) continue;
      for (var i = 0; i < actions.length; i++) {
        var ns = CubeCore.applyMoves(cur.state, actions[i]);
        var key = JSON.stringify(ns);
        if (seen[key]) continue;
        seen[key] = true;
        queue.push({ state: ns, moves: cur.moves.concat([actions[i]]) });
      }
    }
    return null;
  }

  var CROSS_EDGES = ['DF', 'DR', 'DB', 'DL'];
  var WHITE_CORNERS = ['DFR', 'DFL', 'DBR', 'DBL'];
  var MIDDLE_EDGES = ['FR', 'FL', 'BR', 'BL'];
  var TOP_EDGES = ['UF', 'UR', 'UB', 'UL'];
  var TOP_CORNERS = ['UFR', 'UFL', 'UBR', 'UBL'];

  // Place one piece (by IDDFS) while keeping `keep` pieces correct.
  // Returns {moves, state} or null.
  function placePiece(state, slotTable, slotName, keepNames, keepTable, maxDepth) {
    var placed = keepNames.slice();
    function goal(s) {
      if (!slotOk(s, slotTable[slotName])) return false;
      return allOk(s, placed, keepTable);
    }
    if (goal(state)) return { moves: [], state: state };
    var seq = iddfs(state, goal, maxDepth || 8, 300000);
    if (!seq) return null;
    return { moves: seq, state: CubeCore.applyMoves(state, seq.join(' ')) };
  }

  function solveBottom(state, movesOut) {
    var cur = state;
    // Step 1: white cross on D.
    var keep = [];
    for (var i = 0; i < CROSS_EDGES.length; i++) {
      var r = placePiece(cur, EDGE_SLOTS, CROSS_EDGES[i], keep, EDGE_SLOTS, 8);
      if (!r) return null;
      cur = r.state; movesOut.push.apply(movesOut, r.moves); keep.push(CROSS_EDGES[i]);
    }
    // Step 2: white corners on D (keep the cross).
    var keepC = [];
    for (var j = 0; j < WHITE_CORNERS.length; j++) {
      var rc = placePiece(cur, CORNER_SLOTS, WHITE_CORNERS[j], keepC, CORNER_SLOTS, 9);
      if (!rc) return null;
      // also require the cross to stay correct
      if (!allOk(rc.state, CROSS_EDGES, EDGE_SLOTS)) {
        // retry with the cross in the keep set via a combined goal
        var goal2 = (function (name) {
          return function (s) {
            return slotOk(s, CORNER_SLOTS[name]) && allOk(s, CROSS_EDGES, EDGE_SLOTS) &&
              allOk(s, keepC, CORNER_SLOTS);
          };
        })(WHITE_CORNERS[j]);
        var seq2 = iddfs(cur, goal2, 9, 300000);
        if (!seq2) return null;
        rc = { moves: seq2, state: CubeCore.applyMoves(cur, seq2.join(' ')) };
      }
      cur = rc.state; movesOut.push.apply(movesOut, rc.moves); keepC.push(WHITE_CORNERS[j]);
    }
    // Step 3: middle layer edges (keep cross + corners).
    var keepM = [];
    for (var k = 0; k < MIDDLE_EDGES.length; k++) {
      var goal3 = (function (name) {
        return function (s) {
          return slotOk(s, EDGE_SLOTS[name]) && allOk(s, CROSS_EDGES, EDGE_SLOTS) &&
            allOk(s, WHITE_CORNERS, CORNER_SLOTS) && allOk(s, keepM, EDGE_SLOTS);
        };
      })(MIDDLE_EDGES[k]);
      var seq3 = iddfs(cur, goal3, 9, 300000);
      if (!seq3) return null;
      cur = CubeCore.applyMoves(cur, seq3.join(' '));
      movesOut.push.apply(movesOut, seq3); keepM.push(MIDDLE_EDGES[k]);
    }
    return cur;
  }

  CubeCore._solveBottom = solveBottom;
  CubeCore._placePiece = placePiece;
  CubeCore._iddfs = iddfs;
  CubeCore._bfsSeq = bfsSeq;
  CubeCore._slots = { EDGE_SLOTS: EDGE_SLOTS, CORNER_SLOTS: CORNER_SLOTS,
    slotOk: slotOk, allOk: allOk,
    CROSS_EDGES: CROSS_EDGES, WHITE_CORNERS: WHITE_CORNERS,
    MIDDLE_EDGES: MIDDLE_EDGES, TOP_EDGES: TOP_EDGES, TOP_CORNERS: TOP_CORNERS };
})(typeof window !== 'undefined' ? window : globalThis);

// ---- Solver part B: beginner method, white on TOP (U) ----
// Step 1: white cross on U via daisy (white edges to D, white down) + flip up.
// Step 2: white corners on U via drop + D-align + R' D' R D loop.
// (R' D' R D preserves the U cross: it moves no U edge sticker.)
(function (global) {
  'use strict';
  var CubeCore = global.CubeCore;
  var S = CubeCore._slots;
  var EDGE = S.EDGE_SLOTS, CORNER = S.CORNER_SLOTS;
  var D_IDX = { DF: 1, DR: 5, DB: 7, DL: 3 };
  var D_SLOTS = ['DF', 'DR', 'DB', 'DL'];

  function findEdge(state, c1, c2) {
    var names = Object.keys(EDGE);
    for (var i = 0; i < names.length; i++) {
      var s = EDGE[names[i]].s;
      var a = state[s[0][0]][s[0][1]], b = state[s[1][0]][s[1][1]];
      if ((a === c1 && b === c2) || (a === c2 && b === c1)) return names[i];
    }
    return null;
  }
  function findCorner(state, c1, c2, c3) {
    var names = Object.keys(CORNER);
    for (var i = 0; i < names.length; i++) {
      var s = CORNER[names[i]].s;
      var got = [state[s[0][0]][s[0][1]], state[s[1][0]][s[1][1]], state[s[2][0]][s[2][1]]].sort().join('');
      var want = [c1, c2, c3].sort().join('');
      if (got === want) return names[i];
    }
    return null;
  }
  function whiteDownCount(state) {
    var n = 0;
    for (var i = 0; i < D_SLOTS.length; i++) if (state.D[D_IDX[D_SLOTS[i]]] === 'W') n++;
    return n;
  }
  // D-turns (0..3) needed so that D[dIdx] is not white. Assumes a free slot exists.
  function dTurnsToFree(state, dIdx) {
    var cur = state;
    for (var k = 0; k < 4; k++) {
      if (cur.D[dIdx] !== 'W') return k;
      cur = CubeCore.move(cur, 'D');
    }
    return 0;
  }
  function doMoves(state, list) {
    return CubeCore.applyMoves(state, list.join(' '));
  }

  // ---- Step 1a: daisy — all 4 white edges on D, white facing down ----
  // Orientation-aware drops: a middle edge is dropped to D so that its white
  // sticker lands facing DOWN (never sideways), so the daisy cannot oscillate.
  // FR: W on R -> F (DF), W on F -> R' (DR)
  // FL: W on L -> F' (DF), W on F -> L' (DL)
  // BR: W on R -> B' (DB), W on B -> R (DR)
  // BL: W on L -> B (DB), W on B -> L (DL)
  function middleDrop(state, slot) {
    var s = EDGE[slot].s;
    var a = state[s[0][0]][s[0][1]], b = state[s[1][0]][s[1][1]];
    var wFace = (a === 'W') ? s[0][0] : s[1][0];
    var table = {
      FR: { R: { mv: 'F', d: 'DF' }, F: { mv: "R'", d: 'DR' } },
      FL: { L: { mv: "F'", d: 'DF' }, F: { mv: 'L', d: 'DL' } },
      BR: { R: { mv: "B'", d: 'DB' }, B: { mv: 'R', d: 'DR' } },
      BL: { L: { mv: 'B', d: 'DB' }, B: { mv: "L'", d: 'DL' } }
    };
    var row = table[slot];
    return row ? row[wFace] : null;
  }
  // Place one white edge (by side colour) on D, white down. Tracks that edge
  // through the whole procedure so the loop cannot chase a different edge.
  function daisyOne(cur, colour, movesOut) {
    var U_SLOTS = { UF: 'F', UR: 'R', UB: 'B', UL: 'L' };
    var guard = 0;
    while (guard++ < 20) {
      var slot = findEdge(cur, 'W', colour);
      if (!slot) return null;
      var isD = D_SLOTS.indexOf(slot) >= 0;
      if (isD && cur.D[D_IDX[slot]] === 'W') return cur; // done
      if (U_SLOTS[slot]) {
        var face = U_SLOTS[slot];
        var k = dTurnsToFree(cur, D_IDX['D' + face]);
        for (var j = 0; j < k; j++) { movesOut.push('D'); cur = CubeCore.move(cur, 'D'); }
        movesOut.push(face); cur = CubeCore.move(cur, face);
      } else if (middleDrop(cur, slot)) {
        var dd = middleDrop(cur, slot);
        var k2 = dTurnsToFree(cur, D_IDX[dd.d]);
        for (var j2 = 0; j2 < k2; j2++) { movesOut.push('D'); cur = CubeCore.move(cur, 'D'); }
        movesOut.push(dd.mv); cur = CubeCore.move(cur, dd.mv);
      } else {
        // on D but white facing sideways: lift it to the middle
        var sideFace = EDGE[slot].s[1][0];
        movesOut.push(sideFace); cur = CubeCore.move(cur, sideFace);
      }
    }
    return null;
  }
  function daisy(state, movesOut) {
    var cur = state;
    var COLOURS = ['G', 'R', 'B', 'O'];
    for (var i = 0; i < COLOURS.length; i++) {
      cur = daisyOne(cur, COLOURS[i], movesOut);
      if (!cur) return null;
    }
    return cur;
  }

  // ---- Step 1b: flip the daisy up to a white cross on U ----
  function flipUpCross(state, movesOut) {
    var cur = state;
    var FACES = ['F', 'R', 'B', 'L'];
    var SIDE = { F: 'G', R: 'R', B: 'B', L: 'O' };
    for (var i = 0; i < FACES.length; i++) {
      var face = FACES[i], colour = SIDE[face];
      // find the white edge with this side colour (it is on D, white down)
      var slot = findEdge(cur, 'W', colour);
      var dslot = 'D' + face;
      // D-turn until it is at the D slot of this face
      var guard = 0;
      while (slot !== dslot && guard++ < 4) {
        movesOut.push('D'); cur = CubeCore.move(cur, 'D');
        slot = findEdge(cur, 'W', colour);
      }
      if (slot !== dslot) return null;
      movesOut.push(face + '2'); cur = CubeCore.move(cur, face + '2');
    }
    return cur;
  }

  // ---- Step 2: white corners on U ----
  var DROP = { UFR: "R' D' R", UFL: "L D L'", UBR: "R D R'", UBL: "L' D' L" };
  var DROP_TO = { UFR: 'DFL', UFL: 'DFR', UBR: 'DBL', UBL: 'DBR' };
  function solveWhiteCorners(state, movesOut) {
    var cur = state;
    var TARGETS = [
      { name: 'UFR', colours: ['W', 'G', 'R'] },
      { name: 'UFL', colours: ['W', 'G', 'O'] },
      { name: 'UBR', colours: ['W', 'B', 'R'] },
      { name: 'UBL', colours: ['W', 'B', 'O'] }
    ];
    for (var t = 0; t < TARGETS.length; t++) {
      var tgt = TARGETS[t];
      // already correct?
      if (S.slotOk(cur, CORNER[tgt.name])) continue;
      var slot = findCorner(cur, tgt.colours[0], tgt.colours[1], tgt.colours[2]);
      if (!slot) return null;
      if (slot[0] === 'U') {
        // drop it to D
        var seq = DROP[slot].split(' ');
        for (var i = 0; i < seq.length; i++) { movesOut.push(seq[i]); cur = CubeCore.move(cur, seq[i]); }
        slot = DROP_TO[slot];
      }
      // D-turn until it is at DFR (below UFR) — for targets other than UFR, use the
      // corresponding D slot below the target: DFR is below UFR, DFL below UFL, etc.
      var BELOW = { UFR: 'DFR', UFL: 'DFL', UBR: 'DBR', UBL: 'DBL' };
      var below = BELOW[tgt.name];
      var guard = 0;
      while (slot !== below && guard++ < 4) {
        movesOut.push('D'); cur = CubeCore.move(cur, 'D');
        slot = findCorner(cur, tgt.colours[0], tgt.colours[1], tgt.colours[2]);
      }
      if (slot !== below) return null;
      // insert with the per-slot loop (rotations of the UFR loop R' D' R D):
      // UFR uses R, UFL uses F, UBR uses B, UBL uses L. Each preserves the U cross.
      var LOOP = {
        UFR: ["R'", "D'", 'R', 'D'],
        UFL: ["F'", "D'", 'F', 'D'],
        UBR: ["B'", "D'", 'B', 'D'],
        UBL: ["L'", "D'", 'L', 'D']
      };
      var loop = LOOP[tgt.name];
      var ok = false;
      for (var n = 0; n < 6; n++) {
        if (S.slotOk(cur, CORNER[tgt.name])) { ok = true; break; }
        for (var m = 0; m < loop.length; m++) { movesOut.push(loop[m]); cur = CubeCore.move(cur, loop[m]); }
      }
      if (!ok && !S.slotOk(cur, CORNER[tgt.name])) return null;
    }
    return cur;
  }

  CubeCore._daisy = daisy;
  CubeCore._flipUpCross = flipUpCross;
  CubeCore._solveWhiteCorners = solveWhiteCorners;
  CubeCore._findEdge = findEdge;
  CubeCore._findCorner = findCorner;
})(typeof window !== 'undefined' ? window : globalThis);

// ---- Solver part C: middle layer + last layer + solve() ----
// White is on TOP after steps 1-2. Step 3 flips x2 (white to bottom), places
// the middle layer with the standard insertion algs (which preserve the D
// face), then flips x2 back. Last layer (yellow on U) is BFS over short algs.
(function (global) {
  'use strict';
  var CubeCore = global.CubeCore;
  var S = CubeCore._slots;
  var EDGE = S.EDGE_SLOTS, CORNER = S.CORNER_SLOTS;

  function rev(arr) { return [arr[8], arr[7], arr[6], arr[5], arr[4], arr[3], arr[2], arr[1], arr[0]]; }
  function flipX2(state) {
    return { U: state.D.slice(), D: state.U.slice(),
             F: rev(state.B), B: rev(state.F), R: rev(state.R), L: rev(state.L) };
  }
  function doSeq(state, movesOut, seq) {
    var parts = seq.split(' ');
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      movesOut.push(parts[i]);
      state = CubeCore.move(state, parts[i]);
    }
    return state;
  }

  var INSERT = {
    FR: "U R U' R' U' F' U F",
    FL: "U' L' U L U F U' F'",
    BR: "U B U' B' U' R' U R",
    BL: "U L U' L' U' B' U B"
  };
  // While white is on D (after the x2 flip), the middle slots are mirrored by
  // the flip back: flipX2 swaps FR<->BR and FL<->BL. So place each edge at
  // the slot it will come FROM, so the flip back lands it in the right slot:
  // (G,R) at BR -> FR, (B,R) at FR -> BR, (G,O) at BL -> FL, (B,O) at FL -> BL.
  var MIDDLE_FLIPPED = [
    { name: 'BR', colours: ['G', 'R'] },
    { name: 'FR', colours: ['B', 'R'] },
    { name: 'BL', colours: ['G', 'O'] },
    { name: 'FL', colours: ['B', 'O'] }
  ];
  function dFaceSolved(state) {
    // D face is the white face after the x2 flip: all W (cross+corners solved)
    for (var i = 0; i < 9; i++) if (state.D[i] !== 'W') return false;
    return true;
  }
  function edgePlaced(state, slotName, colours) {
    // The edge with these colours sits at this slot, correctly oriented
    // (first colour at the slot's first sticker position).
    var sl = EDGE[slotName].s;
    return state[sl[0][0]][sl[0][1]] === colours[0] &&
           state[sl[1][0]][sl[1][1]] === colours[1];
  }
  function solveMiddle(state, movesOut) {
    // flip x2: white (top) -> bottom
    movesOut.push('x2');
    var cur = flipX2(state);
    var placed = [];
    for (var t = 0; t < MIDDLE_FLIPPED.length; t++) {
      var tgt = MIDDLE_FLIPPED[t];
      if (edgePlaced(cur, tgt.name, tgt.colours)) { placed.push(tgt); continue; }
      // BFS over U turns + insertion algs. The BFS finds whatever sequence
      // places the edge (including a "wrong" alg first to flip it), while
      // keeping the D face and already-placed edges correct.
      var goal = (function (tgt, placed) {
        return function (st) {
          if (!edgePlaced(st, tgt.name, tgt.colours)) return false;
          if (!dFaceSolved(st)) return false;
          for (var i = 0; i < placed.length; i++) {
            if (!edgePlaced(st, placed[i].name, placed[i].colours)) return false;
          }
          return true;
        };
      })(tgt, placed.slice());
      var actions = ['U', "U'", 'U2', INSERT.FR, INSERT.FL, INSERT.BR, INSERT.BL];
      var seq = CubeCore._bfsSeq(cur, actions, goal, 6);
      if (!seq) return null;
      for (var i = 0; i < seq.length; i++) {
        cur = doSeq(cur, movesOut, seq[i]);
      }
      placed.push(tgt);
    }
    // flip x2 back: white -> top, yellow -> top for the last layer
    movesOut.push('x2');
    cur = flipX2(cur);
    return cur;
  }

  // ---- Last layer (yellow on U) ----
  var A_ALG = "F R U R' U' F'";
  var UPERM = "R U' R U R U R U' R' U' R2";
  var APERM1 = "R' F R' B2 R F' R' B2 R2";
  var APERM2 = "R B' R F2 R' B R F2 R2";
  var SUNE = "R U R' U R U2 R'";
  var TOP_EDGES = ['UF', 'UR', 'UB', 'UL'];
  var TOP_CORNERS = ['UFR', 'UFL', 'UBR', 'UBL'];
  // The last layer runs on the FLIPPED cube (yellow on U, after x2), so the
  // slot colours are NOT the white-on-U slot definitions: flipX2 swaps
  // F<->B (so G<->B on the side stickers) and W becomes Y. These are the
  // correct colours of each top slot in the flipped solved state, in the
  // slot's sticker order ([U, side] for edges, [U, side1, side2] for corners).
  // Verified against flipX2(createSolved()) on 2026-12-08.
  var FLIP_EDGE = { UF: ['Y', 'B'], UR: ['Y', 'R'], UB: ['Y', 'G'], UL: ['Y', 'O'] };
  var FLIP_CORNER = { UFR: ['Y', 'B', 'R'], UFL: ['Y', 'B', 'O'], UBR: ['Y', 'G', 'R'], UBL: ['Y', 'G', 'O'] };

  function topEdgesOriented(state) {
    for (var i = 0; i < TOP_EDGES.length; i++) {
      var s = EDGE[TOP_EDGES[i]].s;
      if (state[s[0][0]][s[0][1]] !== 'Y') return false;
    }
    return true;
  }
  // Yellow-layer correctness, using the FLIPPED slot colours (see above).
  function topEdgeOk(state, slotName) {
    var sl = EDGE[slotName], want = FLIP_EDGE[slotName];
    return state[sl.s[0][0]][sl.s[0][1]] === want[0] &&
           state[sl.s[1][0]][sl.s[1][1]] === want[1];
  }
  function topCornerOk(state, slotName) {
    var sl = CORNER[slotName], want = FLIP_CORNER[slotName];
    return state[sl.s[0][0]][sl.s[0][1]] === want[0] &&
           state[sl.s[1][0]][sl.s[1][1]] === want[1] &&
           state[sl.s[2][0]][sl.s[2][1]] === want[2];
  }
  function topEdgesOk(state) {
    for (var i = 0; i < TOP_EDGES.length; i++) if (!topEdgeOk(state, TOP_EDGES[i])) return false;
    return true;
  }
  function topCornersPositioned(state) {
    // Each top corner slot holds the right corner piece (by its 3 colours),
    // regardless of twist — orientation is fixed in step 7.
    for (var i = 0; i < TOP_CORNERS.length; i++) {
      var sl = CORNER[TOP_CORNERS[i]];
      var got = [state[sl.s[0][0]][sl.s[0][1]], state[sl.s[1][0]][sl.s[1][1]],
                 state[sl.s[2][0]][sl.s[2][1]]].sort().join('');
      var want = FLIP_CORNER[TOP_CORNERS[i]].slice().sort().join('');
      if (got !== want) return false;
    }
    return true;
  }
  function topCornersOk(state) {
    for (var i = 0; i < TOP_CORNERS.length; i++) if (!topCornerOk(state, TOP_CORNERS[i])) return false;
    return true;
  }
  function topCornersOriented(state) {
    for (var i = 0; i < TOP_CORNERS.length; i++) {
      var s = CORNER[TOP_CORNERS[i]].s;
      if (state[s[0][0]][s[0][1]] !== 'Y') return false;
    }
    return true;
  }

  // BFS over action strings; returns the move list (flat) or null.
  // keyFn extracts the part of the state the goal cares about, so the
  // visited set stays small (corners only, or edges only).
  function bfsKeyed(start, actions, goalFn, keyFn, maxDepth) {
    var seen = {};
    seen[keyFn(start)] = true;
    var queue = [{ state: start, moves: [] }];
    while (queue.length) {
      var cur = queue.shift();
      if (goalFn(cur.state)) return cur.moves;
      if (cur.moves.length >= maxDepth) continue;
      for (var i = 0; i < actions.length; i++) {
        var ns = CubeCore.applyMoves(cur.state, actions[i]);
        var key = keyFn(ns);
        if (seen[key]) continue;
        seen[key] = true;
        queue.push({ state: ns, moves: cur.moves.concat([actions[i]]) });
      }
    }
    return null;
  }
  function cornerKey(state) {
    var out = '';
    for (var i = 0; i < TOP_CORNERS.length; i++) {
      var sl = CORNER[TOP_CORNERS[i]].s;
      out += state[sl[0][0]][sl[0][1]] + state[sl[1][0]][sl[1][1]] + state[sl[2][0]][sl[2][1]];
    }
    return out;
  }
  function edgeKey(state) {
    var out = '';
    for (var i = 0; i < TOP_EDGES.length; i++) {
      var sl = EDGE[TOP_EDGES[i]].s;
      out += state[sl[0][0]][sl[0][1]] + state[sl[1][0]][sl[1][1]];
    }
    return out;
  }
  function bfsActions(start, actions, goalFn, maxDepth, keyFn) {
    var seq = bfsKeyed(start, actions, goalFn, keyFn || edgeKey, maxDepth || 8);
    if (!seq) return null;
    var out = [];
    for (var i = 0; i < seq.length; i++) {
      var parts = seq[i].split(' ');
      for (var j = 0; j < parts.length; j++) if (parts[j]) out.push(parts[j]);
    }
    return out;
  }

  function solveTop(state, stepsOut) {
    var cur = state;
    // Step 4: yellow cross
    var m4 = bfsActions(cur, ['U', "U'", 'U2', A_ALG], topEdgesOriented, 8, edgeKey);
    if (!m4) return null;
    cur = CubeCore.applyMoves(cur, m4.join(' '));
    stepsOut.push({ id: 'step4', moves: m4 });
    // Step 6: yellow corners position (A-perms preserve orientation + edges).
    // Goal is position only — orientation is fixed in step 7.
    var m6 = bfsActions(cur, ['U', "U'", 'U2', APERM1, APERM2], topCornersPositioned, 8, cornerKey);
    if (!m6) return null;
    cur = CubeCore.applyMoves(cur, m6.join(' '));
    stepsOut.push({ id: 'step6', moves: m6 });
    // Step 7: orient corners AND return them to their slots, in one BFS.
    // Sune twists corners (and permutes them + edges); A-perms re-position
    // them while preserving orientation. The BFS interleaves the two as
    // needed. Edges are fixed in step 5 afterwards (U-perm preserves corners).
    var m7 = bfsActions(cur, ['U', "U'", 'U2', SUNE, APERM1, APERM2], topCornersOk, 12, cornerKey);
    if (!m7) return null;
    cur = CubeCore.applyMoves(cur, m7.join(' '));
    stepsOut.push({ id: 'step7', moves: m7 });
    // Step 5: yellow edges position. The U-perm preserves corners, but the
    // U turns used to set it up rotate the top layer — so the goal must
    // require the corners to stay solved too, or the edges end up fixed
    // while the corners are rotated into the wrong slots. (Found 2026-12-08:
    // edgesOk 1111 but cornersOk 0000 after a U'/UPERM/U'/UPERM step 5.)
    var m5 = bfsActions(cur, ['U', "U'", 'U2', UPERM], function (st) {
      return topEdgesOk(st) && topCornersOk(st);
    }, 10, function (st) { return cornerKey(st) + '|' + edgeKey(st); });
    if (!m5) return null;
    cur = CubeCore.applyMoves(cur, m5.join(' '));
    stepsOut.push({ id: 'step5', moves: m5 });
    return cur;
  }

  function solve(startState) {
    var steps = [];
    var allMoves = [];
    function runStep(id, fn) {
      var mv = [];
      var res = fn(mv);
      if (res === null || res === undefined) return null;
      steps.push({ id: id, moves: mv.slice() });
      allMoves.push.apply(allMoves, mv);
      return res;
    }
    var cur = startState;
    // Step 1: white cross on U (daisy + flip up)
    cur = runStep('step1', function (mv) {
      var d = CubeCore._daisy(cur, mv);
      if (!d) return null;
      return CubeCore._flipUpCross(d, mv);
    });
    if (!cur) return { steps: steps, moves: allMoves, ok: false, error: 'step1' };
    // Step 2: white corners on U
    cur = runStep('step2', function (mv) { return CubeCore._solveWhiteCorners(cur, mv); });
    if (!cur) return { steps: steps, moves: allMoves, ok: false, error: 'step2' };
    // Step 3: middle layer (with x2 flips)
    cur = runStep('step3', function (mv) { return solveMiddle(cur, mv); });
    if (!cur) return { steps: steps, moves: allMoves, ok: false, error: 'step3' };
    // Steps 4-7: last layer. Yellow is on D (bottom) after step 3, so flip
    // x2 to bring yellow to the top, solve the last layer there, then flip
    // x2 back (which also restores the middle layer, swapped by the flips).
    var topSteps = [];
    var flipped = flipX2(cur);
    var topRes = solveTop(flipped, topSteps);
    if (!topRes) return { steps: steps, moves: allMoves, ok: false, error: 'top' };
    topSteps[0].moves.unshift('x2');
    topSteps[topSteps.length - 1].moves.push('x2');
    for (var i = 0; i < topSteps.length; i++) {
      steps.push(topSteps[i]);
      allMoves.push.apply(allMoves, topSteps[i].moves);
    }
    cur = flipX2(topRes);
    return { steps: steps, moves: allMoves, ok: CubeCore.isSolved(cur), error: CubeCore.isSolved(cur) ? null : 'not-solved' };
  }

  CubeCore.flipX2 = flipX2;
  CubeCore.solveMiddle = solveMiddle;
  CubeCore.solveTop = solveTop;
  CubeCore.solve = solve;
})(typeof window !== 'undefined' ? window : globalThis);
