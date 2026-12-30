// Optional, fail-closed qualified-pilot composition. This is NOT open enrollment.
// The original Account receipt authority and live registration are always mandatory.
import {createWorkspacePilotEligibility} from '../../studio/workspace-eligibility-policy.mjs';
import {startAccountPrivateBridge} from './bridge.mjs';

const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(key=>Object.hasOwn(o,key));
export async function startReviewedWorkspaceConnector(reg,options){
 if(!exact(options,['accountPort','studioPort','tls','receiptAuthority','readRegistration','healthy','roster'])||
    !exact(options.roster,['enabled','manifestPath','cap','minimumRevision','minimumReviewSha256'])||options.roster.enabled!==true||
    !Number.isSafeInteger(options.roster.minimumRevision)||options.roster.minimumRevision<1||
    typeof options.roster.minimumReviewSha256!=='string'||!/^[a-f0-9]{64}$/.test(options.roster.minimumReviewSha256)||
    typeof options.readRegistration!=='function'||typeof options.healthy!=='function'||typeof options.receiptAuthority?.fetch!=='function')
  throw Error('Explicit reviewed roster, trusted registry, health and Account receipt binding required');
 const policy=createWorkspacePilotEligibility({...options.roster,issuer:reg.issuer,clientId:reg.clientId});
 const {accountPort,studioPort,tls,receiptAuthority}=options;
 let passedColdAnchor=false;
 async function anchored(ctx){
  const r=await policy.receipt(ctx);
  if(r.reason!=='ready'||r.approvedCount<1||r.exactReviewPinned!==true||ctx.signal.aborted)return false;
  passedColdAnchor=true;return true;
 }
 const bridge=await startAccountPrivateBridge(reg,{accountPort,studioPort,tls,receiptAuthority,
  // Both process boundaries must check the separately retained exact revision+digest: an Account cold
  // connector cannot simply accept the first arbitrary higher revision it sees, and a new Studio
  // process always requests a fresh activation check even if the Account connector never stopped.
  activationReady:(_reg,ctx)=>anchored(ctx),
  // Never make a missing/empty/expired/unsafe roster qualify a rollout, even if the provider is healthy.
  async readRegistration(registration,ctx){
   if(!passedColdAnchor&&!await anchored(ctx))return null;
   const receipt=await policy.receipt(ctx);
   if(receipt.reason!=='ready'||receipt.approvedCount<1||ctx.signal.aborted)return null;
   return options.readRegistration(registration,ctx);
  },
  eligible:(context,ctx)=>policy.workspaceEligibility(context,ctx),
  healthy:(registration,ctx)=>options.healthy(registration,ctx)
 });
 // Do not expose roster contents, registry or an admission override. Revocation remains available when
 // the roster is withdrawn (provided Studio remains attached). Receipts are operator-only, count based.
 return Object.freeze({stop:bridge.stop,revocation:bridge.revocation,rosterReceipt:ctx=>policy.receipt(ctx)});
}
