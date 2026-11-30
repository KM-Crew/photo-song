// song/compose.js — 사진 특징 → 곡 설정값(씨앗) → 음표 이벤트 목록. 난수·시각을 쓰지 않는다(결정적).
// 규칙의 근거는 color-melody docs/prep/03-sonification.md (1절 음악 규칙, 6-2절 대응표, 6-3절 설정값 형식, 7절 설명 문구).
//   toSeed(features)        분석 결과를 구간 값으로 바꾼 '곡 설정값'. 공유 링크에 담을 값.
//   arrange(seed)           악기 구성(음악 주문서의 악기 칸). 전자음 없이 하프·오르골·첼로·통기타·피아노·콘트라베이스·셰이커만 쓴다
//   compose(seed, method, spec)   'D' 분위기+스캔(추천안) / 'B' 스캔만 / 'A' 팔레트→멜로디(옛 방식). spec 은 악기 구성(없으면 arrange)
//   explain(seed)           "왜 이런 소리가 났는지" 문장 목록
// 음표 이벤트: { t: 시작(박), dur: 길이(박), midi, vel: 0~1, inst: 'lead'|'comp'|'bass'|'spark'|'hat' }
//   lead 멜로디 · comp 반주(화음) · bass 낮은 음 · spark 높은 꾸밈음 · hat 박자(셰이커). 실제 악기는 곡의 inst 표에서 고른다
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LabCompose = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PENTA = { maj: [0, 2, 4, 7, 9], min: [0, 3, 5, 7, 10] };
  var SCALE = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10] };
  // 화음 진행(음계 도수, 0=으뜸). 03 문서 1-2절 표의 순서 그대로
  var PROG = { maj: [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 0]], min: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 6, 5, 6]] };
  // 한 마디 8분음표 8칸 리듬 5단계(03 문서 1-3절)
  var RHYTHM = [[1, 0, 0, 0, 1, 0, 0, 0], [1, 0, 0, 0, 1, 0, 1, 0], [1, 0, 1, 0, 1, 0, 1, 0], [1, 0, 1, 1, 1, 0, 1, 0], [1, 1, 1, 0, 1, 1, 1, 0]];
  // 방식 D 의 리듬 재료. 마디마다 같은 틀을 되풀이하지 않도록 반 마디(8분음표 4칸) 단위로 고른다
  //   HALF[촘촘함 0~3] = 같은 촘촘함에서 모양만 다른 틀들, HALF_BASE[리듬 단계] = 앞 반·뒤 반의 기본 촘촘함
  var HALF = [[[1, 0, 0, 0]], [[1, 0, 1, 0], [1, 0, 0, 1]], [[1, 0, 1, 1], [1, 1, 1, 0], [1, 1, 0, 1]], [[1, 1, 1, 1]]];
  var HALF_BASE = [[0, 0], [0, 1], [1, 1], [2, 1], [2, 2]];
  // 반주·베이스의 마디 틀(느린 곡 / 빠른 곡). 마디마다 사진의 그 칸 값으로 고르고, 앞 마디와 같으면 다음 틀로 넘긴다
  var STRUM = { slow: [[0, -1, 1, -1, 2, -1, 1, -1], [0, -1, 2, -1, 1, -1, 2, -1], [0, -1, 1, 2, -1, -1, 1, -1]],
    fast: [[0, 1, 2, 1, 0, 2, 1, 2], [0, 2, 1, 2, 0, 1, 2, 1], [0, 1, 2, -1, 0, 1, 2, 1], [0, -1, 1, 2, 0, -1, 2, 1]] };   // 통기타: 화음의 몇 번째 음(-1 쉼)
  var KEYS = { slow: [[[0, 'all']], [[0, 'lo'], [2, 'up']], [[0, 'all'], [3, 'up']]],
    fast: [[[0, 'all'], [2, 'all']], [[0, 'lo'], [1, 'up'], [2, 'lo'], [3, 'up']], [[0, 'all'], [1.5, 'up'], [3, 'up']], [[0, 'all'], [2, 'up'], [3, 'lo']]] };   // 피아노: [박, 누르는 음]
  var WALK = [[[[0, 4, 0]], [[0, 3, 0], [3, 1, 4]]],
    [[[0, 2, 0], [2, 2, 0]], [[0, 3, 0], [3, 1, 4]], [[0, 2, 0], [2, 2, 4]]],
    [[[0, 2, 0], [2, 2, 4]], [[0, 1.5, 0], [1.5, 1.5, 4], [3, 1, 0]], [[0, 1, 0], [1, 1, 0], [2, 2, 4]]]];   // 베이스: [박, 길이, 0 밑음·4 다섯째 음]
  var BPM = [72, 84, 96, 108, 120];
  var KEY_BY_HUE = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]; // 색상 30도마다 5도권 순서
  var LEADS = ['piano', 'bell', 'pluck'];
  var BARS = 8, BEATS = 4;
  var NOTE_KO = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
  var INST_KO = { guitar: '통기타', piano: '피아노', harp: '하프', musicbox: '오르골', cello: '첼로', bass: '콘트라베이스', shaker: '셰이커' };
  var NOTE_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // 구간 경계(초안, 시험 그림 14장으로 맞춘 값). 값 < 경계[0] 이면 0, ... 마지막 경계 이상이면 length
  var CUT = {
    valence: [0.2, 0.36, 0.52],          // 4구간. 2 이상이면 장조
    edge: [0.01, 0.05, 0.12, 0.25],      // 5구간 → 리듬 단계
    sat: [0.12, 0.3, 0.5, 0.7],          // 5구간
    bright: [0.3, 0.62],                 // 3구간 → 음역
    contrast: [0.08, 0.2],               // 3구간 → 셈여림 폭
    lift: [0.44, 0.48, 0.52, 0.56],      // 5구간
    colL: [0.25, 0.5, 0.75],             // 4구간
    colS: [0.2, 0.5],                    // 3구간 → 세기
    warm: [-0.06, 0.12]                  // 차가움 / 중간 / 따뜻함
  };
  function bin(v, cuts) { var k = 0; while (k < cuts.length && v >= cuts[k]) k++; return k; }
  var clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  function deg(scale, base, idx) { var n = scale.length, o = Math.floor(idx / n); return base + scale[idx - o * n] + 12 * o; }
  function fold(m, lo, hi) { while (m > hi) m -= 12; while (m < lo) m += 12; return m; }
  function hexHsl(hex) {
    var r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, h = 0, s = 0;
    if (d > 1e-9) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
    return { h: h, s: s, l: l };
  }

  /* ---------- 1단계: 분석 결과 → 곡 설정값 ---------- */
  function toSeed(f) {
    var t = f.tone, gray = !!f.flags.grayscale, cols = f.layout.columns;
    var valence = 0.69 * t.brightness + 0.22 * t.saturation + 0.1 * Math.max(0, t.warmth);
    var rhythm = f.flags.flat ? 0 : bin(f.texture.edgeDensity, CUT.edge);
    var satBin = bin(t.saturation, CUT.sat);
    var warm = bin(t.warmth, CUT.warm);
    var np = f.palette.length;
    var peak = 4, best = -1;
    for (var k = 4; k < 12; k++) { var sc = Math.round(cols[k].l * (0.2 + cols[k].s) * 50); if (sc > best) { best = sc; peak = k; } } // 3~6마디 안(4~11번째 칸)
    return {
      v: 1,
      key: gray ? 9 : KEY_BY_HUE[Math.floor(f.palette[0].h / 30) % 12],
      mode: gray ? 'min' : (bin(valence, CUT.valence) >= 2 ? 'maj' : 'min'),
      bpm: BPM[Math.round((rhythm + satBin) / 2)],
      register: bin(t.brightness, CUT.bright) - 1,
      rhythm: rhythm,
      prog: f.flags.flat || np <= 2 ? 2 : np <= 4 ? 0 : 1,
      lead: f.flags.veryDark ? 'bell' : ['bell', 'piano', 'pluck'][warm],
      pad: satBin >= 2 ? 1 : 0,
      dyn: bin(t.contrast, CUT.contrast),
      peak: peak,
      gray: gray ? 1 : 0,
      melody: cols.map(function (c) { return bin(c.lift, CUT.lift) + bin(c.l, CUT.colL); }),
      vel: cols.map(function (c) { return bin(c.s, CUT.colS); }),
      colors: f.palette.map(function (c) { return c.hex.replace('#', ''); })
    };
  }

  /* ---------- 사진 분위기의 기운: 0 고요 · 1 보통 · 2 풍성 ---------- */
  // 사용자 지시(2026-11-30): 가운데 구간이 늘 과하게 풍성해짐 → 사진 분위기가 고요하면 곡 끝까지 고요하게.
  // 밝기·선명함·장조·칸마다 진한 색이 많을수록 기운이 크다. 어두운 단조 사진과 색이 거의 없는 사진은 고요.
  function energy(seed) {
    var vel = 0; for (var i = 0; i < 16; i++) vel += seed.vel[i];
    var s = (seed.register + 1) + seed.pad + (seed.mode === 'maj' ? 1 : 0) + (vel >= 16 ? 1 : 0);
    return s <= 1 || (seed.register < 0 && seed.mode === 'min' && s <= 2) ? 0 : s >= 4 ? 2 : 1;
  }
  // 실제 빠르기: 고요한 사진은 선이 많아도 84BPM 을 넘지 않는다(설정값의 bpm 은 링크 때문에 그대로 둔다)
  function tempo(seed) { return energy(seed) === 0 ? Math.min(seed.bpm, 84) : seed.bpm; }

  /* ---------- 악기 구성 ---------- */
  // 설정값의 lead 이름(pluck·piano·bell)은 이미 보낸 링크 때문에 그대로 두고, 여기서 실제 악기로 옮긴다
  // 멜로디는 하프나 오르골(사용자 지시, 2026-11-30: 기계음 같고 음이 넘어갈 때 딱딱하다 → 부드럽게 울리는 악기로)
  //   따뜻한 색 → 하프 멜로디 + 통기타 반주 / 중간 → 오르골 멜로디 + 피아노 반주 / 차갑거나 어두운 색 → 오르골 멜로디 + 하프 반주
  // 어둡거나 고요한 사진은 첼로가 낮은 음역에서 멜로디를 맡는다(사용자 지시 2026-11-30: 높은 음만 나옴 → 부드러운 저음 멜로디도). 반주 악기는 색대로
  var LEAD_INST = { pluck: 'harp', piano: 'musicbox', bell: 'musicbox' };
  var COMP_INST = { pluck: 'guitar', piano: 'piano', bell: 'harp' };
  function arrange(seed) {
    var E = energy(seed), lead = E === 0 || seed.register < 0 ? 'cello' : LEAD_INST[seed.lead] || 'musicbox';
    return {
      lead: lead,
      comp: COMP_INST[seed.lead] || 'piano',
      bass: 'bass',
      spark: lead === 'harp' && seed.pad === 1 && E > 0 ? 'musicbox' : '',   // 색이 선명한 하프 곡에만 오르골 반짝임(실제로 울릴 때만 적음. 오르골 곡은 멜로디가 이미 반짝임)
      hat: E === 2 ? (seed.rhythm >= 3 ? 'shaker' : '') : E === 1 && seed.rhythm >= 4 ? 'shaker' : ''   // 고요한 곡에는 셰이커 없음
    };
  }
  var ARPEGGIO = { guitar: 1, harp: 1 };                 // 화음을 한 음씩 풀어서 치는 반주 악기(줄). 피아노는 화음을 한 번에
  var PLAIN = { lead: 'piano', comp: 'piano', bass: 'bass', spark: '', hat: '' };

  /* ---------- 2단계: 곡 설정값 → 음표 ---------- */
  function rootMidi(seed) { return 60 + (seed.key > 6 ? seed.key - 12 : seed.key); } // 으뜸음을 C4±6반음 안으로

  // 한 마디의 멜로디 리듬(8분음표 8칸). 그 마디가 읽는 사진 두 칸에서 정한다:
  //   색이 평균보다 진한 칸 → 촘촘하게, 옅은 칸 → 성기게 / 다음 칸으로 빛 높이가 크게 바뀌면 → 촘촘하게
  //   두 마디 악구의 끝(2·4·6번째 마디 뒤 반)과 마무리 마디는 성기게(숨 쉴 자리). 앞 마디와 똑같으면 한쪽을 바꾼다
  // rl: 이 곡에서 쓰는 리듬 단계(고요한 곡은 1단계를 넘지 않음), top: 반 마디 촘촘함의 상한(고요한 곡은 2)
  function barRhythm(seed, bar, prev, rl, top) {
    var velSum = 0, i; for (i = 0; i < 16; i++) velSum += seed.vel[i];
    var lv = [0, 1].map(function (h) {
      var c = bar * 2 + h, move = Math.abs(seed.melody[Math.min(15, c + 1)] - seed.melody[c]), d = seed.vel[c] * 16 - velSum;
      var L = HALF_BASE[rl][h] + (d >= 8 ? 1 : d <= -8 ? -1 : 0) + (move >= 2 ? 1 : 0);
      if (bar === BARS - 2) L -= 1;
      if (h === 1 && bar % 2 === 1) L -= 1;
      return Math.max(0, Math.min(top, L));
    });
    var build = function () {
      return lv.reduce(function (out, L, h) { var v = HALF[L]; return out.concat(v[(seed.melody[bar * 2 + h] + (bar >> 1)) % v.length]); }, []);
    };
    var pat = build();
    if (prev && pat.join('') === prev.join('')) { var h = bar % 2 ? 0 : 1; lv[h] += lv[h] < 3 ? 1 : -1; pat = build(); }
    return pat;
  }
  // 틀 목록에서 하나 고르기: 첫 마디는 가장 단순한 0번, 그 뒤는 사진 값으로, 앞 마디와 같으면 다음 것
  function pick(list, bar, value, prevIdx) {
    var k = bar === 0 ? 0 : (bar + value) % list.length;
    return k === prevIdx ? (k + 1) % list.length : k;
  }

  // D. 분위기로 틀(조·장단조·빠르기·화음·리듬·악기) + 좌→우 스캔 멜로디 + 도입–전개–마무리
  function composeD(seed, spec) {
    var mode = seed.mode, scale = SCALE[mode], penta = PENTA[mode], prog = PROG[mode][seed.prog];
    var root = rootMidi(seed), leadBase = root + 12 * seed.register, ev = [], peakDone = false, chords = [];
    var def = arrange(seed), arr = {};
    ['lead', 'comp', 'bass', 'spark', 'hat'].forEach(function (k) { arr[k] = spec && typeof spec[k] === 'string' ? spec[k] : def[k]; });
    // 기운(고요·보통·풍성)에 따라: 리듬 단계·반주 빠르기·베이스 걸음·세기
    var E = energy(seed), rl = E === 0 ? Math.min(seed.rhythm, 1) : seed.rhythm, top = E === 0 ? 2 : 3;
    var speed = rl >= [9, 3, 2][E] ? 'fast' : 'slow', walk = WALK[E === 0 || rl === 0 ? 0 : rl <= 2 ? 1 : 2], prevPat = null, prevComp = -1, prevBass = -1;
    // 셈여림(사용자 지시 2026-11-30: 전체적으로 음이 강하고 강·중·약이 없음)
    //   마디 안: 1박 강 · 3박 중강 · 2·4박 약 · 뒷박 더 약 / 2마디 악구: 가운데로 살짝 커졌다 끝에서 잦아듦
    //   곡 전체: 도입은 여리게 → 가운데는 기운만큼만 부풂(고요한 곡은 거의 그대로) → 마무리로 잦아듦
    var BASEV = { lead: [0.4, 0.48, 0.55][E], comp: [0.2, 0.24, 0.28][E], bass: [0.36, 0.44, 0.52][E] };
    var ACCENT = [1, 0.64, 0.76, 0.64, 0.87, 0.64, 0.76, 0.64], arch = [0.02, 0.12, 0.2][E], start = [0.89, 0.84, 0.8][E];
    var COLV = E === 0 ? [0.95, 1, 1.05] : [0.88, 1, 1.12];   // 칸의 색이 진할수록 조금 세게(고요한 곡은 폭을 좁게)
    var shape = function (beat) {
      var x = beat / (BARS * BEATS);
      if (x < 0.25) return start + (0.9 - start) * x / 0.25;
      if (x < 0.75) return 0.9 + arch * Math.sin(Math.PI * (x - 0.25) / 0.5);
      return 0.9 - 0.25 * (x - 0.75) / 0.25;
    };
    var phrase = function (beat) { return 0.94 + 0.1 * Math.sin(Math.PI * (beat % 8) / 8); };
    var V = function (x, lo) { return Math.round(clamp(x, lo || 0.12, 0.95) * 100) / 100; };
    var acc = function (beat) { return ACCENT[Math.round((beat % BEATS) * 2) % 8]; };
    var chordAt = function (bar) {
      if (bar === BARS - 1) return 0;                       // 마지막 마디는 으뜸화음
      if (bar === BARS - 2) return prog[3] === 0 ? prog[2] : prog[3];
      return prog[bar % 4];
    };
    for (var bar = 0; bar < BARS; bar++) {
      var ch = chordAt(bar), t0 = bar * BEATS, last = bar === BARS - 1;
      var section = bar < 2 ? 'intro' : bar < 6 ? 'dev' : 'close';
      var tones = [0, 2, 4].map(function (k) { return deg(scale, root - 12, ch + k); });
      var pcs = tones.map(function (m) { return ((m % 12) + 12) % 12; });
      var cLo = arr.lead === 'cello' ? 55 : 43;              // 첼로 멜로디일 땐 반주를 한 옥타브 위로(낮은 멜로디를 가리지 않게)
      var low = tones.map(function (m) { return fold(m, cLo, cLo + 24); }).sort(function (a, b) { return a - b; });
      var cv = function (beat) { return V(BASEV.comp * acc(beat) * shape(t0 + beat)); };
      chords.push(pcs);
      if (last) {                                           // 마지막 마디: 화음을 한 번에 길게
        low.forEach(function (m) { ev.push({ t: t0, dur: BEATS, midi: m, vel: cv(0), inst: 'comp' }); });
      } else if (ARPEGGIO[arr.comp]) {                      // 통기타·하프 반주: 화음을 한 음씩 풀어서(느리면 4분음표, 아니면 8분음표). 틀은 마디마다 바뀜
        prevComp = pick(STRUM[speed], bar, seed.melody[bar * 2], prevComp);
        STRUM[speed][prevComp].forEach(function (k, q) {
          if (k >= 0) ev.push({ t: t0 + q / 2, dur: speed === 'fast' ? 1 : 2, midi: low[k], vel: cv(q / 2), inst: 'comp' });
        });
      } else {                                              // 피아노 반주: 화음을 한 번에 / 낮은 음과 위 두 음을 나눠서. 틀은 마디마다 바뀜
        prevComp = pick(KEYS[speed], bar, seed.melody[bar * 2], prevComp);
        KEYS[speed][prevComp].forEach(function (hit, i, hits) {
          var notes = hit[1] === 'lo' ? [low[0]] : hit[1] === 'up' ? [low[1], low[2]] : low, until = i + 1 < hits.length ? hits[i + 1][0] : BEATS;
          notes.forEach(function (m) { ev.push({ t: t0 + hit[0], dur: until - hit[0], midi: m, vel: cv(hit[0]), inst: 'comp' }); });
        });
      }
      if (section !== 'intro') {                            // 베이스는 전개부터. 걸음 모양도 마디마다 바뀜(고요한 곡은 긴 음만)
        var b0 = fold(deg(scale, root - 24, ch), 36, 48), b5 = fold(deg(scale, root - 24, ch + 4), 36, 48);
        if (last) ev.push({ t: t0, dur: BEATS, midi: b0, vel: V(BASEV.bass * shape(t0)), inst: 'bass' });
        else {
          prevBass = pick(walk, bar, seed.melody[bar * 2 + 1], prevBass);
          walk[prevBass].forEach(function (st) { ev.push({ t: t0 + st[0], dur: st[1], midi: st[2] ? b5 : b0, vel: V(BASEV.bass * (st[0] ? 0.82 : 1) * shape(t0 + st[0])), inst: 'bass' }); });
        }
      }
      if (last) { ev.push({ t: t0, dur: BEATS, midi: fold(leadBase, 48, 91), vel: V(BASEV.lead * 0.8 * shape(t0)), inst: 'lead' }); break; } // 으뜸음 하나를 길게, 여리게 끝냄
      var pat = barRhythm(seed, bar, prevPat, rl, top); prevPat = pat;
      for (var q = 0; q < 8; q++) {
        if (!pat[q]) continue;
        var col = bar * 2 + (q >> 2), nextCol = Math.min(15, col + 1), strong = q % 4 === 0;
        var dir = seed.melody[nextCol] > seed.melody[col] ? 1 : seed.melody[nextCol] < seed.melody[col] ? -1 : (col % 2 ? -1 : 1);
        var idx = seed.melody[col] + [0, 1, 2, 1][q % 4] * dir, m = deg(penta, leadBase, idx);
        var peakNote = false;
        if (strong) {                                       // 센박은 그 마디 화음의 구성음
          for (var k = 0; k < 5; k++) { var c = deg(penta, leadBase, idx - k); if (pcs.indexOf(((c % 12) + 12) % 12) >= 0) { m = c; break; } }
          if (!peakDone && section === 'dev' && col === seed.peak) { m += 12; peakDone = peakNote = true; } // 절정: 한 옥타브 위 1번
        }
        var steps = 1; while (q + steps < 8 && !pat[q + steps] && steps < 4) steps++;
        var bt = t0 + q / 2, lv = BASEV.lead * COLV[seed.vel[col]] * ACCENT[q] * phrase(bt) * shape(bt) * (peakNote ? (E ? 1.1 : 1.03) : 1);
        ev.push({ t: bt, dur: steps / 2, midi: fold(m, 48, 91), vel: V(lv), inst: 'lead' });
      }
      if (section === 'dev' && seed.pad === 1 && arr.spark) ev.push({ t: t0 + 3, dur: 1, midi: fold(tones[1] + 24, 72, 96), vel: V(0.2 * shape(t0 + 3)), inst: 'spark' }); // 반짝임
      if (section !== 'intro' && arr.hat) for (var hq = 0; hq < 8; hq++) {   // 셰이커: 홀수째 마디는 정박, 짝수째 마디는 2·4박을 세게
        if (bar % 2 === 1 && hq === 7) continue;                             // 악구 끝은 한 칸 쉼
        ev.push({ t: t0 + hq / 2, dur: 0.25, midi: 0, vel: V((hq % 2 ? 0.08 : bar % 2 ? (hq % 4 === 2 ? 0.14 : 0.1) : 0.13) * shape(t0 + hq / 2), 0.05), inst: 'hat' });
      }
    }
    if (arr.lead === 'musicbox' || arr.lead === 'cello') {  // 오르골은 높은 음역(C4~C7)으로 올리고, 첼로는 낮은 음역(A2 언저리부터)으로 내림(옥타브 단위, 모양은 그대로)
      var mel = ev.filter(function (e) { return e.inst === 'lead'; }), lo = 127, hi = 0, up = 0;
      mel.forEach(function (e) { lo = Math.min(lo, e.midi); hi = Math.max(hi, e.midi); });
      if (arr.lead === 'musicbox') while (lo + up < 64 && hi + up + 12 <= 96) up += 12;
      else while (lo + up - 12 >= 45) up -= 12;
      mel.forEach(function (e) { e.midi += up; });
    }
    var song = finish('D', seed, tempo(seed), seed.key, mode, seed.lead, ev, arr, chords);
    song.energy = E;                                        // 소리 굽기에서 울림 길이를 정할 때 씀
    return song;
  }

  // B. 스캔만: C장조 5음계·96BPM 고정. 칸마다 2박, 두 음
  function composeB(seed) {
    var ev = [];
    for (var k = 0; k < 16; k++) {
      var a = seed.melody[k], b = Math.max(0, a + seed.vel[k] - 1), v = [0.45, 0.55, 0.65][seed.vel[k]];
      if (k === 15) { ev.push({ t: k * 2, dur: 2, midi: 60, vel: 0.6, inst: 'lead' }); break; }
      ev.push({ t: k * 2, dur: 1, midi: deg(PENTA.maj, 60, a), vel: v, inst: 'lead' });
      ev.push({ t: k * 2 + 1, dur: 1, midi: deg(PENTA.maj, 60, b), vel: Math.round((v - 0.08) * 100) / 100, inst: 'lead' });
    }
    return finish('B', seed, 96, 0, 'maj', 'piano', ev, PLAIN);
  }

  // A. 팔레트 → 멜로디(지금 app.js 규칙): C 5음계 고정, 색상 36도마다 한 음, 108BPM. 채도 낮은 색은 음이 없다
  function composeA(seed) {
    var ev = [], pal = seed.colors.map(hexHsl).filter(function (c) { return c.s >= 0.12; });
    for (var s = 0; s < 64 && pal.length; s++) {
      var c = pal[s % pal.length], oct = c.l < 0.3 ? -1 : c.l > 0.72 ? 1 : 0;
      ev.push({ t: s / 2, dur: 0.5, midi: deg(PENTA.maj, 60 + 12 * oct, Math.floor(c.h / 36) % 10), vel: [0.45, 0.6, 0.75][bin(c.s, [0.4, 0.7])], inst: 'lead' });
      if (s % 4 === 0) ev.push({ t: s / 2, dur: 2, midi: fold(deg(PENTA.maj, 36, Math.floor(pal[0].h / 36) % 10), 36, 48), vel: 0.45, inst: 'bass' });
    }
    return finish('A', seed, 108, 0, 'maj', 'piano', ev, PLAIN);
  }

  function finish(method, seed, bpm, key, mode, lead, ev, inst, chords) {
    ev.sort(function (a, b) { return a.t - b.t || (a.inst < b.inst ? -1 : a.inst > b.inst ? 1 : a.midi - b.midi); });
    var beats = BARS * BEATS, spb = 60 / bpm;
    return {
      method: method, bpm: bpm, key: key, mode: mode, lead: lead, pad: seed.pad, bars: BARS, beats: beats,
      inst: inst, chords: chords || [],                                 // 악기 구성, 마디별 화음 구성음(0~11)
      scanSeconds: Math.round(beats * spb * 1000) / 1000,               // 재생 막대가 사진을 지나가는 시간
      seconds: Math.round((beats * spb + Math.min(2, BEATS * spb)) * 1000) / 1000, // 여운 포함 전체 길이
      events: ev
    };
  }

  function compose(seed, method, spec) {
    if (method === 'A') return composeA(seed);
    if (method === 'B') return composeB(seed);
    return composeD(seed, spec);
  }

  /* ---------- 설명 문장(구간 값에서 고른다) ---------- */
  function explain(seed) {
    var out = [];
    if (seed.gray) out.push({ k: 'mode', text: '색이 거의 없는 사진이라 밝고 어두움만으로 멜로디를 만들었어요', detail: '흑백 → 라 단조 고정' });
    else if (seed.mode === 'maj') out.push({ k: 'mode', text: '밝고 선명한 사진이라 환한 느낌의 음계를 골랐어요', detail: '장조' });
    else out.push({ k: 'mode', text: '어둡고 차분한 사진이라 잔잔한 느낌의 음계를 골랐어요', detail: '단조' });
    var bpm = tempo(seed), E = energy(seed), lv = BPM.indexOf(bpm);   // 음의 촘촘함은 리듬 단계에서, 빠르기 말은 실제 빠르기에서 고른다(둘이 어긋나지 않게)
    var pace = (seed.rhythm <= 1 ? '단순하고 고요한 사진이라 음을 듬성듬성 놓고 ' : E === 0 ? '선과 무늬는 많지만 어둡고 차분한 사진이라 음을 성기게 놓고 ' : seed.rhythm === 2 ? '적당히 짜임새 있는 사진이라 음을 알맞게 놓고 ' : '무늬와 선이 많은 사진이라 음을 촘촘하게 놓고 ')
      + (lv <= 1 ? '느리게 연주해요' : lv === 2 ? '걷는 빠르기로 연주해요' : '빠르게 연주해요');
    out.push({ k: 'pace', text: pace, detail: bpm + 'BPM · 리듬 ' + seed.rhythm + '단계 · ' + ['처음부터 끝까지 고요하게', '가운데에서 조금 커지게', '가운데에서 풍성하게'][E] });
    if (!seed.gray) out.push({ k: 'key', text: '가장 넓은 색이 이 곡의 중심음 \'' + NOTE_KO[seed.key] + '\'를 정했어요', color: '#' + seed.colors[0], detail: NOTE_EN[seed.key] + (seed.mode === 'maj' ? ' 장조' : ' 단조') });
    out.push({ k: 'scan', text: '사진을 왼쪽에서 오른쪽으로 읽었어요. 밝은 곳이 위에 있을수록 높은 음이 나고, 색이 진하거나 빛이 크게 바뀌는 칸에서는 음이 촘촘해져요', detail: '세로줄 16칸 → 8마디, 마디마다 리듬이 달라짐' });
    var ar = arrange(seed);
    out.push({ k: 'lead', text: ar.lead === 'cello' ? '어둡거나 고요한 사진이라 첼로가 낮고 부드러운 음으로 멜로디를 맡았어요' : { pluck: '따뜻한 색이 많아 하프가 부드럽게 멜로디를 맡았어요', piano: '따뜻함과 차가움이 반반이라 맑은 오르골이 멜로디를 맡았어요', bell: '차갑거나 어두운 색이 많아 오르골이 잔잔하게 멜로디를 맡고 하프가 받쳐 줘요' }[seed.lead], detail: '멜로디 ' + INST_KO[ar.lead] + ' · 반주 ' + INST_KO[ar.comp] });
    return out;
  }

  /* ---------- 테스트·비교용 지표(03 문서 4-2절 정의) ---------- */
  function signature(song) {
    var pc = new Array(12).fill(0), contour = new Array(64).fill(0);
    song.events.forEach(function (e) {
      if (e.inst === 'hat') return;
      pc[e.midi % 12] += e.dur;
      if (e.inst === 'lead') { var k = Math.round(e.t * 2); if (k < 64) contour[k] = Math.max(contour[k], e.midi); }
    });
    return { pc: pc, contour: contour, bpm: song.bpm };
  }
  // 0=같음, 1=전혀 다름: 0.3×음 구성 + 0.5×멜로디 윤곽 + 0.2×빠르기
  function distance(a, b) {
    var dot = 0, na = 0, nb = 0, i;
    for (i = 0; i < 12; i++) { dot += a.pc[i] * b.pc[i]; na += a.pc[i] * a.pc[i]; nb += b.pc[i] * b.pc[i]; }
    var dpc = na && nb ? 1 - dot / Math.sqrt(na * nb) : (na || nb ? 1 : 0), dc = 0;
    for (i = 0; i < 64; i++) dc += (!a.contour[i] !== !b.contour[i]) ? 1 : Math.min(12, Math.abs(a.contour[i] - b.contour[i])) / 12;
    return 0.3 * dpc + 0.5 * dc / 64 + 0.2 * Math.min(1, Math.abs(a.bpm - b.bpm) / 48);
  }

  return {
    METHODS: ['D', 'B', 'A'], METHOD_NAME: { D: '분위기 + 스캔', B: '스캔만', A: '팔레트(지금 방식)' },
    PENTA: PENTA, SCALE: SCALE, PROG: PROG, RHYTHM: RHYTHM, BPM: BPM, LEADS: LEADS, CUT: CUT, NOTE_KO: NOTE_KO, NOTE_EN: NOTE_EN,
    INST_KO: INST_KO, hexHsl: hexHsl,
    toSeed: toSeed, arrange: arrange, energy: energy, tempo: tempo, compose: compose, explain: explain, rootMidi: rootMidi, signature: signature, distance: distance
  };
});
