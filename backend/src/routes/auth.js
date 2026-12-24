const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const bcrypt = require('bcryptjs');
const { generateToken, authenticateToken } = require('../middleware/auth');
const { isValidEmail } = require('../utils/validation');
const { rateLimit } = require('../middleware/rateLimit');

const SALT_ROUNDS = 10;

// ---------------------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------------------
router.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }), async (req, res) => {
  try {
    const { login, password } = req.body;

    if (!login || !password) {
      return res.status(400).json({ error: 'Логин и пароль обязательны' });
    }

    const result = await pool.query(
      `SELECT u.id, u.login, u.password_hash, u.person_id, u.is_active,
              r.name AS role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.login = $1 AND u.is_active = true`,
      [login]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Неверный логин или пароль' });
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      return res.status(401).json({ error: 'Неверный логин или пароль' });
    }

    const token = generateToken({
      id: user.id,
      login: user.login,
      role: user.role_name,
      person_id: user.person_id
    });

    res.json({
      token,
      user: {
        id: user.id,
        login: user.login,
        role: user.role_name,
        person_id: user.person_id
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/register
// Регистрация нового пользователя с подачей заявки на курс.
// Создаётся учётная запись с ролью «гость» и заявка, которую увидит менеджер.
// ---------------------------------------------------------------------------
router.post('/register', async (req, res) => {
  const client = await pool.connect();

  try {
    const {
      login,
      password,
      last_name,
      first_name,
      middle_name,
      phone,
      email,
      course_id
    } = req.body;

    // --- Валидация ---
    const errors = [];

    if (!login || String(login).trim().length < 3) {
      errors.push('Логин должен быть не короче 3 символов');
    }
    if (!password || String(password).length < 8) {
      errors.push('Пароль должен быть не короче 8 символов');
    }
    if (!last_name || !String(last_name).trim()) {
      errors.push('Укажите фамилию');
    }
    if (!first_name || !String(first_name).trim()) {
      errors.push('Укажите имя');
    }
    if (!phone || !String(phone).trim()) {
      errors.push('Укажите телефон');
    }
    if (!course_id) {
      errors.push('Выберите курс');
    }
    if (email && !isValidEmail(email)) {
      errors.push('Некорректный email');
    }

    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join('. ') });
    }

    await client.query('BEGIN');

    // Проверяем уникальность логина
    const exists = await client.query('SELECT 1 FROM users WHERE login = $1', [login]);
    if (exists.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Пользователь с таким логином уже существует' });
    }

    // Проверяем существование курса
    const course = await client.query(
      'SELECT id, title, price FROM courses WHERE id = $1 AND is_active = true AND enrollment_open = true',
      [course_id]
    );
    if (course.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Выбранный курс не найден' });
    }

    // Роль «гость» — до подтверждения оплаты менеджером
    const roleResult = await client.query(
      "SELECT id FROM roles WHERE name = 'гость'"
    );
    if (roleResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(500).json({ error: 'В системе не настроена роль «гость»' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const userResult = await client.query(
      `INSERT INTO users (login, password_hash, role_id)
       VALUES ($1, $2, $3)
       RETURNING id, login`,
      [String(login).trim(), passwordHash, roleResult.rows[0].id]
    );

    const user = userResult.rows[0];
    const fullName = [last_name, first_name, middle_name]
      .map((v) => (v ? String(v).trim() : ''))
      .filter(Boolean)
      .join(' ');

    const applicationResult = await client.query(
      `INSERT INTO applications (full_name, phone, email, course_id, status, user_id)
       VALUES ($1, $2, $3, $4, 'новая', $5)
       RETURNING id, status, created_at`,
      [fullName, phone, email || null, course_id, user.id]
    );

    await client.query('COMMIT');

    const token = generateToken({
      id: user.id,
      login: user.login,
      role: 'гость',
      person_id: null
    });

    res.status(201).json({
      token,
      user: {
        id: user.id,
        login: user.login,
        role: 'гость',
        person_id: null
      },
      application: {
        id: applicationResult.rows[0].id,
        status: applicationResult.rows[0].status,
        course_title: course.rows[0].title,
        course_price: course.rows[0].price
      }
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Пользователь с таким логином уже существует' });
    }
    res.status(500).json({ error: 'Ошибка сервера' });
  } finally {
    client.release();
  }
});

// ---------------------------------------------------------------------------
// GET /api/auth/me
// ---------------------------------------------------------------------------
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.login, u.person_id, r.name AS role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/change-password
// ---------------------------------------------------------------------------
router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Укажите текущий и новый пароль' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Новый пароль должен быть не короче 8 символов' });
    }

    const result = await pool.query(
      'SELECT password_hash FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    const isMatch = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Неверный текущий пароль' });
    }

    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, req.user.id]);

    res.json({ message: 'Пароль изменён' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
