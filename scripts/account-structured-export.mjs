// Operator-side export assembler. A trusted database adapter must hold one
// read-only repeatable-read transaction and bind the verified subject UUID.
// Never use this as an unauthenticated HTTP handler or client-supplied subject.
export const STRUCTURED_EXPORT_CATEGORIES=Object.freeze(["profile","identities","sessions","mfa","consents","orders","replies","order_status_history","questionnaires","releases","listings","studio","credit_wallets","credit_events","storage_metadata"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
const plain=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
export async function collectStructuredExport({verifiedSubject,identityVerified,readSnapshot,maxBytes=16*1024*1024,maxRows=10000}={}){
 if(identityVerified!==true||!uuid.test(verifiedSubject||"")||typeof readSnapshot!=="function")throw Error("verified_operator_request_required");
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024*1024||!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000)throw Error("invalid_export_limits");
 let used=0,rows=0;
 const data=await readSnapshot(async readPage=>{
  if(typeof readPage!=="function")throw Error("snapshot_adapter_required");
  const output=Object.create(null);
  for(const category of STRUCTURED_EXPORT_CATEGORIES){
   const records=[];let offset=0;
   while(true){
    const page=await readPage({subject:verifiedSubject,category,pageSize:100,offset});
    if(!plain(page)||page.schema_version!==1||page.category!==category||page.status!=="operator_review_required"||!Array.isArray(page.items)||page.items.length>100||!page.items.every(plain))throw Error("invalid_export_page");
    if(category==="profile"&&page.items.some(item=>item.id!==verifiedSubject))throw Error("subject_mismatch");
    for(const item of page.items){
     used+=bytes(item);rows++;
     if(used>maxBytes||rows>maxRows)throw Error("export_budget_exceeded");
     records.push(item);
    }
    if(page.next_offset===null)break;
    if(page.items.length!==100||page.next_offset!==offset+100||page.next_offset>100000)throw Error("invalid_export_cursor");
    offset=page.next_offset;
   }
   output[category]=records;
  }
  if(output.profile.length!==1)throw Error("profile_missing_or_duplicate");
  return output;
 });
 if(!plain(data)||STRUCTURED_EXPORT_CATEGORIES.some(c=>!Array.isArray(data[c])))throw Error("snapshot_incomplete");
 const result={schema_version:1,status:"operator_review_required",structured_database_complete:true,full_export_complete:false,subject:verifiedSubject,data,review:["third_party_content","support_and_mail","operational_records","product_and_hosting_stores","storage_files","auth_audit_and_backups","staff_and_credit_claims"]};
 if(bytes(result)>maxBytes)throw Error("export_budget_exceeded");
 return result;
}
