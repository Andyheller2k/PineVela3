import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
const configuration=path.join(root,'.security/android/release-signing.properties');
if(!fs.existsSync(configuration))throw Error('Run npm run android:prepare-signing once and securely back up .security/android.');
if((fs.statSync(configuration).mode&0o077)!==0)throw Error('Private signing configuration must be owner-only.');
const settings=Object.fromEntries(fs.readFileSync(configuration,'utf8').trim().split('\n').map(line=>{const at=line.indexOf('=');return [line.slice(0,at),line.slice(at+1)];}));
const keystore=path.resolve(root,settings.storeFile);
if(!keystore.startsWith(path.join(root,'.security/android/'))||(fs.statSync(keystore).mode&0o077)!==0)throw Error('Signing key must remain in the private Android directory with owner-only access.');
const result=spawnSync(process.platform==='win32'?'gradlew.bat':'./gradlew',[':app:assembleRelease',':app:bundleRelease','--no-daemon','--max-workers=1'],{cwd:path.join(root,'android'),stdio:'inherit',shell:process.platform==='win32'});
if(result.error||result.status!==0)process.exit(result.status||1);
const output=path.join(root,'releases/android');fs.mkdirSync(output,{recursive:true});
const stamp=new Date().toISOString().slice(0,10).replaceAll('-','');
const releaseDirectory=path.join(root,'android/app/build/outputs/apk/release');
const metadata=JSON.parse(fs.readFileSync(path.join(releaseDirectory,'output-metadata.json'),'utf8'));
const [{versionCode,versionName,outputFile}]=metadata.elements;
if(metadata.applicationId!=='app.pinevela.mobile'||metadata.elements.length!==1||
  !Number.isInteger(versionCode)||versionCode<1||!/^\d+(?:\.\d+)*$/.test(versionName)||outputFile!=='app-release.apk'){
  throw Error('Unexpected PineVela Android release metadata.');
}
const artifacts=[];
for(const [source,extension] of [['apk/release/app-release.apk','apk'],['bundle/release/app-release.aab','aab']]) {
  const bytes=fs.readFileSync(path.join(root,'android/app/build/outputs',source));
  const name=`pinevela-${versionName}-production-candidate-${stamp}.${extension}`;
  const target=path.join(output,name);
  if(fs.existsSync(target)&&!fs.readFileSync(target).equals(bytes))throw Error('A different release candidate already exists at '+target+'; preserve it before creating a new candidate.');
  fs.writeFileSync(target,bytes);
  artifacts.push({file:name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
fs.writeFileSync(path.join(output,`pinevela-release-${stamp}.json`),JSON.stringify({applicationId:metadata.applicationId,versionCode,versionName,artifacts,storeSubmitted:false},null,2)+'\n');
console.log(JSON.stringify({artifacts,storeSubmitted:false}));
