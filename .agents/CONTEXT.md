# ZANG — контекст проекта

Сверено 9 декабря 2026 года по времени Баку. Основной репозиторий `nika96830-ui/zang-app`, ветка `main`. Базовый коммит `042722845ff7878adc63c9632d7fb936db5c1c59`.

## Источники решений и окружения

- [AGENTS.md](../AGENTS.md) задаёт правила работы. [WORKFLOW](WORKFLOW.md) и [STATE](STATE.md) показывают, как сохранять доказательства и продолжать работу.
- Vercel подтвердил production для базового SHA на [zang.phoyenix.com](https://zang.phoyenix.com). Production Supabase `pdtsjtzmuxggbxvypcis` указан в AGENTS.md. Фактическую схему, миграции, резервную копию, привязку и версии Edge Functions сверять перед релизом. `zang-test` — отдельная среда для согласованной тестовой приёмки.
- [BILLING](../docs/BILLING.md) фиксирует целевые требования GERCON. [STRIPE](../docs/STRIPE.md) описывает прежнюю интеграцию. Рабочие инструкции находятся в [billing-gercon](../skills/billing-gercon.md), [supabase-migrations](../skills/supabase-migrations.md) и [release-check](../skills/release-check.md).
- Ветка `zenk/docs/project-os-commercial-launch` на `d36bb3e` служит источником структуры и исторического аудита ZANG. Все результаты сохраняют привязку к своему SHA, репозиторию и среде. [Исторические доказательства](evidence/001-repository-baseline.md).

## Архитектура и проверка

- **Web** — React/Vite/TypeScript, SPA на Vercel, языки AZ, EN, TR, RU, DE. Сборка и перенаправление маршрутов определяются `vercel.json`.
- **Mobile** — целевое устройство iPhone/Safari и браузерный MediaRecorder. В lockfile есть зависимости Capacitor. Нативный проект и независимая проверка на физическом устройстве требуют отдельных доказательств.
- **Service и data** — Supabase Auth, PostgreSQL, Storage и Deno Edge Functions. Репозиторные источники `supabase-schema.sql`, `supabase/config.toml`, `supabase/migrations/` и `supabase/functions/` проверяются отдельно от фактической конфигурации production.
- **Delivery** — установка `npm ci`, TypeScript `npx tsc --noEmit`, регрессии `npm test`, сборка `npm run build`. На базовом SHA основной ветки GitHub workflow отсутствует. Отдельный CI PR добавляет проверки к своей ветке.

## Границы выпуска

Коммиты в main, merge, изменения production, миграции рабочей БД, активация платежей и платные вызовы требуют отдельного решения владельца. Беречь UI, текущие данные, историю оплат, приватный адаптер GERCON и материалы RashaCore AI 1.1.0. [План запуска](plans/001-commercial-launch.md) фиксирует последовательность проверки и критерии решения.
