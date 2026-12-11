// Feedback drafts stay in the current document until the user explicitly copies them.
// No form submission, automatic sending, personal identifiers or stored history.
export const FEEDBACK_TOPICS=Object.freeze(["bug","idea","clarity","accessibility","other"]);
export const FEEDBACK_MAX=Object.freeze({title:100,details:1000});
const copy={
 en:{topics:["Technical issue","Feature suggestion","Unclear guidance","Accessibility","Other"],subject:"Topic",title:"Summary",details:"Details",privacy:"Do not include passwords, verification codes or personal data.",ready:"Draft prepared. It has not been sent.",copied:"Draft copied. It has not been sent.",manual:"Select and copy the draft manually. It has not been sent.",empty:"Enter a summary and details.",invalid:"Check the topic and text limits.",cleared:"Draft cleared."},
 ru:{topics:["Техническая проблема","Предложение","Непонятная инструкция","Доступность","Другое"],subject:"Тема",title:"Краткое описание",details:"Подробности",privacy:"Не указывайте пароли, коды подтверждения и персональные данные.",ready:"Черновик готов. Он не отправлен.",copied:"Черновик скопирован. Он не отправлен.",manual:"Выделите и скопируйте текст вручную. Он не отправлен.",empty:"Введите краткое описание и подробности.",invalid:"Проверьте тему и ограничения длины.",cleared:"Черновик очищен."},
 tg:{topics:["Мушкили техникӣ","Пешниҳод","Дастури нофаҳмо","Дастрасӣ","Дигар"],subject:"Мавзӯъ",title:"Хулоса",details:"Тафсилот",privacy:"Рамз, коди тасдиқ ва маълумоти шахсиро нанависед.",ready:"Матни пешнавис омода аст. Он фиристода нашудааст.",copied:"Матн нусхабардорӣ шуд. Он фиристода нашудааст.",manual:"Матнро интихоб ва дастӣ нусхабардорӣ кунед. Он фиристода нашудааст.",empty:"Хулоса ва тафсилотро ворид кунед.",invalid:"Мавзӯъ ва маҳдудияти матнро санҷед.",cleared:"Пешнавис пок шуд."}
};
const strings=lang=>{const key=lang==="tj"?"tg":lang;return Object.hasOwn(copy,key)?copy[key]:copy.en};
function clean(value){return typeof value==="string"?value.replace(/\r\n?/g,"\n").trim():""}
export function createFeedbackDraft(input,language="en"){
 const c=strings(language),index=FEEDBACK_TOPICS.indexOf(input?.topic),title=clean(input?.title),details=clean(input?.details);
 const rawTitle=typeof input?.title==="string"?input.title:"",rawDetails=typeof input?.details==="string"?input.details:"";
 // Reject control characters instead of silently copying them into a support channel.
 const unsafeTitle=/[\x00-\x1f\x7f]/.test(rawTitle),unsafeDetails=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(rawDetails);
 const invalid=[...(index<0?["topic"]:[]),...(rawTitle.length>FEEDBACK_MAX.title||unsafeTitle?["title"]:[]),...(rawDetails.length>FEEDBACK_MAX.details||unsafeDetails?["details"]:[])];
 if(invalid.length)return {ok:false,message:c.invalid,fields:invalid};
 const missing=[...(!title?["title"]:[]),...(!details?["details"]:[])];
 if(missing.length)return {ok:false,message:c.empty,fields:missing};
 return {ok:true,text:[c.subject+": "+c.topics[index],c.title+": "+title,c.details+":\n"+details].join("\n\n")};
}
export function mountFeedback(doc=document,win=window){
 const root=doc.querySelector("[data-feedback-draft]");if(!root)return null;
 const topic=root.querySelector("[data-feedback-topic]"),title=root.querySelector("[data-feedback-title]"),details=root.querySelector("[data-feedback-details]"),prepare=root.querySelector("[data-feedback-prepare]"),copyButton=root.querySelector("[data-feedback-copy]"),clear=root.querySelector("[data-feedback-clear]"),output=root.querySelector("[data-feedback-output]"),status=root.querySelector("[data-feedback-state]");
 if([topic,title,details,prepare,copyButton,clear,output,status].some(el=>!el))return null;
 const language=doc.documentElement.lang,c=strings(language);
 const fields={topic,title,details};status.id=status.id||"feedback-validation-state";
 const originalDescriptions=new Map(Object.values(fields).map(field=>[field,field.getAttribute("aria-describedby")]));
 function clearErrors(){for(const [field,description] of originalDescriptions){field.removeAttribute("aria-invalid");if(description)field.setAttribute("aria-describedby",description);else field.removeAttribute("aria-describedby")}}
 let version=0;
 const invalidate=()=>{version++;output.value="";copyButton.disabled=true;status.textContent="";clearErrors()};
 function reset(announce){topic.selectedIndex=0;title.value=details.value="";invalidate();if(announce)status.textContent=c.cleared;}
 for(const el of [topic,title,details,prepare,clear])el.disabled=false;
 const fallback=root.querySelector("[data-feedback-fallback]");if(fallback)fallback.hidden=true;
 topic.addEventListener("change",invalidate);title.addEventListener("input",invalidate);details.addEventListener("input",invalidate);
 prepare.addEventListener("click",()=>{invalidate();const draft=createFeedbackDraft({topic:topic.value,title:title.value,details:details.value},language);if(!draft.ok){status.textContent=draft.message;for(const name of draft.fields){const field=fields[name];field.setAttribute("aria-invalid","true");field.setAttribute("aria-describedby",[originalDescriptions.get(field),status.id].filter(Boolean).join(" "))}fields[draft.fields[0]].focus();return}output.value=draft.text;copyButton.disabled=false;status.textContent=c.ready;output.focus()});
 copyButton.addEventListener("click",async()=>{const snapshot=output.value,id=version;if(!snapshot)return;try{if(!win.navigator.clipboard?.writeText)throw Error("clipboard unavailable");await win.navigator.clipboard.writeText(snapshot);if(id===version)status.textContent=c.copied;}catch{if(id===version){output.focus();output.select();status.textContent=c.manual}}});
 clear.addEventListener("click",()=>{reset(true);title.focus()});win.addEventListener("pagehide",()=>reset(false));
 return {reset};
}
if(typeof document!=="undefined")mountFeedback();
