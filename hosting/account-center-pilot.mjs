const $=id=>document.getElementById(id);
const copy={
 en:{language:"Language",title:"Account security test",notice:"Isolated test only. Use a dedicated test account, never your real VEYROST credentials.",email:"Email",password:"Password",signIn:"Sign in",signed:"Signed in",expires:"Test sessions expire after at most ten minutes.",signOut:"Sign out",retry:"Retry",privacy:"Privacy Policy",home:"Corporate website",loading:"Checking the test session…",unavailable:"The test service is unavailable. Try again.",invalid_credentials:"Could not sign in with those credentials.",additional_verification_required:"This test cannot complete the additional verification required by this account.",rate_limited:"Too many attempts. Try again later.",invalid_request:"Check the form and security verification.",captcha:"Complete the security verification.",already_signed_in:"A session already exists. Refresh the page."},
 ru:{language:"Язык",title:"Проверка безопасности аккаунта",notice:"Только изолированный тест. Используйте специальный тестовый аккаунт, а не реальные данные VEYROST.",email:"Электронная почта",password:"Пароль",signIn:"Войти",signed:"Вход выполнен",expires:"Тестовая сессия действует не более десяти минут.",signOut:"Выйти",retry:"Повторить",privacy:"Конфиденциальность",home:"Сайт компании",loading:"Проверка тестовой сессии…",unavailable:"Тестовый сервис недоступен. Повторите попытку.",invalid_credentials:"Не удалось войти с этими данными.",additional_verification_required:"Тест не поддерживает дополнительную проверку, требуемую аккаунтом.",rate_limited:"Слишком много попыток. Попробуйте позже.",invalid_request:"Проверьте форму и проверку безопасности.",captcha:"Пройдите проверку безопасности.",already_signed_in:"Сессия уже существует. Обновите страницу."},
 tg:{language:"Забон",title:"Санҷиши амнияти ҳисоб",notice:"Танҳо санҷиши ҷудогона. Ҳисоби махсуси озмоиширо истифода баред, на маълумоти воқеии VEYROST.",email:"Почтаи электронӣ",password:"Парол",signIn:"Ворид шудан",signed:"Ворид шудед",expires:"Сессияи озмоишӣ ҳадди аксар даҳ дақиқа фаъол аст.",signOut:"Баромадан",retry:"Аз нав кӯшиш кардан",privacy:"Сиёсати махфият",home:"Сомонаи ширкат",loading:"Сессияи озмоишӣ санҷида мешавад…",unavailable:"Хизматрасонии озмоишӣ дастнорас аст. Дубора кӯшиш кунед.",invalid_credentials:"Бо ин маълумот ворид шудан муяссар нашуд.",additional_verification_required:"Ин санҷиш тасдиқи иловагии зарурии ҳисобро дастгирӣ намекунад.",rate_limited:"Кӯшишҳо зиёд шуданд. Баъдтар кӯшиш кунед.",invalid_request:"Шакл ва санҷиши амниятиро санҷед.",captcha:"Санҷиши амниятиро анҷом диҳед.",already_signed_in:"Сессия аллакай мавҷуд аст. Саҳифаро нав кунед."}
};
Object.assign(copy.en,{mfa:"Authenticator code",mfa_code_required:"Enter your password again and the current six-digit authenticator code.",mfa_invalid:"The code was not accepted. Enter your password and a new code."});
Object.assign(copy.ru,{mfa:"Код аутентификатора",mfa_code_required:"Повторно введите пароль и текущий шестизначный код приложения.",mfa_invalid:"Код не принят. Введите пароль и новый код."});
Object.assign(copy.tg,{mfa:"Рамзи барномаи тасдиқкунанда",mfa_code_required:"Парол ва рамзи ҷории шашрақамаи барномаи тасдиқкунандаро ворид кунед.",mfa_invalid:"Рамз қабул нашуд. Парол ва рамзи навро ворид кунед."});
Object.assign(copy.en,{signup:"Create account",recover:"Request password reset",confirm:"Confirm email",reset:"Enter recovery code",emailOtp:"Eight-digit email code",accepted:"If the address is eligible, an email code will arrive.",confirmed:"Email confirmed. Sign in normally.",passwordChanged:"Password changed. Sign in again.",passwordChangedPartial:"Password changed. Other sessions could not be confirmed revoked.",invalid_code:"The code is invalid or expired.",password_policy:"Use a new password of at least 12 characters and at most 72 UTF-8 bytes.",recovery_mfa_retry:"Request a new recovery code and enter your authenticator code as well."});
Object.assign(copy.ru,{signup:"Создать аккаунт",recover:"Запросить сброс пароля",confirm:"Подтвердить почту",reset:"Ввести код восстановления",emailOtp:"Восьмизначный код из письма",accepted:"Если адрес подходит, придёт код.",confirmed:"Почта подтверждена. Войдите в аккаунт.",passwordChanged:"Пароль изменён. Войдите снова.",passwordChangedPartial:"Пароль изменён. Завершение других сессий не подтверждено.",invalid_code:"Код неверен или истёк.",password_policy:"Новый пароль: не менее 12 символов и не более 72 байт UTF-8.",recovery_mfa_retry:"Запросите новый код восстановления и укажите код аутентификатора."});
Object.assign(copy.tg,{signup:"Сохтани ҳисоб",recover:"Дархости барқароркунии парол",confirm:"Тасдиқи почта",reset:"Ворид кардани рамзи барқароркунӣ",emailOtp:"Рамзи ҳаштрақамаи почта",accepted:"Агар суроға мувофиқ бошад, рамз ба почта меояд.",confirmed:"Почта тасдиқ шуд. Ба ҳисоб ворид шавед.",passwordChanged:"Парол иваз шуд. Аз нав ворид шавед.",passwordChangedPartial:"Парол иваз шуд. Қатъи сессияҳои дигар тасдиқ нашуд.",invalid_code:"Рамз нодуруст ё муҳлаташ гузаштааст.",password_policy:"Пароли нав: ҳадди ақал 12 аломат ва ҳадди аксар 72 байти UTF-8.",recovery_mfa_retry:"Рамзи нави барқароркунӣ дархост кунед ва рамзи тасдиқкунандаро низ ворид намоед."});
Object.assign(copy.en,{title:"Your account",notice:"Test environment. Use test credentials only.",haveCode:"Already have an email code?",profile:"Profile",fullName:"Full name",save:"Save changes",saved:"Changes saved.",security:"Security",changePassword:"Change password",current:"Current password",next:"New password",optionalCode:"Authenticator code, if enabled",permissions:"Connected products",empty:"No connected products.",revoke:"Revoke access",profileHint:"Enter a name",scopeIdentity:"Account ID",scopeEmail:"Email address",revoked:"Access revoked.",grantPrompt:"Allow this product to access your account?"});
Object.assign(copy.ru,{title:"Ваш аккаунт",notice:"Тестовая среда. Используйте только тестовые данные.",haveCode:"Уже получили код по почте?",profile:"Профиль",fullName:"Имя и фамилия",save:"Сохранить",saved:"Изменения сохранены.",security:"Безопасность",changePassword:"Изменить пароль",current:"Текущий пароль",next:"Новый пароль",optionalCode:"Код аутентификатора, если включён",permissions:"Подключённые продукты",empty:"Нет подключённых продуктов.",revoke:"Отозвать доступ",profileHint:"Укажите имя",scopeIdentity:"Идентификатор аккаунта",scopeEmail:"Электронная почта",revoked:"Доступ отозван.",grantPrompt:"Разрешить продукту доступ к аккаунту?"});
Object.assign(copy.tg,{title:"Ҳисоби шумо",notice:"Муҳити озмоишӣ. Танҳо маълумоти санҷиширо истифода баред.",haveCode:"Рамзро аз почта гирифтед?",profile:"Профил",fullName:"Ному насаб",save:"Сабт кардан",saved:"Тағйирот сабт шуд.",security:"Амният",changePassword:"Иваз кардани парол",current:"Пароли ҷорӣ",next:"Пароли нав",optionalCode:"Рамзи тасдиқкунанда, агар фаъол бошад",permissions:"Маҳсулоти пайвастшуда",empty:"Маҳсулоти пайвастшуда нест.",revoke:"Қатъи дастрасӣ",profileHint:"Номро ворид кунед",scopeIdentity:"Рақами ҳисоб",scopeEmail:"Почтаи электронӣ",revoked:"Дастрасӣ қатъ шуд.",grantPrompt:"Ба ин маҳсулот дастрасӣ медиҳед?"});
Object.assign(copy.en,{personalData:"Personal data",scopeNote:"The JSON file includes your account ID, email and name only. Save it on a private device.",download:"Download profile",requestNote:"For a fuller copy or account deletion, contact support. Requests require review. Never send a password or verification code.",requestData:"Contact support about my data"});
Object.assign(copy.ru,{personalData:"Личные данные",scopeNote:"В JSON-файле будут только идентификатор аккаунта, адрес почты и имя. Сохраните его на личном устройстве.",download:"Скачать профиль",requestNote:"Чтобы получить более полную копию или удалить аккаунт, обратитесь в поддержку. Запрос требует проверки. Не отправляйте пароль или код подтверждения.",requestData:"Обратиться в поддержку по поводу данных"});
Object.assign(copy.tg,{personalData:"Маълумоти шахсӣ",scopeNote:"Файли JSON танҳо рақами мушаххаси ҳисоб, суроғаи почта ва номи шуморо дар бар мегирад. Онро дар дастгоҳи шахсӣ нигоҳ доред.",download:"Боргирии профил",requestNote:"Барои гирифтани нусхаи пурратар ё ҳазфи ҳисоб ба бахши дастгирӣ муроҷиат кунед. Дархост санҷида мешавад. Парол ё рамзи тасдиқро нафиристед.",requestData:"Муроҷиат ба бахши дастгирӣ"});
let logoutPending=false;
let lang="en",message="",captcha="",widget=null,busy=false,mode="login";
const emailEnabled=document.body.dataset.emailOps==="true";
const accountEndpoints=Object.freeze({login:"/api/session/login",signup:"/api/session/signup",recover:"/api/session/recover",confirm:"/api/session/confirm",reset:"/api/session/reset"});
Object.assign(copy.en,{sessionExpired:"Your test session expired. Sign in again."});
Object.assign(copy.ru,{sessionExpired:"Тестовая сессия истекла. Войдите снова."});
Object.assign(copy.tg,{sessionExpired:"Муҳлати сессияи озмоишӣ гузашт. Аз нав ворид шавед."});
Object.assign(copy.en,{otherSessions:"Sign out other sessions",otherWarning:"This revokes other sessions. Existing access tokens may work until they expire.",confirmOther:"Confirm",cancelOther:"Cancel",othersRevoked:"Other sessions were revoked. Existing access tokens may work until expiry."});
Object.assign(copy.ru,{otherSessions:"Завершить другие сессии",otherWarning:"Другие сессии будут отозваны. Выданные токены доступа могут действовать до истечения срока.",confirmOther:"Подтвердить",cancelOther:"Отмена",othersRevoked:"Другие сессии отозваны. Выданные токены могут действовать до истечения срока."});
Object.assign(copy.tg,{otherSessions:"Қатъи сессияҳои дигар",otherWarning:"Сессияҳои дигар қатъ мешаванд. Токенҳои дастрасии қаблан додашуда метавонанд то анҷоми муҳлат амал кунанд.",confirmOther:"Тасдиқ",cancelOther:"Бекор кардан",othersRevoked:"Сессияҳои дигар қатъ шуданд. Токенҳои қаблӣ метавонанд то анҷоми муҳлат амал кунанд."});
Object.assign(copy.en,{renewableExpiry:"This isolated session may renew while this page is visible, for at most eight hours."});
Object.assign(copy.ru,{renewableExpiry:"Тестовая сессия может продлеваться, пока страница открыта, не более восьми часов."});
Object.assign(copy.tg,{renewableExpiry:"Сессияи озмоишӣ дар саҳифаи фаъол то ҳашт соат тамдид шуда метавонад."});
let expiryTimer=null,renewTimer=null,sessionDeadline=0,refreshable=false;
function clearExpiry(){if(expiryTimer!==null)clearTimeout(expiryTimer);if(renewTimer!==null)clearTimeout(renewTimer);expiryTimer=null;renewTimer=null;sessionDeadline=0;refreshable=false;}
function expireView(){clearExpiry();showLogin();status("sessionExpired");}
function checkExpiry(){if(sessionDeadline&&Date.now()>=sessionDeadline)expireView();}
function scheduleExpiry(seconds,allowRenew=false){
 clearExpiry();
 const lifetime=Number(seconds);
 if(!Number.isFinite(lifetime)||lifetime<=0){expireView();return false;}
 sessionDeadline=Date.now()+Math.min(600,lifetime)*1000;
 expiryTimer=setTimeout(checkExpiry,Math.max(0,sessionDeadline-Date.now()));
 refreshable=allowRenew===true&&lifetime>10;
 if(refreshable)renewTimer=setTimeout(maybeRenew,Math.max(1000,(lifetime-60)*1000));
 $("expires").textContent=copy[lang][refreshable?"renewableExpiry":"expires"];
 return true;
}
async function maybeRenew(){
 checkExpiry();
 if(!refreshable||!sessionDeadline||$("signed").hidden||document.visibilityState!=="visible")return;
 const remaining=sessionDeadline-Date.now();
 if(remaining>90000)return;
 if(busy){renewTimer=setTimeout(maybeRenew,2000);return;}
 busy=true;
 try{
  const result=await call("/api/session/refresh",{});
  if(result.status===200&&result.data.authenticated)showUser(result.data);
  else expireView();
 }catch{expireView();}finally{busy=false;ready();}
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){checkExpiry();void maybeRenew();}});
window.addEventListener("pageshow",()=>{checkExpiry();void maybeRenew();});
function setMode(next){
 if(!["login","signup","recover","confirm","reset"].includes(next)||(!emailEnabled&&next!=="login"))return;
 mode=next;$("codes").open=false;
 for(const button of document.querySelectorAll("[data-mode]"))button.setAttribute("aria-pressed",String(button.dataset.mode===next));
 $("factor").hidden=true;$("factor").replaceChildren();const form=$("login"),password=form.elements.password,otp=form.elements.otp,mfa=form.elements.mfaCode;
 password.value="";otp.value="";mfa.value="";
 password.required=["login","signup","reset"].includes(next);$("password-field").hidden=!password.required;
 password.autocomplete=next==="login"?"current-password":"new-password";
 password.minLength=next==="login"?0:12;
 otp.required=["confirm","reset"].includes(next);$("email-otp-field").hidden=!otp.required;
 $("mfa-field").hidden=next!=="reset";mfa.required=false;
 $("submit").dataset.i=next==="login"?"signIn":next;$("submit").textContent=copy[lang][$("submit").dataset.i];
 status();reset();
}
for(const button of document.querySelectorAll("[data-mode]"))button.addEventListener("click",()=>{if(!busy){setMode(button.dataset.mode);$("login").elements.email.focus();}});

function status(key=""){message=key;$("status").textContent=copy[lang][key]||copy[lang].unavailable;if(!key)$("status").textContent="";}
function language(){lang=Object.hasOwn(copy,$("language").value)?$("language").value:"en";document.documentElement.lang=lang;for(const el of document.querySelectorAll("[data-i]"))el.textContent=copy[lang][el.dataset.i];$("expires").textContent=copy[lang][refreshable?"renewableExpiry":"expires"];status(message);}
$("language").addEventListener("change",language);
function ready(){
 // Finish cookie rotation or a pending account operation before revoking the session.
 if(logoutPending&&!busy){void finishLogout();return;}
 $("submit").disabled=busy||!captcha;
 $("change-submit").disabled=busy||!changeCaptcha;
 for(const el of document.querySelectorAll("[data-provider]"))el.disabled=busy||!captcha;
 $("login").setAttribute("aria-busy",String(busy));
 $("signed").setAttribute("aria-busy",String(busy));
}
function reset(){captcha="";if(widget!==null)try{window.turnstile.reset(widget);}catch{}ready();}
function captchaInit(attempt=0){if(widget!==null)return;if(!window.turnstile?.render){if(attempt<80)setTimeout(()=>captchaInit(attempt+1),250);else status("unavailable");return;}try{widget=window.turnstile.render("#captcha",{sitekey:$("captcha").dataset.sitekey,size:$("login").clientWidth<300?"compact":"flexible",callback:token=>{captcha=token;ready();},"expired-callback":()=>{captcha="";ready();},"error-callback":()=>{captcha="";ready();status("captcha");}});}catch{status("unavailable");}}
async function call(path,body){const r=await fetch(path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});return {status:r.status,data:await r.json()};}
function showUser(data){if(!scheduleExpiry(data.expiresIn,data.refreshable))return;if(activeSubject!==data.user.id){clearSecurity();activeSubject=data.user.id;}$("codes").hidden=true;$("credentials").hidden=!emailEnabled;$("permissions").hidden=flags.sso!=="true";
 step=false;$("mfa-field").hidden=true;$("login").elements.mfaCode.required=false;$("login").elements.mfaCode.value="";$("email-actions").hidden=true;$("identity").textContent=data.user.email;$("login").hidden=true;$("signed").hidden=false;$("providers").hidden=true;$("step").hidden=true;$("enroll").hidden=!totp;status();if(authorizationId)void inspect(data.user.id);}
function showLogin(){ clearExpiry();clearSecurity();$("codes").hidden=!emailEnabled;$("providers").hidden=!oauthEnabled;$("step").hidden=!step;$("other-confirmation").hidden=true;$("identity").textContent="";$("signed").hidden=true;$("login").hidden=false;$("email-actions").hidden=!emailEnabled;setMode("login");captchaInit();reset();}
async function load(){if(busy)return;busy=true;$("retry").hidden=true;status("loading");try{const r=await call("/api/session");if(r.status===200&&r.data.authenticated)showUser(r.data);else if(r.status===401||r.status===403){showLogin();status(r.status===403?"additional_verification_required":"");}else throw Error();}catch{clearExpiry();clearSecurity();$("identity").textContent="";$("signed").hidden=true;$("login").hidden=true;$("email-actions").hidden=true;$("providers").hidden=true;$("step").hidden=true;$("other-confirmation").hidden=true;status("unavailable");$("retry").hidden=false;}finally{busy=false;ready();}}
$("retry").addEventListener("click",load);
$("login").addEventListener("submit",async e=>{
 e.preventDefault();if(busy||!captcha)return;busy=true;ready();
 const form=e.currentTarget,selected=mode,email=form.elements.email.value,password=form.elements.password.value,mfaCode=form.elements.mfaCode.value,otp=form.elements.otp.value;
 form.elements.password.value="";form.elements.mfaCode.value="";form.elements.otp.value="";
 try{
  const r=await call(accountEndpoints[selected],{email,password,captchaToken:captcha,mfaCode,otp,factorId:$("factor").value});
  if(selected==="login"&&r.status===200&&r.data.authenticated)showUser(r.data);
  else if(r.status===202&&r.data.accepted){setMode(selected==="signup"?"confirm":"reset");status("accepted");}
  else if(r.status===200&&r.data.confirmed){setMode("login");status("confirmed");}
  else if(r.status===200&&r.data.passwordChanged){setMode("login");status(r.data.sessionsRevoked?"passwordChanged":"passwordChangedPartial");}
  else{
   if(r.data.factors?.length>1){
    $("factor").replaceChildren(...r.data.factors.map(id=>new Option("TOTP · "+id.slice(0,8),id)));
    $("factor").hidden=false;
   }
   if(["mfa_code_required","mfa_invalid"].includes(r.data.error)){$("mfa-field").hidden=false;form.elements.mfaCode.required=true;}
   if(r.data.error==="recovery_mfa_retry")setMode("recover");
   status(r.data.error);
  }
 }catch{status("unavailable");}finally{busy=false;reset();}
});
$("logout").addEventListener("click",()=>{
 if($("signed").hidden||$("logout").disabled)return;
 logoutPending=true;
 $("logout").disabled=true;
 status("loading");
 ready();
});
async function finishLogout(){
 logoutPending=false;
 busy=true;
 ready();
 try{
  const r=await call("/api/session/logout",{});
  if(r.status===200&&r.data.authenticated===false){showLogin();status();}
  else status("unavailable");
 }catch{status("unavailable");}
 finally{busy=false;$("logout").disabled=false;ready();}
}
$("other-sessions").addEventListener("click",()=>{if(!busy&&!$("signed").hidden){$("other-confirmation").hidden=false;$("cancel-other").focus();}});
$("cancel-other").addEventListener("click",()=>{if(!busy){$("other-confirmation").hidden=true;$("other-sessions").focus();}});
$("confirm-other").addEventListener("click",async()=>{
 if(busy||$("other-confirmation").hidden||$("signed").hidden)return;
 checkExpiry();if($("signed").hidden)return;
 busy=true;$("confirm-other").disabled=true;$("cancel-other").disabled=true;
 try{
  const result=await call("/api/session/logout-others",{confirm:true});
  if(result.data.error==="reauthentication_required")status(result.data.error);
  else if(result.status===401||result.status===403){showLogin();status("sessionExpired");}
  else if(result.status===200&&result.data.otherSessionsRevoked){$("other-confirmation").hidden=true;status("othersRevoked");}
  else status(result.data.error||"unavailable");
 }catch{status("unavailable");}finally{busy=false;$("confirm-other").disabled=false;$("cancel-other").disabled=false;ready();}
});

Object.assign(copy.en,{devices:"Devices and authenticators",enroll:"Add authenticator",secret:"Enter this key in your authenticator app",remove:"Remove",allow:"Allow access",deny:"Deny",reauthentication_required:"Sign out and sign in again.",verified:"Active",unverified:"Pending"});
Object.assign(copy.ru,{devices:"Устройства и аутентификаторы",enroll:"Добавить аутентификатор",secret:"Введите ключ в приложении",remove:"Удалить",allow:"Разрешить доступ",deny:"Отклонить",reauthentication_required:"Выйдите и войдите снова.",verified:"Активен",unverified:"Ожидает подтверждения"});
Object.assign(copy.tg,{devices:"Дастгоҳҳо ва тасдиқкунандаҳо",enroll:"Иловаи тасдиқкунанда",secret:"Калидро дар барномаи тасдиқкунанда ворид кунед",remove:"Нест кардан",allow:"Иҷозати дастрасӣ",deny:"Рад кардан",reauthentication_required:"Бароед ва аз нав ворид шавед.",verified:"Фаъол",unverified:"Дар интизори тасдиқ"});
Object.assign(copy.en,{revocationPending:"Disconnect pending; retry"});
Object.assign(copy.ru,{revocationPending:"Отключение не завершено; повторите"});
Object.assign(copy.tg,{revocationPending:"Қатъ ҳанӯз тасдиқ нашуд; такрор кунед"});
const flags=document.body.dataset,totp=flags.totp==="true",oauthEnabled=flags.oauth==="true";
const query=new URLSearchParams(location.search);
const authorizationId=flags.sso==="true"&&query.get("authorization_id");
let step=oauthEnabled&&query.get("mfa")==="1",pendingId,subject,securityGeneration=0,activeSubject=null;
function clearSecurity(){
 securityGeneration++;activeSubject=null;
 for(const id of ["credentials","profile","permissions","codes","personal-data"])$(id).open=false;
 $("edit-profile").reset();$("change-password").reset();$("grants").replaceChildren();$("codes").hidden=true;
 clearChangeCaptcha();
 $("list").replaceChildren();$("secret").textContent="";$("setup").hidden=true;
 $("setup").reset();$("step").reset();$("consent").hidden=true;$("details").textContent="";
 pendingId=subject=null;
}
async function perform(action,body,success){
 if(busy)return;
 checkExpiry();
 busy=true;ready();status();
 const signed=!$("signed").hidden;
 try{
  const r=await call("/api/session/"+action,body);
  checkExpiry();if(logoutPending||(signed&&$("signed").hidden))return;
  if(r.status===401)expireView();
  else if(r.data.error==="reauthentication_required"){clearSecurity();status(r.data.error);}
  else if(r.status!==200)status(r.data.error);
  else if(r.data.signedOut){showLogin();if(r.data.passwordChanged)status(r.data.sessionsRevoked?"passwordChanged":"passwordChangedPartial");}
  else success(r.data);
 }catch{status("unavailable");}finally{busy=false;ready();}
}
for(const button of document.querySelectorAll("[data-provider]"))button.onclick=()=>{
 if(oauthEnabled&&captcha)void perform("oauth/start",{provider:button.dataset.provider,authorizationId,captchaToken:captcha},data=>location.assign(data.url)).finally(reset);
};
$("step").onsubmit=e=>{
 e.preventDefault();if(busy||$("step").hidden)return;const mfaCode=$("step").elements.code.value;
 $("step").reset();step=false;$("step").hidden=true;
 void perform("oauth/verify",{mfaCode},showUser);
};
$("enroll").onclick=()=>perform("enroll",{},data=>{
 pendingId=data.id;$("secret").textContent=data.secret;$("setup").hidden=false;
 $("setup").elements.code.focus();
});
$("setup").onsubmit=e=>{
 e.preventDefault();const mfaCode=$("setup").elements.code.value;$("setup").reset();
 void perform("activate",{id:pendingId,mfaCode,confirm:true},showLogin);
};
$("devices").onclick=()=>perform("devices",{},data=>{
 const list=$("list");list.replaceChildren();
 function row(label,id,action,proof=false){
  const p=document.createElement("p");p.textContent=label+" ";
  if(action){
   let code;
   if(proof){
    code=document.createElement("input");code.type="password";code.inputMode="numeric";
    code.maxLength=6;code.autocomplete="one-time-code";code.placeholder=copy[lang].mfa;
    code.setAttribute("aria-label",copy[lang].mfa+" · "+label);p.append(code);
   }
   const button=document.createElement("button");button.textContent=copy[lang].remove;
   button.onclick=()=>{
    const mfaCode=code?.value;
    if(code){
     if(!/^\d{6}$/.test(mfaCode)){code.focus();status("mfa");return;}
     code.value="";
    }
    if(confirm(copy[lang].remove+" · "+label+"?"))void perform(action,{id,confirm:true,mfaCode},()=>p.remove());
   };
   p.append(button);
  }
  list.append(p);
 }
 for(const d of data.devices)row(d.device+" · "+new Date(d.createdAt).toLocaleString(lang)+(d.current?" ✓":"")+(d.revocationPending?" · "+copy[lang].revocationPending:""),d.id,!d.current&&"disconnect");
 if(totp)for(const f of data.factors)row("TOTP · "+f.id.slice(0,8)+" · "+copy[lang][f.status],f.id,"remove",f.status==="verified");
});
async function inspect(id){
 const generation=securityGeneration;
 try{
  const r=await call("/api/session/consent",{authorizationId,action:"inspect"});
  if($("signed").hidden||generation!==securityGeneration||activeSubject!==id)return;
  if(r.status!==200)throw Error();
  subject=id;$("details").textContent=[copy[lang].grantPrompt,new URL(r.data.redirect).hostname,scopeLabels(r.data.scopes)].join(" · ");
  $("consent").hidden=false;
 }catch{if(generation===securityGeneration&&activeSubject===id&&!$("signed").hidden)status("unavailable");}
}
for(const action of ["approve","deny"])$(action).onclick=()=>perform("consent",{authorizationId,subject,action},data=>location.assign(data.url));

let changeWidget=null,changeCaptcha="";
function clearChangeCaptcha(){
 if(changeWidget!==null)try{window.turnstile.remove(changeWidget);}catch{}
 changeWidget=null;changeCaptcha="";$("change-submit").disabled=true;
}
$("credentials").ontoggle=()=>{
 const form=$("change-password");
 if(!$("credentials").open){form.reset();clearChangeCaptcha();return;}
 if(!window.turnstile?.render){status("unavailable");return;}
 changeWidget=window.turnstile.render("#change-captcha",{sitekey:$("captcha").dataset.sitekey,size:$("change-password").clientWidth<300?"compact":"flexible",
  callback:value=>{changeCaptcha=value;ready();},
  "expired-callback":()=>{changeCaptcha="";ready();},
  "error-callback":()=>{changeCaptcha="";ready();status("captcha");}});
};
$("change-password").onsubmit=async e=>{
 e.preventDefault();if(busy||!changeCaptcha)return;
 const form=e.currentTarget;
 const payload={currentPassword:form.elements.currentPassword.value,password:form.elements.newPassword.value,mfaCode:form.elements.proofCode.value,captchaToken:changeCaptcha};
 form.reset();changeCaptcha="";
 await perform("password",payload,showLogin);
 if(changeWidget!==null)window.turnstile.reset(changeWidget);
};
$("download-profile").onclick=()=>{
 const owner=activeSubject;
 if(!owner||$("signed").hidden||busy)return;
 void perform("export",{confirm:true},data=>{
  if(owner!==activeSubject||owner!==data.id||$("signed").hidden){expireView();return;}
  const file=new Blob([JSON.stringify({id:data.id,email:data.email,name:data.name},null,2)],{type:"application/json"});
  const link=document.createElement("a");
  link.href=URL.createObjectURL(file);
  link.download="veyrost-profile.json";
  try{link.click();}finally{setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
 });
};
$("profile").ontoggle=()=>{
 if(!$("profile").open)return;
 const field=$("edit-profile").elements.fullName;
 field.disabled=true;
 void perform("profile",{},data=>{field.value=data.name;field.disabled=false;});
};
$("edit-profile").onsubmit=e=>{
 e.preventDefault();
 const field=e.currentTarget.elements.fullName;
 if(!field.disabled)void perform("profile",{name:field.value},data=>{field.value=data.name;status("saved");});
};
function scopeLabels(scopes){
 return scopes.map(scope=>scope==="openid"?copy[lang].scopeIdentity:scope==="email"?copy[lang].scopeEmail:scope).join(", ");
}
$("permissions").ontoggle=()=>{
 if(!$("permissions").open)return;
 const list=$("grants");list.textContent=copy[lang].loading;
 void perform("grants",{},data=>{
  list.replaceChildren();
  if(!data.grants.length)list.textContent=copy[lang].empty;
  for(const grant of data.grants){
   const label=document.createElement("p"),button=document.createElement("button");
   label.textContent=grant.product+" · "+scopeLabels(grant.scopes);
   button.textContent=copy[lang].revoke;
   button.onclick=()=>{
    if(confirm(copy[lang].revoke+" · "+grant.product+"?"))void perform("revoke-grant",{id:grant.id,confirm:true},()=>{label.remove();button.remove();if(!list.children.length)list.textContent=copy[lang].empty;status("revoked");});
   };
   list.append(label,button);
  }
 });
};
language();void load();
