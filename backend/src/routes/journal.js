const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { currentEmployeeId } = require('../utils/scope');
const { sendDbError } = require('../utils/errors');
const { isValidDate } = require('../utils/validation');

const GRADE_TYPES = ['зачёт', 'тест', 'экзамен', 'контрольная', 'домашняя'];

// Проверка доступа к группе: преподаватель — только своя группа,
// директор и менеджер — любая.
async function canEditGroup(req, groupId) {
  if (req.user.role === 'директор' || req.user.role === 'менеджер') {
    return { ok: true, group: await getGroup(groupId) };
  }
  if (req.user.role !== 'преподаватель') return { ok: false };

  const employeeId = await currentEmployeeId(req);
  if (employeeId === null) return { ok: false };

  const result = await pool.query(
    'SELECT id, course_id, teacher_id FROM groups WHERE id = $1 AND teacher_id = $2',
    [groupId, employeeId]
  );
  if (result.rows.length === 0) return { ok: false };
  return { ok: true, group: result.rows[0] };
}

async function getGroup(groupId) {
  const r = await pool.query('SELECT id, course_id, teacher_id FROM groups WHERE id = $1', [groupId]);
  return r.rows[0] ?? null;
}

// GET /api/journal/groups — группы, по которым можно вести журнал
router.get('/groups', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const params = [];
    let where = '';
    if (req.user.role === 'преподаватель') {
      const employeeId = await currentEmployeeId(req);
      if (employeeId === null) return res.json([]);
      params.push(employeeId);
      where = 'WHERE g.teacher_id = $1';
    }
    const result = await pool.query(
      `SELECT g.id, c.title AS course_title, c.language, c.level,
              g.schedule, g.room, g.status,
              p.last_name || ' ' || p.first_name AS teacher_name,
              (SELECT COUNT(*) FROM enrollments en
                WHERE en.group_id = g.id AND en.status = 'активен')::INTEGER AS students_count
       FROM groups g
       JOIN courses c ON g.course_id = c.id
       LEFT JOIN employees e ON g.teacher_id = e.id
       LEFT JOIN persons p ON e.person_id = p.id
       ${where}
       ORDER BY c.title`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// GET /api/journal/groups/:id — журнал группы: студенты, посещаемость, оценки
router.get('/groups/:id', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const groupId = parseInt(req.params.id, 10);
    if (!Number.isInteger(groupId)) {
      return res.status(400).json({ error: 'Некорректный номер группы' });
    }

    const access = await canEditGroup(req, groupId);
    if (!access.ok) return res.status(403).json({ error: 'Недостаточно прав доступа' });
    if (!access.group) return res.status(404).json({ error: 'Группа не найдена' });

    const groupResult = await pool.query(
      `SELECT g.id, c.title AS course_title, c.language, c.level,
              g.schedule, g.room, g.start_date, g.end_date, g.status
       FROM groups g JOIN courses c ON g.course_id = c.id
       WHERE g.id = $1`,
      [groupId]
    );

    const studentsResult = await pool.query(
      `SELECT en.id AS enrollment_id, cl.id AS client_id,
              p.last_name, p.first_name, p.middle_name,
              COALESCE((
                SELECT COUNT(*) FROM attendance a
                WHERE a.enrollment_id = en.id
              ), 0)::INTEGER AS total_lessons,
              COALESCE((
                SELECT COUNT(*) FROM attendance a
                WHERE a.enrollment_id = en.id AND a.attended = true
              ), 0)::INTEGER AS attended_lessons,
              COALESCE((
                SELECT ROUND(COUNT(*) FILTER (WHERE a.attended = true)::numeric
                             / NULLIF(COUNT(*), 0) * 100, 1)
                FROM attendance a WHERE a.enrollment_id = en.id
              ), 0) AS attendance_percent,
              COALESCE((
                SELECT COUNT(*) FROM grades gr WHERE gr.enrollment_id = en.id
              ), 0)::INTEGER AS grades_count
       FROM enrollments en
       JOIN clients cl ON en.client_id = cl.id
       JOIN persons p ON cl.person_id = p.id
       WHERE en.group_id = $1 AND en.status = 'активен'
       ORDER BY p.last_name, p.first_name`,
      [groupId]
    );

    const attendanceResult = await pool.query(
      `SELECT a.id, a.enrollment_id, a.lesson_date, a.attended
       FROM attendance a
       JOIN enrollments en ON en.id = a.enrollment_id
       WHERE en.group_id = $1
       ORDER BY a.lesson_date DESC, a.id DESC`,
      [groupId]
    );

    const gradesResult = await pool.query(
      `SELECT gr.id, gr.enrollment_id, gr.grade_type, gr.grade_value,
              gr.lesson_date, gr.comment
       FROM grades gr
       JOIN enrollments en ON en.id = gr.enrollment_id
       WHERE en.group_id = $1
       ORDER BY gr.lesson_date DESC NULLS LAST, gr.id DESC`,
      [groupId]
    );

    res.json({
      group: groupResult.rows[0] ?? null,
      students: studentsResult.rows,
      attendance: attendanceResult.rows,
      grades: gradesResult.rows,
      grade_types: GRADE_TYPES,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Проверка, что зачисление принадлежит группе и активно.
async function enrollmentInGroup(enrollmentId, groupId) {
  const r = await pool.query(
    `SELECT id FROM enrollments
     WHERE id = $1 AND group_id = $2 AND status = 'активен'`,
    [enrollmentId, groupId]
  );
  return r.rows.length > 0;
}

// POST /api/journal/groups/:id/attendance — отметить посещаемость
// { enrollment_id, lesson_date, attended } — upsert по паре занятие+студент.
router.post('/groups/:id/attendance', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const groupId = parseInt(req.params.id, 10);
    const { enrollment_id, lesson_date, attended } = req.body;

    if (!Number.isInteger(groupId)) {
      return res.status(400).json({ error: 'Некорректный номер группы' });
    }
    if (!Number.isInteger(Number(enrollment_id))) {
      return res.status(400).json({ error: 'Некорректный идентификатор зачисления' });
    }
    if (!isValidDate(lesson_date)) {
      return res.status(400).json({ error: 'Некорректная дата занятия' });
    }
    if (typeof attended !== 'boolean') {
      return res.status(400).json({ error: 'Поле attended должно быть true или false' });
    }

    const access = await canEditGroup(req, groupId);
    if (!access.ok) return res.status(403).json({ error: 'Недостаточно прав доступа' });

    if (!(await enrollmentInGroup(Number(enrollment_id), groupId))) {
      return res.status(400).json({ error: 'Студент не зачислен в эту группу' });
    }

    const result = await pool.query(
      `INSERT INTO attendance (enrollment_id, lesson_date, attended)
       VALUES ($1, $2, $3)
       ON CONFLICT (enrollment_id, lesson_date)
       DO UPDATE SET attended = EXCLUDED.attended
       RETURNING id, enrollment_id, lesson_date, attended`,
      [Number(enrollment_id), String(lesson_date).slice(0, 10), attended]
    );

    res.status(201).json({ message: 'Посещаемость сохранена', attendance: result.rows[0] });
  } catch (err) {
    sendDbError(res, err);
  }
});

// POST /api/journal/groups/:id/grades — добавить оценку
router.post('/groups/:id/grades', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const groupId = parseInt(req.params.id, 10);
    const { enrollment_id, grade_type, grade_value, lesson_date, comment } = req.body;

    if (!Number.isInteger(groupId)) {
      return res.status(400).json({ error: 'Некорректный номер группы' });
    }
    if (!Number.isInteger(Number(enrollment_id))) {
      return res.status(400).json({ error: 'Некорректный идентификатор зачисления' });
    }
    const type = grade_type || 'зачёт';
    if (!GRADE_TYPES.includes(type)) {
      return res.status(400).json({ error: 'Недопустимый вид оценки' });
    }
    if (!grade_value || !String(grade_value).trim() || String(grade_value).trim().length > 10) {
      return res.status(400).json({ error: 'Укажите оценку (не длиннее 10 символов)' });
    }
    if (lesson_date && !isValidDate(lesson_date)) {
      return res.status(400).json({ error: 'Некорректная дата занятия' });
    }

    const access = await canEditGroup(req, groupId);
    if (!access.ok) return res.status(403).json({ error: 'Недостаточно прав доступа' });

    if (!(await enrollmentInGroup(Number(enrollment_id), groupId))) {
      return res.status(400).json({ error: 'Студент не зачислен в эту группу' });
    }

    const dateValue = lesson_date ? String(lesson_date).slice(0, 10) : null;
    const result = await pool.query(
      `INSERT INTO grades (enrollment_id, grade_type, grade_value, lesson_date, comment)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, enrollment_id, grade_type, grade_value, lesson_date, comment`,
      [
        Number(enrollment_id),
        type,
        String(grade_value).trim(),
        dateValue,
        comment ? String(comment).trim() : null,
      ]
    );

    res.status(201).json({ message: 'Оценка добавлена', grade: result.rows[0] });
  } catch (err) {
    sendDbError(res, err);
  }
});

// DELETE /api/journal/grades/:id — удалить ошибочную оценку
router.delete('/grades/:id', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const gradeId = parseInt(req.params.id, 10);
    if (!Number.isInteger(gradeId)) {
      return res.status(400).json({ error: 'Некорректный номер оценки' });
    }

    const grade = await pool.query(
      `SELECT gr.id, en.group_id
       FROM grades gr
       JOIN enrollments en ON en.id = gr.enrollment_id
       WHERE gr.id = $1`,
      [gradeId]
    );
    if (grade.rows.length === 0) {
      return res.status(404).json({ error: 'Оценка не найдена' });
    }

    const access = await canEditGroup(req, grade.rows[0].group_id);
    if (!access.ok) return res.status(403).json({ error: 'Недостаточно прав доступа' });

    await pool.query('DELETE FROM grades WHERE id = $1', [gradeId]);
    res.json({ message: 'Оценка удалена' });
  } catch (err) {
    sendDbError(res, err);
  }
});

module.exports = router;
