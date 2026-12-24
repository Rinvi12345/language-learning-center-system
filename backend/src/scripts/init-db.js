// ============================================================================
// init-db.js — инициализация базы данных DuoLanguage
// Создаёт базу данных (если нужно) и выполняет SQL-скрипты по порядку:
//   schema.sql -> seed.sql -> views.sql -> triggers.sql -> procedures.sql
// Запуск: npm run init-db
// ============================================================================

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const DB_NAME = process.env.DB_NAME || 'duolanguage';
const DB_USER = process.env.DB_USER || 'postgres';
const DB_PASSWORD = process.env.DB_PASSWORD || 'postgres';
const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_PORT = Number(process.env.DB_PORT || 5432);

const SCRIPTS_DIR = path.join(__dirname, '..', '..', '..', 'database');
const SCRIPTS = ['schema.sql', 'seed.sql', 'views.sql', 'triggers.sql', 'procedures.sql'];

async function ensureDatabase() {
  const admin = new Client({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: 'postgres'
  });

  await admin.connect();
  try {
    const res = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
    if (res.rows.length === 0) {
      // Имя базы нельзя параметризовать — экранируем кавычки
      await admin.query(`CREATE DATABASE "${DB_NAME.replace(/"/g, '""')}"`);
      console.log(`База данных "${DB_NAME}" создана`);
    } else {
      console.log(`База данных "${DB_NAME}" уже существует`);
    }
  } finally {
    await admin.end();
  }
}

async function runScripts() {
  const client = new Client({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME
  });

  await client.connect();
  try {
    for (const file of SCRIPTS) {
      const fullPath = path.join(SCRIPTS_DIR, file);
      if (!fs.existsSync(fullPath)) {
        console.warn(`Пропущен (файл не найден): ${file}`);
        continue;
      }

      const sql = fs.readFileSync(fullPath, 'utf8');
      process.stdout.write(`Выполняется ${file} ... `);
      try {
        await client.query(sql);
        console.log('готово');
      } catch (err) {
        console.log('ОШИБКА');
        console.error(`\n${file}: ${err.message}\n`);
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

(async () => {
  try {
    console.log('=== Инициализация базы данных DuoLanguage ===');
    await ensureDatabase();
    await runScripts();
    console.log('\nГотово. Тестовые учётные записи (пароль user1234):');
    console.log('  director   — директор');
    console.log('  manager    — менеджер');
    console.log('  teacher1   — преподаватель');
    console.log('  student1   — студент');
    console.log('  accountant — бухгалтер');
  } catch (err) {
    console.error('Инициализация прервана:', err.message);
    process.exit(1);
  }
})();
