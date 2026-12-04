import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const srcHtmlPath = path.join(root, 'index.html');
const require = createRequire(import.meta.url);

// Resolve esbuild bundled inside pnpm's vite tree
const esbuildPath = fs.existsSync(path.join(root, 'node_modules', '.pnpm', 'node_modules', 'esbuild'))
  ? path.join(root, 'node_modules', '.pnpm', 'node_modules', 'esbuild')
  : 'esbuild';
const esbuild = require(esbuildPath);

const result = esbuild.buildSync({
  entryPoints: [path.join(root, 'src', 'main.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  loader: { '.css': 'empty' },
});

const jsBundle = result.outputFiles[0].text;

const assetsDir = path.join(distDir, 'assets');
let cssText = '';
if (fs.existsSync(assetsDir)) {
  const cssFile = fs.readdirSync(assetsDir).find((f) => f.endsWith('.css'));
  if (cssFile) {
    cssText = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
  }
}
if (!cssText) {
  cssText = fs.readFileSync(path.join(root, 'src', 'style.css'), 'utf8');
}

const rawHtml = fs.readFileSync(srcHtmlPath, 'utf8');
const safeCss = cssText.replace(/<\/style/gi, '<\\/style');
const safeJs = jsBundle.replace(/<\/script/gi, '<\\/script');

let singleHtml = rawHtml.replace(
  '</head>',
  () => `  <style>\n${safeCss}\n  </style>\n  </head>`
);
singleHtml = singleHtml.replace(
  '<script type="module" src="/src/main.ts"></script>',
  () => `<script>\n${safeJs}\n</script>`
);

fs.writeFileSync(path.join(distDir, 'index.html'), singleHtml, 'utf8');
console.log(
  `Bundled self-contained dist/index.html (${Math.round(singleHtml.length / 1024)} KB)`
);
