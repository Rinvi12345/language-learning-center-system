-- ============================================================================
-- ТРИГГЕРЫ (целостность данных)
-- Курсовая работа DuoLanguage
-- ============================================================================

-- Скрипт можно запускать повторно: удаляем триггеры перед созданием
DROP TRIGGER IF EXISTS trg_check_group_capacity ON enrollments;
DROP TRIGGER IF EXISTS trg_update_payment_status ON payments;
DROP TRIGGER IF EXISTS trg_prevent_delete_active_teacher ON employees;
DROP TRIGGER IF EXISTS trg_check_group_dates ON groups;
DROP TRIGGER IF EXISTS trg_prevent_duplicate_enrollment ON enrollments;
DROP TRIGGER IF EXISTS trg_update_group_status ON enrollments;

-- ------------------------------------------------------------
-- Триггер 1: Запрет записи в группу при достижении максимума студентов
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION check_group_capacity()
RETURNS TRIGGER AS $$
DECLARE
    v_max_students INTEGER;
    v_current_count INTEGER;
BEGIN
    SELECT g.max_students INTO v_max_students
    FROM groups g WHERE g.id = NEW.group_id;

    IF v_max_students IS NULL THEN
        RAISE EXCEPTION 'Группа не найдена';
    END IF;

    SELECT COUNT(*) INTO v_current_count
    FROM enrollments en
    WHERE en.group_id = NEW.group_id AND en.status = 'активен';

    IF v_current_count >= v_max_students THEN
        RAISE EXCEPTION 'Группа заполнена. Максимальное количество студентов: %', v_max_students;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_group_capacity
BEFORE INSERT ON enrollments
FOR EACH ROW
EXECUTE FUNCTION check_group_capacity();

-- ------------------------------------------------------------
-- Триггер 2: Автоматический пересчёт статуса оплаты при добавлении платежа
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_payment_status()
RETURNS TRIGGER AS $$
DECLARE
    v_contract_total DECIMAL(10,2);
    v_contract_paid DECIMAL(10,2);
BEGIN
    SELECT c.total_amount INTO v_contract_total
    FROM contracts c WHERE c.id = NEW.contract_id;

    SELECT COALESCE(SUM(pay.amount), 0) INTO v_contract_paid
    FROM payments pay
    WHERE pay.contract_id = NEW.contract_id AND pay.status = 'оплачено';

    IF v_contract_paid >= v_contract_total THEN
        UPDATE contracts c SET status = 'оплачен' WHERE c.id = NEW.contract_id;
    ELSIF v_contract_paid > 0 THEN
        UPDATE contracts c SET status = 'частично оплачен' WHERE c.id = NEW.contract_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_payment_status
AFTER INSERT ON payments
FOR EACH ROW
EXECUTE FUNCTION update_payment_status();

-- ------------------------------------------------------------
-- Триггер 3: Запрет удаления преподавателя, ведущего активные группы
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_delete_active_teacher()
RETURNS TRIGGER AS $$
DECLARE
    v_active_groups INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_active_groups
    FROM groups g
    WHERE g.teacher_id = OLD.id AND g.status IN ('набор', 'активен');

    IF v_active_groups > 0 THEN
        RAISE EXCEPTION 'Нельзя удалить преподавателя, ведущий % активных групп', v_active_groups;
    END IF;

    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_delete_active_teacher
BEFORE DELETE ON employees
FOR EACH ROW
EXECUTE FUNCTION prevent_delete_active_teacher();

-- ------------------------------------------------------------
-- Триггер 4: Контроль корректности дат (дата окончания > даты начала)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION check_group_dates()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.end_date IS NOT NULL AND NEW.end_date <= NEW.start_date THEN
        RAISE EXCEPTION 'Дата окончания должна быть позже даты начала';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_group_dates
BEFORE INSERT OR UPDATE ON groups
FOR EACH ROW
EXECUTE FUNCTION check_group_dates();

-- ------------------------------------------------------------
-- Триггер 5: Запрет дублирования записи одного студента в одну группу
-- (дополнительно к UNIQUE(client_id, group_id) — для понятного сообщения)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_duplicate_enrollment()
RETURNS TRIGGER AS $$
DECLARE
    v_existing_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_existing_count
    FROM enrollments en
    WHERE en.client_id = NEW.client_id
      AND en.group_id = NEW.group_id
      AND en.status = 'активен';

    IF v_existing_count > 0 THEN
        RAISE EXCEPTION 'Студент уже записан в эту группу';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_duplicate_enrollment
BEFORE INSERT ON enrollments
FOR EACH ROW
EXECUTE FUNCTION prevent_duplicate_enrollment();

-- ------------------------------------------------------------
-- Триггер 6: Автоматический пересчёт статуса группы при зачислении
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_group_status_on_enroll()
RETURNS TRIGGER AS $$
DECLARE
    v_max_students INTEGER;
    v_current_count INTEGER;
BEGIN
    SELECT g.max_students INTO v_max_students
    FROM groups g WHERE g.id = NEW.group_id;

    SELECT COUNT(*) INTO v_current_count
    FROM enrollments en
    WHERE en.group_id = NEW.group_id AND en.status = 'активен';

    IF v_current_count >= v_max_students THEN
        UPDATE groups g SET status = 'закрыт' WHERE g.id = NEW.group_id;
    ELSIF v_current_count > 0 THEN
        UPDATE groups g SET status = 'набор' WHERE g.id = NEW.group_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_group_status
AFTER INSERT ON enrollments
FOR EACH ROW
EXECUTE FUNCTION update_group_status_on_enroll();
