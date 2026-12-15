import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { build as bundle } from 'esbuild';
import { build as rendererBuild } from 'vite';
await bundle({entryPoints:['src/main/main.ts'],outfile:'dist/main/main.cjs',bundle:true,platform:'node',format:'cjs',target:'node22',external:['electron'],sourcemap:true});
await bundle({entryPoints:['src/main/preload.ts'],outfile:'dist/main/preload.cjs',bundle:true,platform:'node',format:'cjs',target:'node22',external:['electron'],sourcemap:true});
await rendererBuild();
if(process.platform==='darwin'){
  // One program for both kinds of Mac; macOS 13 is the oldest version Electron still supports here.
  mkdirSync('dist/native',{recursive:true});
  const built=['arm64','x86_64'].map(arch=>{const file=`dist/native/calendar-helper-${arch}`;execFileSync('swiftc',['-O','-target',`${arch}-apple-macosx13.0`,'native/calendar-helper.swift','-o',file],{stdio:'inherit'});return file;});
  execFileSync('lipo',['-create',...built,'-output','dist/native/calendar-helper']);
}
