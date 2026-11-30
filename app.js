/* app.js — 카르픽토리아: 사진 → 노래 (첫 화면 · 결과 · 받은 노래)
   흐름: ① 사진 분석(song/analyze → compose.toSeed) → ② 분위기를 글로(song/prompt.mood) → ③ 음악 주문서(prompt.prompt)
        → ④ 음원 생성(compose 방식 D + 주문서의 악기 구성 → song/render 가 악기 소리로 연주)
   사진은 메모리에만 둔다. 서버·저장·외부 요청 없음. */
'use strict';
const A = LabAnalyze, C = LabCompose, R = LabRender, L = LabSeedLink, S = LabSamples, P = LabPrompt;
const SAMPLES = ['설경', '노을', '숲', '야경', '네온'];   // ▲▼▲▼▲ 로 맞물려 사다리꼴 액자가 됨
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const cur = { seed: null, cols: null, pic: null, name: '', auto: false };   // 지금 사진의 곡(새로고침하면 사라짐)
const audio = { ctx: null, playing: null, raf: 0 };

/* ---------- 사진 → 픽셀 (축소 방법은 lab 과 같게: 긴 변 512 → 분석 크기. 바꾸면 같은 사진의 곡이 달라짐) ---------- */
const fit = (w, h, max) => { const k = Math.min(1, max / Math.max(w, h)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; };
function canvasOf(src, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(src, 0, 0, w, h); return c; }
function pixelsOf(src, sw, sh) {
  const t = A.targetSize(sw, sh);
  let step = src;
  if (Math.max(sw, sh) > 512) { const m = fit(sw, sh, 512); step = canvasOf(src, m.w, m.h); }
  const c = document.createElement('canvas'); c.width = t.w; c.height = t.h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(step, 0, 0, t.w, t.h);
  const d = x.getImageData(0, 0, t.w, t.h);
  return { data: d.data, width: t.w, height: t.h };
}
function sampleCanvas(kind, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(S.makeImage(kind, 0, w, h).data, w, h), 0, 0);
  return c;
}
function setSong(pixels, pic, name) {
  const f = A.analyze(pixels);
  Object.assign(cur, { seed: C.toSeed(f), cols: f.layout.columns.map(c => c.hex), pic, name, auto: true });
  Router.go('/song');
}
function loadFile(file, say) {
  if (!file) return;
  if (file.type && !/^image\//.test(file.type)) return say('그림 파일이 아니에요. 사진을 골라 주세요.');
  say('사진을 읽는 중…');
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    try {
      const w = img.naturalWidth, h = img.naturalHeight, v = fit(w, h, 1280);
      setSong(pixelsOf(img, w, h), canvasOf(img, v.w, v.h), '내 사진');
    } catch (e) { console.error(e); say('사진을 분석하지 못했어요. 다른 사진으로 해 보세요.'); }
  };
  img.onerror = () => { URL.revokeObjectURL(url); say('이 사진 형식은 열 수 없어요. 화면을 캡처해서 넣거나 아래 예시로 들어 보세요.'); };
  img.src = url;
}
// 예시는 생성기가 만든 128×96 픽셀을 그대로 분석(브라우저 축소를 거치지 않아 테스트와 같은 곡)
const loadSample = kind => setSong(S.makeImage(kind), sampleCanvas(kind, 384, 288), '예시 그림 · ' + kind);

/* ---------- 소리 장치: 버튼을 누른 그 순간에 켜야 아이폰·자동 재생 차단을 넘음 ---------- */
function ensureCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audio.ctx) { try { audio.ctx = new AC(); } catch (e) { return null; } }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 없는 브라우저 */ }
  if (audio.ctx.state !== 'running' && audio.ctx.resume) { const p = audio.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  return audio.ctx;
}

/* ---------- 앱으로 설치(PWA): 안드로이드·PC 크롬은 설치 창, 아이폰은 '홈 화면에 추가' 안내, 앱 안 브라우저는 다른 브라우저로 ---------- */
const UA = navigator.userAgent;
const INAPP = /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(UA);
const TOUCH = IOS || /Android/i.test(UA) || matchMedia('(pointer: coarse)').matches;
const install = { prompt: null, done: false };
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function installMode() {
  if (install.done || standalone()) return '';
  if (install.prompt) return 'prompt';
  if (INAPP) return 'inapp';
  if (IOS) return 'ios';
  return TOUCH ? 'menu' : '';
}
const INSTALL_HELP = {
  ios: 'Safari 아래쪽 공유 버튼(□↑)을 누르고 \'홈 화면에 추가\'를 고르면 앱처럼 열려요.',
  inapp: '이 앱 안의 브라우저에서는 설치가 안 돼요. 오른쪽 위·아래 메뉴(⋯)에서 \'다른 브라우저로 열기\'를 누른 뒤 설치해 주세요.',
  menu: '브라우저 메뉴(⋮)에서 \'앱 설치\' 또는 \'홈 화면에 추가\'를 눌러 주세요.'
};
function refreshInstall() { const box = $('#install'); if (box) box.classList.toggle('hidden', !installMode()); }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); install.prompt = e; refreshInstall(); });
addEventListener('appinstalled', () => { install.prompt = null; install.done = true; refreshInstall(); toast('설치했어요. 홈 화면에서 카르픽토리아를 열어 보세요'); });
async function doInstall(help) {
  const mode = installMode();
  if (mode === 'prompt') {
    const p = install.prompt; install.prompt = null;
    try { p.prompt(); const r = await p.userChoice; if (r && r.outcome !== 'accepted') install.prompt = null; } catch (e) { /* 이미 쓴 설치 창 */ }
    refreshInstall();
  } else if (INSTALL_HELP[mode]) { help.textContent = INSTALL_HELP[mode]; help.hidden = false; }
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname))) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* 설치만 안 될 뿐 앱은 동작 */ }));
}

/* ---------- 곡 이름·요약 (같은 설정값 = 같은 이름, 난수 없음) ---------- */
const titleOf = P.title;
function summaryOf(song) {
  const lv = C.BPM.indexOf(song.bpm);
  return [C.NOTE_KO[song.key] + (song.mode === 'maj' ? ' 장조' : ' 단조'), lv <= 1 ? '느리게' : lv === 2 ? '걷는 빠르기' : '빠르게', C.INST_KO[song.inst.lead] + P.josa(C.INST_KO[song.inst.lead], '과', '와') + ' ' + C.INST_KO[song.inst.comp]].join(' · ');
}
const playersOf = song => ['lead', 'comp', 'bass', 'spark', 'hat'].map(k => C.INST_KO[song.inst[k]]).filter((v, i, a) => v && a.indexOf(v) === i);
const lightHex = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255 > 0.55; };

/* 받은 노래: 사진 대신 색 악보(16칸, 멜로디 높이만큼 올라간 막대) */
function scoreCanvas(seed, cols) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 400;
  const x = c.getContext('2d');
  x.fillStyle = '#111'; x.fillRect(0, 0, 640, 400);
  cols.forEach((col, k) => {
    const hgt = 70 + seed.melody[k] * 38;
    x.fillStyle = col; x.beginPath();
    if (x.roundRect) x.roundRect(k * 40 + 5, 380 - hgt, 30, hgt, 8); else x.rect(k * 40 + 5, 380 - hgt, 30, hgt);
    x.fill();
  });
  return c;
}

/* ---------- 첫 화면 ---------- */
Router.on('/', root => {
  const view = h(`
    <section class="home split s73 center">
      <div class="stack cover">
        <p class="kicker">PHOTO ALBUM <span>No.01</span></p>
        <p class="tagline"><em>Where pictures become songs.</em> 사진이 노래가 되는 곳.</p>
        <h1>내 사진은<br>어떤 노래일까?</h1>
        <p class="muted lead">사진을 넣으면 색과 분위기를 읽어 하프·오르골·첼로로 연주한 20초 남짓한 노래를 들려줘요. 같은 사진은 언제나 같은 노래예요.</p>
        <label class="btn primary big block pick" id="pick">사진 고르기<input type="file" accept="image/*" id="file"></label>
        <p class="small muted dropnote">사진을 이 창에 끌어다 놓거나 Ctrl+V로 붙여넣어도 돼요.</p>
        <p id="msg" class="small msg" role="status"></p>
        <div class="album">
          <p class="hand">사진이 없으면, 예시 사진으로 들어 보세요 ↓</p>
          <div class="samples">${SAMPLES.map(k => `<button class="sample" type="button" data-k="${k}"><span class="thumb"></span><b>${k}</b></button>`).join('')}</div>
        </div>
        <div class="install hidden" id="install">
          <button class="btn block" type="button" id="install-btn">앱으로 설치하기</button>
          <p class="small muted" id="install-help" role="status" hidden></p>
        </div>
        <p class="small muted">사진은 이 기기 안에서만 읽어요. 어디에도 올리지 않아요.</p>
      </div>
      <div class="card how">
        <h3 class="hand">이렇게 노래가 돼요</h3>
        <ol>
          <li><b>사진 분석</b> — 색, 밝기, 선과 무늬, 빛의 흐름을 읽어요</li>
          <li><b>분위기를 글로</b> — 읽은 것을 몇 문장으로 옮겨요</li>
          <li><b>음악 주문서</b> — 그 글로 악기·빠르기·음계를 정한 프롬프트를 써요</li>
          <li><b>음원 생성</b> — 주문서대로 하프·오르골·첼로 멜로디에 통기타·피아노 반주로 연주해요</li>
        </ol>
      </div>
    </section>`);
  root.append(view);
  const say = t => { $('#msg', view).textContent = t; };
  $$('.sample', view).forEach(b => {
    $('.thumb', b).append(sampleCanvas(b.dataset.k, 192, 144));
    b.onclick = () => { ensureCtx(); loadSample(b.dataset.k); };
  });
  $('#pick', view).addEventListener('click', ensureCtx);
  $('#install-btn', view).onclick = () => doInstall($('#install-help', view));
  refreshInstall();
  $('#file', view).onchange = e => { loadFile(e.target.files[0], say); e.target.value = ''; };
  const drag = e => { e.preventDefault(); view.classList.toggle('over', e.type === 'dragover'); };
  const drop = e => { e.preventDefault(); view.classList.remove('over'); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) { ensureCtx(); loadFile(f, say); } };
  const paste = e => { for (const it of (e.clipboardData && e.clipboardData.items) || []) if (/^image\//.test(it.type)) { ensureCtx(); loadFile(it.getAsFile(), say); break; } };
  addEventListener('dragover', drag); addEventListener('dragleave', drag); addEventListener('drop', drop); addEventListener('paste', paste);
  return () => { removeEventListener('dragover', drag); removeEventListener('dragleave', drag); removeEventListener('drop', drop); removeEventListener('paste', paste); };
});

/* ---------- 내 사진의 노래 / 받은 노래 ---------- */
Router.on('/song', (root, params) => {
  const code = params.get('s');
  let seed, cols, pic, recv = code != null;
  if (recv) {
    seed = L.decode(code);
    if (!seed) { toast('노래 링크가 깨졌어요. 사진으로 새로 만들어 보세요'); Router.go('/'); return; }
    cols = Array.from({ length: 16 }, (_, k) => '#' + seed.colors[k % seed.colors.length]);
    pic = scoreCanvas(seed, cols);
  } else {
    if (!cur.seed) { Router.go('/'); return; }
    ({ seed, cols, pic } = cur);
  }
  // ② 분위기를 글로 → ③ 음악 주문서 → ④ 주문서의 악기 구성으로 음원 생성
  const mood = P.mood(seed), order = P.prompt(seed), song = C.compose(seed, 'D', order.spec), title = titleOf(seed);
  const link = location.href.split('#')[0] + '#/song?s=' + L.encode(seed);
  const why = C.explain(seed);
  const view = h(`
    <section class="song split s73">
      <div class="stack">
        ${recv ? '<p class="notice">누군가 사진으로 만든 노래예요. 사진은 오지 않고 색과 노래만 왔어요.</p>' : ''}
        <div class="stagewrap"><figure class="print"><div class="stage"><div class="scanbar" hidden></div></div><figcaption class="hand">${esc(title)}</figcaption></figure></div>
        <div class="strip" aria-hidden="true">${cols.map((c, k) => `<div style="background:${c}"><i style="bottom:${8 + seed.melody[k] * 10}%;background:${lightHex(c) ? '#111' : '#fff'}"></i></div>`).join('')}</div>
      </div>
      <div class="stack">
        <div>
          <p class="hand note">${recv ? '받은 노래' : esc(cur.name)}</p>
          <h1 class="songtitle">${esc(title)}</h1>
          <p class="muted">${esc(summaryOf(song))} · ${Math.round(song.seconds)}초</p>
        </div>
        <div class="playbar">
          <button class="btn primary big block" id="play" type="button">▶ 듣기</button>
          <p id="now" class="small now" aria-live="polite"></p>
        </div>
        ${IOS ? '<p class="small muted">소리가 안 들리면 옆면 무음 스위치를 확인해 주세요.</p>' : ''}
        <div class="card why">
          <h3 class="hand">이렇게 만들었어요</h3>
          <ol class="steps">
            <li><b>사진 분석</b>
              <p class="chips">${mood.colors.map(c => `<span class="chip"><span class="sw" style="background:${c.hex}"></span>${esc(c.name)}</span>`).join('')}</p>
              <p class="small muted">색 ${mood.colors.length}가지 · 밝기 · 선과 무늬 · 왼쪽에서 오른쪽으로 16칸의 빛 높이</p></li>
            <li><b>분위기를 글로</b>
              <p id="mood">${esc(mood.text)}</p>
              <p class="chips">${mood.tags.map(t => `<span class="chip tag">#${esc(t)}</span>`).join('')}</p></li>
            <li><b>음악 주문서(프롬프트)</b>
              <blockquote class="prompt" id="prompt">${esc(order.text)}</blockquote></li>
            <li><b>음원 생성</b>
              <p id="made">주문서대로 ${esc(playersOf(song).join(' · '))} 소리로 ${Math.round(song.seconds)}초짜리 곡을 연주했어요.</p></li>
          </ol>
          <details><summary>음으로 옮긴 규칙 자세히</summary><ul class="small rules">${why.map(e => `<li>${e.color ? `<span class="sw" style="background:${e.color}"></span>` : ''}${esc(e.text)} <span class="muted">(${esc(e.detail)})</span></li>`).join('')}</ul></details>
        </div>
        <div class="row share">
          <button class="btn primary grow" id="share" type="button">링크로 보내기</button>
          <button class="btn" id="copy" type="button">링크 복사</button>
        </div>
        <a class="btn ghost block" href="#/" id="again">${recv ? '내 사진으로도 만들기' : '다른 사진 넣기'}</a>
      </div>
    </section>`);
  $('.stage', view).prepend(pic);
  pic.setAttribute('role', 'img'); pic.setAttribute('aria-label', recv ? '받은 노래의 색 악보' : '고른 사진');
  root.append(view);

  const btn = $('#play', view), bar = $('.scanbar', view), now = $('#now', view), cells = $$('.strip > div', view);
  function stop(ended) {
    if (audio.playing) { audio.playing.stop(); audio.playing = null; }
    cancelAnimationFrame(audio.raf);
    bar.hidden = true; cells.forEach(d => d.classList.remove('on'));
    btn.textContent = '▶ 듣기';
    now.textContent = ended ? '♪ 끝! 다른 사진은 어떤 노래일까요?' : '';
    view.classList.toggle('ended', !!ended);
  }
  function play() {
    const ctx = ensureCtx();
    if (!ctx) { now.textContent = '이 브라우저는 소리 재생을 지원하지 않아요. 다른 브라우저로 열어 주세요.'; return; }
    stop();
    audio.playing = R.play(ctx, song);
    bar.hidden = false; btn.textContent = '■ 멈춤';
    tick();
  }
  function tick() {
    const p = audio.playing; if (!p) return;
    const t = audio.ctx.currentTime - p.t0;
    if (t >= song.seconds) return stop(true);
    const prog = clamp(t / song.scanSeconds, 0, 1), col = Math.min(15, Math.floor(prog * 16));
    bar.style.left = (prog * 93.75) + '%';     // 막대 폭 6.25% = 1칸. 위치는 곡 시각에서 매번 다시 계산
    cells.forEach((d, k) => d.classList.toggle('on', k === col && t < song.scanSeconds));
    const beat = t * song.bpm / 60;
    let e0 = null;
    for (const e of song.events) if (e.inst === 'lead' && e.t <= beat && beat < e.t + e.dur) e0 = e;
    now.textContent = audio.ctx.state !== 'running' ? '소리가 안 들리면 ▶를 한 번 더 눌러 주세요'
      : t < 0 ? '' : e0 ? `♪ ${col + 1}번째 칸 → "${C.NOTE_KO[e0.midi % 12]}"` : t >= song.scanSeconds ? '♪ 여운' : '♪';
    audio.raf = requestAnimationFrame(tick);
  }
  btn.onclick = () => (audio.playing ? stop() : play());
  $('#share', view).onclick = () => shareText('카르픽토리아', `사진으로 만든 노래 '${title}', 들어 볼래?`, link);
  $('#copy', view).onclick = () => copyText(link);

  const onKey = e => { if (e.code === 'Space' && !e.target.closest('input, textarea, select, button, a, summary')) { e.preventDefault(); btn.click(); } };
  const onVis = () => { if (document.hidden) stop(); };   // 다른 앱으로 가면 멈추고, 돌아와도 자동으로 다시 틀지 않음
  addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onVis);
  let warmId = 0;
  if (!recv && cur.auto && audio.ctx && audio.ctx.state === 'running') play();
  else if (audio.ctx) warmId = setTimeout(() => R.warm(audio.ctx, song), 60);   // 악기 음을 미리 계산해 두면 ▶가 바로 나옴
  cur.auto = false;
  return () => { stop(); clearTimeout(warmId); removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); };
});

window.App = { cur, audio, titleOf, loadSample, install, installMode };   // 테스트용
Router.start($('#app'));
