// Builds preview/crebit-app.html: the whole app in one file, with an in-page bank instead of the server.
import { build } from 'vite';
import { writeFile } from 'node:fs/promises';

const out = await build({ configFile: false, build: { write: false, minify: true, lib: { entry: 'src/demo/main.jsx', formats: ['iife'], name: 'CrebitDemo' } }, oxc: { jsx: { runtime: 'automatic' } }, define: { 'process.env.NODE_ENV': '"production"' } });
const files = (Array.isArray(out) ? out[0] : out).output;
const js = files.find((f) => f.type === 'chunk').code.replace(/<\/script/gi, '<\\/script');
const css = files.find((f) => f.fileName.endsWith('.css')).source;
await writeFile('../preview/crebit-app.html', `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crebit app demo</title>
<meta name="claude:search" content="Interactive demo of Crebit, a peer-to-peer lending exchange for India and the United States. Lenders place orders to lend at a minimum interest rate, borrowers bid the most they will pay, and matching orders trade like shares. Shows an order book, recent trades, a wallet and escrow. White, marigold and plum. All people and money are fictional.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Latin:wght@400;500;600;700;800&display=swap">
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`);
