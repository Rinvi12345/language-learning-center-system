// Интеграционные тесты HTTP API на отдельной временной базе данных.
// Запуск: node tests/test-api.js (из папки backend)
//
// Скрипт создаёт временную БД, разворачивает схему, поднимает сервер на
// свободном порту, выполняет проверки и всё за собой удаляет.
// Основная база duolanguage при этом не изменяется.
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const { Client } = require('pg');
const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

const DB_NAME = `duolanguage_test_${process.pid}_${Date.now()}`;
const PORT = 3200 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}/api`;
const PASSWORD = 'user1234';

let failed = 0;
let passed = 0;

function ok(label) {
  passed += 1;
  console.log('OK   ' + label);
}

function check(condition, label, details = '') {
  if (condition) {
    ok(label);
  } else {
    failed += 1;
    console.log('FAIL ' + label + (details ? ' -> ' + details : ''));
  }
}

async function waitForServer(timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return true;
    } catch {
      // ещё не поднялся
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function req(token, urlPath, method = 'GET', body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${BASE}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await r.json();
  } catch {
    // not json
  }
  return { status: r.status, data };
}

async function login(loginName) {
  const r = await req(null, '/auth/login', 'POST', {
    login: loginName,
    password: PASSWORD,
  });
  if (r.status !== 200) {
    throw new Error(`Не удалось войти как ${loginName}: ${r.status} ${JSON.stringify(r.data)}`);
  }
  return r.data.token;
}

async function main() {
  const admin = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: 'postgres',
  });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${DB_NAME}"`);
  await admin.end();

  console.log(`Создана временная БД ${DB_NAME}`);

  const childEnv = {
    ...process.env,
    DB_NAME,
    PORT: String(PORT),
    JWT_SECRET: process.env.JWT_SECRET || 'test-secret-for-ci-only-0123456789abcdef',
  };

  const init = spawnSync(
    process.execPath,
    [path.join(ROOT, 'src', 'scripts', 'init-db.js')],
    { cwd: ROOT, env: childEnv, encoding: 'utf8' }
  );
  if (init.status !== 0) {
    console.log(init.stdout);
    console.log(init.stderr);
    throw new Error('Не удалось развернуть временную БД');
  }
  console.log('Схема и тестовые данные загружены');

  const server = spawn(process.execPath, [path.join(ROOT, 'src', 'index.js')], {
    cwd: ROOT,
    env: childEnv,
    stdio: 'ignore',
  });

  try {
    if (!(await waitForServer())) {
      throw new Error('Сервер не запустился');
    }
    console.log(`Сервер запущен на порту ${PORT}`);

    const manager = await login('manager');
    const director = await login('director');
    const student = await login('student1');
    const teacher1 = await login('teacher1');
    const teacher2 = await login('teacher2');
    const support = await login('support1');

    // ------------------------------------------------------------------
    // Аутентификация
    // ------------------------------------------------------------------
    let r = await req(null, '/groups/1');
    check(r.status === 401, 'без токена API возвращает 401', String(r.status));

    r = await req(null, '/auth/login', 'POST', { login: 'manager', password: 'wrong-password' });
    check(r.status === 401, 'неверный пароль отклонён', String(r.status));

    // ------------------------------------------------------------------
    // Студент: только свои данные
    // ------------------------------------------------------------------
    r = await req(student, '/groups/2');
    check(r.status === 403, 'студент не может открыть чужую группу', String(r.status));

    r = await req(student, '/groups/1');
    check(r.status === 200, 'студент открывает свою группу', String(r.status));

    r = await req(student, '/students/2');
    check(r.status === 403, 'студент не может открыть чужую карточку', String(r.status));

    r = await req(student, '/reports/performance?student_id=2');
    const perfIds = Array.isArray(r.data) ? [...new Set(r.data.map((x) => x.client_id))] : [];
    check(
      r.status === 200 && perfIds.length === 1 && perfIds[0] === 1,
      'student_id в отчёте успеваемости игнорируется для студента',
      JSON.stringify({ status: r.status, perfIds })
    );

    r = await req(student, '/reports/schedule');
    check(
      r.status === 200 && Array.isArray(r.data) && r.data.every((x) => x.group_id === 1),
      'студент видит расписание только своей группы',
      JSON.stringify({ status: r.status, count: r.data?.length })
    );

    r = await req(student, '/reports/debtors');
    check(
      r.status === 200 &&
        Array.isArray(r.data) &&
        r.data.every((x) => x.client_id === 1),
      'студент видит только свою задолженность',
      JSON.stringify({ status: r.status, rows: r.data?.length })
    );

    r = await req(student, '/payments/debt/2');
    check(r.status === 403, 'студент не может узнать чужой долг', String(r.status));

    r = await req(student, '/payments?client_id=2');
    check(
      r.status === 200 &&
        Array.isArray(r.data) &&
        r.data.every((x) => !x.client_name || x.client_name.startsWith('Иванов')),
      'client_id в фильтре платежей не обходит ограничение студента',
      JSON.stringify({ status: r.status, names: r.data?.map((x) => x.client_name) })
    );

    r = await req(student, '/students/my');
    check(
      r.status === 200 &&
        Array.isArray(r.data?.grades) &&
        r.data.grades.length > 0 &&
        Array.isArray(r.data?.attendance) &&
        r.data.attendance.length > 0 &&
        Array.isArray(r.data?.attendance_summary) &&
        r.data.attendance_summary.every((s) => s.attended_lessons <= s.total_lessons),
      'студент видит свои оценки и посещаемость',
      JSON.stringify({
        status: r.status,
        grades: r.data?.grades?.length,
        attendance: r.data?.attendance?.length,
      })
    );

    // ------------------------------------------------------------------
    // Преподаватель: только свои группы и студенты
    // ------------------------------------------------------------------
    r = await req(teacher1, '/groups/2');
    check(r.status === 403, 'преподаватель не может открыть чужую группу', String(r.status));

    r = await req(teacher1, '/students/2');
    check(r.status === 403, 'преподаватель не может открыть чужого студента', String(r.status));

    r = await req(teacher1, '/students/1');
    check(
      r.status === 200 && Array.isArray(r.data.payments) && r.data.payments.length === 0,
      'преподаватель не видит платежи в карточке студента',
      JSON.stringify({ status: r.status, payments: r.data?.payments?.length })
    );

    r = await req(teacher1, '/reports/performance');
    const teacherPerfIds = Array.isArray(r.data)
      ? [...new Set(r.data.map((x) => x.client_id))]
      : [];
    check(
      r.status === 200 && teacherPerfIds.length === 1 && teacherPerfIds[0] === 1,
      'преподаватель видит успеваемость только своих студентов',
      JSON.stringify({ status: r.status, teacherPerfIds })
    );

    r = await req(teacher1, '/director/report/performance');
    const dirPerfIds = Array.isArray(r.data)
      ? [...new Set(r.data.map((x) => x.client_id))]
      : [];
    check(
      r.status === 200 && dirPerfIds.length === 1 && dirPerfIds[0] === 1,
      '/director/report/performance ограничен для преподавателя',
      JSON.stringify({ status: r.status, dirPerfIds })
    );

    r = await req(teacher1, '/reports/schedule');
    check(
      r.status === 200 && Array.isArray(r.data) && r.data.every((x) => x.group_id === 1),
      'преподаватель видит расписание только своих групп',
      JSON.stringify({ status: r.status, groups: r.data?.map((x) => x.group_id) })
    );

    r = await req(teacher1, '/director/report/schedule');
    check(
      r.status === 200 && Array.isArray(r.data) && r.data.every((x) => x.group_id === 1),
      '/director/report/schedule ограничен для преподавателя',
      JSON.stringify({ status: r.status, groups: r.data?.map((x) => x.group_id) })
    );

    r = await req(teacher1, '/reports/students-search');
    check(
      r.status === 200 &&
        Array.isArray(r.data) &&
        r.data.length > 0 &&
        r.data.every((x) => x.last_name === 'Иванов'),
      'поиск студентов для преподавателя ограничен своими группами',
      JSON.stringify({ status: r.status, names: r.data?.map((x) => x.last_name) })
    );

    r = await req(teacher1, '/reports/students-search?group_id=2');
    check(
      r.status === 200 && Array.isArray(r.data) && r.data.length === 0,
      'поиск по чужой группе не обходит ограничение преподавателя',
      JSON.stringify({ status: r.status, rows: r.data?.length })
    );

    // ------------------------------------------------------------------
    // Обращения поддержки: менеджер не имеет доступа к чужим
    // ------------------------------------------------------------------
    r = await req(manager, '/support/tickets');
    check(
      r.status === 200 && Array.isArray(r.data) && r.data.length === 0,
      'менеджер не видит чужие обращения поддержки',
      JSON.stringify({ status: r.status, count: r.data?.length })
    );

    r = await req(manager, '/support/tickets/1');
    check(r.status === 403, 'менеджер не может открыть чужое обращение', String(r.status));

    r = await req(support, '/support/tickets');
    check(
      r.status === 200 && Array.isArray(r.data) && r.data.length > 0,
      'поддержка по-прежнему видит все обращения',
      JSON.stringify({ status: r.status, count: r.data?.length })
    );

    // ------------------------------------------------------------------
    // Ошибки БД не утекают клиенту
    // ------------------------------------------------------------------
    r = await req(manager, '/payments', 'POST', { contract_id: 1, amount: 'abc' });
    check(
      r.status === 400 &&
        typeof r.data?.error === 'string' &&
        !/numeric|синтаксис|postgres/i.test(r.data.error),
      'некорректная сумма отклоняется без сырой ошибки PostgreSQL',
      JSON.stringify({ status: r.status, error: r.data?.error })
    );

    r = await req(manager, '/students', 'POST', {
      last_name: 'Тест',
      first_name: 'Тест',
      birth_date: 'не дата',
    });
    check(
      r.status === 400 && r.data?.error === 'Некорректная дата рождения',
      'некорректная дата рождения — 400, а не 500',
      JSON.stringify({ status: r.status, error: r.data?.error })
    );

    r = await req(manager, '/manager/applications/999999/confirm-payment', 'POST', {});
    check(
      r.status === 400 && r.data?.error === 'Заявка не найдена',
      'контролируемая ошибка процедуры возвращается как 400',
      JSON.stringify({ status: r.status, error: r.data?.error })
    );

    r = await req(director, '/payments', 'POST', { contract_id: 999999, amount: 100 });
    check(
      r.status === 400 && r.data?.error === 'Договор не найден',
      'ошибка отсутствующего договора не раскрывает детали БД',
      JSON.stringify({ status: r.status, error: r.data?.error })
    );

    // ------------------------------------------------------------------
    // Переходы статусов заявок через API
    // ------------------------------------------------------------------
    r = await req(manager, '/manager/applications/1/reject', 'POST', { comment: 'тест' });
    check(r.status === 200, 'менеджер отклоняет новую заявку', JSON.stringify(r.data));

    r = await req(manager, '/manager/applications/1/confirm-payment', 'POST', {});
    check(
      r.status === 400,
      'оплату нельзя подтвердить по отклонённой заявке',
      JSON.stringify({ status: r.status, error: r.data?.error })
    );

    r = await req(manager, '/manager/applications/2/confirm-payment', 'POST', {});
    check(r.status === 200, 'оплата по новой заявке подтверждается', JSON.stringify(r.data));

    r = await req(manager, '/manager/applications/2/reject', 'POST', { comment: 'нельзя' });
    check(
      r.status === 400,
      'оплаченную заявку нельзя отклонить',
      JSON.stringify({ status: r.status, error: r.data?.error })
    );

    r = await req(manager, '/manager/applications/1/status', 'POST', {
      status: 'новая',
      comment: 'возврат',
    });
    check(r.status === 200, 'отклонённую заявку можно вернуть в работу', JSON.stringify(r.data));

    r = await req(manager, '/manager/applications/2/status', 'POST', { status: 'новая' });
    check(r.status === 400, 'оплаченную заявку нельзя вернуть в новую', JSON.stringify(r.data));

    r = await req(manager, '/manager/applications/2/convert', 'POST', { group_id: 2 });
    check(r.status === 400, 'нельзя перевести в группу чужого курса', JSON.stringify(r.data));

    // ------------------------------------------------------------------
    // Журнал посещаемости и оценок
    // ------------------------------------------------------------------
    r = await req(teacher1, '/journal/groups');
    check(
      r.status === 200 && Array.isArray(r.data) && r.data.every((g) => g.id === 1),
      'журнал: преподаватель видит только свои группы',
      JSON.stringify({ status: r.status, groups: r.data?.map((g) => g.id) })
    );

    r = await req(teacher1, '/journal/groups/1');
    check(
      r.status === 200 && Array.isArray(r.data.students) && r.data.students.length === 1,
      'журнал: своя группа открывается',
      JSON.stringify({ status: r.status, students: r.data?.students?.length })
    );

    r = await req(teacher1, '/journal/groups/2');
    check(r.status === 403, 'журнал: чужая группа закрыта', String(r.status));

    r = await req(student, '/journal/groups');
    check(r.status === 403, 'журнал: студенту недоступен', String(r.status));

    r = await req(teacher2, '/journal/groups/1/grades', 'POST', {
      enrollment_id: 1,
      grade_type: 'тест',
      grade_value: '50',
    });
    check(r.status === 403, 'журнал: чужой преподаватель не может ставить оценку', String(r.status));

    const testDate = '2020-02-02';
    r = await req(teacher1, '/journal/groups/1/attendance', 'POST', {
      enrollment_id: 1,
      lesson_date: testDate,
      attended: true,
    });
    check(r.status === 201, 'журнал: отметка посещаемости создаётся', JSON.stringify(r.data));

    r = await req(teacher1, '/journal/groups/1/attendance', 'POST', {
      enrollment_id: 1,
      lesson_date: testDate,
      attended: false,
    });
    check(
      r.status === 201 && r.data?.attendance?.attended === false,
      'журнал: повторная отметка обновляет ту же запись',
      JSON.stringify({ status: r.status, row: r.data?.attendance })
    );

    r = await req(teacher1, '/journal/groups/1/attendance', 'POST', {
      enrollment_id: 2,
      lesson_date: testDate,
      attended: true,
    });
    check(r.status === 400, 'журнал: нельзя отметить студента из другой группы', JSON.stringify(r.data));

    r = await req(teacher1, '/journal/groups/1/attendance', 'POST', {
      enrollment_id: 1,
      lesson_date: 'не дата',
      attended: true,
    });
    check(r.status === 400, 'журнал: некорректная дата отклонена', JSON.stringify(r.data));

    r = await req(teacher1, '/journal/groups/1/grades', 'POST', {
      enrollment_id: 1,
      grade_type: 'тест',
      grade_value: '77',
      lesson_date: testDate,
      comment: 'API-тест',
    });
    check(r.status === 201 && r.data?.grade?.id, 'журнал: оценка создаётся', JSON.stringify(r.data));
    const gradeId = r.data?.grade?.id;

    r = await req(teacher1, `/journal/grades/${gradeId}`, 'DELETE');
    check(r.status === 200, 'журнал: оценка удаляется', JSON.stringify(r.data));

    r = await req(teacher1, `/journal/grades/${gradeId}`, 'DELETE');
    check(r.status === 404, 'журнал: повторное удаление — 404', String(r.status));

    // ------------------------------------------------------------------
    // Актуальность роли из БД после перевода заявителя в студента
    // ------------------------------------------------------------------
    const uniqueLogin = `apitest_${Date.now()}`;
    r = await req(null, '/auth/register', 'POST', {
      login: uniqueLogin,
      password: 'testpass123',
      last_name: 'Апи',
      first_name: 'Тестов',
      phone: '+7(900)000-00-01',
      email: 'api-test@example.com',
      course_id: 1,
    });
    check(r.status === 201, 'регистрация гостя с заявкой работает', JSON.stringify(r.data?.error));
    const guestToken = r.data?.token;

    r = await req(guestToken, '/students/my');
    check(r.status === 403, 'гость не является студентом до перевода', String(r.status));

    r = await req(manager, '/manager/applications?status=новая');
    const newApps = Array.isArray(r.data) ? r.data : [];
    const app = newApps.find((a) => a.full_name === 'Апи Тестов');
    check(!!app, 'новая регистрация видна менеджеру', JSON.stringify(r.data?.slice?.(-2)));

    if (app) {
      r = await req(manager, `/manager/applications/${app.id}/confirm-payment`, 'POST', {});
      check(r.status === 200, 'оплата новой регистрации подтверждается', JSON.stringify(r.data));

      r = await req(manager, `/manager/applications/${app.id}/convert`, 'POST', { group_id: 1 });
      check(r.status === 200, 'гость переводится в студента', JSON.stringify(r.data));

      r = await req(guestToken, '/students/my');
      check(
        r.status === 200 && r.data?.student?.last_name === 'Апи',
        'старый JWT гостя сразу получает права студента (роль из БД)',
        JSON.stringify({ status: r.status, error: r.data?.error })
      );

      r = await req(guestToken, '/journal/groups/1');
      check(r.status === 403, 'новый студент не получает доступ к журналу', String(r.status));
    }

    // ------------------------------------------------------------------
    // Закрытый набор курса
    // ------------------------------------------------------------------
    r = await req(manager, '/courses/4/enrollment', 'PATCH', { enrollment_open: false });
    check(r.status === 200, 'менеджер закрывает набор на курс', JSON.stringify(r.data));

    r = await req(student, '/applications', 'POST', { course_id: 4 });
    check(r.status === 400, 'заявка на курс с закрытым набором отклонена', JSON.stringify(r.data));

    r = await req(null, '/auth/register', 'POST', {
      login: `closed_${Date.now()}`,
      password: 'testpass123',
      last_name: 'Закрытый',
      first_name: 'Курс',
      phone: '+7(900)000-00-02',
      course_id: 4,
    });
    check(r.status === 400, 'регистрация на курс с закрытым набором отклонена', JSON.stringify(r.data));

    // ------------------------------------------------------------------
    // Заголовки безопасности и CORS
    // ------------------------------------------------------------------
    const rootResponse = await fetch(`http://127.0.0.1:${PORT}/`);
    const csp = rootResponse.headers.get('content-security-policy') || '';
    check(
      csp.includes("default-src 'self'") && csp.includes("object-src 'none'"),
      'CSP включён и ограничивает источники',
      csp
    );

    const corsResponse = await fetch(`${BASE}/health`, {
      headers: { Origin: 'http://evil.example' },
    });
    check(corsResponse.status === 403, 'CORS отклоняет посторонний Origin', String(corsResponse.status));

    const corsAllowed = await fetch(`${BASE}/health`, {
      headers: { Origin: `http://localhost:${PORT}` },
    });
    check(
      corsAllowed.status === 200 && !!corsAllowed.headers.get('access-control-allow-origin'),
      'CORS разрешает собственный Origin',
      String(corsAllowed.status)
    );

    // ------------------------------------------------------------------
    // Массовый перебор пароля ограничивается
    // ------------------------------------------------------------------
    let got429 = false;
    for (let i = 0; i < 25; i += 1) {
      const attempt = await req(null, '/auth/login', 'POST', {
        login: 'manager',
        password: `wrong-${i}`,
      });
      if (attempt.status === 429) {
        got429 = true;
        break;
      }
    }
    check(got429, 'после множества неудачных попыток входа возвращается 429');
  } finally {
    server.kill();
    await new Promise((resolve) => setTimeout(resolve, 800));

    const cleanup = new Client({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: 'postgres',
    });
    await cleanup.connect();
    await cleanup.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
    await cleanup.end();
    console.log(`Временная БД ${DB_NAME} удалена`);
  }

  console.log(
    failed === 0
      ? `\nВсе проверки API пройдены (${passed})`
      : `\nПровалено проверок: ${failed} из ${passed + failed}`
  );
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Критическая ошибка теста:', err);
  process.exit(1);
});
