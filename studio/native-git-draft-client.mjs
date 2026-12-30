// This browser is an explicit private draft client. Only the backend creates
// canonical Git objects; no browser storage is a repository or session store.
export function draftClient(){
 const $=id=>document.getElementById(id),lang=$('language');
 const words={
  branchGateUnavailable:["Branch management is currently unavailable. The earlier result is still unconfirmed. Refresh service availability before checking its recorded outcome.","Управление ветками сейчас недоступно. Результат предыдущего действия ещё не подтверждён. Обновите доступность сервиса перед проверкой записанного результата.","Идоракунии шохаҳо ҳоло дастнорас аст. Натиҷаи амали пешина ҳанӯз тасдиқ нашудааст. Пеш аз санҷидани натиҷаи сабтшуда дастрасии хидматро нав кунед."],
  language:["Language","Язык","Забон"],
  branchManage:["Canonical branch management","Управление ветками Git","Идоракунии шохаҳои Git"],
  branchReady:["Load current branch state and your deletion receipts before choosing an action.","Загрузите актуальное состояние веток и свои записи удаления перед выбором действия.","Пеш аз интихоби амал ҳолати ҷории шохаҳо ва сабтҳои ҳазфи худро бор кунед."],
  branchLoad:["Refresh branch state","Обновить состояние веток","Нав кардани ҳолати шохаҳо"],
  branchRef:["Branch to manage","Ветка для управления","Шоха барои идоракунӣ"],
  branchRename:["Review branch rename","Проверить переименование ветки","Баррасии тағйири номи шоха"],
  branchDelete:["Review merged-branch deletion","Проверить удаление слитой ветки","Баррасии ҳазфи шохаи муттаҳидшуда"],
  branchRestore:["Restore recorded tip","Восстановить записанный коммит","Барқарор кардани commit-и сабтшуда"],
  branchName:["New name for this branch","Новое имя этой ветки","Номи нави ин шоха"],
  branchNameRules:["Use 1–48 lowercase Latin letters, digits, dots, underscores, hyphens or slashes. Git name and prefix rules also apply.","Используйте 1–48 строчных латинских букв, цифр, точек, подчёркиваний, дефисов или косых черт. Также действуют правила имён и префиксов Git.","Аз 1 то 48 ҳарфи хурди лотинӣ, рақам, нуқта, зерхат, тире ё аломати / истифода кунед. Қоидаҳои ном ва пешванди Git низ амал мекунанд."],
  branchTip:["Exact branch tip","Точный коммит ветки","Commit-и дақиқи шоха"],
  branchRevision:["Repository revision","Ревизия репозитория","Версияи репозиторий"],
  branchLimits:["This repository supports up to {refs} branch refs and {revisions} recorded repository changes. Each branch action uses one change; recovery records have a finite capacity.","Репозиторий поддерживает до {refs} ссылок на ветки и {revisions} записанных изменений. Каждое действие с веткой использует одно изменение; объём записей восстановления ограничен.","Ин репозиторий то {refs} пайванди шоха ва {revisions} тағйири сабтшударо дастгирӣ мекунад. Ҳар амали шоха як тағйирро истифода мекунад; ҳаҷми сабтҳои барқарорсозӣ маҳдуд аст."],
  branchRecoveryNote:["Deletion is allowed only when main already reaches this exact tip. A receipt can restore that tip while valid; reusing the name invalidates it. Keep a verified local Git bundle for independent recovery. No reflog or old bundle is retained by this feature.","Удаление разрешено, только если этот коммит уже достижим из main. Действующая запись позволяет вернуть именно его; повторное использование имени аннулирует запись. Для независимого восстановления храните проверенный локальный Git bundle. Эта функция не сохраняет reflog или старый bundle.","Ҳазф танҳо вақте иҷозат дорад, ки ин commit аллакай аз main дастрас бошад. Сабти эътиборнок маҳз ҳамин commit-ро барқарор мекунад; истифодаи дубораи ном сабтро беэътибор мекунад. Барои барқарорсозии мустақил Git bundle-и маҳаллии санҷидашударо нигоҳ доред. Ин имконият reflog ё bundle-и кӯҳнаро нигоҳ намедорад."],
  branchWriteRequired:["Current write permission is required for branch actions and private deletion receipts.","Для действий с ветками и приватных записей удаления требуется действующее право записи.","Барои амалҳои шоха ва сабтҳои хусусии ҳазф иҷозати ҷории навиштан лозим аст."],
  branchArchived:["This repository is archived. Branch changes are unavailable.","Репозиторий архивирован. Изменения веток недоступны.","Ин репозиторий бойгонӣ шудааст. Тағйири шохаҳо дастнорас аст."],
  branchProtected:["Main and protected branches cannot be renamed or deleted here. Protected destination names are also blocked.","Main и защищённые ветки нельзя переименовывать или удалять здесь. Защищённые имена назначения также запрещены.","Номи main ва шохаҳои муҳофизатшуда дар ин ҷо тағйир ё ҳазф намешавад. Номҳои муҳофизатшудаи мақсад низ манъанд."],
  branchOwnDraft:["You have a saved draft on this branch. Save or copy your work, then deliberately discard that draft before changing the branch. Other actors’ drafts and open reviews also block changes.","У вас есть сохранённый черновик этой ветки. Сохраните или скопируйте работу, затем явно удалите черновик перед изменением ветки. Черновики других участников и открытые запросы на проверку тоже блокируют изменения.","Шумо дар ин шоха лоиҳаи захирашуда доред. Корро захира ё нусхабардорӣ карда, пеш аз тағйири шоха он лоиҳаро огоҳона ҳазф кунед. Лоиҳаҳои дигарон ва дархостҳои кушодаи бозбинӣ низ тағйиротро манъ мекунанд."],
  branchUnsaved:["Your unsaved text is kept on this page. Save or copy it before confirming a branch change.","Несохранённый текст остаётся на странице. Сохраните или скопируйте его перед подтверждением изменения ветки.","Матни захиранашуда дар ин саҳифа нигоҳ дошта мешавад. Пеш аз тасдиқи тағйири шоха онро захира ё нусхабардорӣ кунед."],
  branchConfirm:["Confirm the pinned branch action","Подтвердите действие с выбранной версией ветки","Амали шохаро дар версияи интихобшуда тасдиқ кунед"],
  branchRenameExplain:["Rename {from} to {to} at the exact tip shown below. Drafts and reviews will not be retargeted.","Переименовать {from} в {to}, сохранив указанный ниже точный коммит. Черновики и запросы на проверку не будут перенаправлены.","Номи {from}-ро ба {to} бо нигоҳ доштани commit-и дақиқи зер иваз кунед. Лоиҳаҳо ва дархостҳои бозбинӣ ба номи нав гузаронида намешаванд."],
  branchDeleteExplain:["Delete only the ref {ref}. The server must prove that its exact tip is already merged into main. This does not erase commits or exported copies.","Удалить только ссылку {ref}. Сервер должен подтвердить, что её точный коммит уже включён в main. Коммиты и экспортированные копии не стираются.","Танҳо пайванди {ref}-ро ҳазф кунед. Сервер бояд исбот кунад, ки commit-и дақиқи он аллакай ба main дохил шудааст. Commit-ҳо ва нусхаҳои содиршуда пок намешаванд."],
  branchRestoreExplain:["Restore {ref} at the recorded old tip below, even if main has advanced. A reused name is never overwritten.","Восстановить {ref} на записанном ниже старом коммите, даже если main продвинулся. Повторно занятое имя не перезаписывается.","{ref}-ро ба commit-и кӯҳнаи сабтшудаи зер барқарор кунед, ҳатто агар main пеш рафта бошад. Номи аз нав истифодашуда рӯйнавис намешавад."],
  branchTypeName:["Type the branch name exactly to confirm","Введите точное имя ветки для подтверждения","Барои тасдиқ номи дақиқи шохаро ворид кунед"],
  branchAcknowledge:["I confirm this rename and its exact source and destination.","Подтверждаю это переименование с указанными исходным и новым именами.","Ин тағйири номро бо номи дақиқи манбаъ ва мақсад тасдиқ мекунам."],
  branchApply:["Apply confirmed branch action","Выполнить подтверждённое действие","Иҷрои амали тасдиқшудаи шоха"],
  branchCancel:["Cancel confirmation","Отменить подтверждение","Бекор кардани тасдиқ"],
  branchReceipts:["Your deletion receipts","Ваши записи удаления","Сабтҳои ҳазфи шумо"],
  branchNoReceipts:["No deletion receipt is available for your current identity in this repository.","Для вашей текущей личности в этом репозитории нет записей удаления.","Барои шахсияти ҷории шумо дар ин репозиторий сабти ҳазф нест."],
  branchReceiptUsed:["Already restored; this receipt cannot be used again.","Уже восстановлено; запись нельзя использовать повторно.","Аллакай барқарор шудааст; ин сабт дубора истифода намешавад."],
  branchReceiptInvalid:["This receipt is invalid because its branch name was reused.","Запись недействительна: имя ветки использовалось повторно.","Ин сабт беэътибор аст, зеро номи шоха дубора истифода шудааст."],
  branchReceiptOccupied:["The branch name is currently in use. Restore cannot overwrite it.","Имя ветки сейчас занято. Восстановление не может его перезаписать.","Номи шоха ҳоло истифода мешавад. Барқарорсозӣ онро рӯйнавис намекунад."],
  branchDeletedAt:["Deleted","Удалено","Ҳазф шудааст"],
  branchRestoredAt:["Restored","Восстановлено","Барқарор шудааст"],
  branchRefreshFirst:["Refresh branch state before confirming another action. Existing draft text is retained.","Обновите состояние веток перед подтверждением другого действия. Текст черновика сохраняется.","Пеш аз тасдиқи амали дигар ҳолати шохаҳоро нав кунед. Матни лоиҳа нигоҳ дошта мешавад."],
  branchWorking:["The branch request is in progress. Keep this page open to check its outcome.","Запрос ветки выполняется. Оставьте страницу открытой, чтобы проверить результат.","Дархости шоха иҷро шуда истодааст. Барои санҷидани натиҷа ин саҳифаро кушода нигоҳ доред."],
  branchUnconfirmed:["The result is unconfirmed. The server may still be working. Refresh the recorded outcome or explicitly retry the original action; another branch action stays blocked until this is resolved.","Результат не подтверждён. Сервер ещё может выполнять действие. Обновите записанный результат или явно повторите исходное действие; другое действие с веткой заблокировано до разрешения ситуации.","Натиҷа тасдиқ нашудааст. Сервер ҳанӯз метавонад амалро иҷро кунад. Натиҷаи сабтшударо нав кунед ё амали аслиро ошкоро такрор намоед; то ҳал шудани ҳолат амали дигари шоха манъ мемонад."],
  branchLookup:["Refresh original action outcome","Обновить результат исходного действия","Нав кардани натиҷаи амали аслӣ"],
  branchRetryAck:["Retry the original action and check its result. Its source branch, commit and destination stay unchanged.","Повторить исходное действие и проверить результат. Исходная ветка, коммит и назначение останутся прежними.","Амали аслиро такрор карда, натиҷаро санҷед. Шохаи манбаъ, commit ва мақсад бетағйир мемонанд."],
  branchRetry:["Retry original action","Повторить исходное действие","Такрори амали аслӣ"],
  branchSuperseded:["The repository changed before this request was recorded. The original action can no longer be applied. Review the refreshed state; this is not a success confirmation.","Репозиторий изменился до записи этого запроса. Исходное действие больше нельзя применить. Проверьте обновлённое состояние; это не подтверждение успеха.","Репозиторий пеш аз сабт шудани ин дархост тағйир ёфт. Амали аслӣ дигар татбиқ шуда наметавонад. Ҳолати навро санҷед; ин тасдиқи муваффақият нест."],
  branchDoneRename:["Branch rename is recorded.","Переименование ветки записано.","Тағйири номи шоха сабт шуд."],
  branchDoneDelete:["Merged-branch deletion is recorded. Its exact-tip receipt is available below.","Удаление слитой ветки записано. Запись с точным коммитом доступна ниже.","Ҳазфи шохаи муттаҳидшуда сабт шуд. Сабти commit-и дақиқи он дар зер дастрас аст."],
  branchDoneRestore:["The branch was restored at its recorded old tip.","Ветка восстановлена на записанном старом коммите.","Шоха ба commit-и кӯҳнаи сабтшуда барқарор шуд."],
  branchConflict:["The repository or branch changed. Refresh current state and review a new confirmation; this request was rejected.","Репозиторий или ветка изменились. Обновите состояние и проверьте новое подтверждение; этот запрос отклонён.","Репозиторий ё шоха тағйир ёфт. Ҳолатро нав карда, тасдиқи навро баррасӣ кунед; ин дархост рад шуд."],
  branchUnmerged:["Deletion is blocked: the exact tip is not fully reachable from main. Keep the branch or complete a reviewed merge first. Forced deletion is unavailable.","Удаление запрещено: точный коммит не полностью достижим из main. Сохраните ветку или сначала завершите проверенное слияние. Принудительное удаление недоступно.","Ҳазф манъ аст: commit-и дақиқ аз main пурра дастрас нест. Шохаро нигоҳ доред ё аввал муттаҳидсозии бозбинишударо анҷом диҳед. Ҳазфи маҷбурӣ дастнорас аст."],
  branchDraftBlocked:["An active private draft blocks this action, even if empty or already committed. Preserve its work, then deliberately discard your draft or ask collaborators to close theirs. No draft is closed automatically.","Активный приватный черновик блокирует действие, даже если он пуст или уже зафиксирован. Сохраните работу, затем явно удалите свой черновик или попросите коллег закрыть свои. Черновики не закрываются автоматически.","Лоиҳаи хусусии фаъол амалро манъ мекунад, ҳатто агар холӣ бошад ё commit шуда бошад. Корро нигоҳ дошта, лоиҳаи худро огоҳона ҳазф кунед ё аз ҳамкорон хоҳиш кунед, ки лоиҳаи худро банданд. Ягон лоиҳа худкор баста намешавад."],
  branchReviewBlocked:["An open or approved source review blocks this branch change. Resolve that review deliberately before retrying.","Открытый или одобренный запрос на проверку исходной ветки блокирует изменение. Сначала явно завершите его обработку.","Дархости кушода ё тасдиқшудаи бозбинии шохаи манбаъ тағйиротро манъ мекунад. Аввал он бозбиниро огоҳона анҷом диҳед."],
  branchNameTaken:["That branch name or a conflicting prefix already exists. Choose another name and refresh state.","Имя ветки или конфликтующий префикс уже существует. Выберите другое имя и обновите состояние.","Ин номи шоха ё пешванди ба он мухолиф аллакай мавҷуд аст. Номи дигар интихоб карда, ҳолатро нав кунед."],
  branchReceiptBlocked:["The receipt is no longer valid for restore. Refresh the receipt history; no branch was overwritten.","Запись больше не пригодна для восстановления. Обновите историю записей; ни одна ветка не перезаписана.","Ин сабт дигар барои барқарорсозӣ эътибор надорад. Таърихи сабтҳоро нав кунед; ягон шоха рӯйнавис нашуд."],
  branchInvalid:["Check the branch name and exact confirmation. The request was rejected.","Проверьте имя ветки и точное подтверждение. Запрос отклонён.","Номи шоха ва тасдиқи дақиқро санҷед. Дархост рад шуд."],
  branchCapacity:["A branch, repository-history or recovery-record limit was reached. Keep a local bundle and review the repository limits; forced cleanup is unavailable.","Достигнут предел веток, истории репозитория или записей восстановления. Сохраните локальный bundle и проверьте ограничения; принудительная очистка недоступна.","Ҳадди шохаҳо, таърихи репозиторий ё сабтҳои барқарорсозӣ расид. Bundle-и маҳаллиро нигоҳ дошта, ҳудудҳоро санҷед; тозакунии маҷбурӣ дастнорас аст."],
  branchBusy:["The branch service is busy. Refresh state before another deliberate request.","Сервис веток занят. Обновите состояние перед следующим осознанным запросом.","Хидмати шохаҳо банд аст. Пеш аз дархости огоҳонаи дигар ҳолатро нав кунед."],
  branchUnavailable:["Branch state could not be verified. Existing local draft text is retained while your identity remains authorized. Refresh before making changes.","Состояние веток не удалось проверить. Локальный текст черновика сохраняется, пока ваша личность авторизована. Обновите состояние перед изменениями.","Ҳолати шохаҳо санҷида нашуд. То вақте шахсияти шумо иҷозат дорад, матни маҳаллии лоиҳа нигоҳ дошта мешавад. Пеш аз тағйирот ҳолатро нав кунед."],
  branchBrowse:["Browse canonical files without changing a branch","Просмотреть файлы Git без изменения ветки","Дидани файлҳои Git бе тағйири шоха"],
  branchRecorded:["Recorded action","Записанное действие","Амали сабтшуда"],
  branchRefreshDone:["Current branch state and your receipt history are loaded.","Текущее состояние веток и ваши записи загружены.","Ҳолати ҷории шохаҳо ва таърихи сабтҳои шумо бор шуданд."],
 title:['Canonical Git editor','Редактор канонического Git','Муҳаррири Git-и аслӣ'],
 intro:['Private cloud drafts are separate from Git history. Save, stage and commit to an existing unprotected branch. Text editing is limited to16 KiB per file.','Приватные облачные черновики отделены от истории Git. Сохраните, подготовьте и зафиксируйте изменения в существующей незащищённой ветке. Текстовый файл — до16 КиБ.','Лоиҳаҳои хусусии абрӣ аз таърихи Git ҷудоанд. Тағйиротро захира, омода ва ба шохаи мавҷудаи муҳофизатнашуда commit кунед. Ҳаҷми файли матнӣ то16 КиБ аст.'],
 createBranch:['Create branch','Создать ветку','Эҷоди шоха'],baseBranch:['Source branch','Исходная ветка','Шохаи манбаъ'],branchName:['New branch name','Имя новой ветки','Номи шохаи нав'],
 repositories:['Repository','Репозиторий','Репозиторий'],branch:['Branch','Ветка','Шоха'],open:['Open private draft','Открыть приватный черновик','Кушодани лоиҳаи хусусӣ'],
 available:['Your saved drafts','Ваши сохранённые черновики','Лоиҳаҳои захирашудаи шумо'],none:['No saved draft.','Сохранённых черновиков нет.','Лоиҳаи захирашуда нест.'],
 noBranch:['Choose an unprotected branch or explicitly create one from a pinned existing branch.','Выберите незащищённую ветку или явно создайте её от выбранной существующей ветки.','Шохаи муҳофизатнашударо интихоб кунед ё онро аз шохаи интихобшудаи мавҷуда эҷод намоед.'],
 refresh:['Refresh repositories and drafts','Обновить репозитории и черновики','Нав кардани репозиторийҳо ва лоиҳаҳо'],
 saved:['Saved to your private draft.','Сохранено в вашем приватном черновике.','Дар лоиҳаи хусусии шумо захира шуд.'],
 working:['Working…','Выполняется…','Дар ҳоли иҷро…'],unsaved:['Unsaved edits. Autosave is pending.','Есть несохранённые изменения. Ожидается автосохранение.','Тағйироти захиранашуда мавҷуд аст. Захираи худкор интизор аст.'],
 busyError:['The backend is busy. Retry.','Сервер занят. Повторите.','Сервер банд аст. Такрор кунед.'],
 conflict:['The draft or branch changed. Your unsaved text is preserved on this page. Copy it before explicitly reloading.','Черновик или ветка изменились. Несохранённый текст оставлен на странице. Скопируйте его перед явной перезагрузкой.','Лоиҳа ё шоха тағйир ёфт. Матни захиранашуда дар ин саҳифа нигоҳ дошта шуд. Пеш аз бозборкунӣ онро нусхабардорӣ кунед.'],
 denied:['The live session or write permission is unavailable. Sign in again and refresh.','Активная сессия или право записи недоступны. Войдите снова и обновите.','Сессияи фаъол ё иҷозати навиштан дастнорас аст. Аз нав ворид шуда, навсозӣ кунед.'],
 invalid:['The file, path, staging selection or request is invalid. No Git update was published.','Файл, путь, подготовленные изменения или запрос недопустимы. Обновление Git не опубликовано.','Файл, роҳ, тағйироти омодашуда ё дархост нодуруст аст. Навсозии Git нашр нашуд.'],
 capacity:['A storage, file, history or audit limit was reached. Reduce the draft or discard it.','Достигнут предел файла, хранилища, истории или аудита. Уменьшите черновик или удалите его.','Ҳадди файл, захира, таърих ё аудит расид. Ҳаҷми лоиҳаро кам кунед ё онро ҳазф намоед.'],
 failed:['The operation could not be confirmed. Reload the saved draft before retrying a commit.','Операция не подтверждена. Перед повтором фиксации загрузите сохранённый черновик.','Амалиёт тасдиқ нашуд. Пеш аз такрори commit лоиҳаи захирашударо боз кунед.'],
 timeout:['The request timed out. Reload the saved draft to check its outcome.','Время ожидания истекло. Загрузите сохранённый черновик, чтобы проверить результат.','Муҳлати интизорӣ гузашт. Барои санҷидани натиҷа лоиҳаи захирашударо боз кунед.'],
 base:['Base commit','Базовый коммит','Commit-и асосӣ'],version:['Draft version','Версия черновика','Версияи лоиҳа'],
 stale:['The saved base is stale. Refresh pins only if this branch has not moved; otherwise copy changes and reopen deliberately.','Сохранённая база устарела. Обновите привязку, только если ветка не сдвинулась; иначе скопируйте изменения и откройте заново.','Асоси захирашуда кӯҳна шудааст. Танҳо агар шоха тағйир наёфта бошад, пайвандро нав кунед; вагарна тағйиротро нусхабардорӣ карда аз нав кушоед.'],
 reload:['Reload saved draft','Загрузить сохранённый черновик','Бозбор кардани лоиҳаи захирашуда'],confirmReload:['Discard unsaved edits when reloading','Удалить несохранённые изменения при загрузке','Ҳангоми бозборкунӣ тағйироти захиранашударо партофтан'],
 refreshPins:['Refresh unchanged branch pins','Обновить привязку неизменённой ветки','Нав кардани пайванди шохаи тағйирнаёфта'],
 save:['Save draft now','Сохранить черновик сейчас','Ҳоло захира кардани лоиҳа'],
 discard:['Discard private draft','Удалить приватный черновик','Ҳазфи лоиҳаи хусусӣ'],confirmDiscard:['Confirm discarding this draft; canonical Git is retained','Подтвердить удаление черновика; Git сохранится','Ҳазфи лоиҳаро тасдиқ кунед; Git нигоҳ дошта мешавад'],
 files:['Repository files','Файлы репозитория','Файлҳои репозиторий'],up:['Parent directory','Родительский каталог','Ҷузвдони болоӣ'],more:['More files','Ещё файлы','Файлҳои бештар'],
 editor:['File content','Содержимое файла','Мазмуни файл'],choose:['Select a file or create one.','Выберите или создайте файл.','Файлро интихоб ё эҷод кунед.'],
 readonly:['This file is read-only here. Binary and large files retain their original object IDs; a binary rename or removal can be staged.','Здесь файл доступен только для чтения. Двоичные и крупные файлы сохраняют исходные идентификаторы объектов; переименование или удаление можно подготовить.','Ин файл дар ин ҷо танҳо барои хондан аст. Файлҳои дуӣ ва калон ID-и аслии худро нигоҳ медоранд; тағйири ном ё ҳазфро омода кардан мумкин аст.'],
 create:['Create file','Создать файл','Эҷоди файл'],path:['New file path','Путь нового файла','Роҳи файли нав'],rename:['Rename file','Переименовать файл','Тағйири номи файл'],target:['New path','Новый путь','Роҳи нав'],
 remove:['Remove file from draft','Удалить файл в черновике','Ҳазфи файл дар лоиҳа'],
 changes:['Draft changes','Изменения черновика','Тағйироти лоиҳа'],empty:['No draft changes.','Изменений нет.','Тағйирот нест.'],
 stage:['Stage change','Подготовить изменение','Омода кардани тағйирот'],unstage:['Unstage change','Убрать из подготовки','Баровардан аз омодагӣ'],
 staged:['Staged','Подготовлено','Омода'],unstaged:['Unstaged','Не подготовлено','Омоданашуда'],
 revert:['Revert draft change','Отменить изменение черновика','Бекор кардани тағйироти лоиҳа'],view:['View draft file','Показать файл черновика','Дидани файли лоиҳа'],
 allDiff:['Preview all changes','Просмотреть все изменения','Дидани ҳамаи тағйирот'],stagedDiff:['Preview staged changes','Просмотреть подготовленные изменения','Дидани тағйироти омодашуда'],
 preview:['Git diff preview','Предпросмотр Git diff','Пешнамоиши Git diff'],message:['Commit message','Сообщение коммита','Паёми commit'],
 attribution:['New commits use VEYROST Studio <review@studio.veyrost.invalid> as author and committer. Your Account identity is recorded only in private audit.','Автор и создатель новых коммитов: VEYROST Studio <review@studio.veyrost.invalid>. Идентификатор Account записывается только в приватный аудит.','Муаллиф ва сабткунандаи commit-ҳои нав VEYROST Studio <review@studio.veyrost.invalid> аст. Шахсияти Account танҳо дар аудити хусусӣ сабт мешавад.'],
 commit:['Commit staged changes','Зафиксировать подготовленные изменения','Commit кардани тағйироти омодашуда'],
 committed:['Canonical commit created','Канонический коммит создан','Commit-и аслӣ сохта шуд'],audit:['Private draft audit','Аудит приватного черновика','Аудити лоиҳаи хусусӣ'],
 createKind:['Create','Создание','Эҷод'],writeKind:['Edit','Изменение','Таҳрир'],renameKind:['Rename','Переименование','Тағйири ном'],removeKind:['Remove','Удаление','Ҳазф']
 };
 let repos=[],drafts=[],current=null,changes=[],entries=[],dir='',nextOffset=null,selected=null,preview='',committed='';
 let dirty=false,paused=false,busy=false,conflicted=false,epoch=0,serial=0,localVersion=0,controller=null,autosave=null,statusKey='saved';
 const routeHash=globalThis.location?.hash?.slice(1)||'';
 const routeRepository=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(routeHash)?routeHash:'';
 let repoChoice=routeRepository,refChoice='';const form={};
 let branchCapability=null,branchView=null,branchRef='',branchPending=null,branchConfirmation=null,branchLastOutcome=null;
 let branchMessage={key:'branchReady',text:''};
 const languageIndex=()=>Math.max(0,['en','ru','tg'].indexOf(lang.value)),t=key=>words[key]?.[languageIndex()]||key;
 const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==null&&text!==undefined)n.textContent=text;for(const[k,v]of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
 const row=()=>node('div',null,{class:'row'});
 function button(key,fn,disabled=false){const b=node('button',t(key),{type:'button'});b.disabled=busy||disabled;b.onclick=fn;return b;}
 function field(title,id,type='text'){const label=node('label',t(title)),input=node('input',null,{id,type,'aria-label':t(title)});
  if(type==='checkbox'){input.checked=form[id]===true;input.onchange=()=>{form[id]=input.checked;};}
  else{input.value=form[id]||'';input.oninput=()=>{form[id]=input.value;};}
  label.append(input);return {label,input};}
 function group(key){const f=node('fieldset');f.append(node('legend',t(key)));return f;}
 const inputChanges=()=>changes.map(c=>({id:c.id,kind:c.kind,path:c.path,target:c.target,content:c.content}));
 const generation=()=>({epoch,serial});
 const currentTask=g=>g.epoch===epoch&&g.serial===serial;
 function status(){ $('status').textContent=t(busy?'working':dirty&&!paused?'unsaved':statusKey)+(committed?' — '+t('committed')+': '+committed:''); }
 async function api(value,c,g){
  const response=await fetch('/api/native-draft',{method:'POST',credentials:'same-origin',redirect:'error',signal:c.signal,
   headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
  const reader=response.body?.getReader();if(!reader)throw Error('UNAVAILABLE');
  const parts=[];let bytes=0;
  try{
   while(true){const item=await reader.read();if(item.done)break;if((bytes+=item.value.length)>524288)throw Error('UNAVAILABLE');parts.push(item.value);}
  }finally{void reader.cancel().catch(()=>{});}
  if(!currentTask(g)||c.signal.aborted)throw Error('STALE');
  const all=new Uint8Array(bytes);let at=0;for(const part of parts){all.set(part,at);at+=part.length;}
  let valueOut;try{valueOut=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));}catch{throw Error('UNAVAILABLE')}
  if(!response.ok)throw Error(valueOut?.error||'UNAVAILABLE');
  return valueOut;
 }
 function wipe(){current=null;changes=[];entries=[];selected=null;preview='';committed='';dirty=false;paused=false;conflicted=false;localVersion=0;for(const key of Object.keys(form))delete form[key];}
 async function task(work,preserveDraftStatus=false){
  if(busy)return;
  clearTimeout(autosave);busy=true;controller=new AbortController();serial++;
  const c=controller,g=generation();let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;c.abort();},45000);draw();
  try{await work(c,g);if(currentTask(g)&&!preserveDraftStatus){paused=false;statusKey=dirty?'unsaved':'saved';}}
  catch(error){
   if(!currentTask(g))return;
   paused=true;
   const code=error.message;
   if(['AUTHENTICATION_REQUIRED','ACCESS_DENIED'].includes(code)){clearBranchMemory();wipe();repos=[];drafts=[];statusKey='denied';}
   else if(code==='CONFLICT'){conflicted=true;statusKey='conflict';}
   else statusKey=timedOut?'timeout':code==='CAPACITY'?'capacity':code==='INVALID_ARGUMENTS'&&!committed?'invalid':code==='BUSY'?'busyError':'failed';
  }finally{
   clearTimeout(timer);
   if(currentTask(g)){busy=false;controller=null;draw();if(dirty&&!paused&&!conflicted)schedule();}
  }
 }
 function setCurrent(reply){if(current?.draft?.draftId!==reply.draft.draftId)for(const key of Object.keys(form))delete form[key];current=reply;changes=structuredClone(reply.draft.changes);dirty=false;paused=false;conflicted=false;localVersion++;preview='';}
 async function refresh(c,g){
  const [r,d]=await Promise.all([api({action:'repositories'},c,g),api({action:'list'},c,g)]);
  repos=r.repositories;drafts=d.drafts;
  branchCapability=r.branchLifecycle?.enabled===true&&validBranchLimits(r.branchLifecycle.limits)?{enabled:true,limits:r.branchLifecycle.limits}:null;
  branchView=null;branchConfirmation=null;branchLastOutcome=null;form['branch-confirm-name']='';form['branch-confirm-ack']=false;
  if(!branchPending)branchMessageSet('branchReady');
  if(branchPending)repoChoice=branchPending.request.repositoryId;
  else if(!repos.some(r=>r.repositoryId===repoChoice))repoChoice=routeRepository?(repos.some(r=>r.repositoryId===routeRepository)?routeRepository:''):(repos[0]?.repositoryId||'');
 }
 async function tree(c,g,offset=0){
  const reply=await api({action:'tree',draftId:current.draft.draftId,path:dir,offset},c,g);
  entries=offset?[...entries,...reply.entries]:reply.entries;nextOffset=reply.nextOffset;
 }
 async function load(id,c,g){
  setCurrent(await api({action:'get',draftId:id},c,g));selected=null;entries=[];dir='';nextOffset=null;committed='';
  if(!current.draft.stale)await tree(c,g);
 }
 async function save(c,g){
  if(!dirty||!current)return;
  const version=localVersion,value=await api({action:'save',draftId:current.draft.draftId,revision:current.draft.revision,changes:inputChanges()},c,g);
  current=value;
  if(localVersion===version){changes=structuredClone(value.draft.changes);dirty=false;}
 }
 function schedule(){clearTimeout(autosave);if(dirty&&!busy&&!paused&&!conflicted)autosave=setTimeout(()=>task(save),1000);}
 function changed(){dirty=true;paused=false;localVersion++;preview='';committed='';status();schedule();}
 const changeFor=path=>changes.find(c=>c.path===path);
 function currentContent(){const c=selected&&changeFor(selected.path);return c&&typeof c.content==='string'?c.content:selected?.content??'';}
 function editContent(value){
  if(busy||!current||!selected?.editable||conflicted||current.draft.stale)return;
  const old=changeFor(selected.path);
  if(old?.kind==='remove')return;
  if(old){old.content=value;old.staged=false;if(old.kind==='write'&&!selected.fromChange&&value===selected.content)changes=changes.filter(c=>c!==old);}
  else if(value!==selected.content)changes.push({id:crypto.randomUUID(),kind:'write',path:selected.path,target:null,content:value,mode:selected.entry.mode,baseOid:selected.entry.oid,staged:false});
  changed();drawChanges();
 }
 async function chooseFile(path,c,g){
  const value=await api({action:'file',draftId:current.draft.draftId,path},c,g);
  selected={path,entry:value.entry,content:value.text,editable:value.editable};preview='';
 }
 function chooseChange(change){
  selected={path:change.path,entry:{mode:change.mode,oid:change.baseOid},content:change.content,
   editable:typeof change.content==='string',fromChange:true};draw();
 }
 function editOperation(work){
  task(async(c,g)=>{work();changed();await save(c,g);});
 }

 // Branch lifecycle state stays in memory. The server owns authority, merge proof
 // and durable actor-private receipts; a timeout never creates a new operation.
 const branchErrors={CONFLICT:'branchConflict',BRANCH_PROTECTED:'branchProtected',
  BRANCH_UNMERGED:'branchUnmerged',BRANCH_DRAFT_BLOCKED:'branchDraftBlocked',BRANCH_REVIEW_BLOCKED:'branchReviewBlocked',
  BRANCH_NAME_TAKEN:'branchNameTaken',BRANCH_RECEIPT_INVALID:'branchReceiptBlocked',ARCHIVED:'branchArchived',
  INVALID_ARGUMENTS:'branchInvalid',CAPACITY:'branchCapacity',BUSY:'branchBusy'};
 const branchUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
 const branchOid=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v);
 const branchName=v=>typeof v==='string'&&/^refs\/heads\/[a-z0-9][a-z0-9._/-]{0,47}$/.test(v)&&
  !v.includes('..')&&!v.includes('//')&&!/[/.]$/.test(v)&&!v.split('/').some(p=>p.startsWith('.')||p.endsWith('.lock'));
 const branchInteger=(v,max=128)=>Number.isSafeInteger(v)&&v>=1&&v<=max;
 const branchDate=v=>typeof v==='string'&&v.length<=64&&!/[\x00-\x1f\x7f]/.test(v)&&Number.isFinite(Date.parse(v));
 const branchLimitKeys=['refs','revisions','journalEvents','journalBytes'];
 const validBranchLimits=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
  branchLimitKeys.every(k=>branchInteger(v[k],1048576));
 function validBranchRepository(v){
  return !!v&&typeof v==='object'&&branchUuid(v.repositoryId)&&typeof v.name==='string'&&v.name.length<=256&&
   branchInteger(v.revision)&&typeof v.archived==='boolean'&&Array.isArray(v.permissions)&&v.permissions.length<=32&&
   v.permissions.every(p=>typeof p==='string'&&p.length<=48)&&Array.isArray(v.protectedRefs)&&v.protectedRefs.length<=16&&
   v.protectedRefs.every(branchName)&&v.refs&&typeof v.refs==='object'&&!Array.isArray(v.refs)&&
   Object.keys(v.refs).length>=1&&Object.keys(v.refs).length<=16&&branchOid(v.refs['refs/heads/main'])&&
   Object.entries(v.refs).every(([ref,oid])=>branchName(ref)&&branchOid(oid));
 }
 function validBranchReceipt(v){
  return !!v&&branchUuid(v.receiptId)&&branchName(v.ref)&&v.ref!=='refs/heads/main'&&branchOid(v.oid)&&
   branchInteger(v.deletedRevision)&&branchDate(v.deletedAt)&&typeof v.invalidated==='boolean'&&
   ((v.restoredRevision===null&&v.restoredAt===null)||(branchInteger(v.restoredRevision)&&v.restoredRevision>v.deletedRevision&&branchDate(v.restoredAt)));
 }
 function validBranchOutcome(v,pending){
  if(!v||v.operationId!==pending.request.operationId||v.kind!==pending.kind||v.ref!==pending.ref||v.oid!==pending.oid||
   !branchInteger(v.revision)||v.revision<=pending.request.revision||!branchDate(v.createdAt))return false;
  if(v.kind==='rename')return v.newRef===pending.request.newRef&&v.receiptId===null;
  return v.newRef===null&&branchUuid(v.receiptId)&&(v.kind!=='restore'||v.receiptId===pending.request.receiptId);
 }
 function branchText(key,values={}){return t(key).replace(/\{([a-z]+)\}/g,(_,key)=>String(values[key]??''));}
 function clearBranchMemory(){
  branchCapability=null;branchView=null;branchRef='';branchPending=null;branchConfirmation=null;branchLastOutcome=null;
  branchMessage={key:'branchReady',text:''};
 }
 function branchMessageSet(key,text=''){branchMessage={key,text};}
 function branchFeedback(){
  const host=$('branch-status');if(!host)return;
  host.textContent=t(branchMessage.key)+(branchMessage.text?' '+branchMessage.text:'');
  host.setAttribute('data-state',branchPending?'unconfirmed':branchMessage.key);
 }
 function branchFocus(){const host=$('branch-status');if(host)host.focus();}
 function branchRepository(){return branchView?.repository?.repositoryId===repoChoice?branchView.repository:null;}
 function acceptBranchRepository(repo){
  if(!validBranchRepository(repo)||repo.repositoryId!==repoChoice)throw Error('UNAVAILABLE');
  const at=repos.findIndex(r=>r.repositoryId===repo.repositoryId);
  if(at<0){
   if(branchPending?.request.repositoryId!==repo.repositoryId)throw Error('UNAVAILABLE');
   repos=[...repos,repo];
  }else repos=repos.map((r,i)=>i===at?repo:r);
  if(branchPending?.request.repositoryId===repo.repositoryId)branchPending.repository=repo;
  if(current?.repository?.repositoryId===repo.repositoryId){
   const stale=current.repository.revision!==repo.revision||current.repository.refs[current.draft.ref]!==repo.refs[current.draft.ref];
   current={...current,repository:repo,draft:{...current.draft,stale:current.draft.stale||stale}};
   if(stale)paused=true;
  }
 }
 async function readBranchState(c,g){
  const repositoryId=repoChoice,value=await api({action:'branchState',repositoryId},c,g);
  if(!value||!validBranchRepository(value.repository)||value.repository.repositoryId!==repositoryId||
   !Array.isArray(value.receipts)||value.receipts.length>128||!value.receipts.every(validBranchReceipt)||
   new Set(value.receipts.map(r=>r.receiptId)).size!==value.receipts.length||!validBranchLimits(value.limits))throw Error('UNAVAILABLE');
  acceptBranchRepository(value.repository);
  branchView={repository:value.repository,receipts:value.receipts,limits:value.limits};
  if(branchConfirmation&&branchConfirmation.revision!==value.repository.revision){
   branchConfirmation=null;form['branch-confirm-name']='';form['branch-confirm-ack']=false;
  }
  if(!Object.hasOwn(value.repository.refs,branchRef))branchRef=Object.hasOwn(value.repository.refs,refChoice)?refChoice:Object.keys(value.repository.refs)[0];
 }
 async function branchTask(work){
  if(busy)return;
  const focus=document.activeElement?.id||'';
  await task(async(c,g)=>{
   try{await work(c,g);}
   catch(error){
    if(!currentTask(g))return;
    if(['AUTHENTICATION_REQUIRED','ACCESS_DENIED'].includes(error.message))throw error;
    if(branchPending)branchMessageSet('branchUnconfirmed',branchErrors[error.message]?t(branchErrors[error.message]):'');
    else{branchView=null;branchMessageSet(branchErrors[error.message]||'branchUnavailable');}
   }
  },true);
  const active=document.activeElement;
  if(!active?.id||active.id===focus)branchFocus();
 }
 async function confirmBranchOutcome(value,pending,c,g){
  if(!value||!validBranchRepository(value.repository)||value.repository.repositoryId!==pending.request.repositoryId||
   !validBranchOutcome(value.outcome,pending)||value.repository.revision<value.outcome.revision)throw Error('UNAVAILABLE');
  acceptBranchRepository(value.repository);
  branchLastOutcome=value.outcome;branchPending=null;branchConfirmation=null;branchView=null;
  form['branch-confirm-name']='';form['branch-confirm-ack']=false;form['branch-retry-confirm']=false;
  if(pending.kind==='rename'){branchRef=pending.request.newRef;refChoice=pending.request.newRef;form['branch-rename-name']='';}
  const key={rename:'branchDoneRename',delete:'branchDoneDelete',restore:'branchDoneRestore'}[pending.kind];
  const summary=value.outcome.ref.slice(11)+(value.outcome.newRef?' → '+value.outcome.newRef.slice(11):'')+' · '+value.outcome.oid;
  branchMessageSet(key,summary);
  try{await readBranchState(c,g);}
  catch(error){
   if(['AUTHENTICATION_REQUIRED','ACCESS_DENIED'].includes(error.message))throw error;
   if(!currentTask(g))return;
   branchView=null;branchMessageSet(key,summary+' '+t('branchRefreshFirst'));
  }
 }
 async function lookupBranchOutcome(c,g){
  const pending=branchPending;if(!pending)return;
  const value=await api({action:'branchOutcome',repositoryId:pending.request.repositoryId,operationId:pending.request.operationId},c,g);
  if(!value||!validBranchRepository(value.repository)||value.repository.repositoryId!==pending.request.repositoryId||
   !Object.hasOwn(value,'outcome'))throw Error('UNAVAILABLE');
  if(value.outcome!==null){await confirmBranchOutcome(value,pending,c,g);return;}
  // The repository/outcome pair is atomic. Only a strictly newer revision proves
  // that this missing operation's original CAS can never publish later.
  acceptBranchRepository(value.repository);
  if(value.repository.revision>pending.request.revision){
   branchPending=null;branchConfirmation=null;form['branch-retry-confirm']=false;
   branchMessageSet('branchSuperseded');
   await readBranchState(c,g);
  }else{
   if(value.repository.revision!==pending.request.revision)throw Error('UNAVAILABLE');
   branchMessageSet('branchUnconfirmed');
   await readBranchState(c,g);
  }
 }
 async function sendBranchMutation(c,g,retry=false){
  const pending=branchPending;if(!pending)return;
  try{
   const value=await api(pending.request,c,g);
   if(!value||!Object.hasOwn(value,'receipt')||
    (pending.kind==='rename'?value.receipt!==null:!validBranchReceipt(value.receipt))||
    (value.receipt&&(value.receipt.receiptId!==value.outcome?.receiptId||value.receipt.ref!==pending.ref||value.receipt.oid!==pending.oid)))throw Error('UNAVAILABLE');
   await confirmBranchOutcome(value,pending,c,g);
  }catch(error){
   if(!currentTask(g))return;
   if(['AUTHENTICATION_REQUIRED','ACCESS_DENIED'].includes(error.message))throw error;
   if(!branchPending)throw error;
   if(retry&&Object.hasOwn(branchErrors,error.message)&&!c.signal.aborted){
    await lookupBranchOutcome(c,g);return;
   }
   if(!retry&&Object.hasOwn(branchErrors,error.message)){
    branchPending=null;branchConfirmation=null;branchView=null;form['branch-retry-confirm']=false;
    branchMessageSet(branchErrors[error.message]);
   }else branchMessageSet('branchUnconfirmed');
  }
 }
 function branchAction(kind,receipt=null){
  const repo=branchRepository();
  if(busy||dirty||branchPending||!repo)return;
  const ref=receipt?receipt.ref:branchRef,oid=receipt?receipt.oid:repo.refs[ref];
  if(!repo.permissions.includes('write')){branchMessageSet('branchWriteRequired');draw();branchFocus();return;}
  if(repo.archived){branchMessageSet('branchArchived');draw();branchFocus();return;}
  if(ref==='refs/heads/main'||repo.protectedRefs.includes(ref)){branchMessageSet('branchProtected');draw();branchFocus();return;}
  if(!branchName(ref)||!branchOid(oid))return;
  const next=kind==='rename'?'refs/heads/'+(form['branch-rename-name']||''):null;
  if(kind==='rename'&&(!branchName(next)||next===ref)){branchMessageSet('branchInvalid');draw();branchFocus();return;}
  if(kind==='rename'&&repo.protectedRefs.includes(next)){branchMessageSet('branchProtected');draw();branchFocus();return;}
  if(kind==='rename'&&Object.keys(repo.refs).some(r=>r===next||r.startsWith(next+'/')||next.startsWith(r+'/'))){
   branchMessageSet('branchNameTaken');draw();branchFocus();return;
  }
  if(receipt&&(receipt.invalidated||receipt.restoredRevision!==null||Object.hasOwn(repo.refs,ref))){
   branchMessageSet('branchReceiptBlocked');draw();branchFocus();return;
  }
  branchConfirmation=Object.freeze({kind,repositoryId:repo.repositoryId,revision:repo.revision,ref,oid,newRef:next,receiptId:receipt?.receiptId||null});
  form['branch-confirm-name']='';form['branch-confirm-ack']=false;draw();
  $(kind==='rename'?'branch-confirm-ack':'branch-confirm-name')?.focus();
 }
 function branchConfirmed(){
  return !!branchConfirmation&&(branchConfirmation.kind==='rename'?form['branch-confirm-ack']===true:
   form['branch-confirm-name']===branchConfirmation.ref.slice(11));
 }
 function submitBranchAction(){
  const confirm=branchConfirmation,repo=branchRepository();
  if(busy||dirty||branchPending||!repo||!branchConfirmed())return;
  if(repo.repositoryId!==confirm.repositoryId||repo.revision!==confirm.revision){
   branchConfirmation=null;branchView=null;branchMessageSet('branchRefreshFirst');draw();branchFocus();return;
  }
  const operationId=crypto.randomUUID();
  const request={action:{rename:'renameBranch',delete:'deleteBranch',restore:'restoreBranch'}[confirm.kind],
   repositoryId:confirm.repositoryId,revision:confirm.revision};
  if(confirm.kind==='restore')Object.assign(request,{receiptId:confirm.receiptId,confirmation:confirm.ref.slice(11),operationId});
  else{
   Object.assign(request,{ref:confirm.ref,oid:confirm.oid});
   if(confirm.kind==='rename')request.newRef=confirm.newRef;else request.confirmation=confirm.ref.slice(11);
   request.operationId=operationId;
  }
  branchPending={kind:confirm.kind,ref:confirm.ref,oid:confirm.oid,repository:structuredClone(repo),request:Object.freeze(request)};
  branchConfirmation=null;form['branch-retry-confirm']=false;branchMessageSet('branchWorking');
  void branchTask((c,g)=>sendBranchMutation(c,g));
 }
 function branchButton(key,id,fn,disabled=false){
  const b=button(key,fn,disabled);b.id=id;return b;
 }

 function drawBranches(host,selectedRepo){
  if(branchCapability?.enabled!==true){
   if(!branchPending)return;
   const hold=group('branchManage');hold.id='branch-management';
   hold.append(node('p',t('branchGateUnavailable'),{id:'branch-status',role:'status','aria-live':'polite','aria-atomic':'true',tabindex:'-1','data-state':'unconfirmed'}),
    node('p',branchPending.ref.slice(11)+' · '+branchPending.oid),
    branchButton('refresh','branch-feature-refresh',()=>branchTask(refresh)),
    node('a',t('branchBrowse'),{href:'/git-workspace'}));
   host.append(hold);return;
  }
  const box=group('branchManage');box.id='branch-management';box.setAttribute('aria-busy',String(busy));
  const notice=node('p',null,{id:'branch-status',role:'status','aria-live':'polite','aria-atomic':'true',tabindex:'-1'});
  box.append(notice);
  const repo=branchRepository(),visible=repo||selectedRepo||branchPending?.repository;
  if(!visible){if(!branchPending)branchMessageSet('branchWriteRequired');host.append(box);branchFeedback();return;}
  const canWrite=Array.isArray(visible.permissions)&&visible.permissions.includes('write'),archived=visible.archived===true;
  const load=branchButton('branchLoad','branch-state-refresh',()=>branchTask(async(c,g)=>{
   if(branchPending)await lookupBranchOutcome(c,g);
   else{await readBranchState(c,g);branchMessageSet('branchRefreshDone');}
  }),!canWrite);
  box.append(load);
  if(!canWrite)box.append(node('p',t('branchWriteRequired')));
  if(archived)box.append(node('p',t('branchArchived')));
  if(dirty)box.append(node('p',t('branchUnsaved')));
  const limits=branchView?.limits||branchCapability.limits;
  box.append(node('p',branchText('branchLimits',{refs:limits.refs,revisions:limits.revisions,events:limits.journalEvents,kib:limits.journalBytes/1024})),
   node('p',t('branchRecoveryNote')));
  const source=node('label',t('branchRef')),select=node('select',null,{id:'branch-manage-ref','aria-label':t('branchRef')});
  const refs=Object.keys(visible.refs||{});
  if(!refs.includes(branchRef))branchRef=refs.includes(refChoice)?refChoice:refs[0]||'';
  for(const ref of refs)select.append(node('option',ref.slice(11),{value:ref}));
  select.value=branchRef;select.disabled=busy||!!branchPending;
  select.onchange=()=>{branchRef=select.value;branchConfirmation=null;form['branch-confirm-name']='';form['branch-confirm-ack']=false;draw();};
  source.append(select);box.append(source);
  const protectedRef=branchRef==='refs/heads/main'||visible.protectedRefs?.includes(branchRef);
  if(protectedRef)box.append(node('p',t('branchProtected')));
  if(drafts.some(d=>d.repositoryId===visible.repositoryId&&d.ref===branchRef))box.append(node('p',t('branchOwnDraft')));
  if(repo){
   const pins=node('p',t('branchTip')+': ');
   pins.append(node('code',repo.refs[branchRef]||''));box.append(pins);
  }else box.append(node('p',t('branchReady')));
  const disabled=!repo||!canWrite||archived||protectedRef||dirty||!!branchPending;
  const names=field('branchName','branch-rename-name');names.input.maxLength=48;
  names.input.disabled=busy||disabled;names.input.setAttribute('autocapitalize','none');names.input.setAttribute('spellcheck','false');
  names.input.setAttribute('autocomplete','off');names.input.setAttribute('aria-describedby','branch-name-rules');
  const renameRow=row();
  renameRow.append(names.label,branchButton('branchRename','branch-rename-review',()=>branchAction('rename'),disabled));
  box.append(node('p',t('branchNameRules'),{id:'branch-name-rules'}),renameRow,
   branchButton('branchDelete','branch-delete-review',()=>branchAction('delete'),disabled));
  if(branchConfirmation){
   const confirm=branchConfirmation,panel=group('branchConfirm');panel.id='branch-confirmation';
   const explanation={rename:'branchRenameExplain',delete:'branchDeleteExplain',restore:'branchRestoreExplain'}[confirm.kind];
   panel.append(node('p',branchText(explanation,{from:confirm.ref.slice(11),to:confirm.newRef?.slice(11),ref:confirm.ref.slice(11)})));
   panel.append(node('p',t('branchTip')+': '+confirm.oid));
   const input=field(confirm.kind==='rename'?'branchAcknowledge':'branchTypeName',
    confirm.kind==='rename'?'branch-confirm-ack':'branch-confirm-name',confirm.kind==='rename'?'checkbox':'text');
   input.input.disabled=busy||dirty;input.input.setAttribute('autocomplete','off');
   if(confirm.kind!=='rename'){
    input.input.maxLength=48;input.input.setAttribute('autocapitalize','none');input.input.setAttribute('spellcheck','false');
    panel.append(node('code',confirm.ref.slice(11)));
   }
   const event=confirm.kind==='rename'?'onchange':'oninput',keep=input.input[event];
   input.input[event]=()=>{keep();const b=$('branch-confirm-submit');if(b)b.disabled=busy||dirty||!branchConfirmed();};
   panel.append(input.label,branchButton('branchApply','branch-confirm-submit',submitBranchAction,dirty||!branchConfirmed()),
    branchButton('branchCancel','branch-confirm-cancel',()=>{
     branchConfirmation=null;form['branch-confirm-name']='';form['branch-confirm-ack']=false;draw();
     $(confirm.kind==='restore'?'branch-state-refresh':confirm.kind==='rename'?'branch-rename-review':'branch-delete-review')?.focus();
    }));
   box.append(panel);
  }
  if(branchPending){
   const pending=branchPending,panel=node('section',null,{'aria-label':t('branchUnconfirmed')});
   panel.append(node('p',pending.ref.slice(11)+(pending.request.newRef?' → '+pending.request.newRef.slice(11):'')),
    node('p',t('branchTip')+': '+pending.oid),
    branchButton('branchLookup','branch-outcome-refresh',()=>branchTask(lookupBranchOutcome)));
   const ack=field('branchRetryAck','branch-retry-confirm','checkbox');ack.input.disabled=busy||dirty;
   const change=ack.input.onchange;ack.input.onchange=()=>{change();const b=$('branch-retry-original');if(b)b.disabled=busy||dirty||form['branch-retry-confirm']!==true;};
   panel.append(ack.label,branchButton('branchRetry','branch-retry-original',()=>{
    if(busy||dirty||form['branch-retry-confirm']!==true||!branchPending)return;
    form['branch-retry-confirm']=false;branchMessageSet('branchWorking');
    void branchTask((c,g)=>sendBranchMutation(c,g,true));
   },dirty||form['branch-retry-confirm']!==true),
   node('a',t('branchBrowse'),{href:'/git-workspace'}));
   box.append(panel);
  }
  if(branchLastOutcome){
   const last=branchLastOutcome;
   box.append(node('p',t({rename:'branchDoneRename',delete:'branchDoneDelete',restore:'branchDoneRestore'}[last.kind])+' '+last.ref.slice(11)+(last.newRef?' → '+last.newRef.slice(11):'')+' · '+last.oid+' · '+last.createdAt));
  }
  const receipts=node('section',null,{id:'branch-receipts'});receipts.append(node('h2',t('branchReceipts')));
  if(!repo)receipts.append(node('p',t('branchReady')));
  else if(!branchView.receipts.length)receipts.append(node('p',t('branchNoReceipts')));
  else for(const receipt of branchView.receipts){
   const article=node('article',null,{class:'change','data-receipt-id':receipt.receiptId});
   article.append(node('h3',receipt.ref.slice(11)),node('p',t('branchTip')+': '+receipt.oid),
    node('p',t('branchDeletedAt')+': '+receipt.deletedAt));
   const used=receipt.restoredRevision!==null,occupied=Object.hasOwn(repo.refs,receipt.ref);
   const protectedReceipt=receipt.ref==='refs/heads/main'||repo.protectedRefs.includes(receipt.ref);
   if(used)article.append(node('p',t('branchReceiptUsed')+' '+t('branchRestoredAt')+': '+receipt.restoredAt));
   else if(receipt.invalidated)article.append(node('p',t('branchReceiptInvalid')));
   else if(occupied)article.append(node('p',t('branchReceiptOccupied')));
   else if(protectedReceipt)article.append(node('p',t('branchProtected')));
   const restore=branchButton('branchRestore','branch-restore-'+receipt.receiptId,()=>branchAction('restore',receipt),
    !canWrite||archived||dirty||!!branchPending||used||receipt.invalidated||occupied||protectedReceipt);
   restore.setAttribute('data-branch-action','restore');restore.setAttribute('data-receipt-id',receipt.receiptId);
   restore.setAttribute('aria-label',t('branchRestore')+': '+receipt.ref.slice(11));article.append(restore);receipts.append(article);
  }
  box.append(receipts);host.append(box);branchFeedback();
 }

 function drawChoices(){
  const host=$('choices');host.replaceChildren();
  const controls=row(),rLabel=node('label',t('repositories')),rSelect=node('select',null,{id:'repository','aria-label':t('repositories')});
  const displayRepos=branchPending&&!repos.some(r=>r.repositoryId===branchPending.request.repositoryId)?[...repos,branchPending.repository]:repos;
  for(const repo of displayRepos){const option=node('option',repo.name,{value:repo.repositoryId});rSelect.append(option);}
  rSelect.value=repoChoice;rSelect.disabled=busy||dirty||!!branchPending;
  rSelect.onchange=()=>{repoChoice=rSelect.value;refChoice='';branchView=null;branchRef='';branchConfirmation=null;branchLastOutcome=null;branchMessageSet('branchReady');drawChoices();};rLabel.append(rSelect);
  const bLabel=node('label',t('branch')),bSelect=node('select',null,{id:'branch','aria-label':t('branch')});
  const repo=displayRepos.find(r=>r.repositoryId===repoChoice),refs=Object.keys(repo?.refs||{}).filter(ref=>ref!=='refs/heads/main'&&!repo.protectedRefs?.includes(ref));
  for(const ref of refs)bSelect.append(node('option',ref.slice(11),{value:ref}));
  if(!refs.includes(refChoice))refChoice=refs[0]||'';bSelect.value=refChoice;bSelect.disabled=busy||dirty;
  bSelect.onchange=()=>{refChoice=bSelect.value;};bLabel.append(bSelect);controls.append(rLabel,bLabel);
  controls.append(button('open',()=>task(async(c,g)=>{
   const reply=await api({action:'open',repositoryId:repo.repositoryId,revision:repo.revision,ref:refChoice,oid:repo.refs[refChoice]},c,g);
   setCurrent(reply);selected=null;dir='';await tree(c,g);await refresh(c,g);
  }),!repo||!refChoice||dirty||repo.archived===true||!repo.permissions?.includes('write')));
  controls.append(button('refresh',()=>task(refresh),dirty));host.append(controls);
  if(!refs.length)host.append(node('p',t('noBranch')));
  const branchGroup=group('createBranch'),baseLabel=node('label',t('baseBranch')),baseSelect=node('select',null,{'aria-label':t('baseBranch'),id:'branch-base'});
  for(const source of Object.keys(repo?.refs||{}))baseSelect.append(node('option',source.slice(11),{value:source}));
  if(!Object.hasOwn(repo?.refs||{},form['branch-base']||''))form['branch-base']='refs/heads/main';
  baseSelect.value=form['branch-base'];baseSelect.disabled=busy||dirty||!!branchPending||repo?.archived===true||!repo?.permissions?.includes('write');baseSelect.onchange=()=>{form['branch-base']=baseSelect.value;};baseLabel.append(baseSelect);
  const name=field('branchName','branch-name');name.input.maxLength=48;name.input.disabled=busy||dirty||!!branchPending||repo?.archived===true||!repo?.permissions?.includes('write');
  branchGroup.append(baseLabel,name.label,button('createBranch',()=>{
   if(branchPending||repo?.archived===true||!repo?.permissions?.includes('write'))return;
   const baseRef=$('branch-base').value,ref='refs/heads/'+$('branch-name').value;
   task(async(c,g)=>{await api({action:'createBranch',repositoryId:repo.repositoryId,revision:repo.revision,baseRef,baseOid:repo.refs[baseRef],ref},c,g);
    form['branch-name']='';refChoice=ref;await refresh(c,g);});
  },!repo||dirty||!!branchPending||repo?.archived===true||!repo?.permissions?.includes('write')));host.append(branchGroup);
  drawBranches(host,repo);
  host.append(node('h2',t('available')));
  if(!drafts.length)host.append(node('p',t('none')));
  const list=row();
  for(const d of drafts){const name=repos.find(r=>r.repositoryId===d.repositoryId)?.name||d.ref;
   const b=node('button',name+' — '+d.ref.slice(11),{type:'button'});b.disabled=busy||dirty;b.onclick=()=>task((c,g)=>load(d.draftId,c,g));list.append(b);}
  host.append(list);
 }
 function drawChanges(){
  const host=$('changes');if(!host)return;host.replaceChildren(node('h2',t('changes')));
  if(!changes.length)host.append(node('p',t('empty')));
  for(const change of changes){
   const article=node('article',null,{class:'change','data-change':change.id});
   article.append(node('h3',t(change.kind+'Kind')+': '+change.path+(change.target?' → '+change.target:'')),node('p',t(change.staged?'staged':'unstaged')));
   const controls=row(),denied=conflicted||current.draft.stale,locked=dirty||denied;
   if(change.kind!=='remove')controls.append(button('view',()=>chooseChange(change)));
   controls.append(button(change.staged?'unstage':'stage',()=>task(async(c,g)=>{
    setCurrent(await api({action:'stage',draftId:current.draft.draftId,revision:current.draft.revision,changeId:change.id,staged:!change.staged},c,g));
   }),locked));
   controls.append(button('revert',()=>editOperation(()=>{changes=changes.filter(c=>c.id!==change.id);if(selected?.path===change.path)selected=null;}),denied));
   article.append(controls);host.append(article);
  }
 }
 function drawWork(){
  const host=$('work');host.replaceChildren();host.hidden=!current;if(!current)return;
  const d=current.draft,repo=current.repository,locked=conflicted||d.stale;
  host.append(node('h2',repo.name+' — '+d.ref.slice(11)),node('p',t('base')+': '+d.baseOid+' · '+t('version')+': '+d.revision));
  if(d.stale)host.append(node('p',t('stale')));
  const actions=row(),confirmReload=field('confirmReload','confirm-reload','checkbox');
  actions.append(confirmReload.label,button('reload',()=>{if(dirty&&!$('confirm-reload').checked)return;task((c,g)=>load(d.draftId,c,g));}),
   button('save',()=>task(save),!dirty||locked),
   button('refreshPins',()=>task(async(c,g)=>{setCurrent(await api({action:'refresh',draftId:d.draftId,revision:d.revision},c,g));await tree(c,g);}),dirty||!d.stale||repo.refs[d.ref]!==d.baseOid));
  const confirmDiscard=field('confirmDiscard','confirm-discard','checkbox');
  actions.append(confirmDiscard.label,button('discard',()=>{if(!$('confirm-discard').checked)return;task(async(c,g)=>{
   await api({action:'discard',draftId:d.draftId,revision:d.revision},c,g);wipe();await refresh(c,g);
  });}));host.append(actions);
  const grid=node('div',null,{class:'grid'}),files=group('files'),filesBody=node('div',null,{class:'files'});
  files.append(node('p',dir||'/'));
  if(dir)files.append(button('up',()=>task(async(c,g)=>{dir=dir.split('/').slice(0,-1).join('/');await tree(c,g);}),dirty||locked));
  for(const entry of entries){
   const b=node('button',(entry.kind==='directory'?'▸ ':'')+entry.name,{type:'button'});
   b.disabled=busy||dirty||locked||!['directory','file'].includes(entry.kind);
   b.onclick=()=>task(async(c,g)=>{if(entry.kind==='directory'){dir=entry.path;await tree(c,g);}else await chooseFile(entry.path,c,g);});
   filesBody.append(b);
  }
  files.append(filesBody);
  if(nextOffset!==null)files.append(button('more',()=>task((c,g)=>tree(c,g,nextOffset)),dirty||locked));
  const panel=node('section'),editorGroup=group('editor');
  if(!selected)editorGroup.append(node('p',t('choose')));
  else{
   const change=changeFor(selected.path),path=change?.target||selected.path;
   editorGroup.append(node('h3',path));
   if(!selected.editable)editorGroup.append(node('p',t('readonly')));
   const label=node('label',t('editor')),editor=node('textarea',null,{id:'editor','aria-label':t('editor'),spellcheck:'false'});
   editor.value=currentContent();editor.readOnly=busy||locked||!selected.editable||change?.kind==='remove';
   editor.oninput=()=>editContent(editor.value);label.append(editor);editorGroup.append(label);
   if(form['rename-source']!==selected.path){form['rename-source']=selected.path;form['rename-target']=path;}
   const rename=group('rename'),target=field('target','rename-target');target.input.disabled=busy||locked;
   rename.append(target.label,button('rename',()=>editOperation(()=>{
    const next=$('rename-target').value,old=changeFor(selected.path);
    if(old?.kind==='create'){old.path=next;selected.path=next;old.staged=false;}
    else if(old){old.kind='rename';old.target=next;old.staged=false;}
    else changes.push({id:crypto.randomUUID(),kind:'rename',path:selected.path,target:next,content:null,mode:selected.entry.mode,baseOid:selected.entry.oid,staged:false});
   }),locked));editorGroup.append(rename);
   editorGroup.append(button('remove',()=>editOperation(()=>{
    const old=changeFor(selected.path);
    if(old?.kind==='create')changes=changes.filter(c=>c!==old);
    else if(old){old.kind='remove';old.target=null;old.content=null;old.staged=false;}
    else changes.push({id:crypto.randomUUID(),kind:'remove',path:selected.path,target:null,content:null,mode:selected.entry.mode,baseOid:selected.entry.oid,staged:false});
    selected=null;
   }),locked));
  }
  const create=group('create'),path=field('path','create-path');path.input.disabled=busy||dirty||locked;
  create.append(path.label,button('create',()=>editOperation(()=>{
   const file=$('create-path').value;form['create-path']='';changes.push({id:crypto.randomUUID(),kind:'create',path:file,target:null,content:'',mode:'100644',baseOid:null,staged:false});
   selected={path:file,entry:{mode:'100644',oid:null},content:'',editable:true};
  }),dirty||locked||changes.length>=16));
  panel.append(editorGroup,create);grid.append(files,panel);host.append(grid);
  const changeHost=node('section',null,{id:'changes'});host.append(changeHost);drawChanges();
  const review=group('preview'),buttons=row();
  for(const staged of [false,true])buttons.append(button(staged?'stagedDiff':'allDiff',()=>task(async(c,g)=>{
   preview=(await api({action:'preview',draftId:d.draftId,staged},c,g)).diff;
  }),dirty||locked));
  review.append(buttons,node('pre',preview,{id:'diff'}));host.append(review);
  const commit=group('commit'),message=field('message','commit-message');message.input.maxLength=120;message.input.disabled=busy||dirty||locked;
  commit.append(node('p',t('attribution')),message.label,button('commit',()=>{const value=$('commit-message').value;task(async(c,g)=>{
   const result=await api({action:'commit',draftId:d.draftId,revision:d.revision,message:value},c,g);
   setCurrent(result);committed=result.committedOid;form['commit-message']='';selected=null;entries=[];dir='';await tree(c,g);await refresh(c,g);
  });},dirty||locked||!changes.some(c=>c.staged)));host.append(commit);
  const audit=group('audit');
  for(const entry of d.audit)audit.append(node('p',entry.action+' · '+String(entry.details.revision||entry.details.gitRevision||'')+' · '+entry.createdAt));
  host.append(audit);
 }
 function draw(){
  const focused=document.activeElement?.id,selection=focused==='editor'?[$('editor').selectionStart,$('editor').selectionEnd]:null;
  document.documentElement.lang=lang.value;document.title='VEYROST Studio — '+t('title');$('title').textContent=t('title');$('intro').textContent=t('intro');
  lang.setAttribute('aria-label',t('language'));if(lang.parentElement?.firstChild?.nodeType===3)lang.parentElement.firstChild.textContent=t('language')+' ';
  drawChoices();drawWork();status();
  if(focused&&$(focused)){ $(focused).focus();if(selection)$('editor').setSelectionRange(...selection); }
 }
 lang.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';lang.onchange=draw;
 window.addEventListener('beforeunload',event=>{if(dirty||branchPending){event.preventDefault();event.returnValue='';}});
 window.addEventListener('pagehide',()=>{
  epoch++;serial++;clearTimeout(autosave);controller?.abort();controller=null;busy=false;clearBranchMemory();wipe();repos=[];drafts=[];entries=[];
  $('choices').replaceChildren();$('work').replaceChildren();$('work').hidden=true;$('status').textContent='';
 });
 window.addEventListener('pageshow',event=>{if(event.persisted){draw();task(refresh);}});
 draw();task(refresh);
}
