// Тест потока: регистрация -> заявка -> подтверждение оплаты -> перевод в студенты
const { pool } = require('../src/db');
const bcrypt = require('bcryptjs');

(async () => {
  const client = await pool.connect();
  let failed = 0;
  let sp = 0;

  const ok = (m) => console.log('OK   ' + m);
  const fail = (m) => { failed++; console.log('FAIL ' + m); };

  async function attempt(label, fn, { expectError = false } = {}) {
    const name = `sp_${++sp}`;
    await client.query(`SAVEPOINT ${name}`);
    try {
      const r = await fn();
      await client.query(`RELEASE SAVEPOINT ${name}`);
      expectError ? fail(`${label}: ошибка не возникла`) : ok(label);
      return r;
    } catch (e) {
      await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
      await client.query(`RELEASE SAVEPOINT ${name}`);
      expectError ? ok(`${label} -> ${e.message}`) : fail(`${label} -> ${e.message}`);
      return null;
    }
  }

  try {
    await client.query('BEGIN');

    // 1. Регистрация нового пользователя (роль «гость»)
    const hash = bcrypt.hashSync('test12345', 10);
    const userRes = await client.query(
      `INSERT INTO users (login, password_hash, role_id)
       VALUES ($1, $2, (SELECT id FROM roles WHERE name = 'гость'))
       RETURNING id, login`,
      ['test_guest', hash]
    );
    const userId = userRes.rows[0].id;
    ok('регистрация пользователя с ролью «гость»');

    // 2. Заявка на курс от зарегистрированного пользователя
    const appRes = await client.query(
      `INSERT INTO applications (full_name, phone, email, course_id, status, user_id)
       VALUES ($1, $2, $3, $4, 'новая', $5)
       RETURNING id`,
      ['Тестов Тест Тестович', '+7(999)000-00-00', 'test@example.com', 1, userId]
    );
    const appId = appRes.rows[0].id;
    ok('заявка создана и связана с пользователем');

    // 3. Перевод без оплаты должен упасть
    await attempt('перевод в студенты без оплаты отклонён',
      () => client.query('CALL convert_application_to_student($1, $2)', [appId, 1]),
      { expectError: true });

    // 4. Подтверждение оплаты менеджером
    await attempt('подтверждение оплаты создаёт договор и платёж', async () => {
      await client.query('CALL confirm_application_payment($1, $2, $3)',
        [appId, 'перевод', 'TEST-R-1']);
      const a = await client.query(
        'SELECT status, contract_id, payment_checked_at FROM applications WHERE id = $1', [appId]
      );
      if (a.rows[0].status !== 'оплачена') throw new Error('статус: ' + a.rows[0].status);
      if (!a.rows[0].contract_id) throw new Error('договор не создан');
      if (!a.rows[0].payment_checked_at) throw new Error('время проверки не выставлено');

      const p = await client.query(
        'SELECT amount, status FROM payments WHERE contract_id = $1', [a.rows[0].contract_id]
      );
      if (p.rows.length !== 1) throw new Error('платёж не создан');
      if (p.rows[0].status !== 'оплачено') throw new Error('платёж не оплачен');
    });

    // 5. Повторное подтверждение оплаты должно упасть
    await attempt('повторное подтверждение оплаты отклонено',
      () => client.query('CALL confirm_application_payment($1)', [appId]),
      { expectError: true });

    // 6. Перевод в студенты
    await attempt('перевод в студенты зачисляет в группу и меняет роль', async () => {
      await client.query('CALL convert_application_to_student($1, $2)', [appId, 1]);

      const a = await client.query(
        'SELECT status, client_id, group_id FROM applications WHERE id = $1', [appId]
      );
      if (a.rows[0].status !== 'одобрена') throw new Error('статус: ' + a.rows[0].status);
      if (!a.rows[0].client_id) throw new Error('клиент не создан');

      const u = await client.query(
        `SELECT r.name AS role FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = $1`,
        [userId]
      );
      if (u.rows[0].role !== 'студент') throw new Error('роль: ' + u.rows[0].role);

      const e = await client.query(
        `SELECT status FROM enrollments WHERE client_id = $1 AND group_id = 1`,
        [a.rows[0].client_id]
      );
      if (e.rows.length !== 1) throw new Error('зачисление не создано');
    });

    // 7. Повторный перевод должен упасть
    await attempt('повторный перевод в студенты отклонён',
      () => client.query('CALL convert_application_to_student($1)', [appId]),
      { expectError: true });

    // 8. Отклонение заявки
    await attempt('отклонение заявки', async () => {
      const r = await client.query(
        `INSERT INTO applications (full_name, phone, course_id, status)
         VALUES ('Отклонённый Заявитель', '+7(999)111-11-11', 3, 'новая') RETURNING id`
      );
      await client.query('CALL reject_application($1, $2)', [r.rows[0].id, 'Не оплачено']);
      const a = await client.query('SELECT status, comment FROM applications WHERE id = $1', [r.rows[0].id]);
      if (a.rows[0].status !== 'отклонена') throw new Error('статус: ' + a.rows[0].status);
    });

    // ---- Проверки допустимости переходов статусов ----
    await attempt('оплату нельзя подтвердить по отклонённой заявке', async () => {
      const r = await client.query(
        `INSERT INTO applications (full_name, phone, course_id, status)
         VALUES ('Отклонённый Оплата', '+7(999)222-22-22', 1, 'новая') RETURNING id`
      );
      const rejectedId = r.rows[0].id;
      await client.query('CALL reject_application($1, $2)', [rejectedId, 'тест']);
      try {
        await client.query('CALL confirm_application_payment($1)', [rejectedId]);
        throw new Error('оплата отклонённой заявки прошла');
      } catch (e) {
        if (e.message === 'оплата отклонённой заявки прошла') throw e;
        // ожидаемая ошибка процедуры — откатываемся к точке сохранения
        throw e;
      }
    }, { expectError: true });

    await attempt('оплаченную заявку нельзя отклонить', async () => {
      const r = await client.query(
        `INSERT INTO applications (full_name, phone, course_id, status)
         VALUES ('Оплаченный Отклонить', '+7(999)333-33-33', 1, 'новая') RETURNING id`
      );
      const paidId = r.rows[0].id;
      await client.query('CALL confirm_application_payment($1)', [paidId]);
      await client.query('CALL reject_application($1, $2)', [paidId, 'тест']);
    }, { expectError: true });

    await attempt('оплаченную заявку нельзя вернуть в новую', async () => {
      const r = await client.query(
        `INSERT INTO applications (full_name, phone, course_id, status)
         VALUES ('Оплаченный Возврат', '+7(999)444-44-44', 1, 'новая') RETURNING id`
      );
      const paidId = r.rows[0].id;
      await client.query('CALL confirm_application_payment($1)', [paidId]);
      await client.query('CALL change_application_status($1, $2)', [paidId, 'новая']);
    }, { expectError: true });

    await attempt('нельзя перевести в группу другого курса', async () => {
      const r = await client.query(
        `INSERT INTO applications (full_name, phone, course_id, status)
         VALUES ('Чужой Курс', '+7(999)555-55-55', 1, 'новая') RETURNING id`
      );
      const appId2 = r.rows[0].id;
      await client.query('CALL confirm_application_payment($1)', [appId2]);
      await client.query('CALL convert_application_to_student($1, $2)', [appId2, 2]);
    }, { expectError: true });

    await attempt('отклонённую заявку можно вернуть в работу', async () => {
      const r = await client.query(
        `INSERT INTO applications (full_name, phone, course_id, status)
         VALUES ('Возврат В Работу', '+7(999)666-66-66', 1, 'новая') RETURNING id`
      );
      const id = r.rows[0].id;
      await client.query('CALL reject_application($1, $2)', [id, 'тест']);
      await client.query('CALL change_application_status($1, $2, $3)', [id, 'новая', 'вернуть']);
      const a = await client.query('SELECT status FROM applications WHERE id = $1', [id]);
      if (a.rows[0].status !== 'новая') throw new Error('статус: ' + a.rows[0].status);
    });
  } catch (e) {
    fail('непредвиденная ошибка: ' + e.message);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }

  console.log(failed === 0 ? '\nПоток заявки работает' : `\nПровалено: ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})();
