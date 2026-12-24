const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authorizeRoles } = require('../middleware/auth');

// GET /api/teachers - список преподавателей
router.get('/', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT e.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
              pos.id AS position_id, pos.title AS position_title, pos.salary,
              e.hire_date, e.status,
              COUNT(g.id) AS groups_count
       FROM employees e
       JOIN persons p ON e.person_id = p.id
       JOIN positions pos ON e.position_id = pos.id
       LEFT JOIN groups g ON e.id = g.teacher_id
       WHERE pos.title = 'Преподаватель'
       GROUP BY e.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
                pos.id, pos.title, pos.salary, e.hire_date, e.status
       ORDER BY p.last_name, p.first_name`
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/teachers/positions — справочник должностей для формы редактирования.
// ВАЖНО: объявлен до '/:id', иначе Express примет 'positions' за id.
// ---------------------------------------------------------------------------
router.get('/positions', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, title, salary FROM positions ORDER BY title'
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/teachers/:id - детальная информация о преподавателе
router.get('/:id', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const teacherId = parseInt(req.params.id);
    const currentUserRole = req.user.role;
    const currentUserPersonId = req.user.person_id;

    // Преподаватель видит только себя: сравниваем person_id из токена
    // с person_id сотрудника, а не с employees.id.
    if (currentUserRole === 'преподаватель') {
      const teacherPersonResult = await pool.query(
        'SELECT person_id FROM employees WHERE id = $1',
        [teacherId]
      );
      if (
        teacherPersonResult.rows.length === 0 ||
        teacherPersonResult.rows[0].person_id !== currentUserPersonId
      ) {
        return res.status(403).json({ error: 'Недостаточно прав' });
      }
    }

    const teacherResult = await pool.query(
      `SELECT e.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
              pos.title AS position_title, pos.salary, e.hire_date, e.status
       FROM employees e
       JOIN persons p ON e.person_id = p.id
       JOIN positions pos ON e.position_id = pos.id
       WHERE e.id = $1`,
      [teacherId]
    );

    if (teacherResult.rows.length === 0) {
      return res.status(404).json({ error: 'Преподаватель не найден' });
    }

    // Группы преподавателя
    const groupsResult = await pool.query(
      `SELECT g.id, c.title AS course_title, c.language, c.level,
              g.schedule, g.room, g.start_date, g.end_date,
              g.max_students,
              COUNT(en.id) AS current_students
       FROM groups g
       JOIN courses c ON g.course_id = c.id
       LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
       WHERE g.teacher_id = $1
       GROUP BY g.id, c.title, c.language, c.level, g.schedule, g.room, g.start_date, g.end_date, g.max_students
       ORDER BY g.start_date`,
      [teacherId]
    );

    // Студенты преподавателя
    const studentsResult = await pool.query(
      `SELECT cl.id, pers.last_name, pers.first_name, pers.middle_name,
              g.schedule, g.room, en.enrollment_date
       FROM enrollments en
       JOIN clients cl ON en.client_id = cl.id
       JOIN persons pers ON cl.person_id = pers.id
       JOIN groups g ON en.group_id = g.id
       WHERE g.teacher_id = $1 AND en.status = 'активен'
       ORDER BY pers.last_name, pers.first_name`,
      [teacherId]
    );

    res.json({
      teacher: teacherResult.rows[0],
      groups: groupsResult.rows,
      students: studentsResult.rows
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// PUT /api/teachers/:id — изменить данные преподавателя (менеджер/директор)
// Правится карточка сотрудника: ФИО, контакты, должность, оклад, дата приёма.
// ---------------------------------------------------------------------------
router.put('/:id', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  const teacherId = parseInt(req.params.id, 10);
  if (!Number.isInteger(teacherId)) {
    return res.status(400).json({ error: 'Некорректный идентификатор' });
  }

  const {
    last_name, first_name, middle_name, email, phone,
    position_id, salary, hire_date, status,
  } = req.body;

  if (last_name !== undefined && !String(last_name).trim()) {
    return res.status(400).json({ error: 'Фамилия не может быть пустой' });
  }
  if (first_name !== undefined && !String(first_name).trim()) {
    return res.status(400).json({ error: 'Имя не может быть пустым' });
  }
  if (salary !== undefined && salary !== null && salary !== '') {
    const s = Number(salary);
    if (!Number.isFinite(s) || s < 0) {
      return res.status(400).json({ error: 'Оклад должен быть неотрицательным числом' });
    }
  }

  const db = await pool.connect();
  try {
    await db.query('BEGIN');

    const owner = await db.query(
      'SELECT person_id FROM employees WHERE id = $1',
      [teacherId]
    );
    if (owner.rows.length === 0) {
      await db.query('ROLLBACK');
      return res.status(404).json({ error: 'Преподаватель не найден' });
    }

    const personId = owner.rows[0].person_id;

    await db.query(
      `UPDATE persons
       SET last_name = COALESCE($1, last_name),
           first_name = COALESCE($2, first_name),
           middle_name = CASE WHEN $3::text IS NULL THEN middle_name ELSE NULLIF($3, '') END,
           email = CASE WHEN $4::text IS NULL THEN email ELSE NULLIF($4, '') END,
           phone = CASE WHEN $5::text IS NULL THEN phone ELSE NULLIF($5, '') END
       WHERE id = $6`,
      [
        last_name !== undefined ? String(last_name).trim() : null,
        first_name !== undefined ? String(first_name).trim() : null,
        middle_name !== undefined ? String(middle_name) : null,
        email !== undefined ? String(email) : null,
        phone !== undefined ? String(phone) : null,
        personId,
      ]
    );

    const employee = await db.query(
      `UPDATE employees
       SET position_id = COALESCE($1, position_id),
           hire_date = CASE WHEN $2::text IS NULL THEN hire_date
                            ELSE NULLIF($2, '')::date END,
           status = COALESCE($3, status)
       WHERE id = $4
       RETURNING id, person_id, position_id, hire_date, status`,
      [
        position_id !== undefined && position_id !== '' ? Number(position_id) : null,
        hire_date !== undefined ? String(hire_date ?? '') : null,
        status !== undefined && status !== '' ? String(status) : null,
        teacherId,
      ]
    );

    // Оклад хранится в справочнике должностей, поэтому правим его там,
    // чтобы изменение отразилось на всей должности.
    if (salary !== undefined && salary !== null && salary !== '') {
      await db.query(
        'UPDATE positions SET salary = $1 WHERE id = $2',
        [Number(salary), employee.rows[0].position_id]
      );
    }

    await db.query('COMMIT');

    const fresh = await pool.query(
      `SELECT e.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
              pos.id AS position_id, pos.title AS position_title, pos.salary,
              e.hire_date, e.status
       FROM employees e
       JOIN persons p ON e.person_id = p.id
       LEFT JOIN positions pos ON e.position_id = pos.id
       WHERE e.id = $1`,
      [teacherId]
    );

    res.json({
      message: 'Данные преподавателя обновлены',
      teacher: fresh.rows[0],
    });
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    console.error(err);
    if (err.code === '22007' || err.code === '22008') {
      return res.status(400).json({ error: 'Некорректная дата приёма' });
    }
    if (err.code === '23503') {
      return res.status(400).json({ error: 'Указанная должность не существует' });
    }
    res.status(500).json({ error: 'Ошибка сервера' });
  } finally {
    db.release();
  }
});

module.exports = router;
