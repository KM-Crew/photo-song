// song/render.js — 음표 이벤트 → 악기 소리(Web Audio), OfflineAudioContext 로 굽기, WAV 만들기.
// 녹음 파일 없이 계산으로 악기 소리를 만든다. 전자음(톱니파·사인파 발진기)은 쓰지 않는다.
//   통기타·하프·콘트라베이스: 줄 모델(잡음으로 튕긴 줄이 지연선을 돌며 잦아드는 방식, Karplus–Strong 확장형)
//   피아노: 배음마다 따로 잦아드는 합성(줄 굳기 때문에 살짝 높아지는 배음, 두 줄의 미세한 어긋남, 해머 소리)
//   오르골: 쇠 빗살 한 가닥이 핀에 튕겨 우는 소리. 외팔보 진동의 배음(1 · 6.27 · 17.55배)은 금방 사라지고 기음이 길게 남는다
//   첼로: 활로 켜는 줄. 배음을 하나씩 계산해 더하고, 몸통 울림·비브라토·활 잡음을 입힌 지속음(사용자 지시 2026-11-30: 부드러운 저음 멜로디)
//   셰이커: 걸러 낸 잡음
// 음이 넘어갈 때 딱딱하지 않게: 앞 음의 여운이 다음 음과 겹쳐 이어지고(곡의 기운이 고요할수록 길게, 반주는 짧게),
// 같은 음을 다시 치면 앞 음을 부드럽게 멈추고, 사라질 때는 지수 곡선으로,
// 사람이 연주하듯 시작 시각·세기를 아주 조금씩 다르게(음 번호로 정하는 값이라 매번 같음), 넓게 퍼지는 방 울림.
// 같은 음은 언제나 같은 소리(잡음 씨앗 고정). 음 하나는 한 번만 계산해 소리 장치(ctx)마다 보관한다.
// 호환 규칙(color-melody docs/prep/04-compat.md 7절): webkit 접두어 받기, cancelAndHoldAtTime 금지, 굽기는 oncomplete + Promise 둘 다.
//   LabRender.play(ctx, song)            → { t0, end, stop() }   ctx 는 버튼 클릭 안에서 만들거나 resume 한 것
//   LabRender.warm(ctx, song)            → 미리 계산(재생 버튼을 누르기 전에 불러 두면 첫 재생이 빨라짐)
//   LabRender.renderOffline(song)        → Promise<AudioBuffer> (모노 44100Hz)
//   LabRender.synthNote(inst, midi, velB, sr) → Float32Array   순수 함수, node 에서도 동작
//   LabRender.wavBytes(Float32Array, sr) → Uint8Array (16비트 모노 WAV) — 순수 함수
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LabRender = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var freq = function (midi) { return 440 * Math.pow(2, (midi - 69) / 12); };
  var clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  function lcg(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  /* ---------- 악기 음 만들기(순수 계산) ---------- */
  // 줄 악기 설정. t60: 기준 음(ref)에서 소리가 1/1000 로 줄어드는 시간(초), half: 이만큼 높아지면 절반
  // damp: 줄의 먹먹함(0~0.5, 클수록 높은 배음이 빨리 사라짐), pos: 튕기는 자리(줄 길이 대비), cut: 튕김의 밝기(Hz, 여리게·보통·세게)
  // fin: 소리가 차오르는 시간(초). 손가락으로 뜯는 하프는 조금 길게 잡아 '틱' 하는 날카로운 시작을 없앤다
  var STRING = {
    guitar: { t60: 2.6, ref: 52, half: 30, tMin: 0.9, tMax: 3.0, damp: 0.5, slope: 0.008, pos: 0.18, cut: [1700, 2800, 4400], max: 2.2, seed: 101, fin: 0.004 },
    harp:   { t60: 4.6, ref: 60, half: 28, tMin: 1.6, tMax: 5.5, damp: 0.44, slope: 0.008, pos: 0.42, cut: [650, 1000, 1450], max: 3.2, seed: 202, fin: 0.008 },
    bass:   { t60: 1.5, ref: 40, half: 40, tMin: 1.0, tMax: 1.8, damp: 0.5, slope: 0, pos: 0.27, cut: [380, 520, 700], max: 1.5, seed: 303, fin: 0.003 }
  };
  var pianoT60 = function (midi) { return clamp(7 * Math.pow(2, -(midi - 40) / 16), 1.0, 8); };
  var boxT60 = function (midi) { return clamp(4.8 * Math.pow(2, -(midi - 72) / 18), 1.8, 6); };

  var CELLO_SEC = 3.4;
  function noteSeconds(inst, midi) {
    if (inst === 'cello') return CELLO_SEC;
    if (inst === 'piano') return Math.min(2.4, pianoT60(midi) * 0.9);
    if (inst === 'musicbox') return Math.min(3.4, boxT60(midi) * 0.8);
    var P = STRING[inst] || STRING.guitar;
    return Math.min(P.max, clamp(P.t60 * Math.pow(2, -(midi - P.ref) / P.half), P.tMin, P.tMax) * 0.85);
  }

  // 한 번 지나가는 저역 통과(1극)를 두 번. wrap 이면 끝과 처음이 이어진 것으로 본다(지연선용)
  function soften(a, fc, sr, wrap) {
    var k = 1 - Math.exp(-2 * Math.PI * fc / sr), n = a.length, y, i, pass;
    for (pass = 0; pass < 2; pass++) {
      y = 0;
      if (wrap) for (i = 0; i < n; i++) y += k * (a[i] - y);
      for (i = 0; i < n; i++) { y += k * (a[i] - y); a[i] = y; }
    }
  }

  function finishNote(out, sr, rise) {
    var n = out.length, peak = 0, i, fin = Math.min(n, Math.max(1, Math.floor(sr * (rise || 0.001)))), fout = Math.min(n, Math.floor(sr * 0.04));
    for (i = 0; i < fin; i++) out[i] *= Math.sin(Math.PI / 2 * i / fin); // 처음 1~4ms: 딸깍 소리 방지(부드러운 곡선으로 차오름)
    for (i = 0; i < fout; i++) out[n - 1 - i] *= i / fout;       // 끝 40ms: 잘린 자리 정리
    for (i = 0; i < n; i++) { var a = Math.abs(out[i]); if (a > peak) peak = a; }
    var g = peak > 1e-9 ? 0.9 / peak : 0;
    for (i = 0; i < n; i++) out[i] *= g;                         // 가장 큰 값을 0.9 로 맞춤
    return out;
  }

  // 줄 모델: 잡음으로 채운 지연선(줄 한 바퀴)을 돌리며 저역 통과 + 감쇠. 미세 조율은 전역 통과 필터로 맞춘다
  function stringNote(out, sr, midi, velB, P) {
    var f0 = freq(midi), w0 = 2 * Math.PI * f0 / sr;
    var S = clamp(P.damp - (midi - 48) * P.slope, 0.08, 0.5);
    var t60 = clamp(P.t60 * Math.pow(2, -(midi - P.ref) / P.half), P.tMin, P.tMax);
    var gl = Math.sqrt((1 - S) * (1 - S) + S * S + 2 * S * (1 - S) * Math.cos(w0));      // 루프 필터가 기음에서 깎는 양
    var rho = Math.min(0.99995, Math.pow(10, -3 / (f0 * t60)) / gl);
    var dl = Math.atan2(S * Math.sin(w0), (1 - S) + S * Math.cos(w0)) / w0;               // 루프 필터 지연(샘플)
    var D = sr / f0 - dl, N = Math.max(2, Math.floor(D - 0.2)), d = D - N;
    var C = Math.sin((1 - d) * w0 / 2) / Math.sin((1 + d) * w0 / 2);                       // 나머지 지연 d 를 만드는 전역 통과 계수
    var line = new Float64Array(N), r = lcg(P.seed * 1000 + midi), i;
    for (i = 0; i < N; i++) line[i] = r() * 2 - 1;
    soften(line, P.cut[velB] * Math.pow(f0 / 196, 0.3), sr, true);                         // 튕김의 밝기(세게 칠수록 밝게)
    var pick = Math.max(1, Math.round(P.pos * N)), ex = new Float64Array(N), mean = 0;
    for (i = 0; i < N; i++) { ex[i] = line[i] - line[(i - pick + N) % N]; mean += ex[i]; } // 튕기는 자리에 따라 빠지는 배음
    mean /= N;
    for (i = 0; i < N; i++) line[i] = ex[i] - mean;
    var idx = 0, px = 0, ax = 0, ay = 0, n = out.length;
    for (i = 0; i < n; i++) {
      var x = line[idx], lp = rho * ((1 - S) * x + S * px); px = x;
      var y = C * lp + ax - C * ay; ax = lp; ay = y;
      line[idx] = y; if (++idx === N) idx = 0;
      out[i] = x;
    }
    return finishNote(out, sr, P.fin);
  }

  // 감쇠 공명기 하나(y[n] = 2r·cos(w)·y[n-1] − r²·y[n-2]): 주파수 f, 세기 amp, t60 초 동안 1/1000 로 잦아드는 울림을 out 에 더한다
  function resonate(out, sr, f, amp, t60) {
    var n = out.length, w = 2 * Math.PI * f / sr, r = Math.pow(10, -3 / (t60 * sr)), c = 2 * r * Math.cos(w), r2 = r * r;
    var y0 = 0, y1 = amp * r * Math.sin(w), m = Math.min(n, Math.ceil(t60 * sr)), y;
    if (m > 1) out[1] += y1;
    for (var j = 2; j < m; j++) { y = c * y1 - r2 * y0; out[j] += y; y0 = y1; y1 = y; }
  }

  // 오르골: 쇠 빗살(한쪽이 고정된 막대)이 핀에 튕겨 운다. 막대의 진동 배음 6.27·17.55배는 반짝이고 금방 사라지며,
  // 기음과 아주 살짝 어긋난 짝 울림(빗살·나무 상자)이 천천히 일렁인다. 핀이 빗살을 놓는 '톡' 소리는 아주 작게
  var BOX = [[1, 1, 1], [1.0006, 0.14, 0.8], [2, 0.09, 0.4], [3, 0.03, 0.25], [6.27, 0.14, 0.1, 1], [17.55, 0.04, 0.03, 1]];   // [배수, 세기, 감쇠 비율, 세기 따라 밝기]
  function musicboxNote(out, sr, midi, velB) {
    var f0 = freq(midi), T = boxT60(midi), top = Math.min(0.45 * sr, 12000), bright = [0.65, 1, 1.35][velB], i;
    BOX.forEach(function (p) {
      var f = f0 * p[0]; if (f > top) return;
      resonate(out, sr, f, p[1] * (p[3] ? bright : 1), Math.max(0.02, T * p[2]));
    });
    var tn = Math.min(out.length, Math.floor(sr * 0.004)), tick = new Float64Array(tn), r = lcg(505000 + midi);
    for (i = 0; i < tn; i++) tick[i] = (r() * 2 - 1) * Math.exp(-i / (0.0008 * sr));
    soften(tick, 2000, sr, false);
    for (i = 0; i < tn; i++) out[i] += tick[i] * 0.05 * bright;
    return finishNote(out, sr, 0.007);
  }

  // 피아노: 배음마다 감쇠 공명기 하나. 낮은 배음은 살짝 어긋난 두 줄
  function pianoNote(out, sr, midi, velB) {
    var f0 = freq(midi), n = out.length, B = clamp(3.5e-4 * Math.pow(2, (midi - 60) / 9), 1e-4, 6e-3);
    var t1 = pianoT60(midi), p = [1.9, 1.5, 1.2][velB], kc = [9, 14, 22][velB] * clamp(Math.pow(2, -(midi - 60) / 24), 0.4, 1.6);
    var top = Math.min(0.45 * sr, 9000), sum = 0, i;
    var add = function (f, amp, t60) { resonate(out, sr, f, amp, t60); };
    for (var k = 1; k <= 24; k++) {
      var fk = k * f0 * Math.sqrt(1 + B * k * k); if (fk > top) break;
      var a = Math.abs(Math.sin(Math.PI * k / 8.3)) / Math.pow(k, p) * Math.exp(-k / kc);   // 해머가 치는 자리 + 세기에 따른 밝기
      if (a < 1e-4) continue;
      var t60 = t1 / (1 + 0.22 * (k - 1));
      sum += a;
      if (k <= 8) { add(fk * 1.00046, a * 0.6, t60); add(fk * 0.99954, a * 0.4, t60 * 0.92); } // ±0.8센트
      else add(fk, a, t60);
    }
    var tn = Math.min(n, Math.floor(sr * 0.04)), th = new Float64Array(tn), r = lcg(404000 + midi);
    for (i = 0; i < tn; i++) th[i] = (r() * 2 - 1) * Math.exp(-i / (0.006 * sr));          // 해머가 닿는 둔탁한 소리
    soften(th, 900, sr, false);
    for (i = 0; i < tn; i++) out[i] += th[i] * sum * 0.5 * (1 + velB);
    return finishNote(out, sr);
  }

  // 첼로: 활이 줄을 붙잡았다 놓기를 되풀이해(헬름홀츠 운동) 배음이 1/k 로 고르게 선다. 배음마다 위상을 돌려 더한다(발진기 노드 아님).
  // 첼로다움은 몸통: 배음이 몸통 울림(200·420Hz, 2.3kHz 언저리)을 지나며 세기가 정해지고, 비브라토 때 그 세기가 일렁인다.
  // 활을 천천히 대며 차오르고(여릴수록 느리게), 활 압력이 살짝 흔들리고, '쓱' 하는 활 잡음은 아주 작게. 음 길이는 재생 쪽에서 정한다(3초 넘게 켜면 스스로 잦아듦)
  var CELLO_BODY = [[200, 50, 1], [420, 90, 0.7], [2300, 600, 0.45]];   // [가운데 Hz, 폭, 세기]
  function celloNote(out, sr, midi, velB) {
    var f0 = freq(midi), n = out.length, K = Math.max(1, Math.min(16, Math.floor(4000 / f0))), cut = [1300, 1900, 2700][velB], rise = [0.16, 0.12, 0.09][velB];
    var r = lcg(606000 + midi), ph = [r(), r(), r(), r()].map(function (v) { return v * 2 * Math.PI; });
    var body = function (f) { var g = 0.3; CELLO_BODY.forEach(function (p) { var x = (f - p[0]) / p[1]; g += p[2] / (1 + x * x); }); return g * Math.exp(-f / cut); };
    var zr = new Float64Array(K + 1), zi = new Float64Array(K + 1), amp = new Float64Array(K + 1), k, i, B = 32;
    for (k = 1; k <= K; k++) { var a0 = r() * 2 * Math.PI; zr[k] = Math.cos(a0); zi[k] = Math.sin(a0); }
    var fadeAt = CELLO_SEC - 0.8;
    for (var b0 = 0; b0 < n; b0 += B) {
      var t = b0 / sr, b1 = Math.min(n, b0 + B);
      var vd = 13 * clamp((t - 0.18) / 0.4, 0, 1);                                            // 비브라토는 0.2초 뒤부터 서서히(±13센트, 5.2Hz)
      var cents = vd * Math.sin(2 * Math.PI * 5.2 * t + ph[0]) + 3 * Math.sin(2 * Math.PI * 0.37 * t + ph[1]);
      var f = f0 * Math.pow(2, cents / 1200), dp = 2 * Math.PI * f / sr, wr = Math.cos(dp), wi = Math.sin(dp);
      var env = (t < rise ? Math.pow(Math.sin(Math.PI / 2 * t / rise), 2) : 1) * (t > fadeAt ? 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, (t - fadeAt) / 0.8)) : 1)
        * (1 + 0.035 * Math.sin(2 * Math.PI * 0.8 * t + ph[2]) + 0.025 * Math.sin(2 * Math.PI * 2.1 * t + ph[3]));   // 활 압력의 작은 흔들림
      var kr = 1, ki = 0;
      for (k = 1; k <= K; k++) {
        var nr = kr * wr - ki * wi; ki = kr * wi + ki * wr; kr = nr;                        // k번째 배음의 한 샘플 회전
        var target = env * body(k * f) / k, a = amp[k], da = (target - a) / (b1 - b0), xr = zr[k], xi = zi[k];
        for (i = b0; i < b1; i++) { var tr = xr * kr - xi * ki; xi = xr * ki + xi * kr; xr = tr; a += da; out[i] += a * xi; }
        var m = 1 / Math.sqrt(xr * xr + xi * xi); zr[k] = xr * m; zi[k] = xi * m; amp[k] = target;
      }
    }
    var nz = new Float64Array(n), rn = lcg(616000 + midi), lo = new Float64Array(n), g0 = 0;   // 활 잡음: 700Hz~3.5kHz 띠
    for (i = 0; i < n; i++) nz[i] = lo[i] = rn() * 2 - 1;
    soften(nz, 3500, sr, false); soften(lo, 700, sr, false);
    for (k = 1; k <= K; k++) g0 += body(k * f0) / k;
    for (i = 0; i < n; i++) { var tt = i / sr; out[i] += (nz[i] - lo[i]) * g0 * (0.05 * Math.exp(-tt / 0.06) + 0.02) * (tt < 0.01 ? tt / 0.01 : 1) * (tt > fadeAt ? Math.max(0, 1 - (tt - fadeAt) / 0.8) : 1); }
    return finishNote(out, sr);
  }

  // inst: 'guitar' | 'harp' | 'bass' | 'piano' | 'musicbox' | 'cello', velB: 0 여리게 · 1 보통 · 2 세게
  function synthInto(out, sr, inst, midi, velB) {
    velB = clamp(velB | 0, 0, 2);
    if (inst === 'cello') return celloNote(out, sr, midi, velB);
    if (inst === 'piano') return pianoNote(out, sr, midi, velB);
    if (inst === 'musicbox') return musicboxNote(out, sr, midi, velB);
    return stringNote(out, sr, midi, velB, STRING[inst] || STRING.guitar);
  }
  function synthNote(inst, midi, velB, sr) {
    sr = sr || 44100;
    return synthInto(new Float32Array(Math.ceil(noteSeconds(inst, midi) * sr)), sr, inst, midi, velB);
  }
  var velBucket = function (vel) { return vel < 0.4 ? 0 : vel < 0.58 ? 1 : 2; };

  /* ---------- 소리 장치마다 음 보관 ---------- */
  var store = typeof WeakMap !== 'undefined' ? new WeakMap() : null, MAX_NOTES = 90;
  function noteBuffer(ctx, inst, midi, velB) {
    var box = store && store.get(ctx);
    if (!box) { box = { map: {}, count: 0 }; if (store) store.set(ctx, box); }
    var key = inst + ':' + midi + ':' + velB, buf = box.map[key];
    if (buf) return buf;
    if (box.count >= MAX_NOTES) { box.map = {}; box.count = 0; }     // 오래 쓰면 비우고 다시(메모리 한도)
    buf = ctx.createBuffer(1, Math.ceil(noteSeconds(inst, midi) * ctx.sampleRate), ctx.sampleRate);
    synthInto(buf.getChannelData(0), ctx.sampleRate, inst, midi, velB);
    box.map[key] = buf; box.count++;
    return buf;
  }

  // 잡음 버퍼(셰이커용). 고정 씨앗이라 매번 같은 잡음. cut 을 주면 부드럽게 거른다
  function noiseBuffer(ctx, seconds, decay, seed, cut) {
    var n = Math.max(1, Math.floor(ctx.sampleRate * seconds)), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0), r = lcg(seed), i;
    for (i = 0; i < n; i++) d[i] = (r() * 2 - 1) * (decay ? Math.pow(1 - i / n, decay) : 1);
    if (cut) { soften(d, cut, ctx.sampleRate, false); var pk = 0; for (i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); if (pk) for (i = 0; i < n; i++) d[i] /= pk; }
    return buf;
  }
  // 방 울림(좌우 2채널): 아주 짧게 비운 뒤 서서히 차오르고 길게 사라지는 거른 잡음. 좌우 씨앗이 달라 소리가 넓게 퍼진다
  function roomBuffer(ctx, seconds) {
    var sr = ctx.sampleRate, n = Math.floor(sr * seconds), buf = ctx.createBuffer(2, n, sr), pre = Math.floor(sr * 0.012), up = Math.floor(sr * 0.03);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch), r = lcg(71 + ch * 13), i, pk = 0;
      for (i = pre; i < n; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - (i - pre) / (n - pre), 3.2) * Math.min(1, (i - pre) / up);
      soften(d, 4200, sr, false);
      for (i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
      if (pk) for (i = 0; i < n; i++) d[i] /= pk;
    }
    return buf;
  }
  // 음 번호 i 로 정하는 0~1 값(사람 손의 미세한 흔들림 흉내). 난수가 아니라서 같은 곡은 언제나 같게 연주된다
  var wobble = function (i, k) { return (Math.imul((i + 1) * 31 + k, 2654435761) >>> 0) / 4294967296; };

  /* ---------- 곡 예약 ---------- */
  // 옛 곡(악기 구성이 없는 방식 A·B)과 옛 이름(pad, 종소리 등)도 받는다
  var LEGACY_LEAD = { piano: 'piano', bell: 'musicbox', pluck: 'harp' };
  function instOf(song, e) {
    var name = song.inst ? song.inst[e.inst] : null;
    if (name) return name;
    return e.inst === 'lead' ? (LEGACY_LEAD[song.lead] || 'piano') : e.inst === 'bass' ? 'bass' : e.inst === 'spark' ? 'harp' : e.inst === 'hat' ? 'shaker' : 'piano';
  }
  // level: 음량, acc: 반주일 때 곱하는 값(멜로디보다 작게), ring: 음표 길이 뒤에 더 울리는 시간(초, −1 이면 끝까지), rel: 사라지는 시간(지수 곡선)
  var MIX = {
    guitar:   { level: 0.85, acc: 0.62, ring: 0.5, rel: 0.25, roll: 0.022 },
    piano:    { level: 0.6, acc: 0.55, ring: 0.4, rel: 0.35, roll: 0.012 },
    harp:     { level: 0.72, acc: 0.55, ring: -1, rel: 0.25, roll: 0.03 },
    musicbox: { level: 0.42, acc: 0.6, ring: -1, rel: 0.25, roll: 0.02 },
    cello:    { level: 0.24, acc: 0.6, ring: 0.25, rel: 0.4, roll: 0.02 },   // 지속음이라 평균 세기가 커서 낮게(크롬 굽기에서 그 곡의 예전 오르골 판과 평균 세기가 같도록 맞춘 값)
    bass:     { level: 0.62, acc: 1, ring: 0.35, rel: 0.45, roll: 0 }
  };
  // 음표 길이 뒤에 남기는 여운(초)과 사라지는 시간: [고요, 보통, 풍성]. 다음 음과는 겹쳐 이어지되(딱딱하지 않게)
  // 반주가 끝까지 울려 가운데 구간에 소리가 겹겹이 쌓이지 않게 한다(사용자 지시 2026-11-30: 가운데가 과하게 풍성함)
  var TAIL = { lead: [1.6, 1.3, 1.1], comp: [1.2, 0.95, 0.75] }, FADE = { lead: 0.9, comp: 0.75 };
  // 활로 켜는 첼로는 음표 길이만큼 소리가 이어지므로 여운을 짧게: 다음 음의 활이 차오르는 동안(0.1초 남짓) 앞 음이 잦아들며 겹쳐 이어진다
  var BOW_TAIL = [0.3, 0.25, 0.2];
  // 최종 음량(압축 뒤), [고요, 보통, 풍성]. 사용자 지시 2026-11-30: 전체 음량을 그때(a0b8a01)의 80%로 → 예시 곡마다 평균 세기(RMS)가 그 판보다 약 −1.9dB 가 되게 맞춘 값
  var VOLUME = [0.57, 0.65, 0.73];   // 압축이 큰 소리를 더 누르므로 풍성한 곡을 조금 더 높게 잡아 곡마다 같은 비율로 줄게 함
  function biquad(ctx, type, f, gain, q) { var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (gain != null) b.gain.value = gain; if (q != null) b.Q.value = q; return b; }
  // 악기별 통로: 울림통 느낌을 내는 간단한 음색 보정
  function makeBus(ctx, name, dest) {
    var chain = name === 'guitar' ? [biquad(ctx, 'peaking', 110, 3, 1.2), biquad(ctx, 'peaking', 240, 2.5, 1.5), biquad(ctx, 'highshelf', 5000, -3)]
      : name === 'piano' ? [biquad(ctx, 'lowshelf', 180, 2), biquad(ctx, 'highshelf', 6000, -2)]
      : name === 'harp' ? [biquad(ctx, 'peaking', 220, 1.5, 1), biquad(ctx, 'highshelf', 4500, -4)]
      : name === 'musicbox' ? [biquad(ctx, 'highpass', 200, null, 0.7), biquad(ctx, 'peaking', 1000, 2, 0.9), biquad(ctx, 'highshelf', 7000, -3)]
      : name === 'cello' ? [biquad(ctx, 'peaking', 230, 1.5, 1), biquad(ctx, 'highshelf', 4000, -4)]
      : name === 'bass' ? [biquad(ctx, 'peaking', 90, 3, 1), biquad(ctx, 'lowpass', 1400, null, 0.5)]
      : name === 'shaker' ? [biquad(ctx, 'bandpass', 6000, null, 0.8)] : [];
    var input = ctx.createGain(), last = input;
    chain.forEach(function (n) { last.connect(n); last = n; });
    last.connect(dest);
    return input;
  }

  // 곡 전체를 ctx 시계의 t0 부터 예약한다. 돌려주는 stop() 은 남은 소리를 바로 끊는다.
  function schedule(ctx, song, t0, opts) {
    opts = opts || {};
    var spb = 60 / song.bpm, live = [], buses = {};
    var master = ctx.createGain(), comp = ctx.createDynamicsCompressor(), vol = ctx.createGain();
    // 음을 잇는 압축: 음이 튀어 오르는 순간은 살짝 누르고(빠른 attack) 잦아드는 동안 천천히 풀어(release) 음과 음 사이 골을 얕게 한다
    // (사용자 지시 2026-11-30: 음 사이가 딱딱 떨어짐 → 부드럽게 연결). 최종 음량은 압축 뒤 vol 한 곳에서 정한다
    var E = song.energy == null ? 2 : song.energy;   // 곡의 기운(0 고요 · 1 보통 · 2 풍성). 옛 곡은 풍성으로 봄
    master.gain.value = 0.8; comp.threshold.value = -24; comp.knee.value = 8; comp.ratio.value = 2.5; comp.attack.value = 0.004; comp.release.value = 0.35;
    vol.gain.value = VOLUME[E];
    master.connect(comp); comp.connect(vol); vol.connect(ctx.destination);
    if (opts.reverb !== false) {                     // 방 울림: 직접 만든 감쇠 잡음(녹음된 임펄스 파일 없음)
      var conv = ctx.createConvolver(), wet = ctx.createGain(); conv.buffer = roomBuffer(ctx, 2.6); wet.gain.value = 0.32;
      master.connect(conv); conv.connect(wet); wet.connect(comp);
    }
    var bus = function (name) { return buses[name] || (buses[name] = makeBus(ctx, name, master)); };
    var shake = null, lastKey = '', inChord = 0, ringing = {};
    song.events.forEach(function (e, idx) {
      var name = instOf(song, e), t = t0 + e.t * spb, len = e.dur * spb, g = ctx.createGain(), s = ctx.createBufferSource();
      if (name !== 'shaker' && e.inst !== 'bass') t += wobble(idx, 1) * 0.012;   // 시작을 0~12ms 늦춤(박자 칸에 기계처럼 딱 붙지 않게)
      if (name === 'shaker') {                       // 걸러 낸 잡음을 부드럽게 올렸다 내림
        s.buffer = shake || (shake = noiseBuffer(ctx, 0.14, 0, 3));
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(e.vel * 0.55, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        s.connect(g); g.connect(bus('shaker')); s.start(t); s.stop(t + 0.13); live.push(s);
        return;
      }
      var M = MIX[name] || MIX.piano, buf = noteBuffer(ctx, name, e.midi, velBucket(e.vel)), accomp = e.inst === 'comp' || e.inst === 'pad';
      var key = e.inst + '@' + e.t; inChord = key === lastKey ? inChord + 1 : 0; lastKey = key;
      if (accomp) t += inChord * M.roll;             // 화음은 낮은 음부터 살짝 굴려서(손으로 치듯)
      var role = e.inst === 'lead' ? 'lead' : accomp ? 'comp' : '', tail = name === 'cello' ? BOW_TAIL[E] : role ? TAIL[role][E] : e.inst === 'spark' ? -1 : M.ring, rel = name === 'cello' ? M.rel : role ? FADE[role] : M.rel;
      var hold = tail < 0 ? buf.duration : Math.min(buf.duration, len + tail);
      var level = e.vel * M.level * (accomp ? M.acc : 1) * (0.94 + 0.12 * wobble(idx, 2));   // 세기도 ±6% 안에서 음마다 조금씩
      g.gain.setValueAtTime(level, t);
      if (hold < buf.duration) { g.gain.setValueAtTime(level, t + hold); g.gain.setTargetAtTime(0, t + hold, rel / 3); }
      // 같은 악기·같은 줄(빗살)을 다시 튕기면 앞 음은 손끝에 닿아 멎는다: 두 소리가 겹쳐 덜컹이지 않게 60ms 남짓에 걸쳐 부드럽게 줄임
      var same = name + ':' + e.midi, prev = ringing[same];
      if (prev && prev.until > t && t - prev.t > 0.02) {
        var from = Math.max(prev.t + 0.01, t - 0.005);
        prev.g.gain.cancelScheduledValues(from);           // 앞 음에 예약돼 있던 '사라지기'를 지우고 여기서 멈춤
        prev.g.gain.setValueAtTime(prev.level, from); prev.g.gain.setTargetAtTime(0, t, 0.06);
      }
      ringing[same] = { g: g, level: level, t: t, until: t + hold };
      s.buffer = buf; s.connect(g); g.connect(bus(name)); s.start(t); s.stop(t + Math.min(buf.duration, hold + rel * 2) + 0.02); live.push(s);
    });
    return {
      t0: t0, end: t0 + song.seconds, voices: live.length,
      stop: function () {
        try { master.gain.setValueAtTime(0, ctx.currentTime); master.disconnect(); } catch (err) { /* 이미 끊김 */ }
        live.forEach(function (n) { try { n.stop(0); } catch (err) { /* 이미 멈춤 */ } });
      }
    };
  }

  // 이 곡에 필요한 음을 미리 계산해 둔다(돌려주는 값: 계산해 둔 음의 수)
  function warm(ctx, song) {
    var n = 0;
    song.events.forEach(function (e) { var name = instOf(song, e); if (name !== 'shaker') { noteBuffer(ctx, name, e.midi, velBucket(e.vel)); n++; } });
    return n;
  }

  function play(ctx, song, opts) { warm(ctx, song); return schedule(ctx, song, ctx.currentTime + 0.08, opts); }

  function renderOffline(song, sampleRate, opts) {
    var OAC = (typeof self !== 'undefined' && (self.OfflineAudioContext || self.webkitOfflineAudioContext));
    if (!OAC) return Promise.reject(new Error('이 브라우저는 소리를 파일로 구울 수 없어요'));
    sampleRate = sampleRate || 44100;
    var ctx = new OAC(1, Math.ceil(song.seconds * sampleRate), sampleRate);
    schedule(ctx, song, 0, opts);
    return new Promise(function (resolve, reject) {
      var done = false, finish = function (buf) { if (!done && buf) { done = true; resolve(buf); } };
      ctx.oncomplete = function (ev) { finish(ev.renderedBuffer); };
      try { var p = ctx.startRendering(); if (p && p.then) p.then(finish, reject); } catch (err) { reject(err); }
    });
  }

  function wavBytes(samples, sampleRate) {
    var n = samples.length, out = new Uint8Array(44 + n * 2), v = new DataView(out.buffer);
    var str = function (o, s) { for (var i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
    return out;
  }
  // 구운 소리 점검용: 최대 진폭, 평균 세기(RMS), 구간별 RMS
  function measure(samples, parts) {
    var peak = 0, sum = 0, i, seg = [], per = Math.floor(samples.length / (parts || 1)) || 1;
    for (i = 0; i < samples.length; i++) { var a = Math.abs(samples[i]); if (a > peak) peak = a; sum += a * a; }
    for (var p = 0; p < (parts || 1); p++) { var s = 0; for (i = p * per; i < (p + 1) * per && i < samples.length; i++) s += samples[i] * samples[i]; seg.push(Math.sqrt(s / per)); }
    return { peak: peak, rms: Math.sqrt(sum / (samples.length || 1)), parts: seg };
  }

  return { play: play, schedule: schedule, warm: warm, renderOffline: renderOffline, synthNote: synthNote, noteSeconds: noteSeconds, velBucket: velBucket, instOf: instOf,
    INSTRUMENTS: ['guitar', 'piano', 'harp', 'musicbox', 'cello', 'bass'], wavBytes: wavBytes, measure: measure, freq: freq };
});
