import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup,available,customer,other,admin,company} from './fixtures.mjs';
import {createProvisioner} from '../cloud/provisioner.mjs';

test('client can request repeatedly but cannot set payment/status, approve or access admin list',async()=>{
  const context=setup();
  await assert.rejects(context.requests.request(customer,{...company,paymentConfirmed:true}));
  const request=await context.requests.request(customer,company);
  assert.equal((await context.requests.request(customer,company)).id,request.id);
  await assert.rejects(context.requests.decide(customer,request.id,{action:'approve',paymentConfirmed:true}),{status:403});
  assert.throws(()=>context.requests.list(customer),{status:403});
  await assert.rejects(context.requests.decide(admin,request.id,{action:'approve',paymentConfirmed:false}));
  assert.equal(context.neon.creates,0);assert.equal((await context.requests.mine(customer)).status,'pending');
  await assert.rejects(context.requests.request(other,company),{status:409});
});
test('approval persists payment, administrator, date and final result; duplicate clicks and workers create once',async()=>{
  const context=setup(),request=await context.requests.request(customer,company);
  await Promise.all([1,2,3].map(()=>context.requests.decide(admin,request.id,{action:'approve',paymentConfirmed:true})));
  await Promise.all([context.work(),context.work(),context.work()]);
  const status=await context.requests.mine(customer);
  assert.equal(status.status,'available');assert.equal(context.neon.creates,1);assert.equal(status.paymentConfirmed,true);assert.equal(status.approvedBy,admin.sub);assert.ok(status.approvedAt);
  assert.equal(context.store.state.audit.filter(event=>event.action==='approve').length,1);
  assert.equal(JSON.stringify(status).includes('connection'),false);assert.equal(JSON.stringify(status).includes('runtimePassword'),false);
});
test('refusal records actor and reason and never provisions a project',async()=>{
  const context=setup(),request=await context.requests.request(customer,company);
  const result=await context.requests.decide(admin,request.id,{action:'reject',reason:'Pagamento não identificado'});
  assert.equal(result.status,'rejected');assert.equal(result.rejectedBy,admin.sub);assert.ok(result.rejectedAt);
  assert.equal(await context.work(),false);assert.equal(context.neon.creates,0);
  await assert.rejects(context.requests.decide(admin,request.id,{action:'approve',paymentConfirmed:true}),{status:409});
});
test('a lost create response reconciles the existing project without posting another create',async()=>{
  const context=setup(),request=await context.requests.request(customer,company);
  await context.requests.decide(admin,request.id,{action:'approve',paymentConfirmed:true});
  const create=context.neon.create;context.neon.create=async name=>{await create(name);throw new Error('simulated timeout');};
  await context.work();assert.equal((await context.requests.mine(customer)).status,'error');
  await context.requests.decide(admin,request.id,{action:'retry'});await context.work();
  assert.equal(context.neon.creates,1);assert.equal((await context.requests.mine(customer)).status,'available');
});
test('an uncertain creation not found at Neon remains blocked, even after repeated approval retries',async()=>{
  const context=setup(),request=await context.requests.request(customer,company);await context.requests.decide(admin,request.id,{action:'approve',paymentConfirmed:true});
  context.neon.create=async()=>{context.neon.creates++;throw new Error('simulated timeout before response');};
  await context.work();for(let attempt=0;attempt<3;attempt++){await context.requests.decide(admin,request.id,{action:'retry'});await context.work();}
  assert.equal(context.neon.creates,1);assert.equal((await context.requests.mine(customer)).errorCode,'NEON_CREATE_UNCERTAIN');
});
test('partial schema failure reuses project and resumes preparation; no runtime credential is exposed',async()=>{
  const context=setup();let calls=0;
  const work=createProvisioner({...context,prepareTenant:async()=>{if(++calls===1)throw new Error('simulated migration failure');return 'postgresql://runtime:private@fake.neon.tech/bk';}});
  const request=await context.requests.request(customer,company);await context.requests.decide(admin,request.id,{action:'approve',paymentConfirmed:true});
  await work();assert.equal((await context.requests.mine(customer)).status,'error');
  await context.requests.decide(admin,request.id,{action:'retry'});await work();assert.equal(context.neon.creates,1);assert.equal((await context.requests.mine(customer)).status,'available');
  assert.equal(JSON.stringify(await context.requests.list(admin)).includes('runtime:private'),false);
});
test('expired worker lease recovers after restart and never duplicates a previously attempted create',async()=>{
  const context=setup(),id=await available(context);
  await context.store.change(state=>{const request=state.requests.find(request=>request.id===id);request.status='creating';request.lease='old-worker';request.leaseUntil=0;return true;});
  await context.work();assert.equal(context.neon.creates,1);assert.equal((await context.requests.mine(customer)).status,'available');
});
