const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { currentEmployeeId } = require('../utils/scope');
const { sendDbError } = require('../utils/errors');
const { isValidEmail, isValidDate } = require('../utils/validation');

// ---------------------------------------------------------------------------
// GET /api/students/my — профиль текущего студента
// ВАЖНО: объявлен до '/:id', иначе Express примет 'my' за идентификатор.
// ---------------------------------------------------------------------------
router.get('/my', authenticateToken, authorizeRoles('студент'), async (req, res) => {
  try {
    const clientResult = await pool.query(
      'SELECT id FROM clients WHERE person_id = $1',
      [req.user.person_id]
    );

    if (clientResult.rows.length === 0) {
      return res.status(404).json({ error: 'Профиль студента не найден' });
    }

    const clientId = clientResult.rows[0].id;

    const [student, groups, payments, grades, attendance] = await Promise.all([
      pool.query(
        `SELECT cl.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
                p.birth_date, cl.registration_date, cl.status
         FROM clients cl
         JOIN persons p ON cl.person_id = p.id
         WHERE cl.id = $1`,
        [clientId]
      ),
      pool.query(
        `SELECT g.id, c.title AS course_title, c.language, c.level,
                g.schedule, g.room, g.start_date, g.end_date,
                en.enrollment_date, en.status
         FROM enrollments en
         JOIN groups g ON en.group_id = g.id
         JOIN courses c ON g.course_id = c.id
         WHERE en.client_id = $1 AND en.status = 'активен'`,
        [clientId]
      ),
      pool.query(
        `SELECT pay.id, pay.amount, pay.payment_date, pay.payment_type, pay.status,
                con.total_amount, c.title AS course_title
         FROM payments pay
         JOIN contracts con ON pay.contract_id = con.id
         LEFT JOIN groups gr ON con.group_id = gr.id
         LEFT JOIN courses c ON gr.course_id = c.id
         WHERE con.client_id = $1
         ORDER BY pay.payment_date DESC`,
        [clientId]
      ),
      pool.query(
        `SELECT gr.grade_type, gr.grade_value, gr.lesson_date, gr.comment,
                c.title AS course_title, g.id AS group_id
         FROM grades gr
         JOIN enrollments en ON gr.enrollment_id = en.id
         JOIN groups g ON en.group_id = g.id
         JOIN courses c ON g.course_id = c.id
         WHERE en.client_id = $1
         ORDER BY gr.lesson_date DESC`,
        [clientId]
      ),
      pool.query(
        `SELECT a.id, a.enrollment_id, a.lesson_date, a.attended,
                g.id AS group_id, c.title AS course_title
         FROM attendance a
         JOIN enrollments en ON a.enrollment_id = en.id
         JOIN groups g ON en.group_id = g.id
         JOIN courses c ON g.course_id = c.id
         WHERE en.client_id = $1
         ORDER BY a.lesson_date DESC`,
        [clientId]
      )
    ]);

    // Сводка посещаемости по каждой группе студента
    const attendanceSummary = groups.rows.map((gr) => {
      const rows = attendance.rows.filter((a) => a.group_id === gr.id);
      const attended = rows.filter((a) => a.attended).length;
      return {
        group_id: gr.id,
        course_title: gr.course_title,
        total_lessons: rows.length,
        attended_lessons: attended,
        attendance_percent: rows.length > 0 ? Math.round((attended / rows.length) * 1000) / 10 : 0,
      };
    });

    res.json({
      student: student.rows[0],
      groups: groups.rows,
      payments: payments.rows,
      grades: grades.rows,
      attendance: attendance.rows,
      attendance_summary: attendanceSummary
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/students — список студентов
// Преподаватель видит только студентов из своих групп.
// ---------------------------------------------------------------------------
router.get('/', authorizeRoles('директор', 'менеджер', 'преподаватель'), async (req, res) => {
  try {
    const { last_name, group_id } = req.query;
    let query = `
      SELECT cl.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
             p.birth_date, p.passport_data, cl.registration_date,
             c.title AS course_title, c.language, c.level,
             g.schedule, g.room, g.start_date, g.end_date,
             en.status AS enrollment_status
      FROM clients cl
      JOIN persons p ON cl.person_id = p.id
      LEFT JOIN enrollments en ON cl.id = en.client_id AND en.status = 'активен'
      LEFT JOIN groups g ON en.group_id = g.id
      LEFT JOIN courses c ON g.course_id = c.id
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (last_name) {
      query += ` AND p.last_name ILIKE $${paramIndex++}`;
      params.push(`%${last_name}%`);
    }
    if (group_id) {
      query += ` AND en.group_id = $${paramIndex++}`;
      params.push(group_id);
    }

    // Преподаватель — только студенты своих групп
    if (req.user.role === 'преподаватель') {
      const teacherEmployeeId = await currentEmployeeId(req);
      if (teacherEmployeeId === null) {
        return res.json([]);
      }
      query += ` AND g.teacher_id = $${paramIndex++}`;
      params.push(teacherEmployeeId);
    }

    query += ` ORDER BY p.last_name, p.first_name`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/students/:id — детальная информация о студенте
// ---------------------------------------------------------------------------
router.get(
  '/:id',
  authorizeRoles('директор', 'менеджер', 'преподаватель', 'студент'),
  async (req, res) => {
    try {
      const studentId = parseInt(req.params.id, 10);
      if (!Number.isInteger(studentId)) {
        return res.status(400).json({ error: 'Некорректный идентификатор' });
      }

      // Студент может видеть только себя: сравниваем client_id, а не user.id
      if (req.user.role === 'студент') {
        const own = await pool.query(
          'SELECT id FROM clients WHERE person_id = $1',
          [req.user.person_id]
        );
        if (own.rows.length === 0 || own.rows[0].id !== studentId) {
          return res.status(403).json({ error: 'Недостаточно прав' });
        }
      }

      // Преподаватель — только студенты из групп, где он ведёт занятия
      if (req.user.role === 'преподаватель') {
        const employeeId = await currentEmployeeId(req);
        if (employeeId === null) {
          return res.status(403).json({ error: 'Недостаточно прав' });
        }
        const access = await pool.query(
          `SELECT 1
           FROM enrollments en
           JOIN groups g ON en.group_id = g.id
           WHERE en.client_id = $1 AND g.teacher_id = $2
             AND en.status = 'активен'
           LIMIT 1`,
          [studentId, employeeId]
        );
        if (access.rows.length === 0) {
          return res.status(403).json({ error: 'Недостаточно прав' });
        }
      }

      const studentResult = await pool.query(
        `SELECT cl.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
                p.birth_date, cl.registration_date, cl.status
         FROM clients cl
         JOIN persons p ON cl.person_id = p.id
         WHERE cl.id = $1`,
        [studentId]
      );

      if (studentResult.rows.length === 0) {
        return res.status(404).json({ error: 'Студент не найден' });
      }

      // Преподаватель видит только свои группы студента и оценки только за них
      let teacherEmployeeId = null;
      if (req.user.role === 'преподаватель') {
        teacherEmployeeId = await currentEmployeeId(req);
      }

      const [groupsResult, paymentsResult, gradesResult] = await Promise.all([
        pool.query(
          `SELECT g.id, c.title AS course_title, c.language, c.level,
                  g.schedule, g.room, g.start_date, g.end_date,
                  en.enrollment_date, en.status
           FROM enrollments en
           JOIN groups g ON en.group_id = g.id
           JOIN courses c ON g.course_id = c.id
           WHERE en.client_id = $1 AND en.status = 'активен'
             AND ($2::int IS NULL OR g.teacher_id = $2)
           ORDER BY g.start_date`,
          [studentId, teacherEmployeeId]
        ),
        pool.query(
          `SELECT pay.id, pay.amount, pay.payment_date, pay.payment_type, pay.status,
                  con.total_amount, c.title AS course_title
           FROM payments pay
           JOIN contracts con ON pay.contract_id = con.id
           LEFT JOIN groups gr ON con.group_id = gr.id
           LEFT JOIN courses c ON gr.course_id = c.id
           WHERE con.client_id = $1
           ORDER BY pay.payment_date DESC`,
          [studentId]
        ),
        pool.query(
          `SELECT gr.grade_type, gr.grade_value, gr.lesson_date, gr.comment,
                  c.title AS course_title
           FROM grades gr
           JOIN enrollments en ON gr.enrollment_id = en.id
           JOIN groups g ON en.group_id = g.id
           JOIN courses c ON g.course_id = c.id
           WHERE en.client_id = $1
             AND ($2::int IS NULL OR g.teacher_id = $2)
           ORDER BY gr.lesson_date DESC`,
          [studentId, teacherEmployeeId]
        )
      ]);

      res.json({
        student: studentResult.rows[0],
        groups: groupsResult.rows,
        // Преподаватель видит карточки только своих студентов, но финансовые
        // данные к его области доступа не относятся.
        payments: req.user.role === 'преподаватель' ? [] : paymentsResult.rows,
        grades: gradesResult.rows
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  }
);

// ---------------------------------------------------------------------------
// POST /api/students — создать студента вручную (менеджер/директор)
// ---------------------------------------------------------------------------
router.post('/', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  const client = await pool.connect();
  try {
    const { last_name, first_name, middle_name, email, phone, birth_date, passport_data } = req.body;

    if (!last_name || !first_name) {
      return res.status(400).json({ error: 'Фамилия и имя обязательны' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Некорректный email' });
    }
    if (birth_date && !isValidDate(birth_date)) {
      return res.status(400).json({ error: 'Некорректная дата рождения' });
    }

    await client.query('BEGIN');

    const personResult = await client.query(
      `INSERT INTO persons (last_name, first_name, middle_name, email, phone, birth_date, passport_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [last_name, first_name, middle_name || null, email || null,
       phone || null, birth_date || null, passport_data || null]
    );

    const clientResult = await client.query(
      'INSERT INTO clients (person_id) VALUES ($1) RETURNING *',
      [personResult.rows[0].id]
    );

    await client.query('COMMIT');
    res.status(201).json(clientResult.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    sendDbError(res, err);
  } finally {
    client.release();
  }
});

// ---------------------------------------------------------------------------
// PUT /api/students/:id — изменить данные студента (менеджер/директор)
// Менеджер правит карточку учащегося: ФИО, контакты, дату рождения, паспорт.
// ---------------------------------------------------------------------------
router.put('/:id', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  const studentId = parseInt(req.params.id, 10);
  if (!Number.isInteger(studentId)) {
    return res.status(400).json({ error: 'Некорректный идентификатор' });
  }

  const {
    last_name, first_name, middle_name, email, phone, birth_date, passport_data,
  } = req.body;

  if (last_name !== undefined && !String(last_name).trim()) {
    return res.status(400).json({ error: 'Фамилия не может быть пустой' });
  }
  if (first_name !== undefined && !String(first_name).trim()) {
    return res.status(400).json({ error: 'Имя не может быть пустым' });
  }
  if (email !== undefined && email !== '' && !isValidEmail(email)) {
    return res.status(400).json({ error: 'Некорректный email' });
  }
  if (birth_date !== undefined && birth_date !== '' && !isValidDate(birth_date)) {
    return res.status(400).json({ error: 'Некорректная дата рождения' });
  }

  const db = await pool.connect();
  try {
    await db.query('BEGIN');

    const owner = await db.query(
      'SELECT person_id FROM clients WHERE id = $1',
      [studentId]
    );
    if (owner.rows.length === 0) {
      await db.query('ROLLBACK');
      return res.status(404).json({ error: 'Студент не найден' });
    }

    const personId = owner.rows[0].person_id;

    // COALESCE оставляет прежнее значение, если поле не передано.
    // Пустая строка в необязательных полях очищает значение.
    const updated = await db.query(
      `UPDATE persons
       SET last_name = COALESCE($1, last_name),
           first_name = COALESCE($2, first_name),
           middle_name = CASE WHEN $3::text IS NULL THEN middle_name ELSE NULLIF($3, '') END,
           email = CASE WHEN $4::text IS NULL THEN email ELSE NULLIF($4, '') END,
           phone = CASE WHEN $5::text IS NULL THEN phone ELSE NULLIF($5, '') END,
           birth_date = CASE WHEN $6::text IS NULL THEN birth_date
                             ELSE NULLIF($6, '')::date END,
           passport_data = CASE WHEN $7::text IS NULL THEN passport_data
                                ELSE NULLIF($7, '') END
       WHERE id = $8
       RETURNING id, last_name, first_name, middle_name, email, phone,
                 birth_date, passport_data`,
      [
        last_name !== undefined ? String(last_name).trim() : null,
        first_name !== undefined ? String(first_name).trim() : null,
        middle_name !== undefined ? String(middle_name) : null,
        email !== undefined ? String(email) : null,
        phone !== undefined ? String(phone) : null,
        birth_date !== undefined ? String(birth_date ?? '') : null,
        passport_data !== undefined ? String(passport_data) : null,
        personId,
      ]
    );

    await db.query('COMMIT');
    res.json({
      message: 'Данные студента обновлены',
      // id здесь — идентификатор клиента, а не физ. лица,
      // поэтому ставим его после spread.
      student: { ...updated.rows[0], id: studentId },
    });
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    sendDbError(res, err);
  } finally {
    db.release();
  }
});

module.exports = router;
