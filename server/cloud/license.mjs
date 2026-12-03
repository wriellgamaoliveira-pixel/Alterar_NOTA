import {createPublicKey,verify} from 'node:crypto';
import {demand} from './errors.mjs';
export function verifyPortalLicense(token,browserId,publicKey,now=Date.now()) {
  demand(typeof token==='string'&&token.length<4097&&typeof browserId==='string',401,'LICENSE_REQUIRED','Licença válida do Portal necessária.');
  try {
    const parts=token.trim().split('.');if(parts.length!==2)throw new Error();
    const key=createPublicKey({key:Buffer.from(publicKey,'base64'),format:'der',type:'spki'});
    if(!verify('sha256',Buffer.from(parts[0]),{key,dsaEncoding:'ieee-p1363'},Buffer.from(parts[1],'base64url')))throw new Error();
    const license=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
    if(license.version!==1||typeof license.username!=='string'||!license.username.trim()||license.browserId!==browserId||!Number.isSafeInteger(license.issuedAt)||!Number.isSafeInteger(license.expiresAt)||license.issuedAt>now+60000||license.expiresAt<=now||license.expiresAt<=license.issuedAt)throw new Error();
    return license;
  } catch{demand(false,401,'LICENSE_INVALID','Licença inválida ou vencida no servidor. Renove a liberação do Portal.');}
}
