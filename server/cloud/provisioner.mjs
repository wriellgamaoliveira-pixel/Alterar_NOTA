import {randomBytes,randomUUID} from 'node:crypto';

export function createProvisioner({store,neon,box,prepareTenant,now=Date.now}) {
  return async function workOne() {
    const lease=randomUUID();
    const job=await store.change(state=>{
      const request=state.requests.find(item=>item.status==='creating'&&item.paymentConfirmed&&(!item.leaseUntil||item.leaseUntil<now()));
      if(!request)return null;
      request.lease=lease;request.leaseUntil=now()+15*60_000;
      request.projectName||='portal-bk-'+request.id;
      request.runtimePassword||=box.seal(randomBytes(32).toString('base64url'),request.id);
      return request;
    });
    if(!job)return false;
    const checkpoint=fn=>store.change(state=>{const request=state.requests.find(item=>item.id===job.id);if(request?.lease!==lease||request.status!=='creating')throw new Error('LEASE_LOST');return fn(request,state);});
    try {
      // Always reconcile, even on the first attempt. Names have no CNPJ or PII.
      let project=await neon.find(job.projectName);
      if(job.projectId&&(!project||project.id!==job.projectId))throw new Error('PROJECT_RECONCILIATION_MISMATCH');
      if(!project) {
        if(job.createAttempted)throw Object.assign(new Error('UNCERTAIN_CREATE'),{code:'NEON_CREATE_UNCERTAIN'});
        // Write BEFORE POST. A crash/timeout after this point cannot cause a second POST.
        await checkpoint(request=>{request.createAttempted=true;return true;});
        const response=await neon.create(job.projectName);project=response.project;
        if(!project?.id||project.name!==job.projectName||project.org_id!==neon.orgId)throw new Error('NEON_PROJECT_RESPONSE_INVALID');
      }
      await checkpoint(request=>{request.projectId=project.id;return true;});
      await neon.ready(project.id);
      const ownerUri=await neon.ownerUri(project.id);
      const password=box.open(job.runtimePassword,job.id);
      const runtimeUri=await prepareTenant({ownerUri,password,tenantId:job.id});
      await checkpoint((request,state)=>{
        request.connection=box.seal(runtimeUri,request.id);request.status='available';request.leaseUntil=0;request.errorCode=undefined;request.updatedAt=new Date(now()).toISOString();
        state.audit.push({id:randomUUID(),actor:'server',action:'provision',requestId:request.id,at:request.updatedAt,result:'available'});return true;
      });
    } catch(error) {
      await checkpoint((request,state)=>{
        request.status='error';request.leaseUntil=0;request.errorCode=['NEON_CREATE_UNCERTAIN','NEON_NOT_READY','NEON_LIST_INCOMPLETE','NEON_DUPLICATE_RECONCILIATION'].includes(error.code)?error.code:'PROVISION_FAILED';request.updatedAt=new Date(now()).toISOString();
        state.audit.push({id:randomUUID(),actor:'server',action:'provision',requestId:request.id,at:request.updatedAt,result:request.errorCode});return true;
      }).catch(()=>{});
    }
    return true;
  };
}
