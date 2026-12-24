const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { authorizeRoles } = require('../middleware/auth');
const { sendDbError } = require('../utils/errors');
const { currentClientId } = require('../utils/scope');

// GET /api/payments - список платежей
router.get('/', authorizeRoles('директор', 'менеджер', 'бухгалтер', 'студент'), async (req, res) => {
  try {
    const { client_id, contract_id, start_date, end_date } = req.query;

    let query = `
      SELECT pay.id, pay.contract_id, pay.amount, pay.payment_date,
             pay.payment_type, pay.status, pay.receipt_number,
             con.total_amount,
             pers.last_name || ' ' || pers.first_name AS client_name,
             c.title AS course_title
       FROM payments pay
       JOIN contracts con ON pay.contract_id = con.id
       JOIN clients cl ON con.client_id = cl.id
       JOIN persons pers ON cl.person_id = pers.id
       LEFT JOIN groups gr ON con.group_id = gr.id
       LEFT JOIN courses c ON gr.course_id = c.id
       WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (client_id) {
      query += ` AND cl.id = $${paramIndex++}`;
      params.push(client_id);
    }
    if (contract_id) {
      query += ` AND con.id = $${paramIndex++}`;
      params.push(contract_id);
    }
    if (start_date) {
      query += ` AND pay.payment_date >= $${paramIndex++}`;
      params.push(start_date);
    }
    if (end_date) {
      query += ` AND pay.payment_date <= $${paramIndex++}`;
      params.push(end_date);
    }

    query += ` ORDER BY pay.payment_date DESC`;

    // Студент видит только свои платежи (фильтр по клиенту из БД, а не из
    // параметров запроса — иначе через client_id можно запросить чужие данные)
    if (req.user.role === 'студент') {
      const ownClientId = await currentClientId(req);
      if (ownClientId === null) return res.json([]);
      query = query.replace('WHERE 1=1', `WHERE cl.id = $${paramIndex++}`);
      params.push(ownClientId);
    }

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// POST /api/payments - создать платёж (менеджер/бухгалтер)
router.post('/', authorizeRoles('директор', 'менеджер', 'бухгалтер'), async (req, res) => {
  try {
    const { contract_id, amount, payment_type, receipt_number } = req.body;

    if (!contract_id || !amount) {
      return res.status(400).json({ error: 'contract_id и amount обязательны' });
    }
    if (!Number.isInteger(Number(contract_id)) || Number(contract_id) <= 0) {
      return res.status(400).json({ error: 'Некорректный номер договора' });
    }
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ error: 'Сумма платежа должна быть положительным числом' });
    }

    await pool.query('CALL register_payment($1, $2, $3, $4)', [
      contract_id,
      amount,
      payment_type || 'перевод',
      receipt_number || null
    ]);

    res.status(201).json({ message: 'Платёж зарегистрирован' });
  } catch (err) {
    sendDbError(res, err);
  }
});

// GET /api/payments/debt - задолженность студента
router.get('/debt/:client_id', authorizeRoles('директор', 'менеджер', 'бухгалтер', 'студент'), async (req, res) => {
  try {
    const clientId = parseInt(req.params.client_id);

    // Студент видит только свою задолженность. Если профиль клиента не найден —
    // отказ, а не доступ ко всей таблице.
    if (req.user.role === 'студент') {
      const ownClientId = await currentClientId(req);
      if (ownClientId === null || ownClientId !== clientId) {
        return res.status(403).json({ error: 'Недостаточно прав' });
      }
    }

    const result = await pool.query('SELECT * FROM calculate_student_debt($1)', [clientId]);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
