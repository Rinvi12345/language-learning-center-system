const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authenticateToken, authorizeRoles, optionalAuth } = require('../middleware/auth');

const SUPPORT_ROLES = ['поддержка', 'директор'];

const CATEGORIES = ['вопрос', 'ошибка', 'оплата', 'доступ', 'другое'];
const PRIORITIES = ['низкий', 'обычный', 'высокий'];
const STATUSES = ['открыто', 'в работе', 'решено', 'закрыто'];

function isSupport(user) {
  return !!user && SUPPORT_ROLES.includes(user.role);
}

// ---------------------------------------------------------------------------
// POST /api/support/tickets — создать обращение
// Доступно авторизованным и посетителям без входа (contact_email обязателен).
// ---------------------------------------------------------------------------
router.post('/tickets', optionalAuth, async (req, res) => {
  try {
    const { subject, message, category, priority, page_url, contact_email } = req.body;

    if (!subject || !String(subject).trim()) {
      return res.status(400).json({ error: 'Укажите тему обращения' });
    }
    if (!message || !String(message).trim()) {
      return res.status(400).json({ error: 'Опишите проблему или вопрос' });
    }

    const cat = category || 'вопрос';
    if (!CATEGORIES.includes(cat)) {
      return res.status(400).json({ error: 'Недопустимая категория обращения' });
    }

    const prio = priority || 'обычный';
    if (!PRIORITIES.includes(prio)) {
      return res.status(400).json({ error: 'Недопустимый приоритет' });
    }

    // Без авторизации нужен контакт для ответа
    const email = contact_email ? String(contact_email).trim() : null;
    if (!req.user && !email) {
      return res.status(400).json({ error: 'Укажите email для ответа' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Некорректный email' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const ticketResult = await client.query(
        `INSERT INTO support_tickets
           (user_id, contact_email, subject, category, priority, status, page_url)
         VALUES ($1, $2, $3, $4, $5, 'открыто', $6)
         RETURNING id, subject, status, category, priority, created_at`,
        [
          req.user?.id ?? null,
          email,
          String(subject).trim(),
          cat,
          prio,
          page_url ? String(page_url).slice(0, 300) : null
        ]
      );

      const ticket = ticketResult.rows[0];

      await client.query(
        `INSERT INTO support_messages (ticket_id, sender_id, sender_role, body)
         VALUES ($1, $2, $3, $4)`,
        [
          ticket.id,
          req.user?.id ?? null,
          req.user?.role ?? 'гость',
          String(message).trim()
        ]
      );

      await client.query('COMMIT');

      res.status(201).json({
        message: 'Обращение отправлено. Поддержка ответит в ближайшее время.',
        ticket
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось создать обращение' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/support/tickets — список обращений
// Пользователь видит свои, поддержка и директор — все.
// ---------------------------------------------------------------------------
router.get('/tickets', authenticateToken, async (req, res) => {
  try {
    const { status, category, scope } = req.query;
    const params = [];
    const conditions = [];

    const seesAll = isSupport(req.user);

    // Обычный пользователь видит только свои обращения
    if (!seesAll) {
      params.push(req.user.id);
      conditions.push(`t.user_id = $${params.length}`);
    } else if (scope === 'mine') {
      // Сотрудник поддержки может отфильтровать обращения, назначенные ему
      params.push(req.user.id);
      conditions.push(`t.assigned_to = $${params.length}`);
    }

    if (status && STATUSES.includes(status)) {
      params.push(status);
      conditions.push(`t.status = $${params.length}`);
    }

    if (category && CATEGORIES.includes(category)) {
      params.push(category);
      conditions.push(`t.category = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query(
      `SELECT t.id, t.subject, t.category, t.priority, t.status,
              t.page_url, t.contact_email, t.created_at, t.updated_at, t.closed_at,
              t.user_id, u.login AS author_login,
              t.assigned_to, a.login AS assignee_login,
              COALESCE(p.last_name || ' ' || p.first_name, u.login, t.contact_email, 'Гость')
                AS author_name,
              (SELECT COUNT(*)::INTEGER FROM support_messages m
                WHERE m.ticket_id = t.id AND m.is_internal = FALSE) AS messages_count,
              (SELECT m.body FROM support_messages m
                WHERE m.ticket_id = t.id AND m.is_internal = FALSE
                ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
              (SELECT m.sender_role FROM support_messages m
                WHERE m.ticket_id = t.id AND m.is_internal = FALSE
                ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_sender_role
       FROM support_tickets t
       LEFT JOIN users u ON t.user_id = u.id
       LEFT JOIN persons p ON u.person_id = p.id
       LEFT JOIN users a ON t.assigned_to = a.id
       ${where}
       ORDER BY
         CASE t.status WHEN 'открыто' THEN 1 WHEN 'в работе' THEN 2
                       WHEN 'решено' THEN 3 ELSE 4 END,
         t.created_at DESC`,
      params
    );

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/support/tickets/:id — обращение с перепиской
// ---------------------------------------------------------------------------
router.get('/tickets/:id', authenticateToken, async (req, res) => {
  try {
    const ticketId = parseInt(req.params.id, 10);
    if (!Number.isInteger(ticketId)) {
      return res.status(400).json({ error: 'Некорректный номер обращения' });
    }

    const ticketResult = await pool.query(
      `SELECT t.*, u.login AS author_login,
              COALESCE(p.last_name || ' ' || p.first_name, u.login, t.contact_email, 'Гость')
                AS author_name,
              a.login AS assignee_login
       FROM support_tickets t
       LEFT JOIN users u ON t.user_id = u.id
       LEFT JOIN persons p ON u.person_id = p.id
       LEFT JOIN users a ON t.assigned_to = a.id
       WHERE t.id = $1`,
      [ticketId]
    );

    if (ticketResult.rows.length === 0) {
      return res.status(404).json({ error: 'Обращение не найдено' });
    }

    const ticket = ticketResult.rows[0];

    // Доступ: автор или сотрудник поддержки
    const isAuthor = ticket.user_id === req.user.id;
    if (!isAuthor && !isSupport(req.user)) {
      return res.status(403).json({ error: 'Недостаточно прав доступа' });
    }

    const canSeeInternal = isSupport(req.user);

    const messagesResult = await pool.query(
      `SELECT m.id, m.body, m.is_internal, m.created_at,
              m.sender_id, m.sender_role,
              COALESCE(p.last_name || ' ' || p.first_name, u.login, 'Гость') AS sender_name,
              u.login AS sender_login
       FROM support_messages m
       LEFT JOIN users u ON m.sender_id = u.id
       LEFT JOIN persons p ON u.person_id = p.id
       WHERE m.ticket_id = $1
         ${canSeeInternal ? '' : 'AND m.is_internal = FALSE'}
       ORDER BY m.created_at, m.id`,
      [ticketId]
    );

    res.json({ ticket, messages: messagesResult.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/support/tickets/:id/messages — ответить в обращении
// ---------------------------------------------------------------------------
router.post('/tickets/:id/messages', authenticateToken, async (req, res) => {
  try {
    const ticketId = parseInt(req.params.id, 10);
    const { body, is_internal } = req.body;

    if (!Number.isInteger(ticketId)) {
      return res.status(400).json({ error: 'Некорректный номер обращения' });
    }
    if (!body || !String(body).trim()) {
      return res.status(400).json({ error: 'Введите текст сообщения' });
    }

    const ticketResult = await pool.query(
      'SELECT id, user_id, status FROM support_tickets WHERE id = $1',
      [ticketId]
    );

    if (ticketResult.rows.length === 0) {
      return res.status(404).json({ error: 'Обращение не найдено' });
    }

    const ticket = ticketResult.rows[0];
    const isAuthor = ticket.user_id === req.user.id;
    const support = isSupport(req.user);

    if (!isAuthor && !support) {
      return res.status(403).json({ error: 'Недостаточно прав доступа' });
    }

    // Внутренние заметки доступны только поддержке
    const internal = support && is_internal === true;

    if (ticket.status === 'закрыто' && !support) {
      return res.status(400).json({
        error: 'Обращение закрыто. Создайте новое, если проблема повторилась.'
      });
    }

    const insertResult = await pool.query(
      `INSERT INTO support_messages (ticket_id, sender_id, sender_role, body, is_internal)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, body, is_internal, created_at`,
      [ticketId, req.user.id, req.user.role, String(body).trim(), internal]
    );

    // Ответ поддержки переводит обращение в статус «в работе»
    if (support && !internal && ticket.status === 'открыто') {
      await pool.query(
        `UPDATE support_tickets
         SET status = 'в работе',
             assigned_to = COALESCE(assigned_to, $2),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [ticketId, req.user.id]
      );
    } else {
      await pool.query(
        'UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
        [ticketId]
      );
    }

    res.status(201).json({ message: 'Сообщение отправлено', message_row: insertResult.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Не удалось отправить сообщение' });
  }
});

// ---------------------------------------------------------------------------
// PATCH /api/support/tickets/:id — изменить статус/приоритет (поддержка)
// ---------------------------------------------------------------------------
router.patch(
  '/tickets/:id',
  authenticateToken,
  authorizeRoles(...SUPPORT_ROLES),
  async (req, res) => {
    try {
      const ticketId = parseInt(req.params.id, 10);
      const { status, priority, assigned_to } = req.body;

      if (!Number.isInteger(ticketId)) {
        return res.status(400).json({ error: 'Некорректный номер обращения' });
      }
      if (status !== undefined && !STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Недопустимый статус' });
      }
      if (priority !== undefined && !PRIORITIES.includes(priority)) {
        return res.status(400).json({ error: 'Недопустимый приоритет' });
      }

      const result = await pool.query(
        `UPDATE support_tickets
         SET status = COALESCE($1, status),
             priority = COALESCE($2, priority),
             assigned_to = COALESCE($3, assigned_to),
             updated_at = CURRENT_TIMESTAMP,
             closed_at = CASE
               WHEN $1 IN ('решено', 'закрыто') THEN CURRENT_TIMESTAMP
               WHEN $1 IS NOT NULL THEN NULL
               ELSE closed_at
             END
         WHERE id = $4
         RETURNING id, status, priority, assigned_to, updated_at, closed_at`,
        [
          status ?? null,
          priority ?? null,
          assigned_to === undefined ? null : assigned_to,
          ticketId
        ]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Обращение не найдено' });
      }

      res.json({ message: 'Обращение обновлено', ticket: result.rows[0] });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  }
);

// ---------------------------------------------------------------------------
// GET /api/support/stats — сводка для поддержки
// ---------------------------------------------------------------------------
router.get(
  '/stats',
  authenticateToken,
  authorizeRoles(...SUPPORT_ROLES),
  async (req, res) => {
    try {
      const result = await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'открыто')::INTEGER   AS open,
           COUNT(*) FILTER (WHERE status = 'в работе')::INTEGER  AS in_progress,
           COUNT(*) FILTER (WHERE status = 'решено')::INTEGER    AS resolved,
           COUNT(*) FILTER (WHERE status = 'закрыто')::INTEGER   AS closed,
           COUNT(*) FILTER (WHERE category = 'ошибка')::INTEGER  AS errors,
           COUNT(*)::INTEGER                                     AS total
         FROM support_tickets`
      );

      const recent = await pool.query(
        `SELECT t.id, t.subject, t.category, t.status, t.priority, t.created_at,
                COALESCE(p.last_name || ' ' || p.first_name, u.login, t.contact_email, 'Гость')
                  AS author_name
         FROM support_tickets t
         LEFT JOIN users u ON t.user_id = u.id
         LEFT JOIN persons p ON u.person_id = p.id
         WHERE t.status IN ('открыто', 'в работе')
         ORDER BY CASE t.priority WHEN 'высокий' THEN 1 WHEN 'обычный' THEN 2 ELSE 3 END,
                  t.created_at DESC
         LIMIT 5`
      );

      res.json({ counts: result.rows[0], recent: recent.rows });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  }
);

module.exports = router;
