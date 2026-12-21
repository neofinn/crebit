import {build} from 'vite';import {writeFile} from 'node:fs/promises';
const out=await build({build:{write:false,lib:{entry:'src/board/preview.jsx',formats:['iife'],name:'CrebitPreview'},minify:true},define:{'process.env.NODE_ENV':'"production"'}});
const files=(Array.isArray(out)?out[0]:out).output;const js=files.find(f=>f.type==='chunk').code,css=files.find(f=>f.fileName.endsWith('.css')).source;
await writeFile('../preview/exchange-board.html',`<!doctype html><html lang="en-IN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Crebit exchange board</title><style>${css}</style><body><div id="root"></div><script>${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`);
