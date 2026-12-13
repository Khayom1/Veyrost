import {createPendingProposal,planOwnerDecision} from "./mcp-proposals.mjs";
import {checkWorkspace,planProjectChanges} from "./mcp-connector.mjs";
const fail=code=>({ok:false,code});
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const hash=s=>typeof s==="string"&&/^[0-9a-f]{64}$/.test(s);
const exact=(o,keys)=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fresh=(r,owner,now)=>!!r&&r.ownerId===owner&&uuid(r.sessionId)&&r.aal==="aal2"&&r.anonymous===false&&r.revoked===false&&Number.isSafeInteger(r.authenticatedAt)&&r.authenticatedAt<=now&&r.authenticatedAt>=now-300000&&Number.isSafeInteger(r.expiresAt)&&r.expiresAt>now;
const publicStatus=p=>({proposalId:p.id,projectId:p.projectId,baseRevision:p.baseRevision,state:p.state,expiresAt:p.expiresAt,digest:p.digest});

// Only a server-owned transaction adapter can expose these operations. A tx
// must lock/recheck authorization, proposal and project rows before writes,
// rollback on exceptions and never accept reviewer claims from client JSON.
export function createReviewService({store,issuer,verifyOwnerSession,clock=Date.now,makeId=()=>crypto.randomUUID()}={}){
 if(!store||typeof store.transaction!=="function"||typeof verifyOwnerSession!=="function"||typeof issuer!=="string")throw Error("Review service unavailable");
 async function submit({identity,grant,args}={}){
  if(!identity||!grant||identity.ownerId!==grant.ownerId||identity.projectId!==grant.projectId||!uuid(identity.grantId)||!uuid(identity.sessionId)||!uuid(identity.ownerId)||!uuid(identity.projectId)||!Number.isSafeInteger(identity.expiresAt)||identity.expiresAt<=clock())return fail("ACCESS_DENIED");
  try{return await store.transaction(async tx=>{
   const now=clock(),p=await tx.lockAuthorizedProject(identity,now,"studio:project:propose");
   if(!p||!checkWorkspace(p,grant)||identity.expiresAt<=now)return fail("ACCESS_DENIED");
   if(await tx.countPending(identity.ownerId,now)>=10)return fail("PROPOSAL_LIMIT");
   const created=await createPendingProposal({project:p,grant,args,issuer,now,id:makeId()});
   if(!created.ok)return created;
   await tx.insertProposal(created.proposal,{grantId:identity.grantId,sessionId:identity.sessionId,clientId:identity.clientId});
   await tx.audit({event:"proposal_created",ownerId:p.ownerId,projectId:p.projectId,proposalId:created.proposal.id,revision:p.revision,at:now});
   return {ok:true,...publicStatus(created.proposal),changes:created.summary,saved:false,requiresUserReview:true};
  })}catch{return fail("SERVICE_UNAVAILABLE")}
 }
 async function status({identity,proposalId}={}){
  if(!identity||!uuid(proposalId)||!uuid(identity.ownerId)||!uuid(identity.projectId))return fail("ACCESS_DENIED");
  try{return await store.transaction(async tx=>{
   const now=clock();if(!await tx.lockAuthorizedProject(identity,now,"studio:project:propose"))return fail("ACCESS_DENIED");
   const row=await tx.lockProposal(proposalId,identity.ownerId,identity.projectId);
   if(!row||row.origin.grantId!==identity.grantId)return fail("PROPOSAL_UNAVAILABLE");
   return {ok:true,...publicStatus(row.proposal)};
  })}catch{return fail("SERVICE_UNAVAILABLE")}
 }
 async function ownerAction(token,input,review){
  if(typeof token!=="string"||!token||token.length>4096||!exact(input,review?["proposalId","projectId"]:["proposalId","projectId","decision","reviewedDigest"])||!uuid(input.proposalId)||!uuid(input.projectId)||(!review&&(!["approve","reject"].includes(input.decision)||!hash(input.reviewedDigest))))return fail("INVALID_ARGUMENTS");
  try{
   const reviewer=await verifyOwnerSession(token);
   if(!reviewer||!uuid(reviewer.ownerId)||!fresh(reviewer,reviewer.ownerId,clock()))return fail("ACCESS_DENIED");
   return await store.transaction(async tx=>{
    const now=clock(),live=await tx.lockOwnerSession(reviewer,now);
    if(!fresh(live,reviewer.ownerId,now)||live.sessionId!==reviewer.sessionId)return fail("ACCESS_DENIED");
    const p=await tx.lockOwnerProject(reviewer.ownerId,input.projectId);
    const row=await tx.lockProposal(input.proposalId,reviewer.ownerId,input.projectId);
    if(!p||!row)return fail("PROPOSAL_UNAVAILABLE");
    const proposal=row.proposal;
    if(proposal.ownerId!==reviewer.ownerId||proposal.projectId!==input.projectId)return fail("PROPOSAL_UNAVAILABLE");
    if(review){
     if(proposal.state!=="pending")return fail("ALREADY_DECIDED");
     if(now>=proposal.expiresAt)return fail("PROPOSAL_EXPIRED");
     // The same planner verifies the exact stored content and digest before display.
     const checked=await planOwnerDecision({proposal,project:p,reviewer:live,decision:"reject",reviewedDigest:proposal.digest,now});
     if(!checked.ok)return checked;
     if(!checkWorkspace(p,proposal))return fail("PROJECT_UNAVAILABLE");
     return {ok:true,...publicStatus(proposal),currentRevision:p.revision,stale:p.revision!==proposal.baseRevision,changes:proposal.changes.map(c=>({path:c.path,operation:c.operation,before:p.files.find(f=>f.path===c.path)?.source??null,after:c.source}))};
    }
    if(input.decision==="approve"&&!await tx.lockProposalConsent(row.origin,proposal,now))return fail("ACCESS_DENIED");
    const plan=await planOwnerDecision({proposal,project:p,reviewer:live,decision:input.decision,reviewedDigest:input.reviewedDigest,now});
    if(!plan.ok)return plan;
    // Failed CAS must throw, not return success or leave a partial write.
    if(plan.state==="approved"){
     if(!await tx.replaceProjectFiles({ownerId:p.ownerId,projectId:p.projectId,expectedRevision:plan.expectedRevision,nextRevision:plan.nextRevision,files:plan.files}))throw Error("conflict");
    }
    if(!await tx.decideProposal({id:proposal.id,ownerId:p.ownerId,projectId:p.projectId,expectedDigest:plan.expectedDigest,state:plan.state,at:now}))throw Error("conflict");
    await tx.audit({event:"proposal_"+plan.state,ownerId:p.ownerId,projectId:p.projectId,proposalId:proposal.id,revision:plan.nextRevision??p.revision,at:now});
    return {ok:true,proposalId:proposal.id,projectId:p.projectId,state:plan.state,revision:plan.nextRevision??p.revision};
   });
  }catch{return fail("SERVICE_UNAVAILABLE")}
 }
 return Object.freeze({submit,status,review:(token,input)=>ownerAction(token,input,true),decide:(token,input)=>ownerAction(token,input,false)});
}
