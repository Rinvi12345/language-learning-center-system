const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authorizeRoles } = require('../middleware/auth');
const { currentEmployeeId, currentClientId } = require('../utils/scope');

// GET /api/reports/schedule - расписание занятий
// Директор и менеджер видят всё, преподаватель — свои группы,
// студент — только группы, где он учится.
router.get('/schedule', authorizeRoles('директор', 'менеджер', 'преподаватель', 'студент'), async (req, res) => {
  try {
    if (req.user.role === 'преподаватель') {
      const employeeId = await currentEmployeeId(req);
      if (employeeId === null) return res.json([]);
      const result = await pool.query(
        `SELECT sv.*
         FROM schedule_view sv
         JOIN groups g ON g.id = sv.group_id
         WHERE g.teacher_id = $1
         ORDER BY sv.start_date, sv.schedule`,
        [employeeId]
      );
      return res.json(result.rows);
    }

    if (req.user.role === 'студент') {
      const clientId = await currentClientId(req);
      if (clientId === null) return res.json([]);
      const result = await pool.query(
        `SELECT sv.*
         FROM schedule_view sv
         JOIN enrollments en ON en.group_id = sv.group_id
         WHERE en.client_id = $1 AND en.status = 'активен'
         ORDER BY sv.start_date, sv.schedule`,
        [clientId]
      );
      return res.json(result.rows);
    }

    const result = await pool.query('SELECT * FROM schedule_view ORDER BY start_date, schedule');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/reports/performance - отчёт об успеваемости
// Студент всегда видит только себя (student_id из запроса игнорируется),
// преподаватель — только успеваемость студентов своих групп.
router.get('/performance', authorizeRoles('директор', 'менеджер', 'преподаватель', 'студент'), async (req, res) => {
  try {
    const { student_id } = req.query;

    if (req.user.role === 'студент') {
      const clientId = await currentClientId(req);
      if (clientId === null) return res.json([]);
      const result = await pool.query(
        'SELECT * FROM student_performance WHERE client_id = $1 ORDER BY last_name, first_name',
        [clientId]
      );
      return res.json(result.rows);
    }

    if (req.user.role === 'преподаватель') {
      const employeeId = await currentEmployeeId(req);
      if (employeeId === null) return res.json([]);
      const params = [employeeId];
      let query = `
        SELECT sp.*
        FROM student_performance sp
        JOIN groups g ON g.id = sp.group_id
        WHERE g.teacher_id = $1`;
      if (student_id) {
        params.push(student_id);
        query += ` AND sp.client_id = $2`;
      }
      query += ' ORDER BY sp.last_name, sp.first_name';
      const result = await pool.query(query, params);
      return res.json(result.rows);
    }

    const params = [];
    let query = 'SELECT * FROM student_performance';
    if (student_id) {
      params.push(student_id);
      query += ' WHERE client_id = $1';
    }
    query += ' ORDER BY last_name, first_name';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/reports/debtors - список должников
router.get('/debtors', authorizeRoles('директор', 'менеджер', 'бухгалтер', 'студент'), async (req, res) => {
  try {
    // Студент видит только свою задолженность. Если профиль клиента не найден —
    // возвращаем пустой список, а не всю таблицу.
    if (req.user.role === 'студент') {
      const clientId = await currentClientId(req);
      if (clientId === null) return res.json([]);
      const result = await pool.query(
        'SELECT * FROM debtors_view WHERE client_id = $1 ORDER BY debt_amount DESC',
        [clientId]
      );
      return res.json(result.rows);
    }

    const result = await pool.query('SELECT * FROM debtors_view ORDER BY debt_amount DESC');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/reports/occupancy - загруженность групп
router.get('/occupancy', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM get_group_occupancy()');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/reports/payments-by-period - платежи за период
router.get('/payments-by-period', authorizeRoles('директор', 'менеджер', 'бухгалтер'), async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    if (!start_date || !end_date) {
      return res.status(400).json({ error: 'Укажите start_date и end_date' });
    }

    const result = await pool.query(
      'SELECT * FROM get_payments_by_period($1, $2)',
      [start_date, end_date]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/reports/teachers-by-language - преподаватели по языку
router.get('/teachers-by-language', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { language } = req.query;

    if (!language) {
      return res.status(400).json({ error: 'Укажите language' });
    }

    const result = await pool.query(
      'SELECT * FROM get_teachers_by_specialization($1)',
      [language]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/reports/students-search - поиск студентов
router.get('/students-search', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const { last_name, group_id } = req.query;

    // Преподаватель ищет только среди студентов своих групп: выборка идёт
    // напрямую с фильтром g.teacher_id, а не через общую функцию search_students.
    if (req.user.role === 'преподаватель') {
      const employeeId = await currentEmployeeId(req);
      if (employeeId === null) return res.json([]);

      const params = [];
      let where = 'WHERE g.teacher_id = $1';
      params.push(employeeId);
      if (last_name) {
        params.push(`%${last_name}%`);
        where += ` AND p.last_name ILIKE $${params.length}`;
      }
      if (group_id) {
        params.push(group_id);
        where += ` AND g.id = $${params.length}`;
      }

      const result = await pool.query(
        `SELECT cl.id AS client_id, p.last_name, p.first_name, p.middle_name,
                c.title AS course_title, g.schedule AS group_schedule, g.room
         FROM clients cl
         JOIN persons p ON cl.person_id = p.id
         JOIN enrollments en ON cl.id = en.client_id AND en.status = 'активен'
         JOIN groups g ON en.group_id = g.id
         JOIN courses c ON g.course_id = c.id
         ${where}
         ORDER BY p.last_name, p.first_name`,
        params
      );
      return res.json(result.rows);
    }

    const result = await pool.query(
      'SELECT * FROM search_students($1, $2)',
      [last_name || null, group_id || null]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
