const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authorizeRoles } = require('../middleware/auth');
const { currentEmployeeId } = require('../utils/scope');

// GET /api/groups - список групп с фильтрами
// Преподаватель видит только свои группы, остальные роли — все.
router.get('/', async (req, res) => {
  try {
    const { course_id, language, level, status } = req.query;
    let query = `
      SELECT g.id, c.title AS course_title, c.language, c.level,
             p.last_name || ' ' || p.first_name AS teacher_name,
             g.start_date, g.end_date, g.schedule, g.room,
             g.max_students,
             COUNT(en.id) AS current_students,
             (g.max_students - COUNT(en.id)) AS free_places,
             g.status
      FROM groups g
      JOIN courses c ON g.course_id = c.id
      LEFT JOIN employees e ON g.teacher_id = e.id
      LEFT JOIN persons p ON e.person_id = p.id
      LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (course_id) {
      query += ` AND g.course_id = $${paramIndex++}`;
      params.push(course_id);
    }
    if (language) {
      query += ` AND c.language ILIKE $${paramIndex++}`;
      params.push(`%${language}%`);
    }
    if (level) {
      query += ` AND c.level = $${paramIndex++}`;
      params.push(level);
    }
    if (status) {
      query += ` AND g.status = $${paramIndex++}`;
      params.push(status);
    }

    // Преподаватель видит только закреплённые за ним группы
    if (req.user.role === 'преподаватель') {
      const employeeId = await currentEmployeeId(req);
      if (employeeId === null) {
        return res.json([]);
      }
      query += ` AND g.teacher_id = $${paramIndex++}`;
      params.push(employeeId);
    }

    // Студент видит только группы, в которые зачислен
    if (req.user.role === 'студент') {
      if (!req.user.person_id) {
        return res.json([]);
      }
      const clientResult = await pool.query(
        'SELECT id FROM clients WHERE person_id = $1',
        [req.user.person_id]
      );
      if (clientResult.rows.length === 0) {
        return res.json([]);
      }
      query += ` AND EXISTS (
                   SELECT 1 FROM enrollments en2
                   WHERE en2.group_id = g.id
                     AND en2.client_id = $${paramIndex++}
                     AND en2.status = 'активен'
                 )`;
      params.push(clientResult.rows[0].id);
    }

    query += ` GROUP BY g.id, c.title, c.language, c.level, p.last_name, p.first_name, g.start_date, g.end_date, g.schedule, g.room, g.max_students, g.status
               ORDER BY g.start_date`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/groups/:id - детальная информация о группе
router.get('/:id', async (req, res) => {
  try {
    const groupResult = await pool.query(
      `SELECT g.*, c.title AS course_title, c.language, c.level,
              p.last_name || ' ' || p.first_name AS teacher_name
       FROM groups g
       JOIN courses c ON g.course_id = c.id
       LEFT JOIN employees e ON g.teacher_id = e.id
       LEFT JOIN persons p ON e.person_id = p.id
       WHERE g.id = $1`,
      [req.params.id]
    );

    if (groupResult.rows.length === 0) {
      return res.status(404).json({ error: 'Группа не найдена' });
    }

    const group = groupResult.rows[0];

    // Преподаватель может открыть только свою группу
    if (req.user.role === 'преподаватель') {
      const employeeId = await currentEmployeeId(req);
      if (employeeId === null || group.teacher_id !== employeeId) {
        return res.status(403).json({ error: 'Недостаточно прав' });
      }
    }

    // Студент может открыть только группу, в которой у него активное зачисление
    if (req.user.role === 'студент') {
      if (!req.user.person_id) {
        return res.status(403).json({ error: 'Недостаточно прав' });
      }
      const access = await pool.query(
        `SELECT 1
         FROM enrollments en
         JOIN clients cl ON en.client_id = cl.id
         WHERE en.group_id = $1 AND cl.person_id = $2 AND en.status = 'активен'
         LIMIT 1`,
        [req.params.id, req.user.person_id]
      );
      if (access.rows.length === 0) {
        return res.status(403).json({ error: 'Недостаточно прав' });
      }
    }

    const studentsResult = await pool.query(
      `SELECT cl.id, pers.last_name, pers.first_name, pers.middle_name,
              pers.email, pers.phone,
              en.enrollment_date, en.status
       FROM enrollments en
       JOIN clients cl ON en.client_id = cl.id
       JOIN persons pers ON cl.person_id = pers.id
       WHERE en.group_id = $1 AND en.status = 'активен'
       ORDER BY pers.last_name, pers.first_name`,
      [req.params.id]
    );

    res.json({
      group,
      students: studentsResult.rows
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// POST /api/groups - создать группу (менеджер/директор)
router.post('/', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { course_id, teacher_id, start_date, end_date, schedule, room, max_students } = req.body;

    if (!course_id || !start_date || !max_students) {
      return res.status(400).json({ error: 'Необходимые поля: course_id, start_date, max_students' });
    }

    const result = await pool.query(
      `INSERT INTO groups (course_id, teacher_id, start_date, end_date, schedule, room, max_students)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [course_id, teacher_id, start_date, end_date || null, schedule, room, max_students]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// PUT /api/groups/:id - обновить группу
router.put('/:id', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { course_id, teacher_id, start_date, end_date, schedule, room, max_students, status } = req.body;

    const result = await pool.query(
      `UPDATE groups 
       SET course_id = COALESCE($1, course_id),
           teacher_id = COALESCE($2, teacher_id),
           start_date = COALESCE($3, start_date),
           end_date = COALESCE($4, end_date),
           schedule = COALESCE($5, schedule),
           room = COALESCE($6, room),
           max_students = COALESCE($7, max_students),
           status = COALESCE($8, status)
       WHERE id = $9
       RETURNING *`,
      [course_id, teacher_id, start_date, end_date, schedule, room, max_students, status, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Группа не найдена' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// DELETE /api/groups/:id - удалить группу (только директор)
router.delete('/:id', authorizeRoles('директор'), async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM groups WHERE id = $1 RETURNING *',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Группа не найдена' });
    }

    res.json({ message: 'Группа удалена' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
