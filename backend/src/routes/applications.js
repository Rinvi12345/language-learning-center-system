const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { isValidEmail } = require('../utils/validation');

// ---------------------------------------------------------------------------
// GET /api/applications/my — заявки текущего пользователя (гость/студент)
// ---------------------------------------------------------------------------
router.get('/my', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT a.id, a.full_name, a.phone, a.email,
              a.course_id, c.title AS course_title, c.language, c.level,
              c.price AS course_price, c.duration_weeks,
              a.status, a.created_at, a.processed_at, a.comment,
              a.contract_id, a.client_id, a.group_id,
              (a.contract_id IS NOT NULL) AS payment_confirmed
       FROM applications a
       LEFT JOIN courses c ON a.course_id = c.id
       WHERE a.user_id = $1
       ORDER BY a.created_at DESC`,
      [req.user.id]
    );

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/applications — подать заявку на курс (для вошедшего пользователя)
// ---------------------------------------------------------------------------
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { course_id, phone, email, full_name } = req.body;

    if (!course_id) {
      return res.status(400).json({ error: 'Выберите курс' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Некорректный email' });
    }

    const course = await pool.query(
      'SELECT id, title, price FROM courses WHERE id = $1 AND is_active = true AND enrollment_open = true',
      [course_id]
    );

    if (course.rows.length === 0) {
      return res.status(400).json({ error: 'Курс не найден' });
    }

    // Данные заявителя: из профиля, если он уже известен
    let name = full_name;
    let phoneValue = phone;
    let emailValue = email;

    if (!name || !phoneValue) {
      const profile = await pool.query(
        `SELECT p.last_name, p.first_name, p.middle_name, p.phone, p.email
         FROM users u
         JOIN persons p ON u.person_id = p.id
         WHERE u.id = $1`,
        [req.user.id]
      );

      if (profile.rows.length > 0) {
        const p = profile.rows[0];
        if (!name) {
          name = [p.last_name, p.first_name, p.middle_name].filter(Boolean).join(' ');
        }
        if (!phoneValue) phoneValue = p.phone;
        if (!emailValue) emailValue = p.email;
      }
    }

    // Последняя заявка пользователя — источник ФИО/контактов
    if (!name || !phoneValue) {
      const lastApp = await pool.query(
        `SELECT full_name, phone, email FROM applications
         WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [req.user.id]
      );
      if (lastApp.rows.length > 0) {
        const a = lastApp.rows[0];
        if (!name) name = a.full_name;
        if (!phoneValue) phoneValue = a.phone;
        if (!emailValue) emailValue = a.email;
      }
    }

    if (!name || !phoneValue) {
      return res.status(400).json({ error: 'Укажите ФИО и телефон' });
    }

    const result = await pool.query(
      `INSERT INTO applications (full_name, phone, email, course_id, status, user_id)
       VALUES ($1, $2, $3, $4, 'новая', $5)
       RETURNING id, status, created_at`,
      [name, phoneValue, emailValue || null, course_id, req.user.id]
    );

    res.status(201).json({
      ...result.rows[0],
      course_title: course.rows[0].title,
      course_price: course.rows[0].price
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/applications — все заявки (менеджер/директор)
// ---------------------------------------------------------------------------
router.get('/', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { status } = req.query;
    let query = `
      SELECT a.id, a.full_name, a.phone, a.email,
             a.course_id, c.title AS course_title, c.language, c.level,
             c.price AS course_price,
             a.status, a.created_at, a.processed_at, a.comment,
             a.user_id, a.client_id, a.group_id, a.contract_id,
             a.payment_checked_at,
             (a.contract_id IS NOT NULL) AS payment_confirmed,
             u.login AS user_login,
             con.total_amount AS contract_amount,
             COALESCE((
               SELECT SUM(pay.amount) FROM payments pay
               WHERE pay.contract_id = a.contract_id AND pay.status = 'оплачено'
             ), 0) AS paid_amount
      FROM applications a
      LEFT JOIN courses c ON a.course_id = c.id
      LEFT JOIN users u ON a.user_id = u.id
      LEFT JOIN contracts con ON a.contract_id = con.id
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND a.status = $${paramIndex++}`;
      params.push(status);
    }

    query += ` ORDER BY
                 CASE a.status
                   WHEN 'новая' THEN 1
                   WHEN 'оплачена' THEN 2
                   WHEN 'одобрена' THEN 3
                   ELSE 4
                 END,
                 a.created_at DESC`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
