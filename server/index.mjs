import {readConfig} from './cloud/config.mjs';
import {secretBox} from './cloud/secrets.mjs';
import {controlPool,prepareTenant,PgTenantRepository} from './cloud/postgres.mjs';
import {PgControlStore} from './cloud/control-store.mjs';
import {createAuth} from './cloud/auth.mjs';
import {createRequestService} from './cloud/requests.mjs';
import {createTransferService} from './cloud/transfers.mjs';
import {createProvisioner} from './cloud/provisioner.mjs';
import {NeonApi} from './cloud/neon.mjs';
import {verifyPortalLicense} from './cloud/license.mjs';
import {createApi} from './cloud/http.mjs';

async function main() {
  const config=readConfig(),box=secretBox(config.encryptionKey),pool=controlPool(config.controlUri),store=new PgControlStore(pool);
  await store.change(()=>true); // Verify the manually migrated control schema, never create it at startup.
  const requests=createRequestService(store),repository=new PgTenantRepository({box});
  const auth=createAuth({store,box,config}),transfers=createTransferService({requests,repository,store,box});
  const neon=new NeonApi({key:config.neonKey,orgId:config.orgId,region:config.region});
  const work=createProvisioner({store,neon,box,prepareTenant});
  const api=createApi({auth,requests,transfers,frontendOrigin:config.frontendOrigin,license:(token,browserId)=>verifyPortalLicense(token,browserId,config.publicKey),onError:code=>process.stderr.write(`cloud-api: ${code}\n`)});
  let running=false,stopping=false;
  const timer=setInterval(async()=>{if(running||stopping)return;running=true;try{await work();}catch{process.stderr.write('cloud-worker: CONTROL_UNAVAILABLE\n');}finally{running=false;}},5000);
  api.listen(config.port,config.host,()=>process.stdout.write('cloud-api: READY\n'));
  const stop=()=>{if(stopping)return;stopping=true;clearInterval(timer);api.close(async()=>{await pool.end();process.exit(0);});setTimeout(()=>process.exit(0),25000).unref();};
  process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
main().catch(()=>{process.stderr.write('cloud-api: STARTUP_FAILED (confira os nomes dos segredos e a migração de controle)\n');process.exitCode=1;});
