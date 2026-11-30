// tools/submit-assets.js — 하입소문 공모전 등록 자료를 만든다.
//   대표 이미지 5장(1080×1620, 세로 2:3: 위에 설명, 아래 휴대폰 화면) · 앱 정보용 화면 2장(screenshots/, 780×1688)
//   30초 이하 영상(MP4, 휴대폰 화면 녹화 + 앱의 소리 엔진으로 구운 같은 곡을 재생 시각에 맞춰 합침)
// 준비: KM-Crew 폴더에서 `python -m http.server 8790 --bind 127.0.0.1`, CHROME 환경 변수, ffmpeg
// 실행: photo-song 폴더에서 `node tools/submit-assets.js [출력 폴더]` (기본 docs/submit, 영상은 30초 넘으면 자름)
//   PHOTO=사진 경로 를 주면 예시 '노을' 대신 그 사진을 '사진 고르기'로 넣어 연주·만든 과정·선물·영상을 만든다.
//   이때 앱 정보용 화면(screenshots/)은 건드리지 않는다(공개 저장소에 개인 사진이 들어가지 않게, 결과는 출력 폴더에만)
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const QA = process.env.QA_DIR || path.resolve(ROOT, '..', 'workspace', 'qa');
const URL0 = process.env.APP_URL || 'http://127.0.0.1:8790/photo-song/';
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'docs', 'submit'));
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const PHOTO = process.env.PHOTO ? path.resolve(process.env.PHOTO) : null;
// 노래 만들기: 사진이 있으면 '사진 고르기'를 눌러 파일 선택 창에 넣고(실제 사용자와 같은 흐름 — 누른 순간 소리 장치가 켜짐), 없으면 예시 '노을'
const makeSong = async pg => {
  if (!PHOTO) return pg.click('.sample[data-k="노을"]');
  const [fc] = await Promise.all([pg.waitForFileChooser(), pg.click('#pick')]);
  await fc.accept([PHOTO]);
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

const SLIDES = [
  { file: '1_첫화면.png', shot: 'home', head: '내 사진은<br>어떤 노래일까?', sub: '사진 한 장을 넣으면 20초 노래가 돼요<br>사진은 기기 밖으로 나가지 않아요', brand: true },
  { file: '2_연주.png', shot: 'play', head: '사진을 왼쪽부터 읽어<br>그대로 연주해요', sub: '밝은 곳은 높은 음, 진한 색은 촘촘한 리듬' },
  { file: '3_만든과정.png', shot: 'steps', head: '분석 → 분위기 글<br>→ 주문서 → 노래', sub: '어떻게 만들었는지 4단계로 보여 줘요' },
  { file: '4_고요한사진.png', shot: 'calm', head: '어두운 사진은 고요하게<br>밝은 사진은 풍성하게', sub: '고요한 곡은 첼로가 낮고 부드럽게 노래해요' },
  { file: '5_링크선물.png', shot: 'gift', head: '링크 하나로<br>같은 노래를 선물해요', sub: '받는 사람은 사진 없이 색 악보로 들어요 · 앱으로 설치도 돼요' }
];

const slideHtml = (s, img) => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Gowun+Batang:wght@400;700&family=Nanum+Pen+Script&display=swap">
<style>
  *{box-sizing:border-box;margin:0} body{width:1080px;height:1620px;overflow:hidden;font-family:Pretendard,sans-serif;background:#f1ece2 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .32 0 0 0 0 .27 0 0 0 0 .18 0 0 0 .1 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");position:relative;color:#161514}
  .top{position:absolute;left:0;right:0;top:${s.brand ? 70 : 96}px;text-align:center}
  .brand{font-family:'Cormorant Garamond',serif;font-weight:600;font-size:44px;letter-spacing:.3em;margin-bottom:6px}
  .brand small{display:block;font-family:'Gowun Batang',serif;font-size:22px;letter-spacing:0;color:#6f685c;font-weight:400;margin:2px 0 26px}
  h1{font-family:'Gowun Batang',serif;font-size:70px;line-height:1.22;font-weight:700;letter-spacing:-1px}
  p{margin-top:22px;font-family:'Nanum Pen Script',cursive;font-size:50px;line-height:1.3;color:#5d564b}
  .phone{position:absolute;left:50%;transform:translateX(-50%);top:${s.brand ? 540 : 400}px;width:640px;border-radius:64px 64px 0 0;padding:18px 18px 0;background:#17151f;box-shadow:0 30px 80px rgba(40,30,10,.25)}
  .phone img{display:block;width:604px;border-radius:48px 48px 0 0}
</style></head><body>
  <div class="top">${s.brand ? `<div class="brand">CARPICTORIA<small>카르픽토리아</small></div>` : ''}<h1>${s.head}</h1><p>${s.sub}</p></div>
  <div class="phone"><img src="data:image/png;base64,${img.toString('base64')}" alt=""></div>
</body></html>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(path.join(ROOT, 'screenshots'), { recursive: true });
  const browser = await require(path.join(QA, 'launch.js'))();
  try {
    /* 1. 휴대폰 화면 캡처 */
    const page = await browser.newPage(); await page.setViewport(PHONE);
    const shots = {};
    const snap = async name => { shots[name] = await page.screenshot(); };
    const open = async (hash) => { await page.goto(URL0 + '?shot=' + Date.now() + hash, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready); };
    await open('#/'); await page.waitForSelector('.sample canvas'); await snap('home');
    if (!PHOTO) fs.writeFileSync(path.join(ROOT, 'screenshots', 'home.png'), shots.home);
    await makeSong(page); await page.waitForSelector('.songtitle'); await wait(7000); await snap('play');
    if (!PHOTO) fs.writeFileSync(path.join(ROOT, 'screenshots', 'song.png'), shots.play);
    const giftCode = await page.evaluate(() => LabSeedLink.encode(App.cur.seed));
    await page.evaluate(() => { const w = document.querySelector('.why'); scrollTo(0, w.getBoundingClientRect().top + scrollY - 70); }); await wait(400); await snap('steps');
    await page.click('#copy').catch(() => {});
    await open('#/'); await page.waitForSelector('.sample canvas');
    await page.click('.sample[data-k="야경"]'); await page.waitForSelector('.songtitle'); await wait(6000); await snap('calm');
    const seed = await page.evaluate(() => { App.audio.playing && App.audio.playing.stop(); return null; });
    await open('#/'); await page.waitForSelector('.sample canvas');
    await open('#/song?s=' + giftCode); await page.waitForSelector('.songtitle'); await snap('gift');
    await page.close();

    /* 2. 대표 이미지 5장 */
    const card = await browser.newPage(); await card.setViewport({ width: 1080, height: 1620, deviceScaleFactor: 1 });
    for (const s of SLIDES) {
      await card.setContent(slideHtml(s, shots[s.shot]), { waitUntil: 'load', timeout: 60000 }); await card.evaluate(() => document.fonts.ready); await wait(200);
      await card.screenshot({ path: path.join(OUT, s.file), clip: { x: 0, y: 0, width: 1080, height: 1620 } });
      console.log('대표 이미지', s.file);
    }
    await card.close();

    /* 3. 30초 영상: 화면 녹화 + 같은 곡을 구운 소리 */
    // 녹화는 780×1688 창에 페이지를 2배 확대해서 연다(휴대폰 390 배치 그대로, 화면 전송이 배율 흉내를 무시하므로)
    const rec = await browser.newPage();
    await rec.setViewport({ width: PHONE.width * 2, height: PHONE.height * 2, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    // 확대(zoom 2)하면 vh 길이도 2배가 되므로, 사진 높이 제한을 실제 390×844 휴대폰과 같게 절반 값으로 덮어씀(안 그러면 곡 제목이 재생 단추 밑으로 밀림)
    await rec.evaluateOnNewDocument(() => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.zoom = '2';
      const st = document.createElement('style'); st.textContent = '.mobile .stage canvas{max-height:min(21vh,calc(50vh - 485px))!important}'; document.head.append(st); }); });
    await rec.goto(URL0 + '?rec=' + Date.now() + '#/', { waitUntil: 'load' }); await rec.waitForSelector('.sample canvas'); await rec.evaluate(() => document.fonts.ready);
    // Chrome 화면 전송(Page.startScreencast)으로 배율 2배 화면을 시각과 함께 받는다(puppeteer 녹화는 배율을 무시해 390px로 나옴)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-song-rec-')), wav = path.join(tmp, 'song.wav'), frames = [];
    const cdp = await rec.target().createCDPSession();
    cdp.on('Page.screencastFrame', f => { frames.push({ t: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: PHONE.width * 2, maxHeight: PHONE.height * 2, everyNthFrame: 1 });
    const t0 = Date.now();
    await wait(800);                                         // 첫 화면은 짧게(사용자 지시: 시작 화면 비율 줄이기)
    await makeSong(rec); await rec.waitForSelector('.songtitle');
    let start = null;
    for (let i = 0; i < 40 && start == null; i++) { start = await rec.evaluate(() => App.audio.playing ? Date.now() + (App.audio.playing.t0 - App.audio.ctx.currentTime) * 1000 : null); if (start == null) await wait(50); }
    const secs = await rec.evaluate(() => LabCompose.compose(App.cur.seed, 'D', LabPrompt.prompt(App.cur.seed).spec).seconds);
    // 연주 화면을 15초 보여 준 뒤(노래는 계속 흐름) 소개 4단계로 내려가 천천히 끝까지 훑음(사용자 지시: 후반 소개글 비율 늘리기)
    await wait(Math.max(0, start + Math.min(15000, secs * 1000) - Date.now()));
    await rec.evaluate(() => new Promise(done => {
      const w = document.querySelector('.why'); w.style.scrollMarginTop = '70px';
      const at = (el, block) => { const s = scrollY; el.scrollIntoView({ block }); const y = scrollY; scrollTo(0, s); return y; };   // 확대 상태에서도 맞는 목표 위치
      const y0 = scrollY, y1 = at(w, 'start'), y2 = Math.max(y1, at(document.querySelector('#again'), 'end'));
      const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const anim = (a, b, ms) => new Promise(r => { const t0 = performance.now(); const f = now => { const k = Math.min(1, (now - t0) / ms); scrollTo(0, a + (b - a) * ease(k)); k < 1 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); });
      anim(y0, y1, 1200).then(() => new Promise(r => setTimeout(r, 1800))).then(() => anim(y1, y2, 7500)).then(done);
    }));
    await wait(Math.max(1500, 29500 - (Date.now() - t0)));
    const tEnd = Date.now() / 1000;
    await cdp.send('Page.stopScreencast');
    const b64 = await rec.evaluate(async () => {
      const seed = App.cur.seed, song = LabCompose.compose(seed, 'D', LabPrompt.prompt(seed).spec), buf = await LabRender.renderOffline(song);
      const bytes = LabRender.wavBytes(buf.getChannelData(0), buf.sampleRate); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s);
    });
    fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
    await rec.close();
    // 화면은 바뀔 때만 오므로 장면마다 다음 장면까지의 시간을 적어 ffmpeg 로 묶는다(30fps)
    const list = frames.map((f, i) => { const file = path.join(tmp, `f${String(i).padStart(5, '0')}.jpg`); fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
      const next = i + 1 < frames.length ? frames[i + 1].t : tEnd; return `file '${file.replace(/\\/g, '/')}'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}`; });
    list.push(`file '${path.join(tmp, `f${String(frames.length - 1).padStart(5, '0')}.jpg`).replace(/\\/g, '/')}'`);
    fs.writeFileSync(path.join(tmp, 'list.txt'), list.join('\n'));
    const offset = (start / 1000 - frames[0].t).toFixed(3), mp4 = path.join(OUT, '대표영상_30초.mp4');
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-itsoffset', offset, '-i', wav, '-map', '0:v', '-map', '1:a', '-t', '29.5',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'medium', '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:a', 'aac', '-b:a', '160k', '-af', 'apad,loudnorm=I=-19:TP=-1.5:LRA=11', '-ar', '44100', '-movflags', '+faststart', mp4]);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log('대표 영상', path.basename(mp4), (fs.statSync(mp4).size / 1048576).toFixed(1) + 'MB', '화면', frames.length + '장', '소리 시작', offset + '초');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
