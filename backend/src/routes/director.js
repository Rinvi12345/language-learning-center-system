const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authorizeRoles } = require('../middleware/auth');
const { currentEmployeeId } = require('../utils/scope');

// GET /api/director/dashboard - сводная статистика
router.get('/dashboard', authorizeRoles('директор'), async (req, res) => {
  try {
    const stats = {};

    // Количество студентов
    const studentsResult = await pool.query(
      'SELECT COUNT(*) AS cnt FROM clients WHERE status = $1',
      ['активен']
    );
    stats.total_students = parseInt(studentsResult.rows[0].cnt);

    // Количество сотрудников
    const employeesResult = await pool.query(
      "SELECT COUNT(*) AS cnt FROM employees WHERE status = $1",
      ['работает']
    );
    stats.total_employees = parseInt(employeesResult.rows[0].cnt);

    // Количество курсов
    const coursesResult = await pool.query(
      "SELECT COUNT(*) AS cnt FROM courses WHERE is_active = true"
    );
    stats.total_courses = parseInt(coursesResult.rows[0].cnt);

    // Количество групп
    const groupsResult = await pool.query(
      'SELECT COUNT(*) AS cnt FROM groups'
    );
    stats.total_groups = parseInt(groupsResult.rows[0].cnt);

    // Общая выручка
    const revenueResult = await pool.query(
      "SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'оплачено'"
    );
    stats.total_revenue = parseFloat(revenueResult.rows[0].total);

    // Новые заявки
    const appsResult = await pool.query(
      "SELECT COUNT(*) AS cnt FROM applications WHERE status = 'новая'"
    );
    stats.new_applications = parseInt(appsResult.rows[0].cnt);

    // Загруженность групп
    const occupancyResult = await pool.query(
      `SELECT g.id, c.title AS course_title,
              g.max_students,
              COUNT(en.id) AS current_students,
              ROUND(COUNT(en.id)::numeric / g.max_students * 100, 2) AS occupancy_percent
       FROM groups g
       JOIN courses c ON g.course_id = c.id
       LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
       GROUP BY g.id, c.title, g.max_students
       ORDER BY occupancy_percent DESC`
    );
    stats.group_occupancy = occupancyResult.rows;

    // Платежи по месяцам
    const monthlyRevenueResult = await pool.query(
      `SELECT to_char(payment_date, 'YYYY-MM') AS month,
              SUM(amount) AS revenue
       FROM payments
       WHERE status = 'оплачено'
       GROUP BY to_char(payment_date, 'YYYY-MM')
       ORDER BY month DESC
       LIMIT 12`
    );
    stats.monthly_revenue = monthlyRevenueResult.rows;

    res.json(stats);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/director/report/summary - сводный отчёт за период
router.get('/report/summary', authorizeRoles('директор'), async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    if (!start_date || !end_date) {
      return res.status(400).json({ error: 'Укажите start_date и end_date' });
    }

    const result = await pool.query(
      `SELECT * FROM generate_summary_report($1, $2)`,
      [start_date, end_date]
    );

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/director/report/schedule - расписание занятий
router.get('/report/schedule', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    // Преподаватель получает только закреплённые за ним группы.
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

    const result = await pool.query('SELECT * FROM schedule_view ORDER BY start_date, schedule');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/director/report/performance - отчёт об успеваемости
router.get('/report/performance', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const { student_id } = req.query;

    // Преподаватель видит успеваемость только студентов своих групп.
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
        query += ' AND sp.client_id = $2';
      }
      query += ' ORDER BY sp.last_name, sp.first_name';
      const result = await pool.query(query, params);
      return res.json(result.rows);
    }

    let query = 'SELECT * FROM student_performance';
    const params = [];

    if (student_id) {
      query += ' WHERE client_id = $1';
      params.push(student_id);
    }

    query += ' ORDER BY last_name, first_name';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/director/report/debtors - список должников
router.get('/report/debtors', authorizeRoles('директор', 'менеджер', 'бухгалтер'), async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM debtors_view ORDER BY debt_amount DESC');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/director/report/occupancy - загруженность групп
router.get('/report/occupancy', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM get_group_occupancy()');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
