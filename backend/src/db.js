const { Pool, types } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// ---------------------------------------------------------------------------
// DATE (OID 1082) отдаём строкой 'YYYY-MM-DD'.
// По умолчанию pg превращает DATE в JS Date на локальную полночь, и в JSON
// такая дата уезжает на предыдущий день (например 2000-05-15 → 2000-05-14T18:00Z).
// Строка же — это ровно то, что лежит в БД, без сдвигов часового пояса.
// ---------------------------------------------------------------------------
types.setTypeParser(1082, (value) => value);

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'duolanguage',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('connect', () => {
  if (process.env.DB_VERBOSE === '1') {
    console.log('Подключение к PostgreSQL установлено');
  }
});

// Не завершаем процесс при ошибке простаивающего клиента: пул сам
// выбросит сломанное соединение и создаст новое при следующем запросе.
pool.on('error', (err) => {
  console.error('Ошибка простаивающего клиента PostgreSQL:', err.message);
});

module.exports = { pool };
