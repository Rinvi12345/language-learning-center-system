# Frontend — веб-интерфейс DuoLanguage

Одностраничное приложение на React 18, TypeScript, Vite и Tailwind CSS: публичный сайт с
каталогом курсов, регистрация и заявки, личные кабинеты для ролей, платежи, отчёты, журнал
занятий и служба поддержки. Общается с API по адресу `/api`.

## Что внутри

- `src/pages/` — страницы сайта и разделы личного кабинета.
- `src/components/` — меню и общие UI-компоненты, кнопка поддержки.
- `src/contexts/` — контекст авторизации.
- `src/services/api.ts` — HTTP-клиент к API.
- `index.html`, `vite.config.ts`, `tailwind.config.js`, `postcss.config.js`, `tsconfig.json` —
  конфигурация сборки.

## Команды

- `npm ci` — установить зависимости.
- `npm run dev` — dev-сервер Vite на `http://localhost:5173` (запросы `/api` проксируются на `:3001`).
- `npm run build` — собрать интерфейс в `dist/` (папка создаётся локально, в Git не хранится).
- `npm run typecheck` — проверить типы TypeScript.

Подробнее о запуске — в [корневом README](../README.md).
