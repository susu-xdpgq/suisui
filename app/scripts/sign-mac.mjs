// electron-builder's afterSign hook: replaces the ad-hoc signature with the project's own certificate, so macOS still
// recognises 岁岁 after an update and keeps the calendar permission. See docs/decisions/0005-native-mac-calendar.md.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const CERTIFICATE='Suisui Self-Signed';
export default async function signMac(context){
  if(context.electronPlatformName!=='darwin')return;
  const bundle=join(context.appOutDir,`${context.packager.appInfo.productFilename}.app`);
  const sign=(target,...options)=>execFileSync('codesign',['--force','--timestamp=none','--sign',CERTIFICATE,...options,target],{stdio:'pipe'});
  try{
    // --deep does not reach programs kept in Resources.
    sign(join(bundle,'Contents/Resources/calendar-helper'),'--identifier',`${context.packager.appInfo.id}.calendar-helper`);
    sign(bundle,'--deep','--preserve-metadata=entitlements');
  }catch(error){
    throw new Error(`没能用证书「${CERTIFICATE}」签名。先在「钥匙串访问」的登录钥匙串里确认有这张证书和它的私钥；不要改回 ad-hoc 签名，那样用户更新后要重新允许日历。\n${error.stderr??error}`);
  }
  execFileSync('codesign',['--verify','--deep','--strict',bundle],{stdio:'inherit'});
}
