import { supabase } from "./veyrost-auth.mjs";

const $ = selector => document.querySelector(selector);
const copy = {
en:{eyebrow:"ACCESS / VEYROST ID",title:"Your VEYROST account",lead:"Register or sign in once. Your account then opens the entire VEYROST website and keeps your project requests together.",welcome:"Welcome to VEYROST",signin:"Sign in",signup:"Create account",name:"Full name",email:"Email address",password:"Password",forgot:"Forgot your password?",google:"Continue with Google",signedIn:"You are signed in",accountReady:"Your VEYROST account is active. You can now enter the website and track your project requests.",viewOrders:"View my orders",enter:"Enter VEYROST",signout:"Sign out",newPassword:"Set a new password",updatePassword:"Update password",why:"ONE ACCOUNT / ALL PAGES",sideTitle:"One sign-in. One consistent website.",sideLead:"The same account works across the project directory, workspace, research, contact page and order tracking.",benefit1:"Create an order and follow every status update.",benefit2:"Keep your project details and messages in one place.",benefit3:"Sign out once to protect your account on shared devices.",checkEmail:"Account created. Check your inbox and confirm your email before continuing.",signed:"You are signed in.",googleOff:"Google sign-in is not enabled yet. Configure Google OAuth in Supabase Authentication → Providers → Google.",resetSent:"Password reset instructions have been sent if this email belongs to an account.",passwordChanged:"Your password has been updated.",nameRequired:"Enter your full name.",passwordRequired:"Use a password with at least 8 characters.",authFailed:"Authentication failed.",sessionIssue:"The session could not be verified. Check your connection and try again."},
ru:{eyebrow:"ДОСТУП / VEYROST ID",title:"Ваш аккаунт VEYROST",lead:"Зарегистрируйтесь или войдите один раз. После этого аккаунт откроет весь сайт VEYROST и объединит ваши заявки.",welcome:"Добро пожаловать в VEYROST",signin:"Войти",signup:"Создать аккаунт",name:"Полное имя",email:"Адрес электронной почты",password:"Пароль",forgot:"Забыли пароль?",google:"Продолжить с Google",signedIn:"Вы вошли в аккаунт",accountReady:"Ваш аккаунт VEYROST активен. Теперь можно открыть сайт и отслеживать заявки.",viewOrders:"Мои заказы",enter:"Войти на VEYROST",signout:"Выйти",newPassword:"Новый пароль",updatePassword:"Обновить пароль",why:"ОДИН АККАУНТ / ВСЕ СТРАНИЦЫ",sideTitle:"Один вход. Единый сайт.",sideLead:"Один аккаунт работает в каталоге проектов, рабочей среде, исследованиях, контактах и заказах.",benefit1:"Создавайте заказы и следите за каждым обновлением.",benefit2:"Храните сведения о проекте и сообщения в одном месте.",benefit3:"Выходите из аккаунта на общих устройствах.",checkEmail:"Аккаунт создан. Проверьте почту и подтвердите адрес перед продолжением.",signed:"Вход выполнен.",googleOff:"Вход Google пока не включён. Настройте Google OAuth в Supabase Authentication → Providers → Google.",resetSent:"Если аккаунт с этой почтой существует, инструкции для сброса пароля отправлены.",passwordChanged:"Пароль обновлён.",nameRequired:"Введите полное имя.",passwordRequired:"Пароль должен содержать не менее 8 символов.",authFailed:"Не удалось выполнить вход.",sessionIssue:"Не удалось проверить сессию. Проверьте подключение и попробуйте снова."},
tj:{eyebrow:"ДАСТРАСӢ / VEYROST ID",title:"Ҳисоби VEYROST-и шумо",lead:"Як бор сабти ном кунед ё ворид шавед. Баъд аз ин ҳисоби шумо тамоми сайти VEYROST-ро мекушояд ва ҳамаи дархостҳоро дар як ҷой нигоҳ медорад.",welcome:"Ба VEYROST хуш омадед",signin:"Ворид шудан",signup:"Сохтани ҳисоб",name:"Ному насаб",email:"Суроғаи почта",password:"Рамз",forgot:"Рамзро фаромӯш кардед?",google:"Идома бо Google",signedIn:"Шумо ворид шудаед",accountReady:"Ҳисоби VEYROST фаъол аст. Акнун метавонед ба сайт ворид шуда, ҳолати фармоишҳоро пайгирӣ кунед.",viewOrders:"Фармоишҳои ман",enter:"Ба VEYROST ворид шудан",signout:"Баромадан",newPassword:"Рамзи нав",updatePassword:"Нав кардани рамз",why:"ЯК ҲИСОБ / ҲАМАИ САҲИФАҲО",sideTitle:"Як воридшавӣ. Як сайти ягона.",sideLead:"Ҳамон ҳисоб барои лоиҳаҳо, муҳити корӣ, таҳқиқот, тамос ва пайгирии фармоишҳо истифода мешавад.",benefit1:"Фармоиш диҳед ва ҳар тағйири ҳолатро пайгирӣ кунед.",benefit2:"Маълумоти лоиҳа ва паёмҳоро дар як ҷой нигоҳ доред.",benefit3:"Дар дастгоҳҳои муштарак аз ҳисоб бароед.",checkEmail:"Ҳисоб сохта шуд. Почтаро тасдиқ кунед, баъд идома диҳед.",signed:"Шумо ворид шудед.",googleOff:"Google ҳоло фаъол нест. Google OAuth-ро дар Supabase Authentication → Providers → Google танзим кунед.",resetSent:"Агар бо ин почта ҳисоб бошад, дастури барқарорсозии рамз фиристода шуд.",passwordChanged:"Рамз нав шуд.",nameRequired:"Ному насабро ворид кунед.",passwordRequired:"Рамз бояд на камтар аз 8 аломат дошта бошад.",authFailed:"Воридшавӣ иҷро нашуд.",sessionIssue:"Сессияро санҷида натавонистем. Интернетро санҷида боз кӯшиш кунед."}
};
let language="en", mode="signin", nextUrl="/index.html";
let recoveryActive=false;
try {
  const saved=localStorage.getItem("veyrost-language");
  if(copy[saved])language=saved;
  else if(document.documentElement.lang==="tg")language="tj";
  else if(copy[document.documentElement.lang])language=document.documentElement.lang;
} catch {}
function t(key){return copy[language][key]||copy.en[key]||key;}
function setMessage(value,kind="info"){const node=$("#vyr-account-message");node.textContent=value;node.dataset.kind=kind;}
function safeNext(value){
  if(typeof value!=="string"||!value.startsWith("/")||value.startsWith("//"))return "/index.html";
  try{const u=new URL(value,location.origin);return u.origin===location.origin?u.pathname+u.search+u.hash:"/index.html";}catch{return "/index.html";}
}
function setMode(next){
  mode=next==="signup"?"signup":"signin";
  const signup=mode==="signup";
  $("#vyr-account-name-wrap").hidden=!signup;
  $("#vyr-account-name").required=signup;
  $("#vyr-account-signin-tab").setAttribute("aria-selected",String(!signup));
  $("#vyr-account-signup-tab").setAttribute("aria-selected",String(signup));
  $("#vyr-account-submit").textContent=signup?t("signup"):"Sign in securely";
  $("#vyr-account-password").autocomplete=signup?"new-password":"current-password";
}
function translatePage(){
  document.documentElement.lang=language==="tj"?"tg":language;
  document.querySelectorAll("[data-account-copy]").forEach(node=>{
    const key=node.dataset.accountCopy;
    if(copy[language][key])node.textContent=copy[language][key];
  });
  $("#vyr-account-signin-tab").textContent=t("signin");
  $("#vyr-account-signup-tab").textContent=t("signup");
  $("#vyr-account-submit").textContent=mode==="signup"?t("signup"):language==="en"?"Sign in securely":t("signin");
  $("#vyr-account-enter").textContent=t("enter");
}
function updateSession(session){
  const user=session?.user||null;
  $("#vyr-account-auth").hidden=Boolean(user)||recoveryActive;
  $("#vyr-account-profile").hidden=!user||recoveryActive;
  $("#vyr-account-profile-email").textContent=user?.email||"";
  $("#vyr-account-recovery").hidden=!recoveryActive;
}
async function redirectAfterAuth(){
  location.replace(nextUrl);
}
$("#vyr-account-signin-tab").addEventListener("click",()=>setMode("signin"));
$("#vyr-account-signup-tab").addEventListener("click",()=>setMode("signup"));
$("#vyr-account-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=$("#vyr-account-submit"),email=$("#vyr-account-email").value.trim(),password=$("#vyr-account-password").value;
  const signup=mode==="signup";
  if(signup&&$("#vyr-account-name").value.trim().length<2){setMessage(t("nameRequired"),"error");return;}
  if(password.length<8){setMessage(t("passwordRequired"),"error");return;}
  button.disabled=true;button.textContent=signup?t("signup")+"…":t("signin")+"…";
  try{
    const result=signup
      ?await supabase.auth.signUp({email,password,options:{data:{full_name:$("#vyr-account-name").value.trim()},emailRedirectTo:location.origin+"/account.html?next="+encodeURIComponent(nextUrl)}})
      :await supabase.auth.signInWithPassword({email,password});
    if(result.error)throw result.error;
    if(signup&&!result.data.session){setMessage(t("checkEmail"),"success");}
    else{setMessage(t("signed"),"success");await redirectAfterAuth();}
  }catch(error){setMessage(error?.message||t("authFailed"),"error");}
  finally{button.disabled=false;button.textContent=signup?t("signup"):t("signin");}
});
$("#vyr-account-google").addEventListener("click",async()=>{
  const {error}=await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.origin+"/account.html?next="+encodeURIComponent(nextUrl),queryParams:{prompt:"select_account"}}});
  if(error)setMessage(t("googleOff")+" "+error.message,"error");
});
$("#vyr-account-reset").addEventListener("click",async()=>{
  const email=$("#vyr-account-email").value.trim();
  if(!email){$("#vyr-account-email").focus();setMessage(t("resetSent"));return;}
  const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+"/account.html?recovery=1"});
  setMessage(error?error.message:t("resetSent"),error?"error":"success");
});
$("#vyr-account-recovery").addEventListener("submit",async event=>{
  event.preventDefault();const password=$("#vyr-account-new-password").value;
  if(password.length<8){setMessage(t("passwordRequired"),"error");return;}
  const {error}=await supabase.auth.updateUser({password});
  if(error){setMessage(error.message,"error");return;}
  recoveryActive=false;updateSession(await supabase.auth.getSession().then(x=>x.data.session));
  setMessage(t("passwordChanged"),"success");
});
$("#vyr-account-enter").addEventListener("click",redirectAfterAuth);
$("#vyr-account-profile-signout").addEventListener("click",async()=>{
  const {error}=await supabase.auth.signOut({scope:"local"});
  if(error)setMessage(error.message,"error");else{updateSession(null);setMode("signin");setMessage(t("signed"));}
});
document.querySelectorAll("[data-account-copy]").forEach(node=>node.addEventListener("veyrost:languagechange",()=>translatePage()));
window.addEventListener("veyrost:languagechange",event=>{
  if(copy[event.detail?.language]){language=event.detail.language;translatePage();}
});
async function start(){
  const params=new URLSearchParams(location.search);
  nextUrl=safeNext(params.get("next")||"/index.html");
  recoveryActive=params.get("recovery")==="1"||location.hash.includes("type=recovery");
  setMode("signin");translatePage();
  const {data,error}=await supabase.auth.getSession();
  if(error)setMessage(t("sessionIssue"),"error");
  updateSession(data?.session||null);
  if(data?.session&&!recoveryActive){
    if(params.has("next"))await redirectAfterAuth();
  }
  if(recoveryActive){$("#vyr-account-auth").hidden=true;$("#vyr-account-profile").hidden=true;$("#vyr-account-recovery").hidden=false;}
}
supabase.auth.onAuthStateChange((event,session)=>{
  if(event==="PASSWORD_RECOVERY"){recoveryActive=true;$("#vyr-account-auth").hidden=true;$("#vyr-account-profile").hidden=true;$("#vyr-account-recovery").hidden=false;}
  else if(session){updateSession(session);}
  else if(event==="SIGNED_OUT"){updateSession(null);}
});
start();
