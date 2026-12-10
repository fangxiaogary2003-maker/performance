import {build} from 'esbuild';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
// The bundle carries the application version so an outdated page can notice a newer server and reload.
const appVersion=(await readFile('lib/performance.mjs','utf8')).match(/version:'([0-9.]+)'/)?.[1];if(!appVersion)throw Error('version not found in lib/performance.mjs');
await mkdir('selfhost/public',{recursive:true});
await build({entryPoints:['local/entry.tsx'],bundle:true,minify:true,format:'esm',outdir:'selfhost/public',entryNames:'app',define:{'process.env.NODE_ENV':'"production"','__APP_VERSION__':JSON.stringify(appVersion)},target:'es2022'});
await writeFile('selfhost/public/index.html','<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="app-base-path" content="__APP_BASE_PATH__"><title>绩效工作台</title><link rel="stylesheet" href="__APP_BASE_PATH__/app.css"></head><body><div id="root"></div><script type="module" src="__APP_BASE_PATH__/app.js"></script></body></html>');
console.log('Self-hosted frontend built. Runtime: node local/server.mjs (Node 24+)');
