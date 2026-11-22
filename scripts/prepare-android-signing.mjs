import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const directory=path.join(root,'.security/android');
fs.mkdirSync(directory,{recursive:true,mode:0o700});
if(fs.lstatSync(directory).isSymbolicLink())throw Error('Signing directory must be a real private directory.');
fs.chmodSync(directory,0o700);
const config=path.join(directory,'release-signing.properties'),keystore=path.join(directory,'pinevela-upload.jks');
if(fs.existsSync(config)||fs.existsSync(keystore)) {
  if(!fs.existsSync(config)||!fs.existsSync(keystore))throw Error('Incomplete existing signing material. Restore its matching private backup; no files were replaced.');
  console.log('Existing PineVela signing material retained. No key was regenerated.');
  process.exit(0);
}
const password=randomBytes(48).toString('base64url'),temporary=path.join(directory,'upload-'+randomBytes(12).toString('hex')+'.jks');
const result=spawnSync('keytool',['-genkeypair','-noprompt','-storetype','JKS','-keystore',temporary,
  '-alias','pinevela-upload','-keyalg','RSA','-keysize','3072','-validity','10000',
  '-dname','CN=PineVela Ghana, O=PineVela Ghana, C=GH','-storepass:env','PINEVELA_GENERATED_STORE_PASSWORD',
  '-keypass:env','PINEVELA_GENERATED_STORE_PASSWORD'],{env:{...process.env,PINEVELA_GENERATED_STORE_PASSWORD:password},encoding:'utf8'});
if(result.error||result.status!==0){fs.rmSync(temporary,{force:true});throw Error('Keytool could not create private release signing material.');}
fs.chmodSync(temporary,0o600);
fs.linkSync(temporary,keystore);fs.unlinkSync(temporary);
fs.writeFileSync(config,`storeFile=.security/android/pinevela-upload.jks\nstorePassword=${password}\nkeyAlias=pinevela-upload\nkeyPassword=${password}\n`,{flag:'wx',mode:0o600});
console.log('PineVela upload key created under .security/android with owner-only access. Back up that directory securely; it is excluded from all release/source ZIPs.');
