const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authorizeRoles } = require('../middleware/auth');
const { sendDbError } = require('../utils/errors');

// ---------------------------------------------------------------------------
// GET /api/manager/applications — заявки с информацией об оплате
// ---------------------------------------------------------------------------
router.get('/applications', authorizeRoles('директор', 'менеджер'), async (req, res) => {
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
             ), 0) AS paid_amount,
             (
               SELECT COUNT(*) FROM groups g
               WHERE g.course_id = a.course_id AND g.status <> 'закрыт'
             )::INTEGER AS available_groups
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

// ---------------------------------------------------------------------------
// POST /api/manager/applications/:id/confirm-payment
// Менеджер проверяет оплату курса и подтверждает её.
// Создаются договор и платёж на полную стоимость курса.
// ---------------------------------------------------------------------------
router.post(
  '/applications/:id/confirm-payment',
  authorizeRoles('директор', 'менеджер'),
  async (req, res) => {
    try {
      const applicationId = parseInt(req.params.id, 10);
      if (!Number.isInteger(applicationId)) {
        return res.status(400).json({ error: 'Некорректный номер заявки' });
      }

      const { payment_type, receipt_number } = req.body;

      await pool.query('CALL confirm_application_payment($1, $2, $3)', [
        applicationId,
        payment_type || 'перевод',
        receipt_number || null
      ]);

      const updated = await pool.query(
        `SELECT a.id, a.status, a.contract_id, a.payment_checked_at,
                con.total_amount AS contract_amount
         FROM applications a
         LEFT JOIN contracts con ON a.contract_id = con.id
         WHERE a.id = $1`,
        [applicationId]
      );

      res.json({
        message: 'Оплата подтверждена',
        application: updated.rows[0]
      });
    } catch (err) {
      console.error(err);
      sendDbError(res, err);
    }
  }
);

// ---------------------------------------------------------------------------
// POST /api/manager/applications/:id/convert
// Перевод заявителя в студенты после подтверждённой оплаты.
// ---------------------------------------------------------------------------
router.post(
  '/applications/:id/convert',
  authorizeRoles('директор', 'менеджер'),
  async (req, res) => {
    try {
      const applicationId = parseInt(req.params.id, 10);
      if (!Number.isInteger(applicationId)) {
        return res.status(400).json({ error: 'Некорректный номер заявки' });
      }

      const { group_id } = req.body;
      const groupId = group_id ? parseInt(group_id, 10) : null;

      await pool.query('CALL convert_application_to_student($1, $2)', [
        applicationId,
        groupId
      ]);

      const updated = await pool.query(
        `SELECT a.id, a.status, a.client_id, a.group_id,
                u.login AS user_login,
                r.name AS user_role
         FROM applications a
         LEFT JOIN users u ON a.user_id = u.id
         LEFT JOIN roles r ON u.role_id = r.id
         WHERE a.id = $1`,
        [applicationId]
      );

      res.json({
        message: 'Заявитель переведён в студенты',
        application: updated.rows[0]
      });
    } catch (err) {
      console.error(err);
      sendDbError(res, err);
    }
  }
);

// ---------------------------------------------------------------------------
// POST /api/manager/applications/:id/reject — отклонить заявку
// ---------------------------------------------------------------------------
router.post(
  '/applications/:id/reject',
  authorizeRoles('директор', 'менеджер'),
  async (req, res) => {
    try {
      const applicationId = parseInt(req.params.id, 10);
      if (!Number.isInteger(applicationId)) {
        return res.status(400).json({ error: 'Некорректный номер заявки' });
      }

      const { comment } = req.body;
      await pool.query('CALL reject_application($1, $2)', [
        applicationId,
        comment || null
      ]);

      res.json({ message: 'Заявка отклонена' });
    } catch (err) {
      console.error(err);
      sendDbError(res, err);
    }
  }
);

// ---------------------------------------------------------------------------
// POST /api/manager/applications/:id/status — изменить статус заявки вручную
// Позволяет вернуть отклонённую заявку в работу.
// ---------------------------------------------------------------------------
router.post(
  '/applications/:id/status',
  authorizeRoles('директор', 'менеджер'),
  async (req, res) => {
    try {
      const applicationId = parseInt(req.params.id, 10);
      if (!Number.isInteger(applicationId)) {
        return res.status(400).json({ error: 'Некорректный номер заявки' });
      }

      const { status, comment } = req.body;
      const allowed = ['новая', 'оплачена', 'одобрена', 'отклонена'];

      if (!status || !allowed.includes(status)) {
        return res.status(400).json({
          error: 'Статус должен быть одним из: ' + allowed.join(', ')
        });
      }

      await pool.query('CALL change_application_status($1, $2, $3)', [
        applicationId,
        status,
        comment || null
      ]);

      const updated = await pool.query(
        `SELECT id, status, comment, processed_at, contract_id, client_id, group_id
         FROM applications WHERE id = $1`,
        [applicationId]
      );

      res.json({
        message: 'Статус заявки изменён',
        application: updated.rows[0]
      });
    } catch (err) {
      console.error(err);
      sendDbError(res, err);
    }
  }
);

// ---------------------------------------------------------------------------
// GET /api/manager/groups-for-application/:id
// Подходящие группы для зачисления по заявке (курс заявки)
// ---------------------------------------------------------------------------
router.get(
  '/groups-for-application/:id',
  authorizeRoles('директор', 'менеджер'),
  async (req, res) => {
    try {
      const applicationId = parseInt(req.params.id, 10);

      const result = await pool.query(
        `SELECT g.id, g.schedule, g.room, g.start_date, g.end_date,
                g.max_students, g.status,
                COUNT(en.id)::INTEGER AS current_students,
                (g.max_students - COUNT(en.id))::INTEGER AS free_places
         FROM groups g
         JOIN applications a ON a.course_id = g.course_id
         LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
         WHERE a.id = $1 AND g.status <> 'закрыт'
         GROUP BY g.id, g.schedule, g.room, g.start_date, g.end_date,
                  g.max_students, g.status
         HAVING (g.max_students - COUNT(en.id)) > 0
         ORDER BY g.start_date`,
        [applicationId]
      );

      res.json(result.rows);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  }
);

// ---------------------------------------------------------------------------
// GET /api/manager/students — студенты с группами и оплатой
// ---------------------------------------------------------------------------
router.get('/students', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT cl.id, p.last_name, p.first_name, p.middle_name, p.email, p.phone,
              p.birth_date, p.passport_data, cl.registration_date,
              c.title AS course_title, g.schedule, g.room, g.start_date,
              en.enrollment_date,
              COALESCE(con.total_amount, 0) AS total_amount,
              COALESCE(paid.paid_amount, 0) AS paid_amount,
              (COALESCE(con.total_amount, 0) - COALESCE(paid.paid_amount, 0)) AS debt
       FROM clients cl
       JOIN persons p ON cl.person_id = p.id
       LEFT JOIN enrollments en ON cl.id = en.client_id AND en.status = 'активен'
       LEFT JOIN groups g ON en.group_id = g.id
       LEFT JOIN courses c ON g.course_id = c.id
       LEFT JOIN LATERAL (
         SELECT con2.total_amount
         FROM contracts con2
         WHERE con2.client_id = cl.id
         ORDER BY con2.contract_date DESC
         LIMIT 1
       ) con ON true
       LEFT JOIN LATERAL (
         SELECT SUM(pay.amount) AS paid_amount
         FROM payments pay
         JOIN contracts con3 ON pay.contract_id = con3.id
         WHERE con3.client_id = cl.id AND pay.status = 'оплачено'
       ) paid ON true
       ORDER BY p.last_name, p.first_name`
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/manager/enroll — зачислить студента
// ---------------------------------------------------------------------------
router.post('/enroll', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { client_id, group_id } = req.body;

    if (!client_id || !group_id) {
      return res.status(400).json({ error: 'client_id и group_id обязательны' });
    }

    await pool.query('CALL enroll_student($1, $2)', [client_id, group_id]);
    res.json({ message: 'Студент зачислен' });
  } catch (err) {
    console.error(err);
    sendDbError(res, err);
  }
});

// ---------------------------------------------------------------------------
// POST /api/manager/expel — отчислить студента
// ---------------------------------------------------------------------------
router.post('/expel', authorizeRoles('директор', 'менеджер'), async (req, res) => {
  try {
    const { client_id, group_id } = req.body;

    if (!client_id || !group_id) {
      return res.status(400).json({ error: 'client_id и group_id обязательны' });
    }

    await pool.query('CALL expel_student($1, $2)', [client_id, group_id]);
    res.json({ message: 'Студент отчислен' });
  } catch (err) {
    console.error(err);
    sendDbError(res, err);
  }
});

module.exports = router;
