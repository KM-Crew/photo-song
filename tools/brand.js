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

const ogHtml = () => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>
  *{box-sizing:border-box;margin:0}
  body{width:1200px;height:630px;overflow:hidden;font-family:Pretendard,sans-serif;background:linear-gradient(135deg,#f8f6fc,#ece6ff);color:#16161a;position:relative}
  .l{position:absolute;left:80px;top:150px;width:560px}
  .brand{display:flex;align-items:center;gap:14px;font-size:30px;font-weight:800;color:#6d4bd8}
  .brand img{width:52px;height:52px}
  h1{font-size:66px;font-weight:800;letter-spacing:-2px;line-height:1.18;margin-top:26px}
  p{margin-top:26px;font-size:27px;line-height:1.55;color:#5a5866;font-weight:500}
  .r{position:absolute;left:680px;top:96px;width:440px}
  .photo{position:relative;width:440px;height:330px;border-radius:26px;overflow:hidden;box-shadow:0 18px 40px rgba(80,50,160,.22)}
  .photo canvas{width:100%;height:100%;display:block}
  .scan{position:absolute;top:0;bottom:0;left:38%;width:6.25%;background:rgba(255,255,255,.28);border-left:3px solid #fff;border-right:3px solid #fff}
  .strip{display:flex;gap:6px;margin-top:18px;height:92px;align-items:flex-end}
  .strip div{flex:1;border-radius:7px;position:relative}
</style></head><body>
  <div class="l"><div class="brand"><img src="data:image/svg+xml;base64,${Buffer.from(iconSvg()).toString('base64')}" alt="">카르픽토리아</div>
  <h1>내 사진은<br>어떤 노래일까?</h1><p>사진을 넣으면 색과 분위기를 읽어<br>하프·오르골·첼로로 들려줘요</p></div>
  <div class="r"><div class="photo"><canvas id="pic" width="440" height="330"></canvas><div class="scan"></div></div><div class="strip" id="strip"></div></div>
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
