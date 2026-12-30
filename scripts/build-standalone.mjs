import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = join(rootDir, 'dist-standalone');

const jsPath = join(outDir, 'zero-doctrine.iife.js');
const jsRaw = readFileSync(jsPath, 'utf8');
if (!jsRaw.trim()) {
  throw new Error('Standalone JS bundle is empty: ' + jsPath);
}

const cssFiles = readdirSync(outDir).filter((f) => f.endsWith('.css'));
if (cssFiles.length === 0) {
  throw new Error('No CSS file found in ' + outDir);
}
const cssRaw = cssFiles.map((f) => readFileSync(join(outDir, f), 'utf8')).join('\n');
if (!cssRaw.trim()) {
  throw new Error('Standalone CSS bundle is empty');
}

const safeJs = jsRaw.replace(/<\/script/gi, '<\\/script');
const safeCss = cssRaw.replace(/<\/style/gi, '<\\/style');

const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>Zero Doctrine：特勤將軍（可點擊遊玩版）</title>
  <style>${safeCss}</style>
</head>
<body>
  <canvas id="game-canvas" aria-label="Zero Doctrine 3D 戰術視角"></canvas>
  <div id="ui-root"></div>
  <script>${safeJs}</script>
  <!-- zero-doctrine-standalone-ready -->
</body>
</html>
`;

const targetPath = join(outDir, 'zero_doctrine_playable.html');
writeFileSync(targetPath, html, 'utf8');
console.log(`Built standalone HTML: ${targetPath} (${html.length} bytes)`);
