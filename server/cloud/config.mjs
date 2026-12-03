import {readFileSync} from 'node:fs';
export function readConfig(env=process.env) {
  const required=name=>{if(!env[name])throw new Error(`CONFIG_REQUIRED_${name}`);return env[name];};
  const frontendUrl=new URL(required('CLOUD_FRONTEND_URL')),api=new URL(required('CLOUD_API_ORIGIN'));
  const issuer=required('CLOUD_OIDC_ISSUER');
  const local=env.CLOUD_LOCAL_HTTP==='true'&&env.NODE_ENV!=='production';
  for(const url of [frontendUrl,api,new URL(issuer)])if(url.protocol!=='https:'&&!(local&&url.hostname==='127.0.0.1'))throw new Error('HTTPS_REQUIRED');
  if(frontendUrl.search||frontendUrl.hash||api.pathname!=='/'||api.search||api.hash)throw new Error('INVALID_PUBLIC_URL');
  const publicKey=/ACCESS_PUBLIC_KEY\s*=\s*'([^']+)'/.exec(readFileSync(new URL('../../src/services/accessPublicKey.ts',import.meta.url),'utf8'))?.[1];
  return {frontendUrl:frontendUrl.href,frontendOrigin:frontendUrl.origin,apiOrigin:api.origin,secureCookies:!local,issuer,
    clientId:required('CLOUD_OIDC_CLIENT_ID'),clientSecret:required('CLOUD_OIDC_CLIENT_SECRET'),adminSubjects:required('CLOUD_ADMIN_SUBJECTS').split(',').map(value=>value.trim()).filter(Boolean),
    encryptionKey:required('CLOUD_ENCRYPTION_KEY'),controlUri:required('CLOUD_CONTROL_DATABASE_URL'),
    neonKey:required('NEON_API_KEY'),orgId:required('NEON_ORG_ID'),region:required('NEON_REGION_ID'),publicKey,
    port:Number(env.PORT||10000),host:local?'127.0.0.1':'0.0.0.0'};
}
