const { pool } = require('../src/db');
(async () => {
  const checks = [
    ["SELECT * FROM get_teachers_by_specialization($1)", ['Английский']],
    ["SELECT * FROM get_payments_by_period($1,$2)", ['2024-09-01', '2024-12-31']],
    ["SELECT * FROM get_group_occupancy()", []],
    ["SELECT * FROM get_groups_by_language_level($1,$2)", ['Английский', 'A1']],
    ["SELECT * FROM search_students($1,$2)", ['Иван', null]],
    ["SELECT * FROM student_performance", []],
    ["SELECT * FROM schedule_view", []],
    ["SELECT * FROM center_summary", []],
    ["SELECT * FROM debtors_view", []],
    ["SELECT * FROM group_occupancy_view", []],
    ["SELECT * FROM calculate_student_debt($1)", [1]],
    ["SELECT * FROM generate_summary_report($1,$2)", ['2024-01-01', '2024-12-31']]
  ];

  let failed = 0;
  for (const [sql, params] of checks) {
    try {
      const r = await pool.query(sql, params);
      console.log(`OK   ${sql} -> ${r.rows.length} rows`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${sql} -> ${e.message}`);
    }
  }

  // Процедуры
  for (const [sql, params] of [
    ["CALL expel_student($1,$2)", [999999, 999999]]
  ]) {
    try {
      await pool.query(sql, params);
      console.log(`OK   ${sql}`);
    } catch (e) {
      console.log(`EXPECTED-ERR ${sql} -> ${e.message}`);
    }
  }

  console.log(failed === 0 ? '\nВсе объекты БД работают' : `\nПровалено: ${failed}`);
  await pool.end();
  process.exit(failed === 0 ? 0 : 1);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
