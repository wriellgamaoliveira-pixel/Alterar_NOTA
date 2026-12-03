import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {generateKeyPairSync,sign,randomBytes} from 'node:crypto';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {setup,customer,other,admin,company,available} from './fixtures.mjs';
import {createApi} from '../cloud/http.mjs';
import {createAuth} from '../cloud/auth.mjs';
import {HttpError} from '../cloud/errors.mjs';
import {verifyPortalLicense} from '../cloud/license.mjs';

test('HTTP API rejects unauthenticated, invalid-license, CSRF, non-admin and cross-tenant access',async()=>{
  const context=setup(),id=await available(context);
  const identities={customer,other,admin};
  const api=createApi({...context,frontendOrigin:'http://127.0.0.1:4179',
    auth:{authenticate:async req=>{const actor=identities[req.headers['test-identity']];if(!actor)throw new HttpError(401,'AUTH_REQUIRED','Autentique.');return actor;}},
    license:token=>{if(token!=='test-license')throw new HttpError(401,'LICENSE_INVALID','Licença inválida.');}});
  api.listen(0,'127.0.0.1');await once(api,'listening');const base='http://127.0.0.1:'+api.address().port;
  const send=(path,{actor='customer',origin='http://127.0.0.1:4179',csrf=identities[actor]?.csrf,license='test-license',body}={})=>fetch(base+path,{method:body?'POST':'GET',headers:{Origin:origin,'test-identity':actor,'X-CSRF-Token':csrf||'','X-Portal-License':license,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  try {
    assert.equal((await send('/cloud/request',{actor:''})).status,401);
    assert.equal((await send('/cloud/request',{license:'invalid'})).status,401);
    assert.equal((await send('/admin/requests')).status,403);
    assert.equal((await send('/cloud/request',{body:company,csrf:'forged'})).status,403);
    assert.equal((await send('/cloud/request',{origin:'https://evil.invalid'})).status,403);
    assert.equal((await send(`/cloud/${id}/bk`,{actor:'other'})).status,404);
    assert.equal((await send('/cloud/request',{body:{...company,status:'available',paymentConfirmed:true}})).status,400);
    const response=await send('/admin/requests',{actor:'admin'});assert.equal(response.status,200);
    const payload=await response.text();assert.equal(payload.includes('runtimePassword'),false);assert.equal(payload.includes('connection'),false);
  }finally{api.closeAllConnections();await new Promise(resolve=>api.close(resolve));}
});

test('server independently verifies the existing signed license with trusted server time',()=>{
  const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),publicKey=keys.publicKey.export({format:'der',type:'spki'}).toString('base64');
  const now=Date.now(),payload={version:1,username:'Teste',browserId:'test-browser',issuedAt:now-1000,expiresAt:now+60000};
  const body=Buffer.from(JSON.stringify(payload)).toString('base64url'),signature=sign('sha256',Buffer.from(body),{key:keys.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  assert.equal(verifyPortalLicense(body+'.'+signature,'test-browser',publicKey,now).username,'Teste');
  assert.throws(()=>verifyPortalLicense(body+'.'+signature,'other-browser',publicKey,now),{status:401});
  assert.throws(()=>verifyPortalLicense(body+'.'+signature,'test-browser',publicKey,now+60001),{status:401});
  assert.throws(()=>verifyPortalLicense(body+'.invalid','test-browser',publicKey,now),{status:401});
});

test('OIDC code flow validates state, PKCE, nonce and signed JWT; only configured subject gets admin',async()=>{
  const context=setup(),keys=await generateKeyPair('RS256'),jwk=await exportJWK(keys.publicKey);jwk.kid='test-key';jwk.alg='RS256';
  const config={secureCookies:false,issuer:'https://identity.example.invalid',clientId:'test-client',clientSecret:'fake-secret',apiOrigin:'https://api.example.invalid',frontendUrl:'https://portal.example.invalid/',adminSubjects:['configured-admin']};
  let nonce,challenge;
  const fakeFetch=async(url,options)=>{
    const target=String(url);
    if(target.endsWith('/.well-known/openid-configuration'))return Response.json({issuer:config.issuer,authorization_endpoint:config.issuer+'/authorize',token_endpoint:config.issuer+'/token',jwks_uri:config.issuer+'/keys'});
    if(target.endsWith('/keys'))return Response.json({keys:[jwk]});
    if(target.endsWith('/token')) {
      const verifier=options.body.get('code_verifier');
      const {createHash}=await import('node:crypto');assert.equal(createHash('sha256').update(verifier).digest('base64url'),challenge);
      const jwt=await new SignJWT({nonce,roles:['admin']}).setProtectedHeader({alg:'RS256',kid:'test-key'}).setIssuer(config.issuer).setAudience(config.clientId).setSubject('ordinary-customer').setIssuedAt().setExpirationTime('1h').sign(keys.privateKey);
      return Response.json({id_token:jwt});
    }
    throw new Error('UNEXPECTED_EXTERNAL_REQUEST');
  };
  const auth=createAuth({...context,config,fetchImpl:fakeFetch});
  function response(){return {headers:{},setHeader(key,value){this.headers[key]=value;},writeHead(status,headers){this.status=status;Object.assign(this.headers,headers);},end(){}};}
  const start=response();await auth.start({headers:{}},start,new URL(config.apiOrigin+'/auth/login'));
  const redirect=new URL(start.headers.Location);nonce=redirect.searchParams.get('nonce');challenge=redirect.searchParams.get('code_challenge');
  const state=redirect.searchParams.get('state'),flowCookie=start.headers['Set-Cookie'].split(';')[0];
  await assert.rejects(auth.callback({headers:{cookie:flowCookie}},response(),new URL(config.apiOrigin+'/auth/callback?state=bad&code=fake')),{status:401});
  const callback=response();await auth.callback({headers:{cookie:flowCookie}},callback,new URL(config.apiOrigin+'/auth/callback?state='+state+'&code=fake'));
  const cookie=callback.headers['Set-Cookie'][0].split(';')[0];const actor=await auth.authenticate({headers:{cookie}});
  assert.equal(actor.sub,'ordinary-customer');assert.equal(actor.admin,false);assert.ok(actor.csrf);
  assert.equal(cookie.includes('id_token'),false);assert.ok(callback.headers['Set-Cookie'][0].includes('HttpOnly'));
  await assert.rejects(auth.callback({headers:{cookie:flowCookie}},response(),new URL(config.apiOrigin+'/auth/callback?state='+state+'&code=fake')),{status:401});
});
