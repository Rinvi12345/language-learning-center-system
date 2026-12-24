const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { optionalAuth, authorizeRoles } = require('../middleware/auth');

// Роутер публичный, но операции изменения требуют роли.
// optionalAuth заполняет req.user, если клиент прислал токен.
router.use(optionalAuth);

// ---------------------------------------------------------------------------
// GET /api/courses — публичный каталог курсов.
// Доступен без авторизации (гостевой режим на главном экране).
// По умолчанию отдаёт только курсы с открытым набором; ?all=1 — все активные.
// Преподаватель видит только курсы, по которым у него есть группы.
// ---------------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const { language, level, minPrice, maxPrice, search, all } = req.query;
    let query = `
      SELECT c.id, c.title, c.language, c.level, c.duration_weeks, c.price,
             c.description, c.is_active, c.enrollment_open,
             COALESCE((
               SELECT COUNT(*) FROM groups g
               WHERE g.course_id = c.id AND g.status <> 'закрыт'
             ), 0)::INTEGER AS groups_count
      FROM courses c
      WHERE c.is_active = true
    `;
    const params = [];
    let paramIndex = 1;

    // Каталог для записи показывает только открытый набор
    if (all !== '1') {
      query += ` AND c.enrollment_open = true`;
    }

    if (language) {
      query += ` AND c.language ILIKE $${paramIndex++}`;
      params.push(`%${language}%`);
    }
    if (level) {
      query += ` AND c.level = $${paramIndex++}`;
      params.push(level);
    }
    if (minPrice) {
      query += ` AND c.price >= $${paramIndex++}`;
      params.push(parseFloat(minPrice));
    }
    if (maxPrice) {
      query += ` AND c.price <= $${paramIndex++}`;
      params.push(parseFloat(maxPrice));
    }
    if (search) {
      query += ` AND (c.title ILIKE $${paramIndex} OR c.language ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    // Преподаватель — только свои курсы (через закреплённые группы)
    if (req.user && req.user.role === 'преподаватель') {
      if (!req.user.person_id) {
        return res.json([]);
      }
      const employee = await pool.query(
        'SELECT id FROM employees WHERE person_id = $1',
        [req.user.person_id]
      );
      if (employee.rows.length === 0) {
        return res.json([]);
      }
      query += ` AND EXISTS (
                   SELECT 1 FROM groups g2
                   WHERE g2.course_id = c.id AND g2.teacher_id = $${paramIndex++}
                 )`;
      params.push(employee.rows[0].id);
    }

    query += ` ORDER BY c.language, c.level, c.title`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/courses/meta — справочники для фильтров каталога (публичный)
// ---------------------------------------------------------------------------
router.get('/meta', async (req, res) => {
  try {
    const [languages, levels] = await Promise.all([
      pool.query(
        `SELECT DISTINCT language FROM courses WHERE is_active = true ORDER BY language`
      ),
      pool.query(
        `SELECT DISTINCT level FROM courses
         WHERE is_active = true AND level IS NOT NULL ORDER BY level`
      )
    ]);

    res.json({
      languages: languages.rows.map((r) => r.language),
      levels: levels.rows.map((r) => r.level)
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/courses/:id — подробная информация о курсе (публичная)
// ---------------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const courseResult = await pool.query(
      'SELECT * FROM courses WHERE id = $1',
      [req.params.id]
    );

    if (courseResult.rows.length === 0) {
      return res.status(404).json({ error: 'Курс не найден' });
    }

    const groupsResult = await pool.query(
      `SELECT g.id, g.schedule, g.room, g.start_date, g.end_date,
              g.max_students, g.status,
              COUNT(en.id)::INTEGER AS current_students,
              (g.max_students - COUNT(en.id))::INTEGER AS free_places
       FROM groups g
       LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
       WHERE g.course_id = $1
       GROUP BY g.id, g.schedule, g.room, g.start_date, g.end_date,
                g.max_students, g.status
       ORDER BY g.start_date`,
      [req.params.id]
    );

    res.json({
      course: courseResult.rows[0],
      groups: groupsResult.rows
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/courses — создать курс (менеджер/директор)
// ---------------------------------------------------------------------------
router.post('/', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { title, language, level, duration_weeks, price, description } = req.body;

    if (!title || !language || !level || !duration_weeks || !price) {
      return res.status(400).json({ error: 'Все поля обязательны' });
    }

    const result = await pool.query(
      `INSERT INTO courses (title, language, level, duration_weeks, price, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [title, language, level, duration_weeks, price, description || null]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// PATCH /api/courses/:id/enrollment — открыть/закрыть набор (менеджер/директор)
// ---------------------------------------------------------------------------
router.patch('/:id/enrollment', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { enrollment_open } = req.body;

    if (typeof enrollment_open !== 'boolean') {
      return res.status(400).json({ error: 'Поле enrollment_open должно быть true или false' });
    }

    const result = await pool.query(
      `UPDATE courses SET enrollment_open = $1 WHERE id = $2
       RETURNING id, title, enrollment_open`,
      [enrollment_open, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Курс не найден' });
    }

    res.json({
      message: enrollment_open ? 'Набор открыт' : 'Набор закрыт',
      course: result.rows[0]
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// PUT /api/courses/:id — обновить курс
// ---------------------------------------------------------------------------
router.put('/:id', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const {
      title, language, level, duration_weeks, price,
      description, is_active, enrollment_open
    } = req.body;

    // Проверяем числовые поля до запроса
    if (duration_weeks !== undefined && duration_weeks !== null) {
      const weeks = Number(duration_weeks);
      if (!Number.isInteger(weeks) || weeks <= 0) {
        return res.status(400).json({ error: 'Длительность должна быть положительным числом' });
      }
    }
    if (price !== undefined && price !== null) {
      const p = Number(price);
      if (!Number.isFinite(p) || p <= 0) {
        return res.status(400).json({ error: 'Стоимость должна быть положительным числом' });
      }
    }

    const result = await pool.query(
      `UPDATE courses
       SET title = COALESCE($1, title),
           language = COALESCE($2, language),
           level = COALESCE($3, level),
           duration_weeks = COALESCE($4, duration_weeks),
           price = COALESCE($5, price),
           description = COALESCE($6, description),
           is_active = COALESCE($7, is_active),
           enrollment_open = COALESCE($8, enrollment_open)
       WHERE id = $9
       RETURNING *`,
      [
        title || null,
        language || null,
        level || null,
        duration_weeks ?? null,
        price ?? null,
        description ?? null,
        typeof is_active === 'boolean' ? is_active : null,
        typeof enrollment_open === 'boolean' ? enrollment_open : null,
        req.params.id
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Курс не найден' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    if (err.code === '23514') {
      return res.status(400).json({ error: 'Проверьте уровень (A1–C1), длительность и стоимость' });
    }
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// DELETE /api/courses/:id — удалить курс (только директор)
// ---------------------------------------------------------------------------
router.delete('/:id', authorizeRoles('директор'), async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM courses WHERE id = $1 RETURNING id',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Курс не найден' });
    }

    res.json({ message: 'Курс удалён' });
  } catch (err) {
    console.error(err);
    if (err.code === '23503') {
      return res.status(400).json({ error: 'На этот курс ссылаются группы или заявки' });
    }
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
