// TEST/STAGING FIXTURE ONLY. Volatile in-memory transaction reference.
// Not a production database, not a distributed lock, never bind to live data.
const copy=x=>structuredClone(x);
const same=(x,y)=>x.ownerId===y.ownerId&&x.projectId===y.projectId&&x.grantId===y.grantId&&x.sessionId===y.sessionId&&x.clientId===y.clientId;
const sessionOk=(s,owner,now)=>!!s&&s.ownerId===owner&&s.aal==="aal2"&&s.anonymous===false&&s.revoked===false&&s.expiresAt>now;
export function createReferenceReviewStore({projects=[],consents=[],sessions=[]}={}){
 let state=copy({projects,consents,sessions,proposals:[],audit:[]}),tail=Promise.resolve(),failAudit=false;
 function enqueue(fn){const next=tail.then(fn);tail=next.catch(()=>{});return next}
 function transaction(fn){return enqueue(async()=>{
  const draft=copy(state);let active=true;
  const guarded=fn=>(...args)=>{if(!active)throw Error("transaction closed");return fn(...args)};
  const findProject=(owner,id)=>draft.projects.find(p=>p.ownerId===owner&&p.projectId===id);
  const findSession=(owner,id,now)=>draft.sessions.find(s=>s.ownerId===owner&&s.sessionId===id&&sessionOk(s,owner,now));
  const authorized=(identity,now,scope)=>{
   const c=draft.consents.find(x=>same(x,identity));
   return !!c&&c.revoked===false&&c.expiresAt>now&&Array.isArray(c.scopes)&&c.scopes.includes(scope)&&Array.isArray(identity.scopes)&&identity.scopes.includes(scope)&&identity.expiresAt>now&&!!findSession(identity.ownerId,identity.sessionId,now)&&!!findProject(identity.ownerId,identity.projectId);
  };
  const tx=Object.freeze({
   lockAuthorizedProject:guarded((identity,now,scope)=>authorized(identity,now,scope)?copy(findProject(identity.ownerId,identity.projectId)):null),
   countPending:guarded((owner,now)=>draft.proposals.filter(x=>x.proposal.ownerId===owner&&x.proposal.state==="pending"&&x.proposal.expiresAt>now).length),
   insertProposal:guarded((p,origin)=>{if(draft.proposals.some(x=>x.proposal.id===p.id))throw Error("duplicate");draft.proposals.push(copy({proposal:p,origin}))}),
   lockProposal:guarded((id,owner,project)=>copy(draft.proposals.find(x=>x.proposal.id===id&&x.proposal.ownerId===owner&&x.proposal.projectId===project)??null)),
   lockOwnerSession:guarded((r,now)=>copy(findSession(r.ownerId,r.sessionId,now)??null)),
   lockOwnerProject:guarded((owner,id)=>copy(findProject(owner,id)??null)),
   lockProposalConsent:guarded((origin,p,now)=>{
    const c=draft.consents.find(x=>x.grantId===origin.grantId&&x.sessionId===origin.sessionId&&x.clientId===origin.clientId&&x.ownerId===p.ownerId&&x.projectId===p.projectId);
    return !!c&&c.revoked===false&&c.expiresAt>now&&c.scopes.includes("studio:project:propose")&&!!findSession(c.ownerId,c.sessionId,now);
   }),
   replaceProjectFiles:guarded(({ownerId,projectId,expectedRevision,nextRevision,files})=>{
    const p=findProject(ownerId,projectId);if(!p||p.revision!==expectedRevision||nextRevision!==expectedRevision+1)return false;
    p.files=copy(files);p.revision=nextRevision;return true;
   }),
   decideProposal:guarded(({id,ownerId,projectId,expectedDigest,state:decision,at})=>{
    const row=draft.proposals.find(x=>x.proposal.id===id&&x.proposal.ownerId===ownerId&&x.proposal.projectId===projectId);
    if(!row||row.proposal.state!=="pending"||row.proposal.digest!==expectedDigest||row.proposal.expiresAt<=at||!["approved","rejected"].includes(decision))return false;
    row.proposal.state=decision;return true;
   }),
   audit:guarded(event=>{if(failAudit){failAudit=false;throw Error("test audit failure")}if(!["proposal_created","proposal_approved","proposal_rejected"].includes(event.event)||Object.keys(event).some(k=>!["event","ownerId","projectId","proposalId","revision","at"].includes(k)))throw Error("audit policy");draft.audit.push(copy(event))})
  });
  try{const result=await fn(tx);state=draft;return result}finally{active=false}
 })}
 return Object.freeze({transaction,snapshot:()=>copy(state),testRevoke:id=>enqueue(()=>{const c=state.consents.find(x=>x.grantId===id);if(c)c.revoked=true}),testBumpRevision:id=>enqueue(()=>{const p=state.projects.find(x=>x.projectId===id);if(p)p.revision++}),testFailNextAudit:()=>enqueue(()=>{failAudit=true})});
}
