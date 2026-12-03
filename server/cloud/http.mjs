import {createServer} from 'node:http';
import {ZodError} from 'zod';
import {demand,HttpError} from './errors.mjs';
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
async function body(req) {
  demand((req.headers['content-type']||'').startsWith('application/json'),415,'JSON_REQUIRED','Envie JSON.');
  const chunks=[];let bytes=0;
  for await(const chunk of req){bytes+=chunk.length;demand(bytes<=8*1024*1024,413,'BATCH_TOO_LARGE','Selecione um lote menor: limite de 8 MB.');chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new HttpError(400,'INVALID_JSON','JSON inválido.');}
}
export function createApi({auth,requests,transfers,license,frontendOrigin,onError=()=>{}}) {
  // Limits reduce accidental/repeated requests; production also requires edge
  // rate limiting. Never trust X-Forwarded-For supplied by the public caller.
  const rates=new Map();
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
    try {
      const url=new URL(req.url,'http://api.local'),origin=req.headers.origin;
      if(origin){demand(origin===frontendOrigin,403,'ORIGIN_FORBIDDEN','Origem não autorizada.');res.setHeader('Access-Control-Allow-Origin',frontendOrigin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin');}
      if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Headers','Content-Type,X-Portal-License,X-Browser-Id,X-CSRF-Token');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.writeHead(204);res.end();return;}
      const address=req.socket.remoteAddress,rate=rates.get(address)||{count:0,until:Date.now()+60000};if(rate.until<Date.now()){rate.count=0;rate.until=Date.now()+60000;}rate.count++;rates.set(address,rate);
      if(rates.size>10000)for(const [key,value]of rates)if(value.until<Date.now())rates.delete(key);
      demand(rate.count<=300,429,'RATE_LIMIT','Muitas tentativas; aguarde um minuto.');
      if(req.method==='GET'&&url.pathname==='/healthz')return json(res,200,{status:'ok'});
      if(req.method==='GET'&&url.pathname==='/auth/login')return await auth.start(req,res,url);
      if(req.method==='GET'&&url.pathname==='/auth/callback')return await auth.callback(req,res,url);
      const actor=await auth.authenticate(req);
      if(req.method==='GET'&&url.pathname==='/auth/me')return json(res,200,{subject:actor.sub,admin:actor.admin,csrf:actor.csrf});
      if(req.method==='POST')demand(origin===frontendOrigin&&req.headers['x-csrf-token']===actor.csrf,403,'CSRF_INVALID','Atualize sua sessão antes de confirmar a ação.');
      if(req.method==='POST'&&url.pathname==='/auth/logout'){await auth.logout(req,res);return json(res,200,{ok:true});}
      license(req.headers['x-portal-license'],req.headers['x-browser-id']);
      if(url.pathname==='/cloud/request'&&req.method==='GET')return json(res,200,await requests.mine(actor));
      if(url.pathname==='/cloud/request'&&req.method==='POST')return json(res,200,await requests.request(actor,await body(req)));
      if(url.pathname==='/admin/requests'&&req.method==='GET')return json(res,200,await requests.list(actor));
      const decision=/^\/admin\/requests\/([0-9a-f-]{36})\/decision$/.exec(url.pathname);
      if(decision&&req.method==='POST')return json(res,200,await requests.decide(actor,decision[1],await body(req)));
      const transfer=/^\/cloud\/([0-9a-f-]{36})\/bk(?:\/(preview|import))?$/.exec(url.pathname);
      if(transfer) {
        if(req.method==='GET'&&!transfer[2])return json(res,200,await transfers.list(actor,transfer[1],Number(url.searchParams.get('cursor')||0)));
        if(req.method==='POST'&&transfer[2]==='preview')return json(res,200,await transfers.preview(actor,transfer[1],await body(req)));
        if(req.method==='POST'&&transfer[2]==='import')return json(res,200,await transfers.commit(actor,transfer[1],await body(req)));
      }
      throw new HttpError(404,'NOT_FOUND','Operação não encontrada.');
    }catch(error){const safe=error instanceof HttpError?error:error instanceof ZodError?new HttpError(400,'VALIDATION_FAILED','Confira os campos enviados e os limites do lote.'):new HttpError(500,'INTERNAL_ERROR','Não foi possível concluir. Tente novamente sem alterar seus dados locais.');if(safe.status>=500)onError(safe.code);if(!res.headersSent)json(res,safe.status,{code:safe.code,message:safe.message});else res.end();}
  });
  server.requestTimeout=45000;server.headersTimeout=15000;return server;
}
