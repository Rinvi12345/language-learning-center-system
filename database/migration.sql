-- ============================================================================
-- Миграция существующей БД DuoLanguage до актуальной схемы.
-- Скрипт идемпотентен: ограничения пересоздаются, данные не изменяются.
-- Запуск: psql -h localhost -U postgres -d duolanguage -f database/migration.sql
-- ============================================================================

BEGIN;

-- 1. users.person_id -> persons(id)
ALTER TABLE users DROP CONSTRAINT IF EXISTS fk_users_person;
ALTER TABLE users
    ADD CONSTRAINT fk_users_person
    FOREIGN KEY (person_id) REFERENCES persons(id) ON DELETE SET NULL;

-- 2. Допустимые значения статусов
ALTER TABLE clients DROP CONSTRAINT IF EXISTS chk_clients_status;
ALTER TABLE clients
    ADD CONSTRAINT chk_clients_status CHECK (status IN ('активен', 'неактивен'));

ALTER TABLE employees DROP CONSTRAINT IF EXISTS chk_employees_status;
ALTER TABLE employees
    ADD CONSTRAINT chk_employees_status CHECK (status IN ('работает', 'уволен'));

ALTER TABLE groups DROP CONSTRAINT IF EXISTS chk_groups_status;
ALTER TABLE groups
    ADD CONSTRAINT chk_groups_status CHECK (status IN ('набор', 'активен', 'закрыт'));

ALTER TABLE applications DROP CONSTRAINT IF EXISTS chk_applications_status;
ALTER TABLE applications
    ADD CONSTRAINT chk_applications_status
    CHECK (status IN ('новая', 'оплачена', 'одобрена', 'отклонена'));

ALTER TABLE enrollments DROP CONSTRAINT IF EXISTS chk_enrollments_status;
ALTER TABLE enrollments
    ADD CONSTRAINT chk_enrollments_status CHECK (status IN ('активен', 'отчислен'));

ALTER TABLE contracts DROP CONSTRAINT IF EXISTS chk_contracts_status;
ALTER TABLE contracts
    ADD CONSTRAINT chk_contracts_status
    CHECK (status IN ('активен', 'частично оплачен', 'оплачен'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS chk_payments_status;
ALTER TABLE payments
    ADD CONSTRAINT chk_payments_status CHECK (status IN ('ожидает', 'оплачено'));

-- 3. Уникальность посещаемости: одна отметка на занятие пары «студент-группа»
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS uq_attendance_enrollment_date;
ALTER TABLE attendance
    ADD CONSTRAINT uq_attendance_enrollment_date UNIQUE (enrollment_id, lesson_date);

COMMIT;
