require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');

const { pool } = require('./db');
const authRoutes = require('./routes/auth');
const courseRoutes = require('./routes/courses');
const groupRoutes = require('./routes/groups');
const studentRoutes = require('./routes/students');
const teacherRoutes = require('./routes/teachers');
const managerRoutes = require('./routes/manager');
const directorRoutes = require('./routes/director');
const paymentRoutes = require('./routes/payments');
const applicationRoutes = require('./routes/applications');
const reportRoutes = require('./routes/reports');
const supportRoutes = require('./routes/support');
const journalRoutes = require('./routes/journal');

const { authenticateToken } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3001;

// Папка со собранным фронтендом (frontend/dist)
const DIST_DIR = path.join(__dirname, '..', '..', 'frontend', 'dist');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
  })
);

// CORS только для доверенных источников. Запросы с того же origin (без
// заголовка Origin) и серверные вызовы без браузера разрешены.
const DEFAULT_ORIGINS = [
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const origins = ALLOWED_ORIGINS.length > 0 ? ALLOWED_ORIGINS : DEFAULT_ORIGINS;
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || origins.includes(origin)) return callback(null, true);
      return callback(new Error('CORS: источник не разрешён'));
    },
  })
);
app.use(morgan('dev'));
app.use(express.json());

// --- Health check ---
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ===========================================================================
// ПУБЛИЧНЫЕ МАРШРУТЫ (доступны без авторизации — гостевой режим)
// ===========================================================================
app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);

// ===========================================================================
// ЗАЩИЩЁННЫЕ МАРШРУТЫ
// ===========================================================================
app.use('/api/groups', authenticateToken, groupRoutes);
app.use('/api/students', authenticateToken, studentRoutes);
app.use('/api/teachers', authenticateToken, teacherRoutes);
app.use('/api/manager', authenticateToken, managerRoutes);
app.use('/api/director', authenticateToken, directorRoutes);
app.use('/api/payments', authenticateToken, paymentRoutes);
app.use('/api/applications', authenticateToken, applicationRoutes);
app.use('/api/reports', authenticateToken, reportRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/journal', authenticateToken, journalRoutes);

// 404 для API
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Метод API не найден' });
});

// ===========================================================================
// РАЗДАЧА ФРОНТЕНДА
// ===========================================================================
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));

  // SPA-фолбэк: любой не-API маршрут отдаёт index.html
  app.get('*', (req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  // Фронтенд ещё не собран — отдаём заглушку со ссылкой на сборку
  app.use(express.static(PUBLIC_DIR));
  app.get('*', (req, res) => {
    res.status(503).send(`
      <!doctype html>
      <html lang="ru">
      <head><meta charset="utf-8"><title>DuoLanguage</title>
      <style>
        body{font-family:'Segoe UI',sans-serif;max-width:640px;margin:80px auto;padding:24px;
             background:#f6f7f9;color:#22262f;line-height:1.6}
        code{background:#eceef2;padding:2px 6px;border-radius:4px}
        .card{background:#fff;padding:28px;border-radius:14px;
              box-shadow:0 8px 24px -12px rgba(34,38,47,.18)}
      </style></head>
      <body><div class="card">
        <h1>DuoLanguage</h1>
        <p>Интерфейс ещё не собран. Выполните в папке <code>frontend</code>:</p>
        <p><code>npm install</code><br><code>npm run build</code></p>
        <p>После этого перезапустите сервер.</p>
      </div></body></html>
    `);
  });
}

// --- Обработчик ошибок ---
app.use((err, req, res, next) => {
  console.error(err.stack || err);
  if (res.headersSent) return next(err);

  // Ошибки разбора JSON от express.json() — это ошибки клиента (400),
  // остальные внутренние ошибки не раскрываем.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Некорректный JSON в теле запроса' });
  }
  if (err.message === 'CORS: источник не разрешён') {
    return res.status(403).json({ error: 'Источник запроса не разрешён' });
  }
  return res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

// --- Запуск после проверки БД ---
pool.query('SELECT 1')
  .then(() => {
    console.log('✓ База данных подключена');
    app.listen(PORT, () => {
      console.log(`✓ Сервер запущен: http://localhost:${PORT}`);
      console.log(
        fs.existsSync(DIST_DIR)
          ? '✓ Интерфейс собран и готов к работе'
          : '⚠ Интерфейс не собран (frontend/dist отсутствует)'
      );
    });
  })
  .catch((err) => {
    console.error('✗ Ошибка подключения к БД:', err.message);
    process.exit(1);
  });

module.exports = app;
