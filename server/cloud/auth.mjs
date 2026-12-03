import {randomBytes} from 'node:crypto';
import {createRemoteJWKSet,jwtVerify,customFetch} from 'jose';
import {hash} from './secrets.mjs';
import {demand} from './errors.mjs';
const random=()=>randomBytes(32).toString('base64url');
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(pair=>pair.trim().split('=')));
export function createAuth({store,box,config,fetchImpl=fetch,now=Date.now}) {
  const cookieName=config.secureCookies?'__Host-portal_cloud':'portal_cloud_local';
  const cookie=(name,value,seconds)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${config.secureCookies?'; Secure':''}`;
  let metadata;
  async function provider() {
    if(!metadata) {
      const response=await fetchImpl(config.issuer.replace(/\/$/,'')+'/.well-known/openid-configuration',{signal:AbortSignal.timeout(15000),redirect:'error'});
      demand(response.ok,503,'AUTH_UNAVAILABLE','Identificação temporariamente indisponível.');
      const data=await response.json();demand(data.issuer===config.issuer,503,'ISSUER_MISMATCH','Configuração de identidade inválida.');
      for(const key of ['authorization_endpoint','token_endpoint','jwks_uri'])demand(new URL(data[key]).protocol==='https:',503,'OIDC_ENDPOINT_INVALID','Identidade requer HTTPS.');
      metadata={...data,keys:createRemoteJWKSet(new URL(data.jwks_uri),{timeoutDuration:15000,[customFetch]:fetchImpl})};
    }
    return metadata;
  }
  const actor=session=>({sub:session.sub,admin:config.adminSubjects.includes(session.sub),csrf:session.csrf});
  return {
    async start(req,res,url) {
      const data=await provider(),state=random(),nonce=random(),verifier=random();
      await store.change(db=>{for(const [key,value]of Object.entries(db.logins))if(value.expires<now())delete db.logins[key];db.logins[hash(state)]={secret:box.seal({nonce,verifier},state),expires:now()+600000,admin:url.searchParams.get('return')==='admin'};return true;});
      res.setHeader('Set-Cookie',cookie(cookieName+'_flow',state,600));
      const target=new URL(data.authorization_endpoint);
      for(const [key,value]of Object.entries({response_type:'code',client_id:config.clientId,redirect_uri:config.apiOrigin+'/auth/callback',scope:'openid',state,nonce,code_challenge:Buffer.from(hash(verifier),'hex').toString('base64url'),code_challenge_method:'S256'}))target.searchParams.set(key,value);
      res.writeHead(302,{Location:target.href});res.end();
    },
    async callback(req,res,url) {
      const state=url.searchParams.get('state'),code=url.searchParams.get('code');
      demand(state&&code&&cookies(req)[cookieName+'_flow']===state,401,'AUTH_STATE_INVALID','A identificação venceu ou foi iniciada em outro navegador.');
      const flow=await store.change(db=>{const value=db.logins[hash(state)];delete db.logins[hash(state)];return value;});
      demand(flow&&flow.expires>now(),401,'AUTH_FLOW_EXPIRED','Inicie a identificação novamente.');
      const {nonce,verifier}=box.open(flow.secret,state),data=await provider();
      const response=await fetchImpl(data.token_endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:config.apiOrigin+'/auth/callback',client_id:config.clientId,client_secret:config.clientSecret,code_verifier:verifier}),signal:AbortSignal.timeout(15000),redirect:'error'});
      demand(response.ok,401,'AUTH_CODE_FAILED','Não foi possível confirmar a identidade.');
      const tokens=await response.json();
      let payload;
      try {({payload}=await jwtVerify(tokens.id_token,data.keys,{issuer:config.issuer,audience:config.clientId,algorithms:['RS256','ES256'],requiredClaims:['sub','exp','iat','nonce']}));}
      catch {demand(false,401,'AUTH_SIGNATURE_INVALID','Não foi possível validar a identidade assinada.');}
      demand(payload.nonce===nonce&&typeof payload.sub==='string'&&(!payload.azp||payload.azp===config.clientId),401,'AUTH_TOKEN_INVALID','Identidade não confirmada.');
      const sid=random(),expires=Math.min(now()+8*3600000,payload.exp*1000);
      await store.change(db=>{for(const [key,value]of Object.entries(db.sessions))if(value.expires<now())delete db.sessions[key];db.sessions[hash(sid)]={sub:payload.sub,csrf:random(),expires};return true;});
      res.setHeader('Set-Cookie',[cookie(cookieName,sid,Math.max(0,Math.floor((expires-now())/1000))),cookie(cookieName+'_flow','',0)]);
      res.writeHead(302,{Location:config.frontendUrl+(flow.admin?'#/admin/nuvem':'#/armazenamento')});res.end();
    },
    async authenticate(req) {
      const sid=cookies(req)[cookieName];demand(sid,401,'AUTH_REQUIRED','Entre na conta de nuvem para continuar.');
      const session=await store.change(db=>db.sessions[hash(sid)]);
      demand(session&&session.expires>now(),401,'SESSION_EXPIRED','Sua sessão de nuvem expirou. Entre novamente.');return actor(session);
    },
    async logout(req,res) {const sid=cookies(req)[cookieName];if(sid)await store.change(db=>{delete db.sessions[hash(sid)];return true;});res.setHeader('Set-Cookie',cookie(cookieName,'',0));},
  };
}
