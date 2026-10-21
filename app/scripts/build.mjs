import { build as bundle } from 'esbuild';
import { build as rendererBuild } from 'vite';
await bundle({entryPoints:['src/main/main.ts'],outfile:'dist/main/main.cjs',bundle:true,platform:'node',format:'cjs',target:'node22',external:['electron'],sourcemap:true});
await bundle({entryPoints:['src/main/preload.ts'],outfile:'dist/main/preload.cjs',bundle:true,platform:'node',format:'cjs',target:'node22',external:['electron'],sourcemap:true});
await rendererBuild();
