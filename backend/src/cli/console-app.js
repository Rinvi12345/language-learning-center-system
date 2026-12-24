// ============================================================================
// DuoLanguage — консольное приложение языкового учебного центра
// Курсовая работа по дисциплине «Системы управления базами данных»
// ============================================================================

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const bcrypt = require('bcryptjs');
const readline = require('readline');
const { pool } = require('../db');

const SALT_ROUNDS = 10;

// Роли так, как они записаны в таблице roles
const ROLES = {
  DIRECTOR: 'директор',
  MANAGER: 'менеджер',
  TEACHER: 'преподаватель',
  STUDENT: 'студент',
  ACCOUNTANT: 'бухгалтер'
};

// Статусы, используемые в базе данных
const STATUS = {
  ENROLLMENT_ACTIVE: 'активен',
  GROUP_ENROLL: 'набор',
  GROUP_CLOSED: 'закрыт',
  PAYMENT_PAID: 'оплачено',
  APPLICATION_NEW: 'новая',
  APPLICATION_APPROVED: 'одобрена',
  APPLICATION_REJECTED: 'отклонена'
};

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: Boolean(process.stdin.isTTY)
});

let currentUser = null; // { id, login, role, person_id }

// ============================================================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================================================

// Очередь строк ввода: не теряем данные, если они пришли до вызова question()
// (актуально при перенаправлении ввода из файла или конвейера).
const lineQueue = [];
const lineWaiters = [];
let inputClosed = false;

rl.on('line', (line) => {
  const waiter = lineWaiters.shift();
  if (waiter) {
    waiter(line);
  } else {
    lineQueue.push(line);
  }
});

rl.on('close', () => {
  inputClosed = true;
  while (lineWaiters.length > 0) {
    lineWaiters.shift()(null);
  }
});

function question(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);

    if (lineQueue.length > 0) {
      return resolve((lineQueue.shift() || '').trim());
    }
    if (inputClosed) {
      return shutdown(0);
    }
    lineWaiters.push((line) => {
      if (line === null) {
        return shutdown(0);
      }
      resolve((line || '').trim());
    });
  });
}

// Аккуратное завершение работы приложения
function shutdown(code = 0) {
  console.log('\nЗавершение работы...');
  try {
    rl.close();
  } catch (e) {
    // игнорируем
  }
  pool.end()
    .catch(() => {})
    .finally(() => process.exit(code));
  // Возвращаем «вечный» промис: процесс завершится через process.exit
  return new Promise(() => {});
}

function showLine() {
  console.log('================================================================');
}

function pause() {
  return question('\nНажмите Enter для продолжения...');
}

function fmt(value, width) {
  let s = (value === null || value === undefined || value === '') ? '-' : String(value);
  if (s.length > width) {
    s = s.slice(0, Math.max(1, width - 1)) + '…';
  }
  return s.padEnd(width);
}

function printTable(columns, rows) {
  const header = columns.map((c) => fmt(c.title, c.width)).join(' | ');
  console.log(header);
  console.log('-'.repeat(header.length));
  if (!rows || rows.length === 0) {
    console.log('(нет данных)');
    return;
  }
  for (const row of rows) {
    console.log(columns.map((c) => fmt(row[c.key], c.width)).join(' | '));
  }
}

function parseId(value) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Форматирование даты без сдвига часового пояса.
// node-postgres возвращает DATE как Date в локальной зоне, поэтому
// toISOString() даёт предыдущий день — используем локальные компоненты.
function formatDate(value) {
  if (!value) return '-';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '-';
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(value);
  return s.length > 10 ? s.slice(0, 10) : s;
}

function isDirector() {
  return currentUser.role === ROLES.DIRECTOR;
}

function isManager() {
  return currentUser.role === ROLES.MANAGER;
}

function isAccountant() {
  return currentUser.role === ROLES.ACCOUNTANT;
}

function canManage() {
  return isDirector() || isManager();
}

function noRights(what) {
  console.log(`Ошибка: недостаточно прав${what ? ' (' + what + ')' : ''}`);
}

// ============================================================================
// АУТЕНТИФИКАЦИЯ
// ============================================================================

async function login() {
  showLine();
  console.log('  ВХОД В СИСТЕМУ');
  showLine();

  const loginValue = await question('Логин: ');
  const password = await question('Пароль: ');

  if (!loginValue || !password) {
    console.log('Ошибка: логин и пароль обязательны');
    return false;
  }

  try {
    const result = await pool.query(
      `SELECT u.id, u.login, u.password_hash, u.person_id, u.is_active,
              r.name AS role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.login = $1 AND u.is_active = true`,
      [loginValue]
    );

    if (result.rows.length === 0) {
      console.log('Ошибка: неверный логин или пароль');
      return false;
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      console.log('Ошибка: неверный логин или пароль');
      return false;
    }

    currentUser = {
      id: user.id,
      login: user.login,
      role: user.role_name,
      person_id: user.person_id
    };

    console.log(`\nВход выполнен. Добро пожаловать, ${currentUser.login} (${currentUser.role})`);
    return true;
  } catch (err) {
    console.error('Ошибка сервера:', err.message);
    return false;
  }
}

async function changePassword() {
  showLine();
  console.log('  СМЕНА ПАРОЛЯ');
  showLine();

  const currentPassword = await question('Текущий пароль: ');
  const newPassword = await question('Новый пароль: ');

  if (!currentPassword || !newPassword) {
    console.log('Ошибка: введите текущий и новый пароль');
    return;
  }
  if (newPassword.length < 5) {
    console.log('Ошибка: новый пароль должен быть не короче 5 символов');
    return;
  }

  try {
    const result = await pool.query(
      'SELECT password_hash FROM users WHERE id = $1',
      [currentUser.id]
    );

    if (result.rows.length === 0) {
      console.log('Ошибка: пользователь не найден');
      return;
    }

    const isMatch = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
    if (!isMatch) {
      console.log('Ошибка: неверный текущий пароль');
      return;
    }

    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, currentUser.id]);

    console.log('Пароль успешно изменён');
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

// ============================================================================
// КУРСЫ
// ============================================================================

async function listCourses() {
  showLine();
  console.log('  СПИСОК КУРСОВ');
  showLine();

  try {
    const result = await pool.query(
      `SELECT id, title, language, level, duration_weeks, price, is_active
       FROM courses
       ORDER BY id`
    );

    printTable(
      [
        { key: 'id', title: 'ID', width: 3 },
        { key: 'title', title: 'Название', width: 30 },
        { key: 'language', title: 'Язык', width: 12 },
        { key: 'level', title: 'Ур.', width: 4 },
        { key: 'duration_weeks', title: 'Нед.', width: 5 },
        { key: 'price', title: 'Цена', width: 9 },
        { key: 'is_active', title: 'Активен', width: 7 }
      ],
      result.rows.map((c) => ({
        id: c.id,
        title: c.title,
        language: c.language,
        level: c.level,
        duration_weeks: c.duration_weeks,
        price: Number(c.price).toFixed(2),
        is_active: c.is_active ? 'да' : 'нет'
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function createCourse() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  СОЗДАНИЕ КУРСА');
  showLine();

  const title = await question('Название курса: ');
  const language = await question('Язык (Английский, Немецкий, ...): ');
  const level = await question('Уровень (A1, A2, B1, B2, C1): ');
  const durationWeeks = await question('Длительность (недель): ');
  const price = await question('Стоимость: ');
  const description = await question('Описание: ');

  if (!title || !language || !level || !durationWeeks || !price) {
    console.log('Ошибка: заполните обязательные поля');
    return;
  }

  if (!['A1', 'A2', 'B1', 'B2', 'C1'].includes(level.toUpperCase())) {
    console.log('Ошибка: уровень должен быть одним из A1, A2, B1, B2, C1');
    return;
  }

  const weeks = parseInt(durationWeeks, 10);
  const priceValue = parseFloat(price);

  if (!Number.isInteger(weeks) || weeks <= 0) {
    console.log('Ошибка: длительность должна быть положительным числом');
    return;
  }
  if (!Number.isFinite(priceValue) || priceValue <= 0) {
    console.log('Ошибка: стоимость должна быть положительным числом');
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO courses (title, language, level, duration_weeks, price, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [title, language, level.toUpperCase(), weeks, priceValue, description || null]
    );
    console.log(`Курс создан (ID: ${result.rows[0].id})`);
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function updateCourse() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  РЕДАКТИРОВАНИЕ КУРСА');
  showLine();

  const id = parseId(await question('ID курса для редактирования: '));
  if (!id) {
    console.log('Ошибка: некорректный ID');
    return;
  }

  const title = await question('Новое название (Enter — пропустить): ');
  const language = await question('Новый язык (Enter — пропустить): ');
  const level = await question('Новый уровень (Enter — пропустить): ');
  const durationWeeks = await question('Новая длительность (Enter — пропустить): ');
  const price = await question('Новая стоимость (Enter — пропустить): ');
  const description = await question('Новое описание (Enter — пропустить): ');
  const isActive = await question('Активен? (y/n, Enter — пропустить): ');

  try {
    const updates = [];
    const values = [];
    let paramIndex = 1;

    if (title) { updates.push(`title = $${paramIndex++}`); values.push(title); }
    if (language) { updates.push(`language = $${paramIndex++}`); values.push(language); }
    if (level) { updates.push(`level = $${paramIndex++}`); values.push(level.toUpperCase()); }
    if (durationWeeks) {
      const weeks = parseInt(durationWeeks, 10);
      if (!Number.isInteger(weeks) || weeks <= 0) {
        console.log('Ошибка: некорректная длительность');
        return;
      }
      updates.push(`duration_weeks = $${paramIndex++}`);
      values.push(weeks);
    }
    if (price) {
      const priceValue = parseFloat(price);
      if (!Number.isFinite(priceValue) || priceValue <= 0) {
        console.log('Ошибка: некорректная стоимость');
        return;
      }
      updates.push(`price = $${paramIndex++}`);
      values.push(priceValue);
    }
    if (description) { updates.push(`description = $${paramIndex++}`); values.push(description); }

    const active = isActive.toLowerCase();
    if (active === 'y' || active === 'н' || active === 'д') {
      updates.push(`is_active = $${paramIndex++}`);
      values.push(true);
    } else if (active === 'n' || active === 'т') {
      updates.push(`is_active = $${paramIndex++}`);
      values.push(false);
    }

    if (updates.length === 0) {
      console.log('Нет изменений для сохранения');
      return;
    }

    values.push(id);
    const query = `UPDATE courses SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING id`;
    const result = await pool.query(query, values);

    if (result.rows.length === 0) {
      console.log('Курс не найден');
    } else {
      console.log('Курс обновлён');
    }
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function deleteCourse() {
  if (!isDirector()) {
    noRights('удалять курсы может только директор');
    return;
  }

  showLine();
  console.log('  УДАЛЕНИЕ КУРСА');
  showLine();

  const id = parseId(await question('ID курса для удаления: '));
  if (!id) {
    console.log('Ошибка: некорректный ID');
    return;
  }

  const confirm = await question('Вы уверены? (y/n): ');
  if (!['y', 'н', 'д'].includes(confirm.toLowerCase())) {
    console.log('Отменено');
    return;
  }

  try {
    const result = await pool.query('DELETE FROM courses WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      console.log('Курс не найден');
    } else {
      console.log('Курс удалён');
    }
  } catch (err) {
    if (err.code === '23503') {
      console.log('Ошибка: на этот курс ссылаются группы, удалить нельзя');
    } else {
      console.error('Ошибка:', err.message);
    }
  }
}

async function coursesMenu() {
  while (true) {
    showLine();
    console.log('  КУРСЫ');
    showLine();
    console.log('1. Просмотр всех курсов');
    if (canManage()) {
      console.log('2. Создать курс');
      console.log('3. Редактировать курс');
    }
    if (isDirector()) {
      console.log('4. Удалить курс');
    }
    console.log('0. Назад');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await listCourses(); await pause(); break;
      case '2': await createCourse(); await pause(); break;
      case '3': await updateCourse(); await pause(); break;
      case '4': await deleteCourse(); await pause(); break;
      case '0': return;
      default: console.log('Неверный выбор');
    }
  }
}

// ============================================================================
// ГРУППЫ
// ============================================================================

async function listGroups() {
  showLine();
  console.log('  СПИСОК ГРУПП');
  showLine();

  try {
    const result = await pool.query(
      `SELECT g.id,
              c.title AS course_title,
              c.level,
              p.last_name || ' ' || p.first_name AS teacher_name,
              g.start_date,
              g.schedule,
              g.room,
              g.max_students,
              COUNT(en.id) AS current_students,
              (g.max_students - COUNT(en.id)) AS free_places,
              g.status
       FROM groups g
       JOIN courses c ON g.course_id = c.id
       LEFT JOIN employees e ON g.teacher_id = e.id
       LEFT JOIN persons p ON e.person_id = p.id
       LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = $1
       GROUP BY g.id, c.title, c.level, p.last_name, p.first_name,
                g.start_date, g.schedule, g.room, g.max_students, g.status
       ORDER BY g.id`,
      [STATUS.ENROLLMENT_ACTIVE]
    );

    printTable(
      [
        { key: 'id', title: 'ID', width: 3 },
        { key: 'course_title', title: 'Курс', width: 28 },
        { key: 'teacher_name', title: 'Преподаватель', width: 18 },
        { key: 'start_date', title: 'Начало', width: 10 },
        { key: 'schedule', title: 'Расписание', width: 18 },
        { key: 'room', title: 'Каб.', width: 5 },
        { key: 'max_students', title: 'Макс', width: 4 },
        { key: 'current_students', title: 'Зан.', width: 4 },
        { key: 'free_places', title: 'Своб', width: 5 },
        { key: 'status', title: 'Статус', width: 8 }
      ],
      result.rows.map((g) => ({
        id: g.id,
        course_title: g.course_title,
        teacher_name: g.teacher_name,
        start_date: formatDate(g.start_date),
        schedule: g.schedule,
        room: g.room,
        max_students: g.max_students,
        current_students: g.current_students,
        free_places: g.free_places,
        status: g.status
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function createGroup() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  СОЗДАНИЕ ГРУППЫ');
  showLine();
  console.log('Список курсов и преподавателей можно посмотреть в меню «Курсы» и «Преподаватели».');
  console.log('');

  const courseId = parseId(await question('ID курса: '));
  const teacherIdRaw = await question('ID преподавателя (Enter — пропустить): ');
  const startDate = await question('Дата начала (ГГГГ-ММ-ДД): ');
  const endDate = await question('Дата окончания (Enter — пропустить): ');
  const schedule = await question('Расписание (Enter — пропустить): ');
  const room = await question('Кабинет (Enter — пропустить): ');
  const maxStudents = await question('Максимум студентов: ');

  if (!courseId || !startDate || !maxStudents) {
    console.log('Ошибка: обязательные поля — курс, дата начала, максимум студентов');
    return;
  }

  const teacherId = teacherIdRaw ? parseId(teacherIdRaw) : null;
  if (teacherIdRaw && !teacherId) {
    console.log('Ошибка: некорректный ID преподавателя');
    return;
  }

  const maxValue = parseInt(maxStudents, 10);
  if (!Number.isInteger(maxValue) || maxValue <= 0) {
    console.log('Ошибка: максимум студентов должен быть положительным числом');
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO groups (course_id, teacher_id, start_date, end_date, schedule, room, max_students, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [courseId, teacherId, startDate, endDate || null, schedule || null, room || null, maxValue, STATUS.GROUP_ENROLL]
    );
    console.log(`Группа создана (ID: ${result.rows[0].id})`);
  } catch (err) {
    if (err.code === '23503') {
      console.log('Ошибка: указанный курс или преподаватель не существует');
    } else {
      console.error('Ошибка:', err.message);
    }
  }
}

async function enrollStudent() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  ЗАЧИСЛЕНИЕ СТУДЕНТА В ГРУППУ');
  showLine();
  console.log('Зачисление выполняется хранимой процедурой enroll_student().');
  console.log('');

  const clientId = parseId(await question('ID клиента (студента): '));
  const groupId = parseId(await question('ID группы: '));

  if (!clientId || !groupId) {
    console.log('Ошибка: некорректный ID клиента или группы');
    return;
  }

  try {
    await pool.query('CALL enroll_student($1, $2)', [clientId, groupId]);
    console.log('Студент зачислен в группу');
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function groupsMenu() {
  while (true) {
    showLine();
    console.log('  ГРУППЫ');
    showLine();
    console.log('1. Просмотр всех групп');
    if (canManage()) {
      console.log('2. Создать группу');
      console.log('3. Зачислить студента в группу');
    }
    console.log('0. Назад');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await listGroups(); await pause(); break;
      case '2': await createGroup(); await pause(); break;
      case '3': await enrollStudent(); await pause(); break;
      case '0': return;
      default: console.log('Неверный выбор');
    }
  }
}

// ============================================================================
// СТУДЕНТЫ
// ============================================================================

async function listStudents() {
  if (!canManage() && currentUser.role !== ROLES.TEACHER) {
    noRights('требуется директор, менеджер или преподаватель');
    return;
  }

  showLine();
  console.log('  СПИСОК СТУДЕНТОВ');
  showLine();

  const lastName = await question('Фамилия для поиска (Enter — все): ');

  try {
    const params = [];
    let where = '';

    if (lastName) {
      params.push(`%${lastName}%`);
      where = ` AND p.last_name ILIKE $${params.length}`;
    }

    const result = await pool.query(
      `SELECT cl.id,
              p.last_name,
              p.first_name,
              p.phone,
              p.email,
              c.title AS course_title,
              g.schedule,
              en.status AS enrollment_status
       FROM clients cl
       JOIN persons p ON cl.person_id = p.id
       LEFT JOIN enrollments en ON cl.id = en.client_id AND en.status = $1
       LEFT JOIN groups g ON en.group_id = g.id
       LEFT JOIN courses c ON g.course_id = c.id
       WHERE 1=1${where.replace('$1', '$' + (params.length + 1))}
       ORDER BY p.last_name, p.first_name`,
      [STATUS.ENROLLMENT_ACTIVE, ...params]
    );

    printTable(
      [
        { key: 'id', title: 'ID', width: 3 },
        { key: 'last_name', title: 'Фамилия', width: 15 },
        { key: 'first_name', title: 'Имя', width: 13 },
        { key: 'phone', title: 'Телефон', width: 18 },
        { key: 'course_title', title: 'Курс', width: 26 },
        { key: 'schedule', title: 'Расписание', width: 16 },
        { key: 'enrollment_status', title: 'Статус', width: 8 }
      ],
      result.rows.map((s) => ({
        id: s.id,
        last_name: s.last_name,
        first_name: s.first_name,
        phone: s.phone,
        course_title: s.course_title,
        schedule: s.schedule,
        enrollment_status: s.enrollment_status
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function createStudent() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  ДОБАВЛЕНИЕ СТУДЕНТА');
  showLine();

  const lastName = await question('Фамилия: ');
  const firstName = await question('Имя: ');
  const middleName = await question('Отчество (Enter — пропустить): ');
  const email = await question('Email (Enter — пропустить): ');
  const phone = await question('Телефон (Enter — пропустить): ');
  const birthDate = await question('Дата рождения ГГГГ-ММ-ДД (Enter — пропустить): ');
  const passportData = await question('Паспортные данные (Enter — пропустить): ');

  if (!lastName || !firstName) {
    console.log('Ошибка: фамилия и имя обязательны');
    return;
  }

  try {
    const personResult = await pool.query(
      `INSERT INTO persons (last_name, first_name, middle_name, email, phone, birth_date, passport_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [lastName, firstName, middleName || null, email || null, phone || null,
       birthDate || null, passportData || null]
    );

    const clientResult = await pool.query(
      `INSERT INTO clients (person_id) VALUES ($1) RETURNING id`,
      [personResult.rows[0].id]
    );

    console.log(`Студент добавлен (ID клиента: ${clientResult.rows[0].id})`);
  } catch (err) {
    if (err.code === '23505') {
      console.log('Ошибка: студент с такими данными уже существует');
    } else {
      console.error('Ошибка:', err.message);
    }
  }
}

async function studentsMenu() {
  while (true) {
    showLine();
    console.log('  СТУДЕНТЫ');
    showLine();
    console.log('1. Просмотр студентов');
    if (canManage()) {
      console.log('2. Добавить студента');
      console.log('3. Зачислить студента в группу');
    }
    console.log('0. Назад');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await listStudents(); await pause(); break;
      case '2': await createStudent(); await pause(); break;
      case '3': await enrollStudent(); await pause(); break;
      case '0': return;
      default: console.log('Неверный выбор');
    }
  }
}

// ============================================================================
// ПРЕПОДАВАТЕЛИ
// ============================================================================

async function listTeachers() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  СПИСОК ПРЕПОДАВАТЕЛЕЙ');
  showLine();

  try {
    const result = await pool.query(
      `SELECT e.id,
              p.last_name,
              p.first_name,
              p.middle_name,
              p.email,
              pos.title AS position_title,
              e.hire_date,
              e.status,
              COUNT(g.id) AS groups_count
       FROM employees e
       JOIN persons p ON e.person_id = p.id
       JOIN positions pos ON e.position_id = pos.id
       LEFT JOIN groups g ON e.id = g.teacher_id
       WHERE pos.title = $1
       GROUP BY e.id, p.last_name, p.first_name, p.middle_name, p.email,
                pos.title, e.hire_date, e.status
       ORDER BY p.last_name, p.first_name`,
      ['Преподаватель']
    );

    printTable(
      [
        { key: 'id', title: 'ID', width: 3 },
        { key: 'last_name', title: 'Фамилия', width: 15 },
        { key: 'first_name', title: 'Имя', width: 13 },
        { key: 'email', title: 'Email', width: 24 },
        { key: 'hire_date', title: 'Принят', width: 10 },
        { key: 'groups_count', title: 'Групп', width: 5 },
        { key: 'status', title: 'Статус', width: 9 }
      ],
      result.rows.map((t) => ({
        id: t.id,
        last_name: t.last_name,
        first_name: t.first_name,
        email: t.email,
        hire_date: formatDate(t.hire_date),
        groups_count: t.groups_count,
        status: t.status
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function teachersMenu() {
  while (true) {
    showLine();
    console.log('  ПРЕПОДАВАТЕЛИ');
    showLine();
    console.log('1. Просмотр всех преподавателей');
    console.log('0. Назад');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await listTeachers(); await pause(); break;
      case '0': return;
      default: console.log('Неверный выбор');
    }
  }
}

// ============================================================================
// ЗАЯВКИ
// ============================================================================

async function listApplications() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  ЗАЯВКИ');
  showLine();

  try {
    const result = await pool.query(
      `SELECT a.id, a.full_name, a.phone, a.email,
              c.title AS course_title, a.status, a.created_at, a.comment
       FROM applications a
       LEFT JOIN courses c ON a.course_id = c.id
       ORDER BY a.created_at DESC`
    );

    printTable(
      [
        { key: 'id', title: 'ID', width: 3 },
        { key: 'full_name', title: 'ФИО', width: 24 },
        { key: 'phone', title: 'Телефон', width: 18 },
        { key: 'course_title', title: 'Курс', width: 26 },
        { key: 'status', title: 'Статус', width: 10 },
        { key: 'created_at', title: 'Дата', width: 10 }
      ],
      result.rows.map((a) => ({
        id: a.id,
        full_name: a.full_name,
        phone: a.phone,
        course_title: a.course_title,
        status: a.status,
        created_at: formatDate(a.created_at)
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function createApplication() {
  showLine();
  console.log('  ПОДАЧА ЗАЯВКИ');
  showLine();

  const fullName = await question('ФИО: ');
  const phone = await question('Телефон: ');
  const email = await question('Email (Enter — пропустить): ');
  const courseIdRaw = await question('ID курса (Enter — пропустить): ');

  if (!fullName || !phone) {
    console.log('Ошибка: ФИО и телефон обязательны');
    return;
  }

  let courseId = null;
  if (courseIdRaw) {
    courseId = parseId(courseIdRaw);
    if (!courseId) {
      console.log('Ошибка: некорректный ID курса');
      return;
    }
  }

  try {
    const result = await pool.query(
      `INSERT INTO applications (full_name, phone, email, course_id, status)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [fullName, phone, email || null, courseId, STATUS.APPLICATION_NEW]
    );
    console.log(`Заявка подана (ID: ${result.rows[0].id})`);
  } catch (err) {
    if (err.code === '23503') {
      console.log('Ошибка: указанный курс не существует');
    } else {
      console.error('Ошибка:', err.message);
    }
  }
}

async function processApplication() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  ОБРАБОТКА ЗАЯВКИ');
  showLine();

  const id = parseId(await question('ID заявки: '));
  if (!id) {
    console.log('Ошибка: некорректный ID');
    return;
  }

  console.log('Доступные статусы: одобрена, отклонена');
  const status = await question('Новый статус: ');
  const comment = await question('Комментарий (Enter — пропустить): ');

  if (![STATUS.APPLICATION_APPROVED, STATUS.APPLICATION_REJECTED].includes(status)) {
    console.log('Ошибка: статус должен быть «одобрена» или «отклонена»');
    return;
  }

  try {
    const result = await pool.query(
      `UPDATE applications
       SET status = $1,
           comment = COALESCE(NULLIF($2, ''), comment),
           processed_at = NOW(),
           processed_by = (SELECT id FROM employees WHERE person_id = $4)
       WHERE id = $3
       RETURNING id`,
      [status, comment, id, currentUser.person_id]
    );

    if (result.rows.length === 0) {
      console.log('Заявка не найдена');
    } else {
      console.log('Заявка обновлена');
    }
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function applicationsMenu() {
  while (true) {
    showLine();
    console.log('  ЗАЯВКИ');
    showLine();
    if (canManage()) {
      console.log('1. Просмотр всех заявок');
      console.log('2. Обработать заявку');
    }
    console.log('3. Подать заявку');
    console.log('0. Назад');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await listApplications(); await pause(); break;
      case '2': await processApplication(); await pause(); break;
      case '3': await createApplication(); await pause(); break;
      case '0': return;
      default: console.log('Неверный выбор');
    }
  }
}

// ============================================================================
// ПЛАТЕЖИ
// ============================================================================

async function listPayments() {
  if (!canManage() && !isAccountant()) {
    noRights('требуется директор, менеджер или бухгалтер');
    return;
  }

  showLine();
  console.log('  ПЛАТЕЖИ');
  showLine();

  try {
    const result = await pool.query(
      `SELECT pay.id,
              p.last_name || ' ' || p.first_name AS client_name,
              c.title AS course_title,
              pay.amount,
              pay.payment_date,
              pay.payment_type,
              pay.status
       FROM payments pay
       JOIN contracts con ON pay.contract_id = con.id
       JOIN clients cl ON con.client_id = cl.id
       JOIN persons p ON cl.person_id = p.id
       LEFT JOIN groups gr ON con.group_id = gr.id
       LEFT JOIN courses c ON gr.course_id = c.id
       ORDER BY pay.payment_date DESC, pay.id DESC
       LIMIT 50`
    );

    printTable(
      [
        { key: 'id', title: 'ID', width: 3 },
        { key: 'client_name', title: 'Клиент', width: 24 },
        { key: 'course_title', title: 'Курс', width: 26 },
        { key: 'amount', title: 'Сумма', width: 10 },
        { key: 'payment_date', title: 'Дата', width: 10 },
        { key: 'payment_type', title: 'Тип', width: 11 },
        { key: 'status', title: 'Статус', width: 9 }
      ],
      result.rows.map((p) => ({
        id: p.id,
        client_name: p.client_name,
        course_title: p.course_title,
        amount: Number(p.amount).toFixed(2),
        payment_date: formatDate(p.payment_date),
        payment_type: p.payment_type,
        status: p.status
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function registerPayment() {
  if (!canManage() && !isAccountant()) {
    noRights('требуется директор, менеджер или бухгалтер');
    return;
  }

  showLine();
  console.log('  РЕГИСТРАЦИЯ ПЛАТЕЖА');
  showLine();
  console.log('Регистрация выполняется хранимой процедурой register_payment().');
  console.log('');

  const contractId = parseId(await question('ID договора: '));
  const amount = parseFloat(await question('Сумма: '));
  const paymentType = await question('Тип (перевод/карта/наличными): ');
  const receiptNumber = await question('Номер квитанции (Enter — пропустить): ');

  if (!contractId) {
    console.log('Ошибка: некорректный ID договора');
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    console.log('Ошибка: сумма должна быть положительным числом');
    return;
  }

  try {
    await pool.query('CALL register_payment($1, $2, $3, $4)', [
      contractId,
      amount,
      paymentType || 'перевод',
      receiptNumber || null
    ]);
    console.log('Платёж зарегистрирован');
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function paymentsMenu() {
  while (true) {
    showLine();
    console.log('  ПЛАТЕЖИ');
    showLine();
    console.log('1. Просмотр платежей');
    console.log('2. Зарегистрировать платёж');
    console.log('0. Назад');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await listPayments(); await pause(); break;
      case '2': await registerPayment(); await pause(); break;
      case '0': return;
      default: console.log('Неверный выбор');
    }
  }
}

// ============================================================================
// ОТЧЁТЫ
// ============================================================================

async function showCenterSummary() {
  if (!isDirector()) {
    noRights('сводный отчёт доступен только директору');
    return;
  }

  showLine();
  console.log('  СВОДНЫЙ ОТЧЁТ ПО ЦЕНТРУ');
  showLine();

  try {
    const result = await pool.query('SELECT * FROM center_summary');
    const r = result.rows[0];

    console.log(`Активных курсов:        ${r.total_courses}`);
    console.log(`Всего групп:            ${r.total_groups}`);
    console.log(`Всего студентов:        ${r.total_students}`);
    console.log(`Сотрудников:            ${r.total_employees}`);
    console.log(`Заявок:                 ${r.total_applications}`);
    console.log(`Договоров:              ${r.total_contracts}`);
    console.log(`Выручка (оплачено):     ${Number(r.total_revenue).toFixed(2)}`);
    console.log(`Сумма по договорам:     ${Number(r.total_contract_amount).toFixed(2)}`);
    console.log(`Средняя вместимость:    ${r.avg_group_capacity}`);
    console.log(`Средняя заполненность:  ${r.avg_group_fill}`);
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function showDebtors() {
  if (!canManage() && !isAccountant()) {
    noRights('требуется директор, менеджер или бухгалтер');
    return;
  }

  showLine();
  console.log('  СПИСОК ДОЛЖНИКОВ');
  showLine();

  try {
    const result = await pool.query(
      `SELECT client_id, last_name, first_name, course_title,
              total_amount, paid_amount, debt_amount
       FROM debtors_view`
    );

    printTable(
      [
        { key: 'client_id', title: 'ID', width: 3 },
        { key: 'last_name', title: 'Фамилия', width: 15 },
        { key: 'first_name', title: 'Имя', width: 13 },
        { key: 'course_title', title: 'Курс', width: 26 },
        { key: 'total_amount', title: 'Договор', width: 10 },
        { key: 'paid_amount', title: 'Оплачено', width: 10 },
        { key: 'debt_amount', title: 'Долг', width: 10 }
      ],
      result.rows.map((d) => ({
        client_id: d.client_id,
        last_name: d.last_name,
        first_name: d.first_name,
        course_title: d.course_title,
        total_amount: Number(d.total_amount).toFixed(2),
        paid_amount: Number(d.paid_amount).toFixed(2),
        debt_amount: Number(d.debt_amount).toFixed(2)
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function showGroupOccupancy() {
  if (!canManage()) {
    noRights('требуется директор или менеджер');
    return;
  }

  showLine();
  console.log('  ЗАГРУЖЕННОСТЬ ГРУПП');
  showLine();

  try {
    const result = await pool.query(
      `SELECT group_id, course_title, level, max_students,
              current_students, occupancy_percent, occupancy_status
       FROM group_occupancy_view
       ORDER BY occupancy_percent DESC`
    );

    printTable(
      [
        { key: 'group_id', title: 'ID', width: 3 },
        { key: 'course_title', title: 'Курс', width: 28 },
        { key: 'level', title: 'Ур.', width: 4 },
        { key: 'max_students', title: 'Макс', width: 4 },
        { key: 'current_students', title: 'Зан.', width: 4 },
        { key: 'occupancy_percent', title: '%', width: 7 },
        { key: 'occupancy_status', title: 'Заполненность', width: 14 }
      ],
      result.rows.map((g) => ({
        group_id: g.group_id,
        course_title: g.course_title,
        level: g.level,
        max_students: g.max_students,
        current_students: g.current_students,
        occupancy_percent: g.occupancy_percent,
        occupancy_status: g.occupancy_status
      }))
    );
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function showPaymentsByPeriod() {
  if (!canManage() && !isAccountant()) {
    noRights('требуется директор, менеджер или бухгалтер');
    return;
  }

  showLine();
  console.log('  ПЛАТЕЖИ ЗА ПЕРИОД');
  showLine();

  const startDate = await question('Дата начала (ГГГГ-ММ-ДД): ');
  const endDate = await question('Дата окончания (ГГГГ-ММ-ДД): ');

  if (!startDate || !endDate) {
    console.log('Ошибка: укажите обе даты');
    return;
  }

  try {
    const result = await pool.query(
      'SELECT * FROM get_payments_by_period($1, $2)',
      [startDate, endDate]
    );

    printTable(
      [
        { key: 'payment_id', title: 'ID', width: 3 },
        { key: 'client_name', title: 'Клиент', width: 26 },
        { key: 'amount', title: 'Сумма', width: 10 },
        { key: 'payment_date', title: 'Дата', width: 10 },
        { key: 'status', title: 'Статус', width: 9 },
        { key: 'receipt_number', title: 'Квитанция', width: 10 }
      ],
      result.rows.map((p) => ({
        payment_id: p.payment_id,
        client_name: p.client_name,
        amount: Number(p.amount).toFixed(2),
        payment_date: formatDate(p.payment_date),
        status: p.status,
        receipt_number: p.receipt_number
      }))
    );

    const total = result.rows
      .filter((p) => p.status === STATUS.PAYMENT_PAID)
      .reduce((sum, p) => sum + Number(p.amount), 0);
    console.log(`\nИтого оплачено за период: ${total.toFixed(2)}`);
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

async function reportsMenu() {
  // Сводный отчёт доступен только директору, поэтому менеджеру его не показываем
  const canSeeSummary = isDirector();

  while (true) {
    showLine();
    console.log('  ОТЧЁТЫ');
    showLine();

    // Пункты меню строим динамически: номера не должны «прыгать»
    const items = [];
    if (canSeeSummary) items.push({ key: 'summary', title: 'Сводный отчёт по центру' });
    items.push({ key: 'debtors', title: 'Список должников' });
    items.push({ key: 'occupancy', title: 'Загруженность групп' });
    items.push({ key: 'period', title: 'Платежи за период' });

    items.forEach((item, i) => console.log(`${i + 1}. ${item.title}`));
    console.log('0. Назад');
    showLine();

    const choice = await question('Выберите действие: ');

    if (choice === '0') return;

    const index = parseInt(choice, 10) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= items.length) {
      console.log('Неверный выбор');
      continue;
    }

    switch (items[index].key) {
      case 'summary': await showCenterSummary(); break;
      case 'debtors': await showDebtors(); break;
      case 'occupancy': await showGroupOccupancy(); break;
      case 'period': await showPaymentsByPeriod(); break;
    }
    await pause();
  }
}

// ============================================================================
// ПРОФИЛЬ СТУДЕНТА
// ============================================================================

async function showMyProfile() {
  if (currentUser.role !== ROLES.STUDENT) {
    noRights('раздел доступен только студенту');
    return;
  }

  showLine();
  console.log('  МОЙ ПРОФИЛЬ');
  showLine();

  try {
    const clientResult = await pool.query(
      'SELECT id FROM clients WHERE person_id = $1',
      [currentUser.person_id]
    );

    if (clientResult.rows.length === 0) {
      console.log('Профиль студента не найден');
      return;
    }

    const clientId = clientResult.rows[0].id;

    const studentResult = await pool.query(
      `SELECT p.last_name, p.first_name, p.middle_name, p.email, p.phone,
              p.birth_date, cl.registration_date, cl.status
       FROM clients cl
       JOIN persons p ON cl.person_id = p.id
       WHERE cl.id = $1`,
      [clientId]
    );

    const s = studentResult.rows[0];
    console.log(`Фамилия:      ${s.last_name}`);
    console.log(`Имя:          ${s.first_name}`);
    console.log(`Отчество:     ${s.middle_name || '-'}`);
    console.log(`Email:        ${s.email || '-'}`);
    console.log(`Телефон:      ${s.phone || '-'}`);
    console.log(`Дата рождения: ${formatDate(s.birth_date)}`);
    console.log(`Статус:       ${s.status}`);

    const groupsResult = await pool.query(
      `SELECT c.title AS course_title, c.language, c.level,
              g.schedule, g.room, g.start_date, g.end_date
       FROM enrollments en
       JOIN groups g ON en.group_id = g.id
       JOIN courses c ON g.course_id = c.id
       WHERE en.client_id = $1 AND en.status = $2`,
      [clientId, STATUS.ENROLLMENT_ACTIVE]
    );

    console.log('\nМои группы:');
    if (groupsResult.rows.length === 0) {
      console.log('  Нет активных групп');
    } else {
      for (const g of groupsResult.rows) {
        console.log(`  ${g.course_title} (${g.language}, ${g.level}) — ${g.schedule || '-'}, каб. ${g.room || '-'}`);
      }
    }

    const paymentsResult = await pool.query(
      `SELECT pay.amount, pay.payment_date, pay.status, c.title AS course_title
       FROM payments pay
       JOIN contracts con ON pay.contract_id = con.id
       LEFT JOIN groups gr ON con.group_id = gr.id
       LEFT JOIN courses c ON gr.course_id = c.id
       WHERE con.client_id = $1
       ORDER BY pay.payment_date DESC`,
      [clientId]
    );

    console.log('\nМои платежи:');
    if (paymentsResult.rows.length === 0) {
      console.log('  Платежей нет');
    } else {
      for (const p of paymentsResult.rows) {
        console.log(`  ${Number(p.amount).toFixed(2)} от ${formatDate(p.payment_date)} — ${p.course_title || '-'} — ${p.status}`);
      }
    }
  } catch (err) {
    console.error('Ошибка:', err.message);
  }
}

// ============================================================================
// МЕНЮ ПО РОЛЯМ
// ============================================================================

async function directorMenu() {
  while (true) {
    showLine();
    console.log(`  ГЛАВНОЕ МЕНЮ — ДИРЕКТОР (${currentUser.login})`);
    showLine();
    console.log('1. Курсы');
    console.log('2. Группы');
    console.log('3. Студенты');
    console.log('4. Преподаватели');
    console.log('5. Заявки');
    console.log('6. Платежи');
    console.log('7. Отчёты');
    console.log('8. Сменить пароль');
    console.log('0. Выйти из аккаунта');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await coursesMenu(); break;
      case '2': await groupsMenu(); break;
      case '3': await studentsMenu(); break;
      case '4': await teachersMenu(); break;
      case '5': await applicationsMenu(); break;
      case '6': await paymentsMenu(); break;
      case '7': await reportsMenu(); break;
      case '8': await changePassword(); await pause(); break;
      case '0': return false;
      default: console.log('Неверный выбор');
    }
  }
}

async function managerMenu() {
  while (true) {
    showLine();
    console.log(`  ГЛАВНОЕ МЕНЮ — МЕНЕДЖЕР (${currentUser.login})`);
    showLine();
    console.log('1. Курсы');
    console.log('2. Группы');
    console.log('3. Студенты');
    console.log('4. Преподаватели');
    console.log('5. Заявки');
    console.log('6. Платежи');
    console.log('7. Отчёты');
    console.log('8. Сменить пароль');
    console.log('0. Выйти из аккаунта');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await coursesMenu(); break;
      case '2': await groupsMenu(); break;
      case '3': await studentsMenu(); break;
      case '4': await teachersMenu(); break;
      case '5': await applicationsMenu(); break;
      case '6': await paymentsMenu(); break;
      case '7': await reportsMenu(); break;
      case '8': await changePassword(); await pause(); break;
      case '0': return false;
      default: console.log('Неверный выбор');
    }
  }
}

async function teacherMenu() {
  while (true) {
    showLine();
    console.log(`  ГЛАВНОЕ МЕНЮ — ПРЕПОДАВАТЕЛЬ (${currentUser.login})`);
    showLine();
    console.log('1. Курсы (просмотр)');
    console.log('2. Группы (просмотр)');
    console.log('3. Студенты (просмотр)');
    console.log('4. Сменить пароль');
    console.log('0. Выйти из аккаунта');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await coursesMenu(); break;
      case '2': await groupsMenu(); break;
      case '3': await studentsMenu(); break;
      case '4': await changePassword(); await pause(); break;
      case '0': return false;
      default: console.log('Неверный выбор');
    }
  }
}

async function studentMenu() {
  while (true) {
    showLine();
    console.log(`  ГЛАВНОЕ МЕНЮ — СТУДЕНТ (${currentUser.login})`);
    showLine();
    console.log('1. Курсы (просмотр)');
    console.log('2. Заявки');
    console.log('3. Мой профиль');
    console.log('4. Сменить пароль');
    console.log('0. Выйти из аккаунта');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await coursesMenu(); break;
      case '2': await applicationsMenu(); break;
      case '3': await showMyProfile(); await pause(); break;
      case '4': await changePassword(); await pause(); break;
      case '0': return false;
      default: console.log('Неверный выбор');
    }
  }
}

async function accountantMenu() {
  while (true) {
    showLine();
    console.log(`  ГЛАВНОЕ МЕНЮ — БУХГАЛТЕР (${currentUser.login})`);
    showLine();
    console.log('1. Платежи');
    console.log('2. Список должников');
    console.log('3. Сменить пароль');
    console.log('0. Выйти из аккаунта');
    showLine();

    const choice = await question('Выберите действие: ');

    switch (choice) {
      case '1': await paymentsMenu(); break;
      case '2': await showDebtors(); await pause(); break;
      case '3': await changePassword(); await pause(); break;
      case '0': return false;
      default: console.log('Неверный выбор');
    }
  }
}

// ============================================================================
// ГЛАВНЫЙ ЦИКЛ
// ============================================================================

async function checkDatabase() {
  // Все проверки выполняются в этом же процессе: отдельный процесс Node
  // «выедал» бы перенаправленный ввод (stdin) перед стартом приложения.
  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT || 5432;
  const dbName = process.env.DB_NAME || 'duolanguage';

  console.log(`Node.js: ${process.version}`);

  try {
    await pool.query('SELECT 1');
  } catch (err) {
    if (err.code === 'ECONNREFUSED') {
      console.error(`\nОШИБКА: PostgreSQL не отвечает на ${dbHost}:${dbPort}`);
      console.error('Проверьте, что служба PostgreSQL запущена (services.msc → postgresql-x64-*).');
    } else if (err.code === '28P01') {
      console.error('\nОШИБКА: неверный пароль пользователя PostgreSQL.');
      console.error('Проверьте DB_USER и DB_PASSWORD в файле backend/.env');
    } else if (err.code === '3D000') {
      console.error(`\nОШИБКА: база данных "${dbName}" не существует.`);
      console.error('Инициализируйте её командой: cd backend && npm run init-db');
    } else {
      console.error('\nОШИБКА подключения к базе данных:', err.message);
      console.error('Проверьте параметры подключения в файле backend/.env');
    }
    return false;
  }

  try {
    await pool.query('SELECT 1 FROM users LIMIT 1');
  } catch (err) {
    if (err.code === '42P01' || err.code === '3F000') {
      console.error(`\nОШИБКА: база данных "${dbName}" не инициализирована (отсутствуют таблицы).`);
      console.error('Инициализируйте её командой: cd backend && npm run init-db');
    } else {
      console.error('\nОШИБКА проверки структуры базы данных:', err.message);
    }
    return false;
  }

  console.log(`PostgreSQL: ${dbHost}:${dbPort} — доступен`);
  return true;
}

async function main() {
  console.log('\n================================================================');
  console.log('  DuoLanguage — языковой учебный центр');
  console.log('  Консольное приложение (курсовая работа по СУБД)');
  console.log('================================================================\n');

  if (!(await checkDatabase())) {
    rl.close();
    process.exit(1);
  }

  console.log('База данных подключена\n');

  while (true) {
    if (!currentUser) {
      showLine();
      console.log('  АВТОРИЗАЦИЯ');
      showLine();
      console.log('1. Войти');
      console.log('0. Выход');
      showLine();

      const choice = await question('Выберите действие: ');

      if (choice === '1') {
        const success = await login();
        if (!success) {
          await pause();
        }
      } else if (choice === '0') {
        break;
      } else {
        console.log('Неверный выбор');
      }
    } else {
      let continueApp;

      switch (currentUser.role) {
        case ROLES.DIRECTOR:
          continueApp = await directorMenu();
          break;
        case ROLES.MANAGER:
          continueApp = await managerMenu();
          break;
        case ROLES.TEACHER:
          continueApp = await teacherMenu();
          break;
        case ROLES.STUDENT:
          continueApp = await studentMenu();
          break;
        case ROLES.ACCOUNTANT:
          continueApp = await accountantMenu();
          break;
        default:
          console.log(`Неизвестная роль: ${currentUser.role}`);
          continueApp = false;
      }

      if (!continueApp) {
        currentUser = null;
        console.log('\nВы вышли из аккаунта\n');
      }
    }
  }

  console.log('До свидания!');
  rl.close();
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', async () => {
  console.log('\nЗавершение работы...');
  rl.close();
  try {
    await pool.end();
  } catch (e) {
    // ignore
  }
  process.exit(0);
});

main().catch(async (err) => {
  console.error('Критическая ошибка:', err);
  rl.close();
  try {
    await pool.end();
  } catch (e) {
    // ignore
  }
  process.exit(1);
});
