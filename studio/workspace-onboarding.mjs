import {workspaceScopeHint} from './workspace-scope-hint.mjs';
// Real onboarding on the private, Account-gated Studio product, not public Studio.
const labels={
 "en": {
  "accessChanged": "Workspace access changed", "expired": "Sign in again to continue", "expiredHelp": "Studio can no longer verify this session. Sign in through VEYROST Account, then check for any existing work before creating it again.", "accessHelp": "This document no longer has access. Reopen Studio to use the current Account and permissions.", "accessCheckHelp": "Studio couldn’t check your session. Try again when your connection returns.", "revalidate": "Checking workspace access", "revalidateHint": "Your work stays hidden until Studio confirms this session.", "recoverSetup": "Check the previous request", "recoverHint": "The confirmation did not reach this tab. Check what was saved before creating anything again.", "switchScope": "Switch workspace", "openScope": "Open a workspace", "scopeHelp": "Choose where to work. Reloading this tab will reopen your choice while you still have access.", "ownScope": "Personal workspace", "orgScopes": "Your companies and teams", "emptyScopes": "You are not a member of any organization yet.", "newScope": "Create an organization", "lastScope": "Last opened in this tab", "scopeBack": "Back to workspace choices", "join": "Join a team", "inbox": "My activity inbox", "inboxHint": "See your private activity across workspaces.",
  "language": "Language",
  "nav": "Developer workspace",
  "intro": "Get started in Studio",
  "choose": "What brings you to Studio?",
  "personal": "For my own work",
  "personalHint": "Set up a private profile and manage your own repositories.",
  "company": "For a company or team",
  "companyHint": "Create an organization and a shared project for your team.",
  "signIn": "Sign in with VEYROST Account",
  "back": "Change purpose",
  "retry": "Check again",
  "name": "Display name",
  "username": "Username",
  "userHelp": "3–32 characters. Start with a lowercase Latin letter; use lowercase letters, digits or hyphens, and end with a letter or digit.",
  "private": "Your new profile stays private unless you explicitly publish it later.",
  "createProfile": "Create private profile",
  "profileTitle": "Your personal workspace",
  "profile": "Developer profile settings",
  "repositories": "Open private repositories",
  "orgTitle": "Your organization workspace",
  "companyName": "Company or team name",
  "slug": "Organization namespace",
  "slugHelp": "4–40 characters. Start with a lowercase Latin letter; use lowercase letters, digits or hyphens, and end with a letter or digit.",
  "legal": "This creates a private Studio workspace, not a legally registered company.",
  "createOrg": "Create private organization",
  "existing": "Open an existing organization",
  "work": "Team projects",
  "projectName": "Project name",
  "projectHelp": "The project is shared only with permitted members of this organization.",
  "createProject": "Create project",
  "projects": "Open projects and tasks",
  "invites": "Manage members and invitations",
  "noProjects": "This organization has no projects yet.",
  "loading": "Loading…",
  "saved": "Saved.",
  "badName": "Enter a name from 1 to 80 characters.",
  "badIdentifier": "Use the format described below.",
  "invalid": "The service rejected this name or namespace. Check the fields.",
  "denied": "Your Studio session expired or you don't have access. Sign in again and check your permissions.",
  "blocked": "The service is busy or its limit has been reached. Wait before retrying.",
  "conflict": "That name is in use, or the data has changed. Check again before editing.",
  "unknown": "The service could not confirm the result. Check again before submitting to avoid a duplicate.",
  "profileExisting": "Existing developer profile",
  "signInHelp": "Sign in to set up your personal workspace or a private organization.",
  "owner": "Owner",
  "administrator": "Administrator",
  "maintainer": "Maintainer",
  "developer": "Developer",
  "reviewer": "Reviewer",
  "readonly": "Read-only",
  "personalPlain": "Set up your private developer profile.",
  "personalPlan": "Plan your own work with private projects and task checklists.",
  "personalProjects": "Open personal projects",
  "personalProjectsHint": "Keep project notes and tasks separate from your teams.",
  "chooseMeta": "Your workspace",
  "personalMeta": "Personal workspace",
  "orgMeta": "Organization",
  "workspaceMeta": "Team workspace",
  "chooseHelp": "Start with one space. You can use both later.",
  "profileHint": "Manage how you appear in Studio.",
  "repoHint": "Work with your code and history.",
  "taskHint": "Open the full project board.",
  "discuss": "Team discussions",
  "discussHint": "Talk in organization and team channels.",
  "inviteHint": "Invite teammates and manage their access.",
  "shortcuts": "Workspace tools",
  "projectPeek": "Choose a project to see its tasks here.",
  "board": "Project overview",
  "firstTasks": "First five tasks, ordered by number.",
  "emptyBoard": "No tasks yet. Open the project board to get started.",
  "archived": "Archived",
  "backlog": "Backlog",
  "active": "In progress",
  "review": "In review",
  "done": "Done",
  "reload": "Reload workspace",
  "choicePersonal": "01 / PERSONAL",
  "choiceOrg": "02 / TEAM"
 },
 "tg": {
  "accessChanged": "Дастрасӣ ба фазои корӣ тағйир ёфт", "expired": "Барои идома аз нав ворид шавед", "expiredHelp": "Studio дигар ин сессияро тасдиқ карда наметавонад. Бо VEYROST Account ворид шавед ва пеш аз сохтани нав санҷед, ки кори қаблӣ захира шудааст ё не.", "accessHelp": "Ин саҳифа дигар дастрасӣ надорад. Studio-ро аз нав кушоед, то ҳисоби ҷорӣ ва иҷозатҳои он истифода шаванд.", "accessCheckHelp": "Studio сессияи шуморо санҷида натавонист. Вақте пайваст барқарор шуд, аз нав санҷед.", "revalidate": "Санҷиши дастрасӣ ба фазои корӣ", "revalidateHint": "То тасдиқи ин сессия Studio кори шуморо нишон намедиҳад.", "recoverSetup": "Санҷидани дархости қаблӣ", "recoverHint": "Тасдиқ ба ин ҷадвал нарасид. Пеш аз такрори дархост санҷед, ки чӣ захира шудааст.", "switchScope": "Иваз кардани фазои корӣ", "openScope": "Кушодани фазои корӣ", "scopeHelp": "Фазои кориро интихоб кунед. То вақте ки дастрасӣ доред, ҳангоми нав кардани ин ҷадвал ҳамон фазо кушода мешавад.", "ownScope": "Фазои шахсӣ", "orgScopes": "Ширкатҳо ва дастаҳои шумо", "emptyScopes": "Шумо ҳоло узви ягон ташкилот нестед.", "newScope": "Сохтани ташкилот", "lastScope": "Охирин фазои кушода дар ин ҷадвал", "scopeBack": "Бозгашт ба интихоби фазои корӣ", "join": "Ҳамроҳ шудан ба даста", "inbox": "Фаъолияти ман", "inboxHint": "Фаъолияти хусусии худро дар фазоҳои корӣ бинед.",
  "language": "Забон",
  "nav": "Муҳити таҳиягар",
  "intro": "Оғози кор дар Studio",
  "choose": "Studio-ро барои чӣ истифода мебаред?",
  "personal": "Барои кори худам",
  "personalHint": "Профили хусусӣ созед ва репозиторийҳои худро идора кунед.",
  "company": "Барои ширкат ё даста",
  "companyHint": "Барои даста ташкилот ва лоиҳаи муштарак созед.",
  "signIn": "Воридшавӣ бо VEYROST Account",
  "back": "Иваз кардани мақсад",
  "retry": "Аз нав санҷед",
  "name": "Номи намоишӣ",
  "username": "Номи корбар",
  "userHelp": "3–32 аломат. Бо ҳарфи хурди лотинӣ оғоз кунед; ҳарфи хурд, рақам ва дефис мумкин аст. Дар охир ҳарф ё рақам гузоред.",
  "private": "Профили нав хусусӣ мемонад, то вақте ки худатон онро нашр кунед.",
  "createProfile": "Сохтани профили хусусӣ",
  "profileTitle": "Фазои шахсии шумо",
  "profile": "Танзими профили таҳиягар",
  "repositories": "Кушодани репозиторийҳои хусусӣ",
  "orgTitle": "Фазои ташкилоти шумо",
  "companyName": "Номи ширкат ё даста",
  "slug": "Нишонии ташкилот",
  "slugHelp": "4–40 аломат. Бо ҳарфи хурди лотинӣ оғоз кунед; ҳарфи хурд, рақам ва дефис мумкин аст. Дар охир ҳарф ё рақам гузоред.",
  "legal": "Ин фазои хусусии Studio аст, на бақайдгирии давлатии ширкат.",
  "createOrg": "Сохтани ташкилоти хусусӣ",
  "existing": "Кушодани ташкилоти мавҷуда",
  "work": "Лоиҳаҳои даста",
  "projectName": "Номи лоиҳа",
  "projectHelp": "Лоиҳаро танҳо аъзоёни дорои иҷозати ҳамин ташкилот мебинанд.",
  "createProject": "Сохтани лоиҳа",
  "projects": "Кушодани лоиҳаҳо ва вазифаҳо",
  "invites": "Идора кардани аъзоён ва даъватҳо",
  "noProjects": "Ин ташкилот ҳанӯз лоиҳа надорад.",
  "loading": "Бор шуда истодааст…",
  "saved": "Захира шуд.",
  "badName": "Номро аз 1 то 80 аломат ворид кунед.",
  "badIdentifier": "Формати дар поён бударо истифода баред.",
  "invalid": "Хидмат ин ном ё нишониро қабул накард. Майдонҳоро санҷед.",
  "denied": "Муҳлати сессия тамом шуд ё дастрасӣ надоред. Аз нав ворид шавед ва иҷозатҳоро санҷед.",
  "blocked": "Хидмат банд аст ё ба ҳад расидааст. Каме интизор шавед.",
  "conflict": "Ном банд аст ё маълумот тағйир ёфт. Пеш аз идома аз нав санҷед.",
  "unknown": "Натиҷа тасдиқ нашуд. Пеш аз фиристодани дубора санҷед, то сабти такрорӣ нашавад.",
  "profileExisting": "Профили мавҷудаи таҳиягар",
  "signInHelp": "Барои сохтани фазои шахсӣ ё ташкилоти хусусӣ ворид шавед.",
  "owner": "Соҳиб",
  "administrator": "Мудир",
  "maintainer": "Нигоҳдоранда",
  "developer": "Таҳиягар",
  "reviewer": "Барраскунанда",
  "readonly": "Танҳо хондан",
  "personalPlain": "Профили хусусии таҳиягар созед.",
  "personalPlan": "Кори худро бо лоиҳаҳои хусусӣ ва рӯйхати вазифаҳо ба нақша гиред.",
  "personalProjects": "Кушодани лоиҳаҳои шахсӣ",
  "personalProjectsHint": "Тавсиф ва вазифаҳои лоиҳаҳоро аз кори дастаҳо ҷудо нигоҳ доред.",
  "chooseMeta": "Фазои шумо",
  "personalMeta": "Фазои шахсӣ",
  "orgMeta": "Ташкилот",
  "workspaceMeta": "Фазои даста",
  "chooseHelp": "Аввал як фазоро интихоб кунед. Баъдтар ҳар дуро истифода бурда метавонед.",
  "profileHint": "Профили худро дар Studio идора кунед.",
  "repoHint": "Бо код ва таърихи он кор кунед.",
  "taskHint": "Тахтаи пурраи вазифаҳои лоиҳаро кушоед.",
  "discuss": "Гуфтугӯҳои даста",
  "discussHint": "Дар каналҳои ташкилот ва даста суҳбат кунед.",
  "inviteHint": "Ҳамкоронро даъват кунед ва дастрасиро идора кунед.",
  "shortcuts": "Абзорҳои фазои корӣ",
  "projectPeek": "Лоиҳаро интихоб кунед, то вазифаҳои онро бубинед.",
  "board": "Шарҳи лоиҳа",
  "firstTasks": "Панҷ вазифаи аввал аз рӯи рақам.",
  "emptyBoard": "Ҳоло вазифа нест. Аз тахтаи лоиҳа оғоз кунед.",
  "archived": "Бойгонӣ",
  "backlog": "Навбат",
  "active": "Дар иҷро",
  "review": "Дар баррасӣ",
  "done": "Анҷомшуда",
  "reload": "Фазоро аз нав кушоед",
  "choicePersonal": "01 / ШАХСӢ",
  "choiceOrg": "02 / ДАСТА"
 },
 "ru": {
  "accessChanged": "Доступ к пространству изменился", "expired": "Войдите снова, чтобы продолжить", "expiredHelp": "Studio больше не может подтвердить этот сеанс. Войдите через VEYROST Account и проверьте, сохранилась ли предыдущая работа, прежде чем создавать её заново.", "accessHelp": "У этой страницы больше нет доступа. Откройте Studio заново, чтобы использовать текущий аккаунт и его разрешения.", "accessCheckHelp": "Studio не смогла проверить ваш сеанс. Попробуйте снова, когда восстановится соединение.", "revalidate": "Проверка доступа к пространству", "revalidateHint": "Работа скрыта, пока Studio не подтвердит эту сессию.", "recoverSetup": "Проверить предыдущий запрос", "recoverHint": "Подтверждение не дошло до этой вкладки. Перед повторной отправкой проверьте, что сохранилось.", "switchScope": "Сменить пространство", "openScope": "Открыть пространство", "scopeHelp": "Выберите, где работать. При обновлении этой вкладки выбор сохранится, пока у вас есть доступ.", "ownScope": "Личное пространство", "orgScopes": "Ваши компании и команды", "emptyScopes": "Вы пока не состоите ни в одной организации.", "newScope": "Создать организацию", "lastScope": "Последнее в этой вкладке", "scopeBack": "Назад к выбору пространства", "join": "Присоединиться к команде", "inbox": "Мои события", "inboxHint": "Посмотрите свою личную ленту активности из рабочих пространств.",
  "language": "Язык",
  "nav": "Среда разработчика",
  "intro": "Начало работы в Studio",
  "choose": "Для чего вам Studio?",
  "personal": "Для личной работы",
  "personalHint": "Создайте закрытый профиль и управляйте своими репозиториями.",
  "company": "Для компании или команды",
  "companyHint": "Создайте организацию и общий проект для команды.",
  "signIn": "Войти через VEYROST Account",
  "back": "Изменить цель",
  "retry": "Проверить снова",
  "name": "Отображаемое имя",
  "username": "Имя пользователя",
  "userHelp": "3–32 символа. Начните со строчной латинской буквы; используйте строчные буквы, цифры и дефисы. В конце должна быть буква или цифра.",
  "private": "Новый профиль останется закрытым, пока вы сами не опубликуете его.",
  "createProfile": "Создать закрытый профиль",
  "profileTitle": "Личное пространство",
  "profile": "Настройки профиля разработчика",
  "repositories": "Открыть закрытые репозитории",
  "orgTitle": "Пространство организации",
  "companyName": "Название компании или команды",
  "slug": "Адрес организации",
  "slugHelp": "4–40 символов. Начните со строчной латинской буквы; используйте строчные буквы, цифры и дефисы. В конце должна быть буква или цифра.",
  "legal": "Создаётся закрытое пространство Studio, а не юридическое лицо.",
  "createOrg": "Создать закрытую организацию",
  "existing": "Открыть существующую организацию",
  "work": "Проекты команды",
  "projectName": "Название проекта",
  "projectHelp": "Проект доступен только участникам этой организации с нужным разрешением.",
  "createProject": "Создать проект",
  "projects": "Открыть проекты и задачи",
  "invites": "Участники и приглашения",
  "noProjects": "В этой организации пока нет проектов.",
  "loading": "Загрузка…",
  "saved": "Сохранено.",
  "badName": "Введите название длиной от 1 до 80 символов.",
  "badIdentifier": "Используйте указанный ниже формат.",
  "invalid": "Сервис отклонил имя или адрес. Проверьте поля.",
  "denied": "Сессия истекла или у вас нет доступа. Войдите снова и проверьте разрешения.",
  "blocked": "Сервис занят или достигнут лимит. Подождите перед повтором.",
  "conflict": "Имя занято или данные изменились. Проверьте снова перед изменением.",
  "unknown": "Результат не подтверждён. Проверьте снова, чтобы не создать дубликат.",
  "profileExisting": "Существующий профиль разработчика",
  "signInHelp": "Войдите, чтобы настроить личное пространство или закрытую организацию.",
  "owner": "Владелец",
  "administrator": "Администратор",
  "maintainer": "Сопровождающий",
  "developer": "Разработчик",
  "reviewer": "Рецензент",
  "readonly": "Только чтение",
  "personalPlain": "Создайте личный профиль разработчика.",
  "personalPlan": "Планируйте свою работу с помощью личных проектов и списков задач.",
  "personalProjects": "Открыть личные проекты",
  "personalProjectsHint": "Храните описания и задачи проектов отдельно от командных.",
  "chooseMeta": "Ваше пространство",
  "personalMeta": "Личное пространство",
  "orgMeta": "Организация",
  "workspaceMeta": "Пространство команды",
  "chooseHelp": "Начните с одного пространства. Позже можно использовать оба.",
  "profileHint": "Управляйте своим профилем в Studio.",
  "repoHint": "Работайте с кодом и его историей.",
  "taskHint": "Откройте доску задач проекта.",
  "discuss": "Обсуждения команды",
  "discussHint": "Общайтесь в каналах организации и команд.",
  "inviteHint": "Приглашайте коллег и управляйте доступом.",
  "shortcuts": "Инструменты команды",
  "projectPeek": "Выберите проект, чтобы увидеть его задачи.",
  "board": "Обзор проекта",
  "firstTasks": "Первые пять задач по номеру.",
  "emptyBoard": "Задач пока нет. Начните с доски проекта.",
  "archived": "В архиве",
  "backlog": "Очередь",
  "active": "В работе",
  "review": "На проверке",
  "done": "Готово",
  "reload": "Загрузить пространство заново",
  "choicePersonal": "01 / ЛИЧНОЕ",
  "choiceOrg": "02 / КОМАНДА"
 }
};
const path='/workspace-start';
const headers=Object.freeze({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
 'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
const css=`:root{color-scheme:dark;--bg:#0b0e14;--surface:#121722;--panel:#171d29;--muted:#a1adbf;--text:#e6eaf1;--accent:#b5a0ff;--border:#59657b;font:16px/1.55 system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text)}header,main{width:min(100%,62rem);margin:auto;padding:1rem 1.15rem;overflow-wrap:anywhere}header{display:flex;align-items:center;flex-wrap:wrap;gap:.75rem;border-bottom:1px solid var(--border)}#language{margin-left:auto}a{color:var(--accent)}header a{font-weight:800;text-decoration:none}main{padding-block:clamp(1.35rem,6vh,4rem)}section,.panel{background:var(--surface);padding:clamp(1rem,4vw,2.2rem);border:1px solid var(--border);border-radius:1rem;margin-top:1rem}h1{font-size:clamp(1.65rem,5vw,2.75rem);line-height:1.12;margin:.3rem 0 1rem}h2{font-size:1.2rem}small,.muted{color:var(--muted)}small{display:block;margin:.25rem 0}button,input,select{color:inherit;background:var(--panel);border:1px solid var(--border);border-radius:.55rem;font:inherit;padding:.55rem .8rem;min-height:44px}button{cursor:pointer}button:disabled{opacity:.67;cursor:wait}button:hover,a:hover{border-color:var(--accent)}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,h1:focus-visible{outline:3px solid var(--accent);outline-offset:3px}.primary{background:#6047ba;color:#fff;border-color:#6047ba;font-weight:700}.choices,.actions{display:flex;gap:.8rem;flex-wrap:wrap}.choice{display:grid;align-content:start;gap:.2rem;flex:1 1 12rem;text-align:left;min-width:0}.choice strong{font-size:1.07rem}.actions{margin-top:1rem;align-items:center}label.field{display:block;font-weight:650;margin:1rem 0 .25rem}input{width:min(100%,34rem);display:block}ul{padding-left:1.3rem}li{margin:.35rem 0}#status:not(:empty){border-left:3px solid var(--accent);padding-left:.7rem}#status.error,.field-error{color:#ffadba}form{margin:0}#brand span{color:var(--accent)}@media(max-width:34rem){.choices,.actions{display:grid}header,main{padding-inline:.85rem}.actions button{width:100%}}
/* Quiet hierarchy: one purpose per card, one primary action per form. */
:root{--bg:#0c1018;--surface:#151b26;--panel:#1a2331;--border:#64728b;--accent:#c5b6ff}
main{max-width:54rem}section{border-color:#384456;box-shadow:0 1.3rem 3rem -2.65rem #000}
#brand{letter-spacing:.055em}#brand span{font-weight:600;font-size:.8em}
.eyebrow{margin:0 0 .65rem;color:var(--accent);font-size:.75rem;font-weight:750;letter-spacing:.12em;text-transform:uppercase}
.lede{color:var(--muted);margin:0 0 1.15rem}.choice{padding:1.1rem;background:#1a2230;border-color:#526078;gap:.4rem}
.choice .eyebrow{margin:0 0 .65rem}.choice strong{font-size:1.15rem}.choice small,.shortcut small{line-height:1.45}
.shortcuts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:.65rem}
.shortcut{display:grid;gap:.35rem;align-content:start;text-decoration:none;color:var(--text);border:1px solid #536179;border-radius:.75rem;padding:.9rem}
.shortcut strong:after{content:' ›';color:var(--accent)}.shortcut:hover,.shortcut:focus-visible,.project-pick[aria-pressed=true]{background:#25233a;border-color:var(--accent)}
h2{margin-block:1.5rem .5rem}h3{margin:.2rem 0 .6rem}.project-list,.issue-list{list-style:none;padding:0;margin:.55rem 0}
.project-list{display:grid;gap:.4rem}.project-list li,.issue-list li{min-width:0}
.project-pick{width:100%;text-align:left;overflow-wrap:anywhere}.project-overview{margin-block:1rem;padding:1rem;background:#101620;border:1px solid #48556b;border-radius:.7rem;min-width:0}
.issue-list li{display:flex;align-items:baseline;gap:.5rem;flex-wrap:wrap;border-top:1px solid #354050;padding-block:.5rem}
.issue-number,.pill{font-variant-numeric:tabular-nums;color:#c0cce1;font-size:.8rem}.pill{background:#263245;padding:.12rem .45rem;border-radius:.35rem;display:inline-block}
button[aria-pressed=true]{border-color:var(--accent)}#board-heading:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
@media(max-width:32rem){.choice{grid-template-columns:1fr}.shortcuts{grid-template-columns:1fr}}
.scope-nav{margin:0 0 1.2rem;display:flex;gap:.9rem;align-items:center;flex-wrap:wrap}.scope-nav a{display:inline-flex;align-items:center;min-height:44px}.scope-nav button{background:transparent;border-color:#526078}.scope-row{display:grid;gap:.2rem;width:100%;text-align:start;justify-items:start;overflow-wrap:anywhere}
@media(forced-colors:active){.shortcut,.project-overview,.choice,.pill{border:1px solid CanvasText}}
`;
function html(binding,nativeGit,personalProjects,teamLocale,activityInbox){
 const signed=/^[a-f0-9]{64}$/.test(binding||'');
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 (signed?'<meta name="studio-onboarding" content="'+binding+'">':'')+
 '<title>Get started in Studio</title><link rel="stylesheet" href="'+path+'.css"></head><body>'+
 '<header><a id="brand" href="/workspace">VEYROST <span>STUDIO</span></a><select id="language" aria-label="Language">'+
 '<option value="en">English</option><option value="tg">Тоҷикӣ</option><option value="ru">Русский</option></select></header>'+
 '<main id="main" data-native-git="'+String(nativeGit===true)+'" data-personal-projects="'+String(personalProjects===true)+'" data-team-locale="'+String(teamLocale===true)+'" data-activity-inbox="'+String(activityInbox===true)+'"><p id="status" role="status" aria-live="polite"></p><div id="content"><section>'+
 '<h1 id="opening">'+(signed?'Get started in Studio':'Sign in with VEYROST Account')+'</h1>'+
 (signed?'<noscript>Enable JavaScript to continue in Studio.</noscript>':
  '<p id="sign-in-help">Sign in to set up your personal workspace or a private organization.</p><form action="/auth/start" method="post">'+
  '<button id="sign-in" class="primary" type="submit">Sign in with VEYROST Account</button></form>')+
 '</section></div></main><script defer src="'+path+'.js"></script></body></html>';
}
function formIssuer(value){
 // Only a canonical configured HTTPS origin is printable in the policy.
 // Reject keywords, wildcards, paths, credentials and header delimiters.
 if(typeof value!=='string'||!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/.test(value))return null;
 try{return new URL(value).origin===value?value:null;}catch{return null;}
}
export function workspaceOnboardingPage(request,{binding=null,nativeGit=true,personalProjects=false,teamLocale=false,activityInbox=false,authorizationOrigin=null}={}){
 const u=new URL(request.url),name=u.pathname, method=request.method;
 if(!['HEAD','GET'].includes(method)||u.search||![path,path+'.css',path+'.js'].includes(name))
  return new Response(null,{status:404,headers});
 const kind=name===path?'text/html':name.endsWith('.css')?'text/css':'text/javascript';
 const get=()=>name===path?html(binding,nativeGit,personalProjects,teamLocale,activityInbox):name.endsWith('.css')?css:'('+onboard.toString()+')('+JSON.stringify(labels)+','+workspaceScopeHint.toString()+');';
 const signInPage=name===path&&!/^[a-f0-9]{64}$/.test(binding||'');
 const issuer=signInPage?formIssuer(authorizationOrigin):null, policy=signInPage?{
  // Native form POSTs otherwise carry an opaque Origin in Chromium. Keep the
  // legitimate CSRF check and omit Referer after leaving the Studio origin.
  'Referrer-Policy':'same-origin',
  // Form navigations also check redirects. The second hop is Studio's fixed
  // first-party Account consent UI, never a caller-supplied destination.
  ...(issuer?{'Content-Security-Policy':headers['Content-Security-Policy']+' '+[...new Set([issuer,'https://account.veyrost.com'])].join(' ')}:{})
 }:{};
 return new Response(method==='HEAD'?null:get(),{status:signInPage?401:200,
  headers:{...headers,...policy,'Content-Type':kind+'; charset=utf-8'}});
}
function onboard(dict,scopeHintFactory){
 'use strict';
 const $=id=>document.getElementById(id),status=$('status'),content=$('content'),language=$('language');
 const {nativeGit:git,personalProjects:personal,teamLocale:handoff,activityInbox:inbox}=$('main').dataset;
 const nativeGit=git==='true',personalProjects=personal==='true',teamLocale=handoff==='true',activityInbox=inbox==='true';
 const supported=x=>Object.hasOwn(dict,x);
 let locale=navigator.language.slice(0,2);if(!supported(locale))locale='en';
 // Locale is the only value carried in a URL. Private input and raw IDs
 // are never persisted between sessions.
 try{const saved=sessionStorage.getItem('studio.locale');if(supported(saved))locale=saved}catch{}
 const localeHandoff=teamLocale||personalProjects,parseLocale=()=>/^#lang=(en|tg|ru)$/.exec(location.hash)?.[1];
 const saveLocale=next=>{locale=next;try{sessionStorage.setItem('studio.locale',locale)}catch{}};
 // The fixed Account return path has no fragment. Remember only the validated
 // language before leaving the tab for sign-in, without touching signed state.
 const fragment=parseLocale();if(localeHandoff&&fragment)saveLocale(fragment);
 const chooseLocale=()=>{saveLocale(language.value);if(localeHandoff)try{history.replaceState(history.state,'','#lang='+locale)}catch{}};
 const followLocale=fn=>{if(localeHandoff)window.addEventListener('hashchange',()=>{
  const next=parseLocale();if(next&&next!==locale){saveLocale(next);fn();}
 });};
 const w=()=>dict[locale];
 function node(tag,text='',attrs={}){const el=document.createElement(tag);el.textContent=text;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el}
 function btn(label,handler,cls=''){const b=node('button',label,{type:'button',class:cls});b.addEventListener('click',handler);return b}
 const teamHref=href=>teamLocale?href+'#lang='+locale:href;
 const link=(label,href)=>node('a',label,{href});
 function languageUi(){document.documentElement.lang=language.value=locale;document.title=w().intro+' · VEYROST Studio';language.setAttribute('aria-label',w().language);$('brand').href=teamHref('/workspace')}
 if($('sign-in')){
  const localize=()=>{languageUi();$('opening').textContent=$('sign-in').textContent=w().signIn;$('sign-in-help').textContent=w().signInHelp};
  language.onchange=()=>{chooseLocale();localize()};followLocale(localize);localize();return;
 }
 let visible=true,epoch=0,busy=false,abort=new AbortController(),stage='choose',profile=null,orgs=[],activeOrg=null,projects=[],peek=null,skipProjectWrite=false,
  draft={display:'',username:'',name:'',slug:'',project:''};
 let statusKeyShown='';
 const say=(key,error=false)=>{statusKeyShown=key;status.textContent=key?w()[key]:'';status.classList.toggle('error',error)};
 const named=x=>x.trim().length>0&&x.length<=80&&x.isWellFormed()&&!/[\x00-\x1f\x7f]/.test(x);
 const username=x=>/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(x),namespace=x=>/^[a-z][a-z0-9-]{2,38}[a-z0-9]$/.test(x);
 const manager=x=>['owner','administrator','maintainer'].includes(x);
 const statusKey={401:'denied',403:'denied',400:'invalid',409:'conflict',429:'blocked'};
 const stale=()=>Error('stale');
 async function api(path,data){
  const version=epoch,pageSignal=abort.signal,local=new AbortController(),cancel=()=>local.abort(),timer=setTimeout(cancel,12000);
  pageSignal.addEventListener('abort',cancel,{once:true});let reader;
  try{
   const r=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json','X-Studio-Onboarding':binding},body:JSON.stringify(data),signal:local.signal});
   if(!visible||epoch!==version||pageSignal.aborted)throw stale();
   if(!r.ok)throw Error(statusKey[r.status]||'unknown');
   if(!r.body||!r.headers.get('Content-Type')?.startsWith('application/json'))throw Error('unknown');
   const decoder=new TextDecoder('utf-8',{fatal:true});let txt='',size=0;reader=r.body.getReader();
   for(;;){const {value,done}=await reader.read();if(!visible||epoch!==version||pageSignal.aborted)throw stale();if(done)break;
    if((size+=value.byteLength)>262144)throw Error('unknown');txt+=decoder.decode(value,{stream:true});
   }
   return JSON.parse(txt+decoder.decode());
  }finally{if(reader){void reader.cancel().catch(()=>{});reader.releaseLock()}pageSignal.removeEventListener('abort',cancel);clearTimeout(timer)}
 }
 const binding=document.querySelector('meta[name=studio-onboarding]')?.content;
 if(!/^[a-f0-9]{64}$/.test(binding||''))return;
 // A browser-history entry can remember an explicit switch. It contains only
 // a session-specific fingerprint: never a name, raw ID, capability or token.
 // It is a UI hint, not authority. Re-list current memberships and read the
 // selected workspace again before displaying it; another session cannot match.
 const scopeMark=async key=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode('studio-scope:v1:'+binding+':'+key))),v=>v.toString(16).padStart(2,'0')).join('');
 function savedMark(){try{const v=history.state?.studioScope;return typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)?v:null}catch{return null}}
 function saveMark(mark){try{const next={...(history.state||{})};if(mark)next.studioScope=mark;else delete next.studioScope;
  history.replaceState(Object.keys(next).length?next:null,'');}catch{}}
 const handoffScope=scopeHintFactory();let previous=null,projectsHandoff=null,pendingSetup=null,resumeData=null,inFlightWrite=null,accessStatus=null;
 const orgApi=arg=>api('/api/collaboration',arg),projectApi=arg=>api('/api/projects',arg),profileApi=arg=>api('/api/profile',arg);
 function lock(value){content.querySelectorAll('button,input').forEach(el=>el.disabled=value);content.setAttribute('aria-busy',String(value));}
 async function task(fn,{write=false,projectWrite=false,setup=null}={}){
  if(busy||!visible)return;const version=epoch;busy=true;if(write)inFlightWrite={setup,projectWrite};lock(true);say('loading');
  try{await fn();if(version===epoch&&visible)say(write?'saved':'')}
  catch(e){
   if(!visible||version!==epoch)return;
   const key=['denied','invalid','conflict','blocked'].includes(e?.message)?e.message:'unknown';
   if(key==='denied'){
    resumeData=null;saveMark(null);clearView();stage='denied';accessStatus=null;show();
    await checkAccess();return;
   }
   if(projectWrite&&key==='unknown'){skipProjectWrite=true;show(false)}
   if(setup&&key==='unknown'){pendingSetup=setup;stage='recover';show()}
   say(key,true)
  }
  finally{if(version===epoch&&visible){inFlightWrite=null;busy=false;lock(false)}}
 }
 // This checks only whether the current browser session can enter Studio.
 // It never replays a mutation, grants access, or reads private workspace data.
 async function checkAccess(){
  const version=epoch,pageSignal=abort.signal,local=new AbortController(),cancel=()=>local.abort();
  const timer=setTimeout(cancel,5000);pageSignal.addEventListener('abort',cancel,{once:true});
  let result='unavailable';
  try{
   const report=await fetch('/workspace-start',{method:'HEAD',credentials:'same-origin',cache:'no-store',redirect:'error',signal:local.signal});
   if(report.status===401||report.status===200)result=report.status;
  }catch{}finally{clearTimeout(timer);pageSignal.removeEventListener('abort',cancel);}
  if(!visible||epoch!==version||pageSignal.aborted)return;
  accessStatus=result;show();say('');
 }
 const form=(section,label,onSubmit)=>{
  const f=node('form');f.noValidate=true;f.addEventListener('submit',e=>{e.preventDefault();if(!busy)onSubmit(f)});section.append(f);
  const controls=node('div','',{class:'actions'}),submit=node('button',label,{type:'submit',class:'primary'});controls.append(submit);return {f,controls};
 };
 function field(f,key,label,max,help=''){
  const id='onboarding-'+key,input=node('input','',{id,maxlength:String(max),required:'',autocomplete:'off'});
  input.value=draft[key];input.addEventListener('input',()=>{
   draft[key]=input.value;input.removeAttribute('aria-invalid');input.removeAttribute('aria-errormessage');
   $(id+'-error')?.remove();say('');
  });
  f.append(node('label',label,{for:id,class:'field'}),input);
  if(help){input.setAttribute('autocapitalize','none');input.spellcheck=false;input.setAttribute('aria-describedby',id+'-help');
   f.append(node('small',help,{id:id+'-help'}))}
  return input;
 }
 function markError(input,key){
  // The page status may clear when another field changes; keep the actual guidance beside its field.
  const id=input.id+'-error',note=$(id)||node('small','',{id,class:'field-error'});
  note.dataset.messageKey=key;note.textContent=w()[key];if(!note.isConnected)input.after(note);
  input.setAttribute('aria-invalid','true');input.setAttribute('aria-errormessage',id);
 }
 function error(input,key){markError(input,key);say(key,true);input.focus();}
 async function getPersonal(){const data=await profileApi({action:'get'});profile=data.profile;stage='personal';show();}
 async function getOrganizations(){const data=await orgApi({action:'list'});orgs=data.organizations;stage='company';activeOrg=null;skipProjectWrite=false;show();}
 async function openOrg(org,{recovery=false}={}){
  const data=await projectApi({action:'list',orgId:org.id});
  if(data.orgId!==org.id||!Array.isArray(data.projects))throw Error('unknown');
  const version=epoch,send=await handoffScope.prepare(data.subjectId,org.id);
  if(!visible||epoch!==version)throw stale();projectsHandoff=send;
  if(recovery){
   // Rechecking an empty first-project form is a read. Preserve its in-memory name only
   // within the same authorized workspace while its manager can still create the first project.
   if(activeOrg?.id!==org.id||data.projects.length||!manager(data.role))draft.project='';
   skipProjectWrite=false;
  }
  activeOrg={...org,role:data.role};projects=data.projects;peek=null;stage='team';
  show();
 }
 async function availableScopes(){
  const data=await orgApi({action:'list'});if(!Array.isArray(data.organizations))throw Error('unknown');
  return data.organizations;
 }
 async function pickScope(org){
  const version=epoch,mark=await scopeMark(org?'org:'+org.id:'personal');
  if(!visible||version!==epoch)throw stale();
  draft.project='';skipProjectWrite=false;
  if(org)await openOrg(org,{recovery:true});else{activeOrg=peek=null;projects=[];await getPersonal();}
  if(visible&&version===epoch)saveMark(mark);
 }
 async function scopeMenu({restore=false,verifiedRows=null}={}){
  const version=epoch,rows=verifiedRows??await availableScopes(),mark=savedMark();
  const keys=mark?await Promise.all(['personal',...rows.map(o=>'org:'+o.id)].map(scopeMark)):[];
  if(!visible||version!==epoch)throw stale();
  const i=mark?keys.indexOf(mark):-1;
  if(restore&&i>=0){await pickScope(i===0?null:rows[i-1]);return;}
  clearView();orgs=rows;stage='scope';previous=i<0?null:i===0?'personal':rows[i-1].id;
  if(mark&&i<0)saveMark(null);
  show();
 }
 async function reconcileSetup(){
  const intent=pendingSetup;if(!intent)return;
  if(intent.kind==='personal'){
   const data=await profileApi({action:'get'});if(!Object.hasOwn(data,'profile'))throw Error('unknown');
   profile=data.profile;pendingSetup=null;stage='personal';
   if(profile){draft.display=draft.username='';}show();return;
  }
  const rows=await availableScopes();orgs=rows;
  const found=rows.find(x=>x.slug===intent.slug&&x.role==='owner'&&x.name===intent.name);
  if(found){
   // The right owner/slug is confirmed; never POST a second time. Keep the
   // recovery screen and intent if even the subsequent workspace read fails.
   await openOrg(found,{recovery:true});pendingSetup=null;draft.name=draft.slug='';return;
  }
  // The namespace uniqueness constraint remains authoritative if another
  // tab is still committing. Let the person retry deliberately, not silently.
  pendingSetup=null;stage='company';show();
 }
 function choose(title,help,meta,fn){const b=btn('',()=>void task(fn),'choice');
  b.append(node('span',meta,{'aria-hidden':'true',class:'eyebrow'}),node('strong',title),node('small',help));return b}
 function shortcut(title,hint,href){const a=node('a','',{href,class:'shortcut','aria-label':title});
  if(href.split('#')[0]==='/projects'&&projectsHandoff){const send=projectsHandoff,version=epoch;
   a.addEventListener('click',e=>{if(visible&&version===epoch&&projectsHandoff===send&&!e.defaultPrevented&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0)send();});}
  a.append(node('strong',title),node('small',hint));return a}
 function shortcuts(section,cards){const h=node('h2',w().shortcuts),nav=node('nav','',{'aria-label':w().shortcuts,class:'shortcuts'});nav.append(...cards);section.append(h,nav)}
 function clearView(){pendingSetup=null;projectsHandoff=null;previous=profile=activeOrg=peek=null;orgs=[];projects=[];draft={display:'',username:'',name:'',slug:'',project:''};skipProjectWrite=false;}
 async function loadPeek(org,p){
  const view=await projectApi({action:'board',orgId:org.id,projectId:p.id,after:0,query:'',status:''});
  if(view.project?.id!==p.id||view.project?.orgId!==org.id||!Array.isArray(view.issues))throw Error('unknown');
  // Keep only the visible projection; no actor identifiers, labels or audit history in view state.
  peek={id:p.id,name:view.project.name,archived:view.project.archived,
   items:view.issues.slice(0,5).map(i=>({number:i.number,title:i.title,status:i.status})),more:view.issues.length>5};
  activeOrg={...org,role:view.role};show(false);document.getElementById('board-heading')?.focus();
 }
 function show(focus=true){
  languageUi();const t=w();content.replaceChildren();
  const section=node('section'),heading=node('h1',({choose:t.choose,personal:t.profileTitle,company:t.orgTitle,team:activeOrg?.name,scope:t.openScope,resuming:t.revalidate,recover:t.recoverSetup,denied:accessStatus===401?t.expired:t.accessChanged})[stage],{tabindex:'-1'});section.append(node('p',({choose:t.chooseMeta,personal:t.personalMeta,company:t.orgMeta,team:t.workspaceMeta,scope:t.chooseMeta,resuming:t.chooseMeta,recover:t.chooseMeta,denied:t.nav})[stage],{class:'eyebrow'}),heading);content.append(section);
  const actions=(...nodes)=>{const div=node('div','',{class:'actions'});div.append(...nodes);section.append(div)};
  if(!['scope','denied','recover','resuming'].includes(stage)){
   const buttons=node('nav','',{'aria-label':t.openScope,class:'scope-nav'});
   const sw=btn(t.switchScope,()=>void task(scopeMenu));sw.id='switch-workspace';buttons.append(sw);
   if(stage==='choose'&&teamLocale)buttons.append(link(t.join,teamHref('/organizations')));section.append(buttons);
  }
  if(stage==='resuming'){
   section.append(node('p',t.revalidateHint,{class:'lede'}));actions(btn(t.retry,()=>void task(restoreVisible),'primary'));
  }else if(stage==='recover'){
   section.append(node('p',t.recoverHint,{class:'lede'}));
   actions(btn(t.retry,()=>void task(reconcileSetup),'primary'));
  }else if(stage==='scope'){
   section.append(node('p',t.scopeHelp,{class:'lede'}));
   const row=(title,hint,org)=>{const item=btn('',()=>void task(()=>pickScope(org)),'scope-row');
    item.append(node('strong',title));if(hint)item.append(node('small',hint));if(previous===(org?org.id:'personal'))item.append(node('small',t.lastScope,{class:'pill'}));return item};
   section.append(row(t.ownScope,personalProjects?t.personalProjectsHint:nativeGit?t.personalHint:t.personalPlain,null),node('h2',t.orgScopes));
   if(orgs.length){const list=node('ul','',{class:'project-list'});for(const org of orgs){
    const li=node('li');li.append(row(org.name,'@'+org.slug+' · '+(t[org.role]||''),org));list.append(li);}section.append(list);
   }else section.append(node('p',t.emptyScopes,{class:'muted'}));
   actions(btn(t.newScope,()=>{saveMark(null);void task(getOrganizations)}),btn(t.scopeBack,()=>{saveMark(null);clearView();stage='choose';say('');show()}));
  }else if(stage==='choose'){const choices=node('div','',{class:'choices'});
   choices.append(choose(t.personal,personalProjects?t.personalPlan:nativeGit?t.personalHint:t.personalPlain,t.choicePersonal,getPersonal),choose(t.company,t.companyHint,t.choiceOrg,getOrganizations));section.append(node('p',t.chooseHelp,{class:'lede'}),choices);
  }else if(stage==='personal'){
   if(profile){
    section.append(node('h2',profile.displayName),node('p',t.profileExisting+' · @'+profile.username));
    shortcuts(section,[...(personalProjects?[shortcut(t.personalProjects,t.personalProjectsHint,'/personal-projects#lang='+locale)]:[]),
     shortcut(t.profile,t.profileHint,'/profile'),...(activityInbox?[shortcut(t.inbox,t.inboxHint,'/inbox#lang='+locale)]:[]),...(nativeGit?[shortcut(t.repositories,t.repoHint,'/git-repositories')]:[])]);
   }else{
    section.append(node('p',t.private,{class:'muted'}));
    const {f,controls}=form(section,t.createProfile,()=>{
     if(!named(display.value))return error(display,'badName');
     if(!username(user.value))return error(user,'badIdentifier');
     void task(async()=>{const data=await profileApi({action:'create',displayName:display.value.trim(),username:user.value,biography:''});
      if(!data.profile||data.profile.username!==user.value||data.profile.published!==false)throw Error('unknown');
      profile=data.profile;draft.display=draft.username='';show();},{write:true,setup:{kind:'personal'}});
    });
    const display=field(f,'display',t.name,80),user=field(f,'username',t.username,32,t.userHelp);
    controls.append(btn(t.retry,()=>void task(getPersonal)));
    if(personalProjects)controls.append(link(t.personalProjects,'/personal-projects#lang='+locale));
    f.append(controls);
   }
  }else if(stage==='company'){
   section.append(node('p',t.legal,{class:'muted'}));
   if(orgs.length){
    section.append(node('h2',t.existing));const list=node('ul');
    // Choosing a named workspace here is just as explicit as choosing it from the switcher.
    for(const org of orgs){const li=node('li');li.append(btn(org.name+' · @'+org.slug,()=>void task(()=>pickScope(org))));list.append(li)}section.append(list)
   }
   const {f,controls}=form(section,t.createOrg,()=>{
    if(!named(name.value))return error(name,'badName');
    if(!namespace(slug.value))return error(slug,'badIdentifier');
    void task(async()=>{
     const data=await orgApi({action:'create',name:name.value.trim(),slug:slug.value,description:''});
     const view=await orgApi({action:'list'}),org=view.organizations.find(x=>x.id===data.orgId&&x.slug===slug.value&&x.role==='owner');
     if(!org)throw Error('unknown');
     orgs=view.organizations;await openOrg(org,{recovery:true});draft.name=draft.slug='';
    },{write:true,setup:{kind:'company',name:name.value.trim(),slug:slug.value}});
   });
   const name=field(f,'name',t.companyName,80),slug=field(f,'slug',t.slug,40,t.slugHelp);
   controls.append(btn(t.retry,()=>void task(getOrganizations)));f.append(controls);
  }else if(stage==='denied'){
   if(accessStatus===401){
    section.append(node('p',t.expiredHelp,{class:'lede'}));
    // The failed document keeps its original restrictive signed policy.
    // Fetch the guarded page anew so only an anonymous document can POST
    // to the existing Account flow. A same-hash click may not reload.
    const entry=node('a',t.signIn,{href:teamHref('/workspace-start'),class:'shortcut primary'});
    entry.addEventListener('click',e=>{if(!e.defaultPrevented&&e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();location.reload();}});
    actions(entry);
   }else if(accessStatus===200){
    section.append(node('p',t.accessHelp,{class:'lede'}));actions(link(t.reload,teamHref('/workspace-start')));
   }else{
    section.append(node('p',accessStatus===null?t.loading:t.accessCheckHelp,{class:'lede'}));
    actions(btn(t.retry,()=>void task(checkAccess),'primary'),link(t.reload,teamHref('/workspace-start')));
   }
  }else{
   section.append(node('p','@'+activeOrg.slug+' · '+(t[activeOrg.role]||''),{class:'muted'}),node('h2',t.work));
   if(projects.length){
    section.append(node('p',t.projectPeek,{class:'muted'}));const list=node('ul','',{class:'project-list'});
    for(const p of projects){const item=node('li'),selected=peek?.id===p.id;
     const b=btn(p.name,()=>void task(()=>loadPeek(activeOrg,p)),'project-pick');
     b.setAttribute('aria-pressed',String(selected));item.append(b);
     if(p.archived)item.append(node('small',t.archived,{class:'pill'}));list.append(item);}
    section.append(list);
    if(peek){
     const details=node('article','',{class:'project-overview','aria-labelledby':'board-heading'});
     details.append(node('p',t.board,{class:'eyebrow'}),node('h3',peek.name,{id:'board-heading',tabindex:'-1'}));
     if(peek.archived)details.append(node('span',t.archived,{class:'pill'}));
     if(peek.items.length){
      const issues=node('ul','',{class:'issue-list'});
      for(const i of peek.items){const li=node('li');li.append(node('span','#'+i.number,{class:'issue-number'}),node('span',i.title),node('small',t[i.status]||'',{class:'pill'}));issues.append(li);}
      details.append(issues);if(peek.more)details.append(node('small',t.firstTasks));
     }else details.append(node('p',t.emptyBoard));section.append(details);}
   }else section.append(node('p',t.noProjects));
   if(manager(activeOrg.role)&&!projects.length&&!skipProjectWrite){
    section.append(node('p',t.projectHelp,{class:'muted'}));
    const {f,controls}=form(section,t.createProject,()=>{
     if(!named(input.value))return error(input,'badName');
     const org=activeOrg, name=input.value.trim();
     void task(async()=>{
      // The project store serializes the first project with regular projects.
      // A missed reply is reconciled by a read, never by a blind resubmit.
      const result=await projectApi({action:'create_first',orgId:org.id,name,description:''});
      const view=await projectApi({action:'list',orgId:org.id});
      if(view.orgId!==org.id||!view.projects.some(p=>p.id===result.projectId))throw Error('unknown');
      projects=view.projects;activeOrg={...org,role:view.role};draft.project='';show();
     },{write:true,projectWrite:true});
    });
    const input=field(f,'project',t.projectName,80);f.append(controls);
   }
   shortcuts(section,[shortcut(t.projects,t.taskHint,teamHref('/projects')),shortcut(t.discuss,t.discussHint,teamHref('/discussions')),
    ...(activityInbox?[shortcut(t.inbox,t.inboxHint,'/inbox#lang='+locale)]:[]),...(['owner','administrator'].includes(activeOrg.role)?[shortcut(t.invites,t.inviteHint,teamHref('/organizations'))]:[])]);
   actions(btn(t.retry,()=>void task(()=>openOrg(activeOrg,{recovery:true}))));
  }
  if(!['choose','denied','scope','resuming'].includes(stage))actions(btn(t.back,()=>{saveMark(null);clearView();stage='choose';say('');show()}));
  lock(busy);if(focus)heading.focus();
 }
 const repaintLanguage=()=>{
  if(!visible){languageUi();return;}
  // Translate the current form, including its validation, without resubmitting it or moving focus away from the language picker.
  const invalid=[...content.querySelectorAll('input[aria-invalid="true"]')].map(i=>[i.id,$(i.getAttribute('aria-errormessage'))?.dataset.messageKey]);
  const currentStatus=statusKeyShown,isError=status.classList.contains('error');
  show(false);
  for(const [id,key] of invalid){const input=$(id);if(input&&['badIdentifier','badName'].includes(key))markError(input,key);}
  say(busy?'loading':currentStatus,!busy&&isError);
 };
 language.onchange=()=>{chooseLocale();repaintLanguage()};followLocale(repaintLanguage);
 // Normal tab switches do not necessarily fire pagehide. Hide sensitive DOM
 // immediately and only restore ephemeral drafts after a current binding check.
 async function restoreVisible(){
  const pending=resumeData;if(!pending)return;
  const version=epoch,rows=await availableScopes();
  if(!visible||epoch!==version)throw stale();
  draft={...pending.draft};pendingSetup=pending.setup;
  if(pendingSetup){stage='recover';show();}
  else if(pending.stage==='personal'){await getPersonal();}
  else if(pending.stage==='team'){
   const org=rows.find(o=>o.id===pending.org);
   if(org){await openOrg(org);skipProjectWrite=pending.projectUnknown;
    const project=projects.find(p=>p.id===pending.peek);if(project)await loadPeek(org,project);else show(false);}
   else{clearView();saveMark(null);stage='scope';orgs=rows;show();}
  }else if(pending.stage==='scope'||pending.stage==='boot'&&savedMark()){await scopeMenu({restore:pending.stage==='boot',verifiedRows:rows});}
  else if(pending.stage==='denied'){stage='denied';await checkAccess();}
  else if(pending.stage==='company'){orgs=rows;stage='company';show();}
  else{stage='choose';show();}
  if(visible&&epoch===version)resumeData=null;
 }
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){
   if(!visible)return;
   if(!resumeData)resumeData={stage,org:activeOrg?.id,peek:peek?.id,draft:{...draft},setup:inFlightWrite?.setup||pendingSetup,
    projectUnknown:!!inFlightWrite?.projectWrite||skipProjectWrite};
   visible=false;epoch++;abort.abort();clearView();inFlightWrite=null;busy=false;stage='resuming';content.replaceChildren();say('');
  }else if(document.visibilityState==='visible'&&resumeData&&!visible){
   visible=true;abort=new AbortController();show(false);void task(restoreVisible);
  }
 });
 window.addEventListener('pagehide',()=>{resumeData=inFlightWrite=null;visible=false;epoch++;abort.abort();clearView();stage='choose';
  draft={display:'',username:'',name:'',slug:'',project:''};skipProjectWrite=busy=false;content.replaceChildren();say('');});
 const boot=()=>{
  if(document.visibilityState==='hidden'){visible=false;resumeData={stage:'boot',draft:{...draft}};stage='resuming';content.replaceChildren();return;}
  show(false);if(savedMark())void task(()=>scopeMenu({restore:true}));
 };
 window.addEventListener('pageshow',e=>{if(e.persisted){visible=true;abort=new AbortController();boot()}});
 boot();
}
