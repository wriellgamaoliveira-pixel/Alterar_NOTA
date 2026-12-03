import {createCipheriv,createDecipheriv,randomBytes,createHash,createHmac,timingSafeEqual} from 'node:crypto';
export const hash=value=>createHash('sha256').update(value).digest('hex');
export function secretBox(encodedKey) {
  const key=Buffer.from(encodedKey,'base64');if(key.length!==32)throw new Error('CLOUD_ENCRYPTION_KEY_REQUIRED');
  return {
    seal(value,aad){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(aad));const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');},
    open(value,aad){const data=Buffer.from(value,'base64'),decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));decipher.setAAD(Buffer.from(aad));decipher.setAuthTag(data.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8'));},
    sign(value){return createHmac('sha256',key).update(value).digest('base64url');},
    matches(value,signature){const expected=Buffer.from(this.sign(value));const actual=Buffer.from(signature||'');return expected.length===actual.length&&timingSafeEqual(expected,actual);},
  };
}
