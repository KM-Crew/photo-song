// tools/brand.js — 카르픽토리아 아이콘·미리보기 그림을 직접 그려 PNG로 만든다(글꼴 이모지·남의 그림 없음).
// 그림: 흰 음표(♫) + 사진에서 읽은 듯한 색 막대 7개 = "사진의 색이 노래가 된다".
// 만드는 파일(저장소 루트): icon-512.png · icon-maskable-512.png(안전 영역 안) · icon-192.png · apple-touch-icon.png(180, 꽉 찬 사각)
//                          favicon.png(64) · og.png(1200×630, 예시 '노을'을 실제로 분석한 사진·색 띠)
// 실행: photo-song 폴더에서 `node tools/brand.js` (CHROME 환경 변수로 Chrome 지정, 글꼴은 Pretendard CDN)
'use strict';
const path = require('path'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const QA = process.env.QA_DIR || path.resolve(ROOT, '..', 'workspace', 'qa');

const BARS = { colors: ['#FFD166', '#FFA45B', '#FF7B7B', '#F45D9C', '#C77DFF', '#7FB2FF', '#5EE0C8'], heights: [58, 84, 70, 100, 76, 92, 64] };
// size: 그릴 크기, round: 모서리 둥글기(512 기준), scale: 그림 크기(안전 영역용), transparent: 바깥 투명
function iconSvg({ round = 112, scale = 1 } = {}) {
  const bars = BARS.colors.map((c, i) => { const h = BARS.heights[i], x = 73 + i * 54; return `<rect x="${x}" y="${430 - h}" width="42" height="${h}" rx="14" fill="${c}"/>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a63f0"/><stop offset="1" stop-color="#5636c4"/></linearGradient></defs>
  <rect width="512" height="512" rx="${round}" fill="url(#bg)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <g fill="#fff">
      <ellipse cx="192" cy="268" rx="46" ry="34" transform="rotate(-22 192 268)"/>
      <ellipse cx="336" cy="236" rx="46" ry="34" transform="rotate(-22 336 236)"/>
      <rect x="218" y="92" width="18" height="176" rx="7"/>
      <rect x="362" y="62" width="18" height="174" rx="7"/>
      <polygon points="218,92 380,62 380,104 218,134"/>
    </g>
    ${bars}
  </g>
</svg>`;
}

const GRAIN = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .32 0 0 0 0 .27 0 0 0 0 .18 0 0 0 .1 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";
// 미리보기 그림도 앱과 같은 사진첩 모양: 왼쪽 종이 페이지(표지 글), 오른쪽 검은 페이지(테이프 붙인 인화 사진 + 필름 띠)
const ogHtml = () => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Gowun+Batang:wght@400;700&family=Nanum+Pen+Script&display=swap">
<style>
  *{box-sizing:border-box;margin:0}
  body{width:1200px;height:630px;overflow:hidden;font-family:Pretendard,sans-serif;background:#f1ece2 ${GRAIN};color:#161514;position:relative}
  .l{position:absolute;left:72px;top:64px;width:540px}
  .kick{display:flex;justify-content:space-between;font-family:'Cormorant Garamond',serif;font-size:17px;letter-spacing:.32em;border-bottom:1.5px solid #161514;padding-bottom:12px}
  .kick i{letter-spacing:.1em}
  .brand{margin-top:34px;font-family:'Cormorant Garamond',serif;font-weight:600;font-size:40px;letter-spacing:.3em}
  .brand small{display:block;font-family:'Gowun Batang',serif;font-size:19px;letter-spacing:0;color:#6f685c;font-weight:400;margin-top:4px}
  em{display:block;margin-top:26px;font-family:'Cormorant Garamond',serif;font-size:34px;font-style:italic}
  h1{font-family:'Gowun Batang',serif;font-size:58px;font-weight:700;letter-spacing:-1px;line-height:1.2;margin-top:14px}
  .r{position:absolute;left:672px;top:0;width:528px;height:630px;background:#121212;box-shadow:inset 34px 0 40px -20px rgba(0,0,0,.6)}
  .print{position:absolute;left:58px;top:64px;width:412px;background:#fbf8f2;padding:14px 14px 8px;transform:rotate(-2deg);box-shadow:0 18px 40px rgba(0,0,0,.5)}
  .print:before,.print:after{content:"";position:absolute;top:-14px;width:110px;height:30px;background:rgba(223,212,186,.8)}
  .print:before{left:-24px;transform:rotate(-32deg)}.print:after{right:-24px;transform:rotate(30deg)}
  .photo{position:relative;width:384px;height:288px;overflow:hidden}
  .photo canvas{width:100%;height:100%;display:block}
  .scan{position:absolute;top:0;bottom:0;left:38%;width:6.25%;background:rgba(255,255,255,.28);border-left:3px solid #fff;border-right:3px solid #fff}
  .cap{font-family:'Nanum Pen Script',cursive;font-size:38px;text-align:center;color:#2b2620;padding-top:4px}
  .strip{position:absolute;left:40px;right:40px;bottom:34px;display:flex;gap:5px;height:84px;align-items:flex-end;padding:0 0 0}
  .strip div{flex:1;border-radius:2px;position:relative}
</style></head><body>
  <div class="l"><div class="kick">PHOTO ALBUM <i>No.01</i></div>
  <div class="brand">CARPICTORIA<small>카르픽토리아</small></div>
  <em>Where pictures become songs.</em>
  <h1>내 사진은<br>어떤 노래일까?</h1></div>
  <div class="r"><div class="print"><div class="photo"><canvas id="pic" width="440" height="330"></canvas><div class="scan"></div></div><p class="cap">환한 산책</p></div><div class="strip" id="strip"></div></div>
</body></html>`;

(async () => {
  const browser = await require(path.join(QA, 'launch.js'))();
  try {
    const page = await browser.newPage();
    const shot = async (svg, size, file, transparent) => {
      await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
      await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${svg.replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
      await page.screenshot({ path: path.join(ROOT, file), omitBackground: !!transparent, clip: { x: 0, y: 0, width: size, height: size } });
      console.log(file, size + '×' + size);
    };
    await shot(iconSvg(), 512, 'icon-512.png', true);
    await shot(iconSvg({ round: 0, scale: 0.74 }), 512, 'icon-maskable-512.png', false);   // 안전 영역(가운데 지름 80%) 안에 그림
    await shot(iconSvg(), 192, 'icon-192.png', true);
    await shot(iconSvg({ round: 0, scale: 0.88 }), 180, 'apple-touch-icon.png', false);    // 아이폰이 스스로 모서리를 깎음
    await shot(iconSvg(), 64, 'favicon.png', true);
    fs.writeFileSync(path.join(ROOT, 'tools', 'icon.svg'), iconSvg());

    // 미리보기 그림: 예시 '노을'을 앱과 같은 모듈로 분석해 사진·색 띠·멜로디 높이를 그린다
    await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
    await page.setContent(ogHtml(), { waitUntil: 'load', timeout: 60000 });   // networkidle0 은 끝나지 않을 때가 있어 load 뒤 아래에서 document.fonts.ready 를 기다림
    for (const m of ['samples', 'analyze']) await page.addScriptTag({ path: path.join(ROOT, 'song', m + '.js') });
    await page.evaluate(() => {
      const c = document.getElementById('pic'), x = c.getContext('2d'), w = 384, h = 288;
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
      tmp.getContext('2d').putImageData(new ImageData(LabSamples.makeImage('노을', 0, w, h).data, w, h), 0, 0);
      x.drawImage(tmp, 0, 0, c.width, c.height);
      const cols = LabAnalyze.analyze(LabSamples.makeImage('노을')).layout.columns;
      document.getElementById('strip').innerHTML = cols.map(k => `<div style="background:${k.hex};height:${46 + Math.round(k.lift * 80)}%"></div>`).join('');
    });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(ROOT, 'og.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
    console.log('og.png 1200×630');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
