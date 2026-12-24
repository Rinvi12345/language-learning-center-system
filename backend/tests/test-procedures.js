const { pool } = require('../src/db');

// Тест хранимых процедур и триггеров.
// Клиент 1 (Иванов) имеет полностью оплаченный договор 1 (курс 1).
// Создаём ещё одну группу курса 1, зачисляем в неё, затем отчисляем.
// Все изменения откатываются в конце, база остаётся неизменной.
(async () => {
  const client = await pool.connect();
  let failed = 0;
  let spCounter = 0;

  const ok = (msg) => console.log('OK   ' + msg);
  const fail = (msg) => { failed++; console.log('FAIL ' + msg); };

  // Выполняет действие в отдельной точке сохранения, чтобы ошибка
  // не прерывала внешнюю транзакцию.
  async function attempt(label, fn, { expectError = false } = {}) {
    const sp = `sp_${++spCounter}`;
    await client.query(`SAVEPOINT ${sp}`);
    try {
      const result = await fn();
      await client.query(`RELEASE SAVEPOINT ${sp}`);
      if (expectError) {
        fail(`${label}: ошибка не возникла, но должна была`);
      } else {
        ok(label);
      }
      return result;
    } catch (e) {
      await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
      await client.query(`RELEASE SAVEPOINT ${sp}`);
      if (expectError) {
        ok(`${label} -> ${e.message}`);
      } else {
        fail(`${label} -> ${e.message}`);
      }
      return null;
    }
  }

  try {
    await client.query('BEGIN');

    let newGroupId;
    await attempt('создание группы курса 1 для проверки зачисления', async () => {
      const g = await client.query(
        `INSERT INTO groups (course_id, teacher_id, start_date, end_date,
                              schedule, room, max_students)
         VALUES (1, 3, '2025-01-10', '2025-06-10', 'Пн, Пт 10:00-11:30', '201', 5)
         RETURNING id`
      );
      newGroupId = g.rows[0].id;
    });

    await attempt('enroll_student зачисляет студента', async () => {
      await client.query('CALL enroll_student($1, $2)', [1, newGroupId]);
      const r = await client.query(
        'SELECT status FROM enrollments WHERE client_id = 1 AND group_id = $1',
        [newGroupId]
      );
      if (!(r.rows.length === 1 && r.rows[0].status === 'активен')) {
        throw new Error('запись не создана: ' + JSON.stringify(r.rows));
      }
    });

    await attempt('повторное зачисление отклонено',
      () => client.query('CALL enroll_student($1, $2)', [1, newGroupId]),
      { expectError: true });

    await attempt('зачисление без оплаты отклонено',
      () => client.query('CALL enroll_student($1, $2)', [8, 2]),
      { expectError: true });

    await attempt('зачисление в группу другого курса отклонено',
      () => client.query('CALL enroll_student($1, $2)', [1, 2]),
      { expectError: true });

    await attempt('переплата по договору отклонена',
      () => client.query('CALL register_payment($1,$2,$3,$4)', [3, 100, 'карта', 'TEST-OVER']),
      { expectError: true });

    await attempt('register_payment создаёт платёж и триггер меняет статус договора', async () => {
      const nc = await client.query(
        `INSERT INTO contracts (client_id, group_id, contract_date, total_amount, status)
         VALUES (8, 2, CURRENT_DATE, 5000, 'активен') RETURNING id`
      );
      const contractId = nc.rows[0].id;

      await client.query('CALL register_payment($1,$2,$3,$4)', [contractId, 5000, 'карта', 'TEST-OK']);

      const p = await client.query(
        'SELECT amount, status FROM payments WHERE contract_id = $1', [contractId]
      );
      const c = await client.query('SELECT status FROM contracts WHERE id = $1', [contractId]);
      if (p.rows.length !== 1) throw new Error('платёж не создан');
      if (c.rows[0].status !== 'оплачен') throw new Error('статус договора: ' + c.rows[0].status);
    });

    await attempt('expel_student отчисляет студента', async () => {
      await client.query('CALL expel_student($1,$2)', [1, newGroupId]);
      const r = await client.query(
        'SELECT status FROM enrollments WHERE client_id = 1 AND group_id = $1',
        [newGroupId]
      );
      if (!(r.rows.length === 1 && r.rows[0].status === 'отчислен')) {
        throw new Error('статус: ' + JSON.stringify(r.rows));
      }
    });

    await attempt('триггер отклоняет некорректные даты группы',
      () => client.query(
        `INSERT INTO groups (course_id, start_date, end_date, max_students)
         VALUES (1, '2025-05-01', '2025-01-01', 5)`
      ),
      { expectError: true });

    await attempt('триггер запрещает удаление активного преподавателя',
      () => client.query('DELETE FROM employees WHERE id = 3'),
      { expectError: true });
  } catch (e) {
    fail('непредвиденная ошибка: ' + e.message);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    await pool.end();
  }

  console.log(failed === 0 ? '\nВсе процедуры и триггеры работают' : `\nПровалено проверок: ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})();
