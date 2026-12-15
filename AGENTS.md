# AGENTS.md — Правила работы агентов в ZANG

## Контекст проекта
- Единственный активный репозиторий: `nika96830-ui/zang-app`, ветка `main`. Не использовать код Base44, `zenk` или других проектов.
- Целевые ресурсы, указанные владельцем: Vercel, `zang.phoyenix.com`, Supabase `pdtsjtzmuxggbxvypcis` (cis), поддержка `zang.support@phoyenix.com`. Перед удалёнными действиями сверить фактическую привязку ресурсов; при расхождении остановить удалённые изменения.
- Автор работает с iPhone (iOS), без компьютера: предоставлять готовые правки и короткие фактические отчёты без лишних вопросов.

## Структура
- `src/`: `components/`, `data/`, `hooks/`, `lib/`, `pages/`, `services/`, `i18n/`.
- `src/i18n/`: целевые языки AZ, EN, TR, RU, DE. DE добавлен в словарь и переключатель; подтверждать полноту браузерными тестами.
- `supabase/functions/`: Edge Functions, включая `process-meeting`, `export-tasks`, `billing-webhook`, `create-checkout`, `stripe-webhook`, общие модули `_shared/`.
- `supabase/migrations/` и корневой `supabase-schema.sql`: миграции и базовая схема.
- `tests/`: существующие Node-тесты; интеграционные проверки выполнять отдельно.
- `package.json`, `package-lock.json`, `vite.config.ts`, `vercel.json`: сборка и деплой.

## Утверждённые требования бизнеса
- Фриланс: 19 AZN/мес, индивидуальный план.
- Команда: 59 AZN/мес, до 5 человек, лимит 35 часов.
- Докуп: +5 часов за 9 AZN, без покупки нового тарифа; после подтверждённой оплаты атомарно увеличивать доступную квоту на 18 000 секунд, сохраняя потребление. Обязательны тесты пересчёта и идемпотентности.
- Целевая интеграция: HS Simple Billing v1.2 через GERCON GmbH. Пересчитывать квоты и лимиты при смене подписки без потери данных.
- Это требования, а не подтверждение активации GERCON. С ветки `fix/cors-and-team-quota`: `usage-quota.js` считает командный тариф (35 часов) и докуп (+18 000 секунд, см. `computeBonusConsumption`), миграция `20261212000000_team_plan_and_topups.sql` добавляет `bonus_seconds_balance`, `apply_time_topup`, `consume_bonus_seconds` — но ни одна миграция ещё не прогнана на реальном Supabase, и `billing-webhook` остаётся неактивным скелетом (контракт GERCON не подтверждён). Не менять код или провайдера без соответствующей задачи. Не считать GERCON активированным без проверки.

## Безопасность
- Никогда не помещать секретные ключи, токены, пароли, секретные строки подключения в код, промпты, тесты, логи или отчёты. Использовать только имена переменных (например OPENAI_API_KEY); значения хранить в защищённых секретах Supabase/окружения. Не раскрывать их и не переносить в клиент.
- Проверять источник, текущий SHA, минимальный diff, права доступа, RLS и принадлежность данных. Не смешивать проекты.
- Не запускать платные операции, production-миграции, ручной деплой или активацию платежей без отдельного разрешения.

## Engineering Project OS Standard
- Проверенные источники и границы окружений описаны в [контексте](.agents/CONTEXT.md). Порядок работы с запросами и доказательствами задаёт [WORKFLOW](.agents/WORKFLOW.md). Точка продолжения находится в [STATE](.agents/STATE.md).
- [План коммерческого запуска](.agents/plans/001-commercial-launch.md) и его контракт определяют условия приёмки. Действующие бизнес-требования описаны в [BILLING](docs/BILLING.md), статус прежней интеграции — в [STRIPE](docs/STRIPE.md).

## Навыки
Перед соответствующей задачей читать [billing-gercon](skills/billing-gercon.md), [supabase-migrations](skills/supabase-migrations.md) и обязательно [release-check](skills/release-check.md) перед завершением.

## Обязательные проверки
1. Проверить существующие тесты и квоты: `npm test`.
2. При правках UI/текстов проверить реальное переключение языков в src/i18n/ без непереведённых заглушек.
3. При изменениях БД/функций проверить миграции, RLS, process-meeting, export-tasks, подписки, квоты и имена переменных окружения.
4. Установить зависимости из lockfile (`npm ci`) и проверить `npm run build`. Проверить отсутствие секретов в diff. Не выдавать локальную сборку за успешный production-деплой.
5. Краткий отчёт: что сделано, фактические результаты команд, блокеры и ручные проверки.

Repository records: `.agents/CONTEXT.md` and `.agents/STATE.md`.

Use the affected code and its check for a mechanical edit. Before changing behavior, use `brief --target <repository> --topic "<component and operation>"`. Apply the latest matching decision and regression check. Ask one specific question if a missing choice would change the result. For a small handoff or work the user set aside, start with `python3 -B <selected-skill>/scripts/project_os.py brief --target <repository> --json --task`. For “later”, use `request record --target <repository> --expect-base <base> --input -` with {"later":"what to do","source_text":"the original words"}. A CURRENT reply is the saved reminder. On return, the brief includes open reminders and their original scope. Do the matching work when asked. Verify within that scope; report an outdated or conflicting test. Save its result with the same request command and {"finished":"D-001","result":"what changed and how you checked"}. This also saves the handoff. Use a plan for a separate acceptance or dependency. An existing scheduled plan still starts with `plan start --id <id>` and the inspected base. One brief suffices when it already answers the question. Save a handoff only when later work needs this result. In that case, pipe four single-line strings like `{"outcome":"Fixed the link.","verified":"Checked its destination.","remaining":"None.","next_action":"Await a request."}` to `checkpoint --target <repository> --input - --expect-base <base> --json`. Follow `.agents/WORKFLOW.md` for any other brief route, decisions, conflicts, failures and plan closure. Follow any additional repository instructions.
