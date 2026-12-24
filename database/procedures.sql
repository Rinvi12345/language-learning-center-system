-- ============================================================================
-- ХРАНИМЫЕ ПРОЦЕДУРЫ
-- Курсовая работа DuoLanguage
-- ============================================================================

-- ------------------------------------------------------------
-- 1. Зачисление студента на курс (с проверкой мест и оплаты)
-- ------------------------------------------------------------
CREATE OR REPLACE PROCEDURE enroll_student(
    IN p_client_id INTEGER,
    IN p_group_id INTEGER
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_group_status VARCHAR(20);
    v_max_students INTEGER;
    v_course_id INTEGER;
    v_current_count INTEGER;
    v_contract_exists BOOLEAN;
BEGIN
    -- Проверка группы
    SELECT g.status, g.max_students, g.course_id
      INTO v_group_status, v_max_students, v_course_id
    FROM groups g WHERE g.id = p_group_id;

    IF v_group_status IS NULL THEN
        RAISE EXCEPTION 'Группа не найдена';
    END IF;

    IF v_group_status = 'закрыт' THEN
        RAISE EXCEPTION 'Группа закрыта для набора';
    END IF;

    SELECT COUNT(*) INTO v_current_count
    FROM enrollments en
    WHERE en.group_id = p_group_id AND en.status = 'активен';

    IF v_current_count >= v_max_students THEN
        RAISE EXCEPTION 'Мест в группе нет';
    END IF;

    -- Проверка дубля
    IF EXISTS (SELECT 1 FROM enrollments en
               WHERE en.client_id = p_client_id
                 AND en.group_id = p_group_id
                 AND en.status = 'активен') THEN
        RAISE EXCEPTION 'Студент уже записан в эту группу';
    END IF;

    -- Проверка оплаты: нужен полностью оплаченный договор именно на курс группы.
    -- Договор может быть привязан к группе (contracts.group_id) или к заявке
    -- на этот же курс (applications.contract_id).
    SELECT EXISTS(
        SELECT 1
        FROM contracts c
        WHERE c.client_id = p_client_id
          AND (
              EXISTS (
                  SELECT 1 FROM groups cg
                  WHERE cg.id = c.group_id AND cg.course_id = v_course_id
              )
              OR EXISTS (
                  SELECT 1 FROM applications a
                  WHERE a.contract_id = c.id AND a.course_id = v_course_id
              )
          )
          AND COALESCE((
              SELECT SUM(pay.amount)
              FROM payments pay
              WHERE pay.contract_id = c.id AND pay.status = 'оплачено'
          ), 0) >= c.total_amount
    )
    INTO v_contract_exists;

    IF NOT v_contract_exists THEN
        RAISE EXCEPTION 'Требуется полная оплата курса перед зачислением';
    END IF;

    -- Зачисление
    INSERT INTO enrollments (client_id, group_id, enrollment_date, status)
    VALUES (p_client_id, p_group_id, CURRENT_DATE, 'активен');
END;
$$;

-- ------------------------------------------------------------
-- 2. Отчисление студента с обновлением статуса
-- ------------------------------------------------------------
CREATE OR REPLACE PROCEDURE expel_student(
    IN p_client_id INTEGER,
    IN p_group_id INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE enrollments en
    SET status = 'отчислен'
    WHERE en.client_id = p_client_id
      AND en.group_id = p_group_id
      AND en.status = 'активен';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Студент не найден в этой группе';
    END IF;
END;
$$;

-- ------------------------------------------------------------
-- 3. Регистрация платежа с проверкой суммы
-- ------------------------------------------------------------
CREATE OR REPLACE PROCEDURE register_payment(
    IN p_contract_id INTEGER,
    IN p_amount DECIMAL(10,2),
    IN p_payment_type VARCHAR(30),
    IN p_receipt_number VARCHAR(50)
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_contract_total DECIMAL(10,2);
    v_contract_paid DECIMAL(10,2);
BEGIN
    SELECT c.total_amount INTO v_contract_total FROM contracts c WHERE c.id = p_contract_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Договор не найден';
    END IF;

    IF p_amount <= 0 THEN
        RAISE EXCEPTION 'Сумма должна быть больше 0';
    END IF;

    SELECT COALESCE(SUM(pay.amount), 0) INTO v_contract_paid
    FROM payments pay
    WHERE pay.contract_id = p_contract_id AND pay.status = 'оплачено';

    IF v_contract_paid + p_amount > v_contract_total THEN
        RAISE EXCEPTION 'Сумма превышает остаток долга: %', ROUND(v_contract_total - v_contract_paid, 2);
    END IF;

    INSERT INTO payments (contract_id, amount, payment_date, payment_type, status, receipt_number)
    VALUES (p_contract_id, p_amount, CURRENT_DATE, p_payment_type, 'оплачено', p_receipt_number);
END;
$$;

-- ------------------------------------------------------------
-- 4. Формирование сводного отчёта за период
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION generate_summary_report(
    IN p_start_date DATE,
    IN p_end_date DATE
)
RETURNS TABLE(
    total_students INTEGER,
    total_groups INTEGER,
    total_courses INTEGER,
    total_revenue DECIMAL(10,2),
    total_applications INTEGER,
    approved_applications INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        (SELECT COUNT(*) FROM clients)::INTEGER,
        (SELECT COUNT(*) FROM groups)::INTEGER,
        (SELECT COUNT(*) FROM courses)::INTEGER,
        (SELECT COALESCE(SUM(amount), 0) FROM payments
          WHERE payment_date BETWEEN p_start_date AND p_end_date)::DECIMAL(10,2),
        (SELECT COUNT(*) FROM applications
          WHERE created_at::date BETWEEN p_start_date AND p_end_date)::INTEGER,
        (SELECT COUNT(*) FROM applications
          WHERE status = 'одобрена'
            AND created_at::date BETWEEN p_start_date AND p_end_date)::INTEGER;
END;
$$;

-- ------------------------------------------------------------
-- 5. Расчёт задолженности студента
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION calculate_student_debt(
    IN p_client_id INTEGER
)
RETURNS TABLE(
    client_id INTEGER,
    last_name VARCHAR(50),
    first_name VARCHAR(50),
    course_title VARCHAR(100),
    total_amount DECIMAL(10,2),
    paid_amount DECIMAL(10,2),
    debt_amount DECIMAL(10,2)
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        cl.id,
        p.last_name,
        p.first_name,
        c.title,
        con.total_amount,
        COALESCE(SUM(pay.amount), 0),
        con.total_amount - COALESCE(SUM(pay.amount), 0)
    FROM clients cl
    JOIN persons p ON cl.person_id = p.id
    JOIN contracts con ON cl.id = con.client_id
    JOIN groups g ON con.group_id = g.id
    JOIN courses c ON g.course_id = c.id
    LEFT JOIN payments pay ON con.id = pay.contract_id AND pay.status = 'оплачено'
    WHERE cl.id = p_client_id
    GROUP BY cl.id, p.last_name, p.first_name, c.title, con.total_amount;
END;
$$;

-- ------------------------------------------------------------
-- 6. Поиск студентов по фамилии/группе
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION search_students(
    IN p_last_name VARCHAR(50) DEFAULT NULL,
    IN p_group_id INTEGER DEFAULT NULL
)
RETURNS TABLE(
    client_id INTEGER,
    last_name VARCHAR(50),
    first_name VARCHAR(50),
    middle_name VARCHAR(50),
    course_title VARCHAR(100),
    group_schedule VARCHAR(100),
    room VARCHAR(20)
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        cl.id,
        p.last_name,
        p.first_name,
        p.middle_name,
        c.title,
        g.schedule,
        g.room
    FROM clients cl
    JOIN persons p ON cl.person_id = p.id
    JOIN enrollments en ON cl.id = en.client_id AND en.status = 'активен'
    JOIN groups g ON en.group_id = g.id
    JOIN courses c ON g.course_id = c.id
    WHERE (p_last_name IS NULL OR p.last_name ILIKE '%' || p_last_name || '%')
      AND (p_group_id IS NULL OR g.id = p_group_id);
END;
$$;

-- ------------------------------------------------------------
-- 7. Список групп по языку и уровню
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_groups_by_language_level(
    IN p_language VARCHAR(50),
    IN p_level VARCHAR(10)
)
RETURNS TABLE(
    group_id INTEGER,
    course_title VARCHAR(100),
    language VARCHAR(50),
    level VARCHAR(10),
    schedule VARCHAR(100),
    room VARCHAR(20),
    teacher_name VARCHAR(150),
    max_students INTEGER,
    current_students INTEGER,
    free_places INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        g.id,
        c.title::VARCHAR(100),
        c.language::VARCHAR(50),
        c.level::VARCHAR(10),
        g.schedule::VARCHAR(100),
        g.room::VARCHAR(20),
        TRIM(pers.last_name || ' ' || pers.first_name)::VARCHAR(150),
        g.max_students,
        COUNT(en.id)::INTEGER,
        (g.max_students - COUNT(en.id))::INTEGER
    FROM groups g
    JOIN courses c ON g.course_id = c.id
    LEFT JOIN employees emp ON g.teacher_id = emp.id
    LEFT JOIN persons pers ON emp.person_id = pers.id
    LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
    WHERE c.language ILIKE '%' || p_language || '%'
      AND c.level = p_level
    GROUP BY g.id, c.title, c.language, c.level, g.schedule, g.room, pers.last_name, pers.first_name, g.max_students;
END;
$$;

-- ------------------------------------------------------------
-- 8. Платежи за период
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_payments_by_period(
    IN p_start_date DATE,
    IN p_end_date DATE
)
RETURNS TABLE(
    payment_id INTEGER,
    contract_id INTEGER,
    client_name VARCHAR(150),
    amount DECIMAL(10,2),
    payment_date DATE,
    status VARCHAR(20),
    receipt_number VARCHAR(50)
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        pay.id,
        pay.contract_id,
        TRIM(pers.last_name || ' ' || pers.first_name)::VARCHAR(150),
        pay.amount,
        pay.payment_date,
        pay.status,
        pay.receipt_number
    FROM payments pay
    JOIN contracts con ON pay.contract_id = con.id
    JOIN clients cl ON con.client_id = cl.id
    JOIN persons pers ON cl.person_id = pers.id
    WHERE pay.payment_date BETWEEN p_start_date AND p_end_date
    ORDER BY pay.payment_date;
END;
$$;

-- ------------------------------------------------------------
-- 9. Загруженность групп
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_group_occupancy()
RETURNS TABLE(
    group_id INTEGER,
    course_title VARCHAR(100),
    language VARCHAR(50),
    level VARCHAR(10),
    max_students INTEGER,
    current_students INTEGER,
    occupancy_percent DECIMAL(5,2),
    status VARCHAR(20)
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        g.id,
        c.title::VARCHAR(100),
        c.language::VARCHAR(50),
        c.level::VARCHAR(10),
        g.max_students,
        COUNT(en.id)::INTEGER,
        ROUND(COUNT(en.id)::numeric / g.max_students * 100, 2)::DECIMAL(5,2),
        g.status::VARCHAR(20)
    FROM groups g
    JOIN courses c ON g.course_id = c.id
    LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
    GROUP BY g.id, c.title, c.language, c.level, g.max_students, g.status
    ORDER BY 7 DESC;
END;
$$;

-- ------------------------------------------------------------
-- 10. Список преподавателей по специализации (языку курса)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_teachers_by_specialization(
    IN p_language VARCHAR(50)
)
RETURNS TABLE(
    employee_id INTEGER,
    last_name VARCHAR(50),
    first_name VARCHAR(50),
    position_title VARCHAR(100),
    course_count INTEGER,
    group_count INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        emp.id,
        pers.last_name::VARCHAR(50),
        pers.first_name::VARCHAR(50),
        pos.title::VARCHAR(100),
        COUNT(DISTINCT c.id)::INTEGER,
        COUNT(DISTINCT g.id)::INTEGER
    FROM employees emp
    JOIN persons pers ON emp.person_id = pers.id
    JOIN positions pos ON emp.position_id = pos.id
    LEFT JOIN groups g ON emp.id = g.teacher_id
    LEFT JOIN courses c ON g.course_id = c.id AND c.language ILIKE '%' || p_language || '%'
    WHERE pos.title = 'Преподаватель'
    GROUP BY emp.id, pers.last_name, pers.first_name, pos.title;
END;
$$;


-- ============================================================================
-- 11. ПОТОК ЗАЯВКИ: ОПЛАТА -> ПЕРЕВОД В СТУДЕНТЫ
-- ============================================================================
-- Порядок работы менеджера:
--   1. заявитель регистрируется на сайте и подаёт заявку на курс;
--   2. менеджер подтверждает оплату  -> confirm_application_payment();
--   3. менеджер переводит в студента -> convert_application_to_student().
-- ============================================================================

-- Создаёт (при необходимости) физическое лицо и клиента для заявки,
-- не меняя роль учётной записи. Используется как внутренний шаг.
CREATE OR REPLACE FUNCTION ensure_application_client(p_application_id INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_app RECORD;
    v_person_id INTEGER;
    v_client_id INTEGER;
    v_parts TEXT[];
BEGIN
    SELECT * INTO v_app FROM applications WHERE id = p_application_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    IF v_app.client_id IS NOT NULL THEN
        RETURN v_app.client_id;
    END IF;

    v_parts := regexp_split_to_array(TRIM(v_app.full_name), '\s+');

    INSERT INTO persons (last_name, first_name, middle_name, email, phone)
    VALUES (
        COALESCE(v_parts[1], 'Без фамилии'),
        COALESCE(v_parts[2], 'Без имени'),
        NULLIF(array_to_string(v_parts[3:], ' '), ''),
        v_app.email,
        v_app.phone
    )
    RETURNING id INTO v_person_id;

    INSERT INTO clients (person_id, status)
    VALUES (v_person_id, 'активен')
    RETURNING id INTO v_client_id;

    UPDATE applications SET client_id = v_client_id WHERE id = p_application_id;

    RETURN v_client_id;
END;
$$;

-- Менеджер подтверждает оплату курса по заявке.
-- Создаёт договор и платёж на полную стоимость курса,
-- заявка переходит в статус «оплачена».
CREATE OR REPLACE PROCEDURE confirm_application_payment(
    IN p_application_id INTEGER,
    IN p_payment_type VARCHAR(30) DEFAULT 'перевод',
    IN p_receipt_number VARCHAR(50) DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_app RECORD;
    v_client_id INTEGER;
    v_contract_id INTEGER;
    v_amount DECIMAL(10,2);
BEGIN
    SELECT a.*, c.price AS course_price
      INTO v_app
      FROM applications a
      LEFT JOIN courses c ON a.course_id = c.id
     WHERE a.id = p_application_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    -- Оплату можно подтвердить только по новой заявке.
    -- Отклонённую заявку сначала нужно вернуть в работу, а уже оплаченную
    -- нельзя оплатить повторно.
    IF v_app.status <> 'новая' THEN
        RAISE EXCEPTION 'Подтвердить оплату можно только для заявки в статусе «новая»';
    END IF;

    IF v_app.contract_id IS NOT NULL THEN
        RAISE EXCEPTION 'Оплата по заявке уже подтверждена';
    END IF;

    IF v_app.course_id IS NULL THEN
        RAISE EXCEPTION 'В заявке не указан курс';
    END IF;

    v_amount := v_app.course_price;
    IF v_amount IS NULL THEN
        RAISE EXCEPTION 'Не удалось определить стоимость курса';
    END IF;

    v_client_id := ensure_application_client(p_application_id);

    INSERT INTO contracts (client_id, contract_date, total_amount, status)
    VALUES (v_client_id, CURRENT_DATE, v_amount, 'оплачен')
    RETURNING id INTO v_contract_id;

    INSERT INTO payments (contract_id, amount, payment_date, payment_type, status, receipt_number)
    VALUES (v_contract_id, v_amount, CURRENT_DATE,
            COALESCE(p_payment_type, 'перевод'), 'оплачено', p_receipt_number);

    UPDATE applications
       SET contract_id = v_contract_id,
           payment_checked_at = CURRENT_TIMESTAMP,
           status = 'оплачена',
           processed_at = CURRENT_TIMESTAMP
     WHERE id = p_application_id;
END;
$$;

-- Перевод заявителя в студенты после подтверждённой оплаты.
-- Зачисляет в группу (если указана) и меняет роль учётной записи.
CREATE OR REPLACE PROCEDURE convert_application_to_student(
    IN p_application_id INTEGER,
    IN p_group_id INTEGER DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_app RECORD;
    v_client_id INTEGER;
    v_person_id INTEGER;
    v_role_id INTEGER;
    v_group_id INTEGER;
BEGIN
    SELECT * INTO v_app FROM applications WHERE id = p_application_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    IF v_app.status = 'одобрена' THEN
        RAISE EXCEPTION 'Заявка уже переведена в студенты';
    END IF;

    -- Переводить в студенты можно только оплаченную заявку.
    IF v_app.status <> 'оплачена' THEN
        RAISE EXCEPTION 'Перевести в студенты можно только заявку в статусе «оплачена»';
    END IF;

    IF v_app.contract_id IS NULL THEN
        RAISE EXCEPTION 'Оплата курса не подтверждена';
    END IF;

    v_client_id := ensure_application_client(p_application_id);

    SELECT person_id INTO v_person_id FROM clients WHERE id = v_client_id;

    -- Зачисление в группу
    v_group_id := COALESCE(p_group_id, v_app.group_id);
    IF v_group_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM groups g
            WHERE g.id = v_group_id AND g.course_id = v_app.course_id
        ) THEN
            RAISE EXCEPTION 'Группа не относится к курсу заявки';
        END IF;
        CALL enroll_student(v_client_id, v_group_id);
    END IF;

    -- Повышаем роль учётной записи до «студент»
    SELECT id INTO v_role_id FROM roles WHERE name = 'студент';
    IF v_app.user_id IS NOT NULL AND v_role_id IS NOT NULL THEN
        UPDATE users
           SET role_id = v_role_id,
               person_id = v_person_id
         WHERE id = v_app.user_id;
    END IF;

    UPDATE applications
       SET client_id = v_client_id,
           group_id = v_group_id,
           status = 'одобрена',
           processed_at = CURRENT_TIMESTAMP
     WHERE id = p_application_id;
END;
$$;

-- Отклонение заявки менеджером
CREATE OR REPLACE PROCEDURE reject_application(
    IN p_application_id INTEGER,
    IN p_comment TEXT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(20);
BEGIN
    SELECT status INTO v_status FROM applications WHERE id = p_application_id;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    IF v_status <> 'новая' THEN
        RAISE EXCEPTION 'Отклонить можно только заявку в статусе «новая»';
    END IF;

    UPDATE applications
       SET status = 'отклонена',
           comment = COALESCE(p_comment, comment),
           processed_at = CURRENT_TIMESTAMP
     WHERE id = p_application_id;
END;
$$;

-- ============================================================================
-- 12. СМЕНА СТАТУСА ЗАЯВКИ ВРУЧНУЮ (менеджер)
-- ============================================================================
-- Позволяет вернуть отклонённую заявку в работу или перевести её в другой
-- статус. Проверяет допустимость перехода, чтобы не сломать данные:
-- нельзя поставить «одобрена» без оплаты и клиента.
CREATE OR REPLACE PROCEDURE change_application_status(
    IN p_application_id INTEGER,
    IN p_new_status VARCHAR(20),
    IN p_comment TEXT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_app RECORD;
BEGIN
    SELECT * INTO v_app FROM applications WHERE id = p_application_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Заявка не найдена';
    END IF;

    IF p_new_status NOT IN ('новая', 'оплачена', 'одобрена', 'отклонена') THEN
        RAISE EXCEPTION 'Недопустимый статус: %', p_new_status;
    END IF;

    -- Ручная смена статуса допускает только «возврат в работу» отклонённой
    -- заявки и отклонение новой. Оплата и перевод в студенты выполняются
    -- отдельными процедурами, чтобы нельзя было обойти проверки.
    IF p_new_status <> v_app.status THEN
        IF v_app.status = 'отклонена' AND p_new_status = 'новая' THEN
            NULL; -- возврат в работу
        ELSIF v_app.status = 'новая' AND p_new_status = 'отклонена' THEN
            NULL; -- отклонение через форму статуса
        ELSE
            RAISE EXCEPTION
                'Переход из статуса «%» в «%» недоступен. Оплату и перевод в студенты выполняйте соответствующими действиями',
                v_app.status, p_new_status;
        END IF;
    END IF;

    UPDATE applications
       SET status = p_new_status,
           comment = COALESCE(NULLIF(p_comment, ''), comment),
           processed_at = CURRENT_TIMESTAMP
     WHERE id = p_application_id;
END;
$$;

-- Открытие/закрытие набора на курс (менеджер и директор)
CREATE OR REPLACE PROCEDURE set_course_enrollment(
    IN p_course_id INTEGER,
    IN p_open BOOLEAN
)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE courses SET enrollment_open = p_open WHERE id = p_course_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Курс не найден';
    END IF;
END;
$$;
