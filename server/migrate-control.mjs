// Run only after production authorization. No implicit environment-file loading.
import {readFile} from 'node:fs/promises';
import {controlPool} from './cloud/postgres.mjs';
async function main(){
 if(process.env.CLOUD_ALLOW_MIGRATIONS!=='explicit-approval')throw new Error('EXPLICIT_MIGRATION_APPROVAL_REQUIRED');
 const pool=controlPool(process.env.CLOUD_CONTROL_MIGRATION_URL);
 try {
  const client=await pool.connect();
  try {await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(85172000)');await client.query(await readFile(new URL('./migrations/control/001_control.sql',import.meta.url),'utf8'));await client.query('COMMIT');}
  catch{await client.query('ROLLBACK');throw new Error('CONTROL_MIGRATION_FAILED');}finally{client.release();}
  process.stdout.write('CONTROL_MIGRATION_COMPLETE\n');
 }finally{await pool.end();}
}
main().catch(()=>{process.stderr.write('CONTROL_MIGRATION_FAILED (confira autorização, segredo e permissões; nenhum detalhe de conexão é registrado)\n');process.exitCode=1;});
