-- ============================================================================
-- База данных языкового учебного центра "DuoLanguage"
-- Курсовая работа по дисциплине "Системы управления базами данных"
-- ============================================================================

-- Удаление существующих объектов в обратном порядке зависимостей
DROP TABLE IF EXISTS support_messages CASCADE;
DROP TABLE IF EXISTS support_tickets CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS contracts CASCADE;
DROP TABLE IF EXISTS attendance CASCADE;
DROP TABLE IF EXISTS grades CASCADE;
DROP TABLE IF EXISTS enrollments CASCADE;
DROP TABLE IF EXISTS applications CASCADE;
DROP TABLE IF EXISTS groups CASCADE;
DROP TABLE IF EXISTS courses CASCADE;
DROP TABLE IF EXISTS employees CASCADE;
DROP TABLE IF EXISTS clients CASCADE;
DROP TABLE IF EXISTS positions CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS roles CASCADE;
DROP TABLE IF EXISTS persons CASCADE;

-- ============================================================================
-- 1. Справочники и базовые таблицы
-- ============================================================================

CREATE TABLE roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT
);

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    login VARCHAR(50) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role_id INTEGER REFERENCES roles(id),
    person_id INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE persons (
    id SERIAL PRIMARY KEY,
    last_name VARCHAR(50) NOT NULL,
    first_name VARCHAR(50) NOT NULL,
    middle_name VARCHAR(50),
    email VARCHAR(100),
    phone VARCHAR(20),
    birth_date DATE,
    passport_data VARCHAR(100)
);

CREATE TABLE positions (
    id SERIAL PRIMARY KEY,
    title VARCHAR(100) NOT NULL,
    salary DECIMAL(10,2) DEFAULT 0
);

CREATE TABLE clients (
    id SERIAL PRIMARY KEY,
    person_id INTEGER NOT NULL UNIQUE REFERENCES persons(id),
    registration_date DATE DEFAULT CURRENT_DATE,
    status VARCHAR(20) DEFAULT 'активен'
        CONSTRAINT chk_clients_status CHECK (status IN ('активен', 'неактивен'))
);

CREATE TABLE employees (
    id SERIAL PRIMARY KEY,
    person_id INTEGER NOT NULL UNIQUE REFERENCES persons(id),
    position_id INTEGER REFERENCES positions(id),
    hire_date DATE DEFAULT CURRENT_DATE,
    status VARCHAR(20) DEFAULT 'работает'
        CONSTRAINT chk_employees_status CHECK (status IN ('работает', 'уволен'))
);

-- Связь учётной записи с физическим лицом (таблица persons создана выше)
ALTER TABLE users
    ADD CONSTRAINT fk_users_person
    FOREIGN KEY (person_id) REFERENCES persons(id) ON DELETE SET NULL;

-- ============================================================================
-- 2. Учебные объекты
-- ============================================================================

CREATE TABLE courses (
    id SERIAL PRIMARY KEY,
    title VARCHAR(100) NOT NULL,
    language VARCHAR(50) NOT NULL,
    level VARCHAR(10) CHECK (level IN ('A1','A2','B1','B2','C1')),
    duration_weeks INTEGER NOT NULL CHECK (duration_weeks > 0),
    price DECIMAL(10,2) NOT NULL CHECK (price > 0),
    description TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    -- Открыт ли набор на курс (управляет менеджер).
    -- Закрытый набор не показывается в каталоге для записи.
    enrollment_open BOOLEAN DEFAULT TRUE
);

CREATE TABLE groups (
    id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES courses(id),
    teacher_id INTEGER REFERENCES employees(id),
    start_date DATE NOT NULL,
    end_date DATE,
    schedule VARCHAR(100),
    room VARCHAR(20),
    max_students INTEGER NOT NULL CHECK (max_students > 0),
    status VARCHAR(20) DEFAULT 'набор'
        CONSTRAINT chk_groups_status CHECK (status IN ('набор', 'активен', 'закрыт')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 3. Заявки и зачисления
-- ============================================================================

CREATE TABLE applications (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    email VARCHAR(100),
    course_id INTEGER REFERENCES courses(id),
    status VARCHAR(20) DEFAULT 'новая'
        CONSTRAINT chk_applications_status
        CHECK (status IN ('новая', 'оплачена', 'одобрена', 'отклонена')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed_by INTEGER REFERENCES employees(id),
    processed_at TIMESTAMP,
    comment TEXT,
    -- Связь заявки с учётной записью заявителя (регистрация на сайте)
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    -- Клиент, созданный при переводе заявителя в студенты
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    -- Группа, в которую зачислен студент
    group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
    -- Договор, по которому менеджер подтвердил оплату.
    -- Внешний ключ добавляется ниже (ALTER TABLE), т.к. таблица contracts
    -- создаётся позже в этом же скрипте.
    contract_id INTEGER,
    -- Когда менеджер подтвердил оплату курса
    payment_checked_at TIMESTAMP
);

CREATE TABLE enrollments (
    id SERIAL PRIMARY KEY,
    client_id INTEGER NOT NULL REFERENCES clients(id),
    group_id INTEGER NOT NULL REFERENCES groups(id),
    enrollment_date DATE DEFAULT CURRENT_DATE,
    status VARCHAR(20) DEFAULT 'активен'
        CONSTRAINT chk_enrollments_status CHECK (status IN ('активен', 'отчислен')),
    UNIQUE(client_id, group_id)
);

-- ============================================================================
-- 4. Платежи и договора
-- ============================================================================

CREATE TABLE contracts (
    id SERIAL PRIMARY KEY,
    client_id INTEGER NOT NULL REFERENCES clients(id),
    group_id INTEGER REFERENCES groups(id),
    contract_date DATE DEFAULT CURRENT_DATE,
    total_amount DECIMAL(10,2) NOT NULL CHECK (total_amount > 0),
    status VARCHAR(20) DEFAULT 'активен'
        CONSTRAINT chk_contracts_status
        CHECK (status IN ('активен', 'частично оплачен', 'оплачен'))
);

CREATE TABLE payments (
    id SERIAL PRIMARY KEY,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    amount DECIMAL(10,2) NOT NULL CHECK (amount > 0),
    payment_date DATE DEFAULT CURRENT_DATE,
    payment_type VARCHAR(30) DEFAULT 'перевод',
    status VARCHAR(20) DEFAULT 'оплачено'
        CONSTRAINT chk_payments_status CHECK (status IN ('ожидает', 'оплачено')),
    receipt_number VARCHAR(50)
);

-- ============================================================================
-- 5. Успеваемость и посещаемость
-- ============================================================================

CREATE TABLE attendance (
    id SERIAL PRIMARY KEY,
    enrollment_id INTEGER NOT NULL REFERENCES enrollments(id),
    lesson_date DATE NOT NULL,
    attended BOOLEAN DEFAULT FALSE,
    CONSTRAINT uq_attendance_enrollment_date UNIQUE (enrollment_id, lesson_date)
);

CREATE TABLE grades (
    id SERIAL PRIMARY KEY,
    enrollment_id INTEGER NOT NULL REFERENCES enrollments(id),
    grade_type VARCHAR(30) DEFAULT 'зачёт',
    grade_value VARCHAR(10),
    lesson_date DATE,
    comment TEXT
);

-- ============================================================================
-- 6. Завершение связей между заявками и договорами
-- ============================================================================
-- Таблица contracts создана выше, теперь можно связать её с applications
ALTER TABLE applications
    ADD CONSTRAINT fk_applications_contract
    FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE SET NULL;

-- ============================================================================
-- 7. Служба поддержки
-- ============================================================================

-- Обращения пользователей: вопросы и сообщения об ошибках сайта
CREATE TABLE support_tickets (
    id SERIAL PRIMARY KEY,
    -- Автор обращения. NULL — обращение от незарегистрированного посетителя
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    -- Контакт для ответа, если автор не авторизован
    contact_email VARCHAR(100),
    subject VARCHAR(150) NOT NULL,
    category VARCHAR(30) NOT NULL DEFAULT 'вопрос'
        CHECK (category IN ('вопрос', 'ошибка', 'оплата', 'доступ', 'другое')),
    priority VARCHAR(20) NOT NULL DEFAULT 'обычный'
        CHECK (priority IN ('низкий', 'обычный', 'высокий')),
    status VARCHAR(20) NOT NULL DEFAULT 'открыто'
        CHECK (status IN ('открыто', 'в работе', 'решено', 'закрыто')),
    -- Страница, на которой произошла ошибка (для обращений об ошибках)
    page_url VARCHAR(300),
    -- Сотрудник поддержки, взявший обращение
    assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP
);

-- Переписка внутри обращения
CREATE TABLE support_messages (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    -- Автор сообщения. NULL — системная запись
    sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    -- Роль автора на момент отправки (сохраняем для истории)
    sender_role VARCHAR(50),
    body TEXT NOT NULL,
    -- Внутренняя заметка видна только сотрудникам поддержки
    is_internal BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_support_tickets_user ON support_tickets(user_id);
CREATE INDEX idx_support_tickets_status ON support_tickets(status);
CREATE INDEX idx_support_tickets_created ON support_tickets(created_at DESC);
CREATE INDEX idx_support_messages_ticket ON support_messages(ticket_id);

-- ============================================================================
-- Индексы для оптимизации
-- ============================================================================
CREATE INDEX idx_users_login ON users(login);
CREATE INDEX idx_users_role ON users(role_id);
CREATE INDEX idx_clients_person ON clients(person_id);
CREATE INDEX idx_employees_person ON employees(person_id);
CREATE INDEX idx_groups_course ON groups(course_id);
CREATE INDEX idx_groups_teacher ON groups(teacher_id);
CREATE INDEX idx_enrollments_client ON enrollments(client_id);
CREATE INDEX idx_enrollments_group ON enrollments(group_id);
CREATE INDEX idx_payments_contract ON payments(contract_id);
CREATE INDEX idx_applications_course ON applications(course_id);
CREATE INDEX idx_applications_status ON applications(status);
CREATE INDEX idx_applications_user ON applications(user_id);
CREATE INDEX idx_courses_language ON courses(language);
CREATE INDEX idx_courses_level ON courses(level);
