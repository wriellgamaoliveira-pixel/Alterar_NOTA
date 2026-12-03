// Control metadata only: requests, sessions, audit and encrypted credentials.
// Customer BK documents live exclusively in the corresponding tenant project.
export const emptyControl=()=>({requests:[],audit:[],sessions:{},logins:{}});
export class PgControlStore {
  constructor(pool){this.pool=pool;}
  async change(fn) {
    const client=await this.pool.connect();
    try {
      await client.query('BEGIN');
      const {rows}=await client.query('SELECT body FROM portal_control.state WHERE id=1 FOR UPDATE');
      if(!rows.length) throw new Error('CONTROL_MIGRATION_REQUIRED');
      const state=rows[0].body,result=fn(state);
      if(result instanceof Promise) throw new Error('ASYNC_CONTROL_TRANSACTION_FORBIDDEN');
      await client.query('UPDATE portal_control.state SET body=$1::jsonb WHERE id=1',[JSON.stringify(state)]);
      await client.query('COMMIT');return structuredClone(result);
    } catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;} finally{client.release();}
  }
}
// Test-only implementation, never selected by the production entrypoint.
export class MemoryControlStore {
  constructor(){this.state=emptyControl();this.tail=Promise.resolve();}
  change(fn){const work=this.tail.then(()=>{const copy=structuredClone(this.state);const result=fn(copy);if(result instanceof Promise)throw new Error('ASYNC_TRANSACTION');this.state=copy;return structuredClone(result);});this.tail=work.catch(()=>{});return work;}
}
