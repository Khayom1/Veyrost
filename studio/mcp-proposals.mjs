import {checkWorkspace,planProjectChanges,validGrant} from "./mcp-connector.mjs";

// Candidate lifecycle, independent of the MCP transport. Only a trusted
// owner-review service may supply the reviewer identity, never an AI tool.
const PROPOSE="studio:project:propose";
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const hashOk=s=>typeof s==="string"&&/^[0-9a-f]{64}$/.test(s);
const fail=code=>({ok:false,code});
const exact=(o,keys)=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const canonical=p=>JSON.stringify([p.id,p.ownerId,p.projectId,p.baseRevision,p.createdAt,p.expiresAt,p.changes.map(c=>[c.path,c.operation,c.source])]);
async function digest(value){const result=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(result),x=>x.toString(16).padStart(2,"0")).join("")}
function validEnvelope(p){
 return exact(p,["id","ownerId","projectId","baseRevision","createdAt","expiresAt","changes","digest","state"])&&uuid(p.id)&&uuid(p.ownerId)&&uuid(p.projectId)&&Number.isSafeInteger(p.baseRevision)&&p.baseRevision>0&&Number.isSafeInteger(p.createdAt)&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt===p.createdAt+86400000&&hashOk(p.digest)&&["pending","approved","rejected"].includes(p.state)&&Array.isArray(p.changes)&&p.changes.length>=1&&p.changes.length<=10&&p.changes.every(c=>exact(c,["path","operation","source"])&&typeof c.path==="string"&&typeof c.source==="string"&&c.source.length<=65536&&["create","replace"].includes(c.operation));
}
function ownerReview(reviewer,proposal,now){
 return !!reviewer&&reviewer.ownerId===proposal.ownerId&&uuid(reviewer.sessionId)&&reviewer.aal==="aal2"&&reviewer.anonymous===false&&reviewer.revoked===false&&Number.isSafeInteger(reviewer.authenticatedAt)&&reviewer.authenticatedAt<=now&&reviewer.authenticatedAt>=now-300000&&Number.isSafeInteger(reviewer.expiresAt)&&reviewer.expiresAt>now;
}
export async function createPendingProposal({project,grant,args,issuer,now=Date.now(),id=crypto.randomUUID()}={}){
 if(!validGrant(grant,now,issuer)||!grant.scopes.includes(PROPOSE))return fail("ACCESS_DENIED");
 if(!uuid(id)||!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(now+86400000)||!checkWorkspace(project,grant))return fail("PROJECT_UNAVAILABLE");
 const plan=planProjectChanges(project,grant,args);
 if(!plan.ok)return plan;
 const proposal={id,ownerId:grant.ownerId,projectId:grant.projectId,baseRevision:project.revision,createdAt:now,expiresAt:now+86400000,changes:args.changes.map(c=>({path:c.path,operation:c.operation,source:c.source})),state:"pending"};
 proposal.digest=await digest(canonical(proposal));
 return {ok:true,proposal,summary:plan.changes};
}
// Exact reviewed content, current revision, and fresh owner MFA are mandatory.
// No mutation here. The returned files are for a trusted atomic adapter only.
export async function planOwnerDecision({proposal,project,reviewer,decision,reviewedDigest,now=Date.now()}={}){
 if(!validEnvelope(proposal)||!Number.isSafeInteger(now)||!ownerReview(reviewer,proposal,now))return fail("ACCESS_DENIED");
 // Snapshot before the asynchronous digest, so caller-owned objects cannot change reviewed content mid-check.
 proposal=structuredClone(proposal);project=project?structuredClone(project):project;
 if(proposal.state!=="pending")return fail("ALREADY_DECIDED");
 if(now<proposal.createdAt||now>=proposal.expiresAt)return fail("PROPOSAL_EXPIRED");
 if(!hashOk(reviewedDigest)||reviewedDigest!==proposal.digest||await digest(canonical(proposal))!==proposal.digest)return fail("REVIEW_MISMATCH");
 if(!["approve","reject"].includes(decision))return fail("INVALID_DECISION");
 if(!project||project.ownerId!==proposal.ownerId||project.projectId!==proposal.projectId)return fail("PROJECT_UNAVAILABLE");
 if(decision==="reject")return {ok:true,proposalId:proposal.id,state:"rejected",expectedDigest:proposal.digest};
 if(project.revision!==proposal.baseRevision)return fail("REVISION_CONFLICT");
 if(project.revision>=Number.MAX_SAFE_INTEGER||!checkWorkspace(project,proposal))return fail("PROJECT_UNAVAILABLE");
 const plan=planProjectChanges(project,proposal,{expected_revision:proposal.baseRevision,changes:proposal.changes});
 if(!plan.ok)return plan;
 const files=project.files.map(f=>({...f}));
 for(const change of proposal.changes){const i=files.findIndex(f=>f.path===change.path),file={path:change.path,source:change.source};if(i<0)files.push(file);else files[i]=file}
 return {ok:true,proposalId:proposal.id,state:"approved",expectedDigest:proposal.digest,expectedRevision:proposal.baseRevision,nextRevision:proposal.baseRevision+1,files};
}
