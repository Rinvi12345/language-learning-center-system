// Общие функции для определения области видимости данных пользователя.
const { pool } = require('../db');

// employees.id текущего пользователя (преподавателя).
// В users.person_id лежит person_id, а группы ссылаются на employees.id.
async function currentEmployeeId(req) {
  if (!req.user || !req.user.person_id) return null;
  const result = await pool.query(
    'SELECT id FROM employees WHERE person_id = $1',
    [req.user.person_id]
  );
  return result.rows.length === 0 ? null : result.rows[0].id;
}

// clients.id текущего студента.
async function currentClientId(req) {
  if (!req.user || !req.user.person_id) return null;
  const result = await pool.query(
    'SELECT id FROM clients WHERE person_id = $1',
    [req.user.person_id]
  );
  return result.rows.length === 0 ? null : result.rows[0].id;
}

module.exports = { currentEmployeeId, currentClientId };
