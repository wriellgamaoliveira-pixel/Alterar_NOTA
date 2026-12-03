import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {fiscalIdentity} from '../../shared/cloud-bk.mjs';
const {Pool,Client}=pg;
export function pgOptions(uri) {
  const parsed=new URL(uri);
  if(!['postgres:','postgresql:'].includes(parsed.protocol)||!parsed.hostname.endsWith('.neon.tech'))throw new Error('NEON_DATABASE_HOST_REQUIRED');
  parsed.searchParams.delete('sslmode');parsed.searchParams.delete('sslnegotiation');parsed.searchParams.delete('channel_binding');
  return {connectionString:parsed.href,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:15000,query_timeout:30000,statement_timeout:25000};
}
export function controlPool(uri){const pool=new Pool({...pgOptions(uri),max:5});pool.on('error',()=>process.stderr.write('cloud-control: CONNECTION_ERROR\n'));return pool;}
export async function prepareTenant({ownerUri,password,tenantId}) {
  if(!/^[0-9a-f-]{36}$/.test(tenantId)||!/^[A-Za-z0-9_-]{40,}$/.test(password))throw new Error('INVALID_TENANT_SECRET');
  const client=new Client(pgOptions(ownerUri));client.on('error',()=>{});await client.connect();
  try {
    await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(85172001)');
    await client.query(await readFile(new URL('../migrations/tenant/001_bk.sql',import.meta.url),'utf8'));
    const identity=await client.query('SELECT tenant_id FROM portal_bk.identity WHERE id=1');
    if(identity.rows.length&&identity.rows[0].tenant_id!==tenantId)throw new Error('DATABASE_TENANT_MISMATCH');
    await client.query('INSERT INTO portal_bk.identity(id,tenant_id) VALUES(1,$1) ON CONFLICT DO NOTHING',[tenantId]);
    // Role/password are constrained server-generated values, never customer input.
    await client.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='bk_runtime') THEN CREATE ROLE bk_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS; END IF; END $$`);
    await client.query("SELECT set_config('portal.runtime_password',$1,true)",[password]);
    await client.query(`DO $$ BEGIN EXECUTE format('ALTER ROLE bk_runtime WITH PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS',current_setting('portal.runtime_password')); END $$`);
    await client.query(`DO $$ DECLARE member_role text; BEGIN FOR member_role IN SELECT parent.rolname FROM pg_auth_members m JOIN pg_roles child ON child.oid=m.member JOIN pg_roles parent ON parent.oid=m.roleid WHERE child.rolname='bk_runtime' LOOP EXECUTE format('REVOKE %I FROM bk_runtime',member_role); END LOOP; END $$`);
    await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC; REVOKE ALL ON DATABASE bk FROM PUBLIC; GRANT CONNECT ON DATABASE bk TO bk_runtime; REVOKE ALL ON SCHEMA public FROM bk_runtime; GRANT USAGE ON SCHEMA portal_bk TO bk_runtime; GRANT SELECT ON portal_bk.identity TO bk_runtime; GRANT SELECT,UPDATE ON portal_bk.revision TO bk_runtime; GRANT SELECT,INSERT,UPDATE ON portal_bk.documents TO bk_runtime;');
    await client.query('COMMIT');
  } catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;} finally{await client.end();}
  const runtime=new URL(ownerUri);runtime.username='bk_runtime';runtime.password=password;runtime.searchParams.set('sslmode','verify-full');return runtime.href;
}
export class PgTenantRepository {
  constructor({box}){this.box=box;}
  async transaction(tenant,fn,{write=false}={}) {
    const client=new Client(pgOptions(this.box.open(tenant.connection,tenant.id)));client.on('error',()=>{});await client.connect();
    try {
      await client.query(write?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const identity=await client.query('SELECT tenant_id FROM portal_bk.identity WHERE id=1');
      if(identity.rows[0]?.tenant_id!==tenant.id)throw new Error('DATABASE_TENANT_MISMATCH');
      const revision=await client.query(`SELECT revision FROM portal_bk.revision WHERE id=1${write?' FOR UPDATE':''}`);
      const rows=await client.query('SELECT body FROM portal_bk.documents ORDER BY identity');
      const result=await fn({revision:Number(revision.rows[0].revision),documents:rows.rows.map(row=>row.body)});
      if(write&&result.documents) {
        // Append/update only, no delete or wholesale table replacement.
        for(const document of result.changed)await client.query('INSERT INTO portal_bk.documents(identity,body) VALUES($1,$2::jsonb) ON CONFLICT(identity) DO UPDATE SET body=EXCLUDED.body',[fiscalIdentity(document),JSON.stringify(document)]);
        await client.query('UPDATE portal_bk.revision SET revision=revision+1 WHERE id=1');
      }
      await client.query('COMMIT');return result.response??result;
    }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{await client.end();}
  }
}
