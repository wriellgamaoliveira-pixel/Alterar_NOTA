import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NeonApi} from '../cloud/neon.mjs';
import {pgOptions} from '../cloud/postgres.mjs';

test('Neon adapter uses fixed official origin and organization; checks every page before creation',async()=>{
  const calls=[];
  const api=new NeonApi({key:'fake-only',orgId:'test-org',region:'test-region',fetchImpl:async(url,options)=>{
    assert.ok(url.startsWith('https://console.neon.tech/api/v2/'));calls.push({url,options});
    if(options.method==='POST')return Response.json({project:{id:'test-project',name:'test-name',org_id:'test-org'}});
    if(url.includes('cursor=next'))return Response.json({projects:[{id:'test-project',name:'test-name',org_id:'test-org'}]});
    return Response.json({projects:[],pagination:{cursor:'next'}});
  }});
  assert.equal((await api.find('test-name')).id,'test-project');assert.equal(calls.length,2);
  await api.create('test-name');const body=JSON.parse(calls.at(-1).options.body);assert.equal(body.project.org_id,'test-org');assert.equal(body.project.branch.database_name,'bk');
});
test('incomplete listing and duplicate name block reconciliation without mutating Neon',async()=>{
  for(const data of [{projects:[],unavailable_project_ids:['test-project']},{projects:[{id:'a',name:'test-name',org_id:'org'},{id:'b',name:'test-name',org_id:'org'}]}]){
    const api=new NeonApi({key:'fake',orgId:'org',region:'test',fetchImpl:async()=>Response.json(data)});
    await assert.rejects(api.find('test-name'));
  }
});
test('Postgres connections reject untrusted hosts and require certificate verification',()=>{
  assert.throws(()=>pgOptions('postgresql://fake:fake@evil.invalid/bk'));
  const options=pgOptions('postgresql://fake:fake@test.neon.tech/bk?sslmode=disable');
  assert.equal(options.ssl.rejectUnauthorized,true);assert.equal(new URL(options.connectionString).searchParams.has('sslmode'),false);
});
test('provisioning waits for Neon operations rather than treating normal creation as an error',async()=>{
  let calls=0,waits=0;
  const api=new NeonApi({key:'fake',orgId:'org',region:'test',wait:async()=>{waits++;},fetchImpl:async()=>Response.json({operations:[{status:++calls===1?'running':'finished'}]})});
  await api.ready('test-project');assert.equal(calls,2);assert.equal(waits,1);
});
