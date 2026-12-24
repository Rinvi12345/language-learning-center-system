# GitHub Actions — CI проекта

`ci.yml` — рабочий процесс непрерывной интеграции: при push в `main`/`master` и в pull request
поднимает PostgreSQL 16, устанавливает зависимости (`npm ci`), разворачивает базу,
запускает тесты БД и API, проверяет типы TypeScript и собирает фронтенд.
