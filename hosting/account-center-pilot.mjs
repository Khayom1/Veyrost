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
Object.assign(copy.en,{"privacyRequests":"Privacy requests","privacyScope":"Requests wait for private review. Submitting a request does not erase data or deliver a full export. Product coverage must be verified; existing contract records and legal holds require review.","privacyAssurance":"Sign in with an authenticator within the last five minutes for submission, cancellation or receipt download.","privacyKind":"Request type","privacyExport":"Data export request","privacyErasure":"Account erasure request","privacyProducts":"Products to review","privacyAccount":"Account identity and security","privacyStudio":"Studio data and shared ownership","privacyOrders":"Orders and contract records","privacyProcessors":"Processors and backups","privacyConfirmation":"Type the confirmation phrase","privacySubmit":"Submit for review","privacyRefresh":"Refresh requests","privacyEmpty":"No privacy requests.","privacyPending":"Waiting for private review","privacyCancelled":"Cancelled; audit record retained","privacyReceipt":"Download request receipt","privacyCancel":"Cancel request","privacyCancelWarning":"Cancel this pending request? The request and audit record will be retained.","privacyCreated":"Request recorded for review. No data was erased and no full export was created.","privacyCancelDone":"Request cancelled. The audit record remains.","privacyType":"Type exactly: ","privacyReceiptNote":"Receipt contains request metadata only, not your product data.","privacy_mfa_required":"Add an authenticator, then sign out and sign in with it before this sensitive request.","privacy_capacity":"Request history is at its limit. Existing requests can still be viewed or cancelled. Contact support for reviewed retention.","request_pending":"A request of this type is already waiting for review. Refresh the list.","idempotency_conflict":"This retry belongs to a different request. Refresh before submitting again.","invalid_revision":"The request changed. Refresh its status.","not_found":"This request is unavailable."});
Object.assign(copy.ru,{"privacyRequests":"Запросы о данных","privacyScope":"Запрос ожидает закрытой проверки. Отправка не удаляет данные и не создаёт полный экспорт. Состав данных нужно проверить; договорные записи и правовые ограничения требуют отдельного рассмотрения.","privacyAssurance":"Для отправки, отмены или скачивания квитанции войдите с аутентификатором в течение последних пяти минут.","privacyKind":"Тип запроса","privacyExport":"Запрос экспорта данных","privacyErasure":"Запрос удаления аккаунта","privacyProducts":"Продукты для проверки","privacyAccount":"Идентификация и безопасность Account","privacyStudio":"Данные Studio и совместное владение","privacyOrders":"Заказы и договорные записи","privacyProcessors":"Обработчики и резервные копии","privacyConfirmation":"Введите фразу подтверждения","privacySubmit":"Отправить на проверку","privacyRefresh":"Обновить запросы","privacyEmpty":"Запросов о данных нет.","privacyPending":"Ожидает закрытой проверки","privacyCancelled":"Отменён; запись аудита сохранена","privacyReceipt":"Скачать квитанцию запроса","privacyCancel":"Отменить запрос","privacyCancelWarning":"Отменить ожидающий запрос? Запрос и запись аудита будут сохранены.","privacyCreated":"Запрос зарегистрирован для проверки. Данные не удалены, полный экспорт не создан.","privacyCancelDone":"Запрос отменён. Запись аудита сохранена.","privacyType":"Введите точно: ","privacyReceiptNote":"Квитанция содержит только сведения о запросе, а не данные продуктов.","privacy_mfa_required":"Добавьте аутентификатор, затем выйдите и войдите с ним перед этим запросом.","privacy_capacity":"Достигнут предел истории запросов. Их можно просмотреть или отменить. Обратитесь в поддержку для проверки срока хранения.","request_pending":"Запрос этого типа уже ожидает проверки. Обновите список.","idempotency_conflict":"Повтор относится к другому запросу. Обновите список перед отправкой.","invalid_revision":"Запрос изменился. Обновите статус.","not_found":"Этот запрос недоступен."});
Object.assign(copy.tg,{"privacyRequests":"Дархостҳои маълумоти шахсӣ","privacyScope":"Дархост мунтазири санҷиши хусусӣ мемонад. Фиристодан маълумотро ҳазф намекунад ва нусхаи пурра намесозад. Фарогирии маҳсулот, сабтҳои шартнома ва маҳдудиятҳои ҳуқуқӣ бояд санҷида шаванд.","privacyAssurance":"Барои фиристодан, бекор кардан ё гирифтани расид дар панҷ дақиқаи охир бо тасдиқкунанда ворид шавед.","privacyKind":"Навъи дархост","privacyExport":"Дархости нусхаи маълумот","privacyErasure":"Дархости ҳазфи ҳисоб","privacyProducts":"Маҳсулот барои санҷиш","privacyAccount":"Шахсият ва амнияти Account","privacyStudio":"Маълумоти Studio ва моликияти муштарак","privacyOrders":"Фармоишҳо ва сабтҳои шартнома","privacyProcessors":"Коркардкунандаҳо ва нусхаҳои эҳтиётӣ","privacyConfirmation":"Ибораи тасдиқро ворид кунед","privacySubmit":"Барои санҷиш фиристодан","privacyRefresh":"Нав кардани дархостҳо","privacyEmpty":"Дархости маълумоти шахсӣ нест.","privacyPending":"Мунтазири санҷиши хусусӣ","privacyCancelled":"Бекор шуд; сабти аудит нигоҳ дошта шуд","privacyReceipt":"Боргирии расиди дархост","privacyCancel":"Бекор кардани дархост","privacyCancelWarning":"Дархости дар интизориро бекор мекунед? Дархост ва сабти аудит нигоҳ дошта мешаванд.","privacyCreated":"Дархост барои санҷиш сабт шуд. Маълумот ҳазф нашуд ва нусхаи пурра сохта нашуд.","privacyCancelDone":"Дархост бекор шуд. Сабти аудит боқӣ мемонад.","privacyType":"Айнан ворид кунед: ","privacyReceiptNote":"Расид танҳо маълумоти дархостро дар бар мегирад, на маълумоти маҳсулотро.","privacy_mfa_required":"Тасдиқкунандаро илова кунед, сипас бароед ва бо он аз нав ворид шавед.","privacy_capacity":"Ҳадди таърихи дархостҳо расид. Дидани онҳо ва бекор кардан ҳанӯз мумкин аст. Барои санҷиши муҳлати нигоҳдорӣ ба дастгирӣ муроҷиат кунед.","request_pending":"Дархости ин навъ аллакай мунтазири санҷиш аст. Рӯйхатро нав кунед.","idempotency_conflict":"Ин такрор ба дархости дигар тааллуқ дорад. Пеш аз фиристодан рӯйхатро нав кунед.","invalid_revision":"Дархост тағйир ёфт. Ҳолатро нав кунед.","not_found":"Ин дархост дастнорас аст."});
Object.assign(copy.en,{"recoveryEmail":"Lost authenticator","recoveryRequest":"Verify email and continue","recoveryTitle":"Lost authenticator review","recoveryNotice":"Email control only. This request cannot remove MFA, change a password or grant access. Every submission, status check and cancellation needs a new email code. Private review is not yet an activated support service.","recoveryAction":"Request action","recoveryCreate":"Request private review","recoveryStatus":"Check latest request","recoveryCancel":"Cancel pending request","recoveryNewCode":"Request a new email code","recoveryReceipt":"Review request receipt","recoveryPending":"Waiting for private review; access is unchanged.","recoveryCancelled":"Request cancelled; audit record retained.","recoveryEmpty":"No request is recorded.","recoveryCodeNotice":"If the address is eligible, a recovery email code will arrive. Use it here only to record or check a request; it does not restore access.","recovery_proof_required":"This code cannot authorize a lost-authenticator request. Request a fresh code for a confirmed account with an enrolled authenticator.","recovery_pending":"A request is already pending. Request a new email code and choose Check latest request.","recovery_capacity":"The retained request history is full. Checking and cancelling the latest request remain available; retention requires private review."});
Object.assign(copy.ru,{"recoveryEmail":"Потерян аутентификатор","recoveryRequest":"Проверить почту и продолжить","recoveryTitle":"Проверка запроса об аутентификаторе","recoveryNotice":"Подтверждается только доступ к почте. Запрос не снимает MFA, не меняет пароль и не даёт доступ. Для каждой отправки, проверки статуса и отмены нужен новый код из письма. Служба закрытой проверки ещё не активирована.","recoveryAction":"Действие с запросом","recoveryCreate":"Запросить закрытую проверку","recoveryStatus":"Проверить последний запрос","recoveryCancel":"Отменить ожидающий запрос","recoveryNewCode":"Запросить новый код из письма","recoveryReceipt":"Квитанция запроса","recoveryPending":"Ожидает закрытой проверки; доступ не изменён.","recoveryCancelled":"Запрос отменён; запись аудита сохранена.","recoveryEmpty":"Запрос не зарегистрирован.","recoveryCodeNotice":"Если адрес подходит, придёт код восстановления. Здесь он нужен только для регистрации или проверки запроса и не восстанавливает доступ.","recovery_proof_required":"Этот код не подходит для запроса о потерянном аутентификаторе. Запросите новый код для подтверждённого аккаунта с подключённым аутентификатором.","recovery_pending":"Запрос уже ожидает проверки. Запросите новый код и выберите проверку последнего запроса.","recovery_capacity":"История запросов заполнена. Последний запрос можно проверить или отменить; срок хранения требует закрытой проверки."});
Object.assign(copy.tg,{"recoveryEmail":"Тасдиқкунанда гум шудааст","recoveryRequest":"Тасдиқи почта ва идома","recoveryTitle":"Санҷиши дархости тасдиқкунанда","recoveryNotice":"Танҳо дастрасӣ ба почта тасдиқ мешавад. Дархост MFA-ро намебардорад, паролро иваз намекунад ва дастрасӣ намедиҳад. Барои ҳар фиристодан, санҷиши ҳолат ва бекоркунӣ рамзи нави почта лозим аст. Хизматрасонии санҷиши хусусӣ ҳанӯз фаъол нест.","recoveryAction":"Амали дархост","recoveryCreate":"Дархости санҷиши хусусӣ","recoveryStatus":"Санҷиши дархости охирин","recoveryCancel":"Бекор кардани дархости мунтазир","recoveryNewCode":"Дархости рамзи нави почта","recoveryReceipt":"Расиди дархост","recoveryPending":"Мунтазири санҷиши хусусӣ; дастрасӣ тағйир наёфт.","recoveryCancelled":"Дархост бекор шуд; сабти аудит боқӣ монд.","recoveryEmpty":"Дархост сабт нашудааст.","recoveryCodeNotice":"Агар суроға мувофиқ бошад, рамзи барқароркунӣ меояд. Ин ҷо он танҳо барои сабт ё санҷиши дархост аст ва дастрасиро барқарор намекунад.","recovery_proof_required":"Ин рамз барои дархости тасдиқкунандаи гумшуда мувофиқ нест. Барои ҳисоби тасдиқшуда бо тасдиқкунандаи фаъол рамзи нав дархост кунед.","recovery_pending":"Дархост аллакай мунтазири санҷиш аст. Рамзи нав дархост кунед ва санҷиши дархости охиринро интихоб намоед.","recovery_capacity":"Таърихи дархостҳо пур шудааст. Дидан ва бекор кардани дархости охирин мумкин аст; муҳлати нигоҳдорӣ бояд хусусӣ санҷида шавад."});
let recoveryRow=null,recoveryKey=null,recoveryEmail="",recoveryEpoch=0,recoveryVisible=true;
const recoveryEnabled=document.body.dataset.recoveryRequests==="true";
let privacyRows=[],privacyRetry=null,privacyDownloads=new Set(),privacyGeneration=0,privacySuspended=false;
let logoutPending=false;
let lang="en",message="",captcha="",widget=null,busy=false,mode="login";
const emailEnabled=document.body.dataset.emailOps==="true";
const accountEndpoints=Object.freeze({login:"/api/session/login",signup:"/api/session/signup",recover:"/api/session/recover",confirm:"/api/session/confirm",reset:"/api/session/reset",recoveryEmail:"/api/session/recover",recoveryRequest:"/api/session/recovery-request"});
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
 if(!["login","signup","recover","confirm","reset","recoveryEmail","recoveryRequest"].includes(next)||(!emailEnabled&&next!=="login")||(next.startsWith("recovery")&&!recoveryEnabled))return;
 recoveryEpoch++;if(!next.startsWith("recovery"))clearRecovery();
 mode=next;$("codes").open=false;
 for(const button of document.querySelectorAll("[data-mode]"))button.setAttribute("aria-pressed",String(button.dataset.mode===next));
 $("factor").hidden=true;$("factor").replaceChildren();const form=$("login"),password=form.elements.password,otp=form.elements.otp,mfa=form.elements.mfaCode;
 password.value="";otp.value="";mfa.value="";
 password.required=["login","signup","reset"].includes(next);$("password-field").hidden=!password.required;
 password.autocomplete=next==="login"?"current-password":"new-password";
 password.minLength=next==="login"?0:12;
 otp.required=["confirm","reset","recoveryRequest"].includes(next);$("email-otp-field").hidden=!otp.required;
 $("mfa-field").hidden=next!=="reset";mfa.required=false;
 $("recovery-controls").hidden=next!=="recoveryRequest";$("recovery-intro").hidden=next!=="recoveryEmail";recoveryHint();
 $("submit").dataset.i=next==="login"?"signIn":next==="recoveryEmail"?"recoveryNewCode":next;$("submit").textContent=copy[lang][$("submit").dataset.i];
 status();reset();
}
for(const button of document.querySelectorAll("[data-mode]"))button.addEventListener("click",()=>{if(!busy){setMode(button.dataset.mode);$("login").elements.email.focus();}});

Object.assign(copy.en,{consentUnavailable:"This sign-in request is no longer available. Return to the app and start sign-in again, or stay in VEYROST Account.",stayInAccount:"Stay in VEYROST Account"});
Object.assign(copy.ru,{consentUnavailable:"Этот запрос на вход больше недоступен. Вернитесь в приложение и начните вход заново или останьтесь в VEYROST Account.",stayInAccount:"Остаться в VEYROST Account"});
Object.assign(copy.tg,{consentUnavailable:"Ин дархости воридшавӣ дигар дастрас нест. Ба барнома баргардед ва воридшавиро аз нав оғоз кунед, ё дар VEYROST Account бимонед.",stayInAccount:"Дар VEYROST Account мондан"});
function status(key=""){message=key;$("status").textContent=copy[lang][key]||copy[lang].unavailable;if(!key)$("status").textContent="";
 $("consent-home").hidden=key!=="consentUnavailable";}
const unavailableConsentStatus=statusCode=>[400,403,404].includes(statusCode);
function language(){lang=Object.hasOwn(copy,$("language").value)?$("language").value:"en";document.documentElement.lang=lang;for(const el of document.querySelectorAll("[data-i]"))el.textContent=copy[lang][el.dataset.i];$("expires").textContent=copy[lang][refreshable?"renewableExpiry":"expires"];status(message);renderPrivacy();privacyHint();renderRecovery();recoveryHint();renderConsent();}
$("language").addEventListener("change",language);
function ready(){
 // Finish cookie rotation or a pending account operation before revoking the session.
 if(logoutPending&&!busy){void finishLogout();return;}
 privacyReady();
 $("submit").disabled=busy||!captcha;
 $("change-submit").disabled=busy||!changeCaptcha;
 for(const el of document.querySelectorAll("[data-provider]"))el.disabled=busy||!captcha;
 $("login").setAttribute("aria-busy",String(busy));
 $("signed").setAttribute("aria-busy",String(busy));
}
function reset(){captcha="";if(widget!==null)try{window.turnstile.reset(widget);}catch{}ready();}
function captchaInit(attempt=0){if(widget!==null)return;if(!window.turnstile?.render){if(attempt<80)setTimeout(()=>captchaInit(attempt+1),250);else status("unavailable");return;}try{widget=window.turnstile.render("#captcha",{sitekey:$("captcha").dataset.sitekey,size:$("login").clientWidth<300?"compact":"flexible",callback:token=>{captcha=token;ready();},"expired-callback":()=>{captcha="";ready();},"error-callback":()=>{captcha="";ready();status("captcha");}});}catch{status("unavailable");}}
async function call(path,body){const r=await fetch(path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});return {status:r.status,data:await r.json()};}
function showUser(data){clearRecovery();$("recovery-controls").hidden=true;$("recovery-intro").hidden=true;$("privacy-requests").hidden=document.body.dataset.privacy!=="true";if(!scheduleExpiry(data.expiresIn,data.refreshable))return;if(activeSubject!==data.user.id){clearSecurity();activeSubject=data.user.id;}$("codes").hidden=true;$("credentials").hidden=!emailEnabled;$("permissions").hidden=flags.sso!=="true";
 step=false;$("mfa-field").hidden=true;$("login").elements.mfaCode.required=false;$("login").elements.mfaCode.value="";$("email-actions").hidden=true;$("identity").textContent=data.user.email;$("login").hidden=true;$("signed").hidden=false;$("providers").hidden=true;$("step").hidden=true;$("enroll").hidden=!totp;status();if(authorizationId)void inspect(data.user.id);}
function showLogin(){ clearExpiry();clearSecurity();$("codes").hidden=!emailEnabled;$("providers").hidden=!oauthEnabled;$("step").hidden=!step;$("other-confirmation").hidden=true;$("identity").textContent="";$("signed").hidden=true;$("login").hidden=false;$("email-actions").hidden=!emailEnabled;$("lost-factor-mode").hidden=!recoveryEnabled;setMode("login");captchaInit();reset();}
async function load(){if(busy)return;busy=true;$("retry").hidden=true;status("loading");try{const r=await call("/api/session");if(r.status===200&&r.data.authenticated)showUser(r.data);else if(r.status===401||r.status===403){showLogin();status(r.status===403?"additional_verification_required":"");}else throw Error();}catch{clearExpiry();clearSecurity();$("identity").textContent="";$("signed").hidden=true;$("login").hidden=true;$("email-actions").hidden=true;$("providers").hidden=true;$("step").hidden=true;$("other-confirmation").hidden=true;status("unavailable");$("retry").hidden=false;}finally{busy=false;ready();}}
$("retry").addEventListener("click",load);
$("login").addEventListener("submit",async e=>{
 e.preventDefault();if(busy||!captcha)return;busy=true;ready();
 const form=e.currentTarget,selected=mode,epoch=recoveryEpoch,email=form.elements.email.value,password=form.elements.password.value,mfaCode=form.elements.mfaCode.value,otp=form.elements.otp.value;
 form.elements.password.value="";form.elements.mfaCode.value="";form.elements.otp.value="";
 try{
  let payload={email,password,captchaToken:captcha,mfaCode,otp,factorId:$("factor").value};
  if(selected==="recoveryRequest"){
   const operation=$("recovery-operation").value,confirmation=form.elements.recoveryConfirmation.value;
   if(operation==="cancel"&&!recoveryRow){status("recovery_proof_required");return;}
   if(operation==="create"&&!recoveryKey)recoveryKey=crypto.randomUUID();
   const request=operation==="status"?{operation}:operation==="create"?{operation,idempotencyKey:recoveryKey,confirmation}:{operation,id:recoveryRow.id,revision:recoveryRow.revision,confirmation};
   payload={email,otp,captchaToken:captcha,request};form.elements.recoveryConfirmation.value="";
  }
  const r=await call(accountEndpoints[selected],payload);
  if(selected.startsWith("recovery")&&(!recoveryVisible||epoch!==recoveryEpoch||email.toLowerCase()!==form.elements.email.value.toLowerCase()))return;
  if(selected==="recoveryRequest"&&r.status===200){
   if(r.data.scope!=="registered_email_request_only"||r.data.execution!=="private_review_required"||!Object.hasOwn(r.data,"request"))throw Error();
   recoveryEmail=email.toLowerCase();recoveryRow=r.data.request;
   if(recoveryRow&&(!["pending_review","cancelled"].includes(recoveryRow.status)||typeof recoveryRow.id!=="string"))throw Error();
   if(recoveryRow?.status==="cancelled")recoveryKey=null;
   renderRecovery();recoveryHint();status(recoveryRow?recoveryRow.status==="cancelled"?"recoveryCancelled":"recoveryPending":"recoveryEmpty");
  }
  else if(selected==="recoveryEmail"&&r.status===202&&r.data.accepted){setMode("recoveryRequest");status("recoveryCodeNotice");}
  else if(selected==="login"&&r.status===200&&r.data.authenticated)showUser(r.data);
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
 }catch{if(!selected.startsWith("recovery")||recoveryVisible&&epoch===recoveryEpoch)status("unavailable");}finally{busy=false;reset();}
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
Object.assign(copy.en,{studioMfaEnroll:"Studio needs an authenticator. Choose Add authenticator here, then sign in again with its code. If the request expires, start sign-in again from Studio.",studioMfaReauthenticate:"Sign out and sign in again with a fresh authenticator code before approving Studio. If the request expires, restart it from Studio.",studioMfaUnavailable:"Studio approval isn't available with this Account setup."});
Object.assign(copy.ru,{studioMfaEnroll:"Для Studio нужен аутентификатор. Здесь нажмите «Добавить аутентификатор», затем войдите снова с его кодом. Если запрос истечёт, начните вход заново в Studio.",studioMfaReauthenticate:"Выйдите и войдите снова с новым кодом аутентификатора, прежде чем разрешить доступ Studio. Если запрос истечёт, начните вход заново в Studio.",studioMfaUnavailable:"В этой конфигурации Account нельзя разрешить доступ Studio."});
Object.assign(copy.tg,{studioMfaEnroll:"Барои Studio барномаи тасдиқкунанда лозим аст. «Иловаи тасдиқкунанда»-ро пахш кунед ва бо рамзи он аз нав ворид шавед. Агар муҳлати дархост гузашт, воридшавиро аз Studio аз нав оғоз кунед.",studioMfaReauthenticate:"Пеш аз иҷозат додан ба Studio, аз ҳисоб бароед ва бо рамзи нави тасдиқкунанда аз нав ворид шавед. Агар муҳлати дархост гузашт, аз Studio аз нав оғоз кунед.",studioMfaUnavailable:"Бо ин танзимоти Account ба Studio иҷозат додан мумкин нест."});
const flags=document.body.dataset,totp=flags.totp==="true",oauthEnabled=flags.oauth==="true";
const query=new URLSearchParams(location.search);
const authorizationId=flags.sso==="true"&&query.get("authorization_id");
let step=oauthEnabled&&query.get("mfa")==="1",pendingId,subject,securityGeneration=0,activeSubject=null;
let consentView=null,consentGeneration=0;
function renderConsent(){
 const view=consentView;
 $("consent").hidden=!view;
 $("approve").disabled=!view||view.hint!=="";
 $("details").textContent=view?[copy[lang].grantPrompt,view.host,scopeLabels(view.scopes),view.hint?copy[lang][view.hint]:""].filter(Boolean).join(" · "):"";
}
function clearConsent(){consentGeneration++;consentView=null;renderConsent();}
function clearSecurity(){
 clearPrivacy();
 securityGeneration++;activeSubject=null;
 for(const id of ["credentials","profile","permissions","codes","personal-data"])$(id).open=false;
 $("edit-profile").reset();$("change-password").reset();$("grants").replaceChildren();$("codes").hidden=true;
 clearChangeCaptcha();
 $("list").replaceChildren();$("secret").textContent="";$("setup").hidden=true;
 $("setup").reset();$("step").reset();clearConsent();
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
  else if(action==="consent"&&unavailableConsentStatus(r.status)){clearConsent();status("consentUnavailable");}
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
 clearConsent();
 const generation=securityGeneration, probe=consentGeneration;
 const current=()=>$("signed").hidden===false&&generation===securityGeneration&&probe===consentGeneration&&activeSubject===id;
 try{
  const r=await call("/api/session/consent",{authorizationId,action:"inspect"});
  if(!current())return;
  if(r.status===403&&r.data.error==="reauthentication_required"){status(r.data.error);return;}
  if(unavailableConsentStatus(r.status)){status("consentUnavailable");return;}
  if(r.status!==200)throw Error();
  const target=new URL(r.data.redirect);
  let hint="";
  if(target.origin+target.pathname==="https://studio.veyrost.com/auth/callback"&&r.data.studioMfa!=="ready"){
   hint=r.data.studioMfa==="enroll"?"studioMfaEnroll":r.data.studioMfa==="reauthenticate"?"studioMfaReauthenticate":"studioMfaUnavailable";
  }
  subject=id;consentView={host:target.hostname,scopes:r.data.scopes,hint};renderConsent();
 }catch{if(current())status("unavailable");}
}
for(const action of ["approve","deny"])$(action).onclick=()=>{
 if(!consentView||action==="approve"&&consentView.hint)return;
 return perform("consent",{authorizationId,subject,action},data=>location.assign(data.url));
};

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

function privacyReady(){
 for(const el of $("privacy-request").querySelectorAll("input,select,button"))el.disabled=busy;
 $("privacy-products").disabled=busy||$("privacy-kind").value==="erasure";
 $("privacy-refresh").disabled=busy;
 for(const el of $("privacy-list").querySelectorAll("button"))el.disabled=busy;
}
function privacyHint(){
 const erasure=$("privacy-kind").value==="erasure";
 $("privacy-confirm-hint").textContent=copy[lang].privacyType+(erasure?"REQUEST ERASURE":"REQUEST EXPORT");
 $("privacy-request").elements.confirmation.pattern=erasure?"REQUEST ERASURE":"REQUEST EXPORT";
 privacyReady();
}
function clearPrivacy(){
 privacyGeneration++;
 privacyRows=[];privacyRetry=null;
 for(const url of privacyDownloads)URL.revokeObjectURL(url);
 privacyDownloads.clear();
 $("privacy-request").reset();$("privacy-list").replaceChildren();
}
function requestLabel(row){return copy[lang][row.kind==="erasure"?"privacyErasure":"privacyExport"]+" · "+copy[lang][row.status==="pending_review"?"privacyPending":"privacyCancelled"]+" · "+new Date(row.updatedAt).toLocaleString(lang);}
function renderPrivacy(){
 const list=$("privacy-list");list.replaceChildren();
 if(!privacyRows.length){list.textContent=copy[lang].privacyEmpty;return;}
 for(const row of privacyRows){
  const item=document.createElement("section"),label=document.createElement("p"),id=document.createElement("small");
  label.textContent=requestLabel(row);id.textContent=row.id;item.append(label,id);
  const receipt=document.createElement("button");receipt.type="button";receipt.textContent=copy[lang].privacyReceipt;receipt.setAttribute("aria-label",copy[lang].privacyReceipt+" · "+row.id);
  receipt.onclick=()=>privacyAction({operation:"receipt",id:row.id},data=>{
   if(data.receipt?.scope!=="request_metadata_only"||data.receipt.subject!==activeSubject||data.receipt.request?.id!==row.id)return;
   const url=URL.createObjectURL(new Blob([JSON.stringify(data.receipt,null,2)],{type:"application/json"}));
   privacyDownloads.add(url);const link=document.createElement("a");link.href=url;link.download="veyrost-privacy-"+row.id+".json";
   try{link.click();}finally{setTimeout(()=>{URL.revokeObjectURL(url);privacyDownloads.delete(url);},1000);}
   status("privacyReceiptNote");
  });
  item.append(receipt);
  if(row.status==="pending_review"){
   const cancel=document.createElement("button");cancel.type="button";cancel.textContent=copy[lang].privacyCancel;cancel.setAttribute("aria-label",copy[lang].privacyCancel+" · "+row.id);
   cancel.onclick=()=>{if(!busy&&confirm(copy[lang].privacyCancelWarning))privacyAction({operation:"cancel",id:row.id,revision:row.revision,confirmation:"CANCEL REQUEST"},data=>{upsertPrivacy(data.request);status("privacyCancelDone");});};
   item.append(cancel);
  }
  list.append(item);
 }
 privacyReady();
}
function upsertPrivacy(row){
 if(!row||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(row.id)||!["erasure","export"].includes(row.kind)||!["pending_review","cancelled"].includes(row.status))return;
 privacyRows=[row,...privacyRows.filter(item=>item.id!==row.id)].slice(0,100);renderPrivacy();
}
function privacyAction(input,success){
 if(privacySuspended||document.body.dataset.privacy!=="true"||!activeSubject||$("signed").hidden||busy)return;
 const owner=activeSubject,generation=securityGeneration,epoch=privacyGeneration;
 void perform("privacy",input,data=>{
  if(privacySuspended||epoch!==privacyGeneration||generation!==securityGeneration||owner!==activeSubject||data.subject!==owner||$("signed").hidden)return;
  success(data);
 });
}
function refreshPrivacy(){privacyAction({operation:"list"},data=>{
 if(!Array.isArray(data.requests)||data.requests.length>100)return;
 privacyRows=[];for(const row of [...data.requests].reverse())upsertPrivacy(row);renderPrivacy();
});}
$("personal-data").ontoggle=()=>{if($("personal-data").open&&document.body.dataset.privacy==="true")refreshPrivacy();};
$("privacy-refresh").onclick=refreshPrivacy;
$("privacy-kind").onchange=()=>{
 if($("privacy-kind").value==="erasure")for(const box of $("privacy-products").querySelectorAll("input"))box.checked=true;
 privacyRetry=null;$("privacy-request").elements.confirmation.value="";privacyHint();
};
$("privacy-request").onsubmit=e=>{
 e.preventDefault();if(busy)return;
 const form=e.currentTarget,kind=form.elements.kind.value;
 const chosen=[...$("privacy-products").querySelectorAll("input:checked")].map(box=>box.value).sort();
 if(!chosen.length){status("invalid_request");return;}
 const payload={operation:"create",kind,products:chosen,confirmation:form.elements.confirmation.value};
 const fingerprint=JSON.stringify(payload);
 if(!privacyRetry||privacyRetry.fingerprint!==fingerprint)privacyRetry={fingerprint,key:crypto.randomUUID()};
 privacyAction({...payload,idempotencyKey:privacyRetry.key},data=>{
  upsertPrivacy(data.request);privacyRetry=null;form.elements.confirmation.value="";status(data.request?.status==="cancelled"?"privacyCancelDone":"privacyCreated");
 });
};
window.addEventListener("pagehide",()=>{privacySuspended=true;clearPrivacy();});
window.addEventListener("pageshow",()=>{privacySuspended=false;});

language();void load();

function clearRecovery(){
 recoveryEpoch++;recoveryRow=null;recoveryKey=null;recoveryEmail="";
 $("recovery-result").replaceChildren();$("recovery-receipt").hidden=true;
 $("login").elements.recoveryConfirmation.value="";
 $("recovery-operation").value="create";$("recovery-operation").querySelector('[value="cancel"]').disabled=true;
}
function recoveryHint(){
 const operation=$("recovery-operation").value,field=$("login").elements.recoveryConfirmation;
 field.required=mode==="recoveryRequest"&&operation!=="status";
 $("recovery-confirm-field").hidden=operation==="status";
 $("recovery-phrase").textContent=operation==="status"?"":copy[lang].privacyType+(operation==="cancel"?"CANCEL REQUEST":"REQUEST REVIEW");
 $("recovery-operation").querySelector('[value="cancel"]').disabled=!recoveryRow||recoveryRow.status!=="pending_review";
}
function renderRecovery(){
 const result=$("recovery-result");result.replaceChildren();
 if(!recoveryRow||!recoveryVisible){$("recovery-receipt").hidden=true;return;}
 $("recovery-receipt").hidden=false;
 const status=document.createElement("p"),id=document.createElement("p"),date=document.createElement("p"),notice=document.createElement("p");
 status.textContent=copy[lang][recoveryRow.status==="pending_review"?"recoveryPending":"recoveryCancelled"];
 id.textContent=recoveryRow.id;date.textContent=new Date(recoveryRow.createdAt).toLocaleString(lang);notice.textContent=copy[lang].recoveryNotice;
 result.append(status,id,date,notice);
}
$("recovery-operation").addEventListener("change",()=>{recoveryEpoch++;$("login").elements.recoveryConfirmation.value="";recoveryHint();});
$("recovery-new-code").addEventListener("click",()=>{if(!busy)setMode("recoveryEmail");});
$("login").elements.email.addEventListener("input",()=>{if(recoveryEmail!==$("login").elements.email.value.toLowerCase()){clearRecovery();recoveryHint();}});
window.addEventListener("pagehide",()=>{recoveryVisible=false;clearRecovery();$("login").elements.otp.value="";});
window.addEventListener("pageshow",()=>{if(!recoveryVisible){recoveryVisible=true;if(mode.startsWith("recovery"))setMode("recoveryEmail");}});
