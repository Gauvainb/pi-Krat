// Rendu des images sources (icône, écran de démarrage) à partir de icone.svg : voir generer.sh.
const { chromium } = require('playwright');
const fs = require('fs');
const svg = fs.readFileSync(process.argv[2], 'utf8');
const out = process.argv[3];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 1 });
  const shot = async (name, size, bg, scale) => {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<body style="margin:0;background:${bg || 'transparent'};display:grid;place-items:center;height:${size}px">
      <div style="width:${size * scale}px;height:${size * scale}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`);
    await p.screenshot({ path: `${out}/${name}`, omitBackground: !bg });
  };
  await shot('icon-only.png', 1024, '#1d1b1e', 1);         // icône classique (fond compris)
  await shot('icon-foreground.png', 1024, null, 1);        // icône adaptative : premier plan
  await shot('icon-background.png', 1024, '#1d1b1e', 0);   // icône adaptative : fond uni
  await shot('splash.png', 2732, '#1d1b1e', 0.35);         // écran de démarrage
  await shot('splash-dark.png', 2732, '#1d1b1e', 0.35);
  await b.close();
})();
