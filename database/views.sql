-- ============================================================================
-- ПРЕДСТАВЛЕНИЯ (VIEWS)
-- Курсовая работа DuoLanguage
-- ============================================================================

-- Скрипт можно запускать повторно: удаляем представления перед созданием
DROP VIEW IF EXISTS schedule_view CASCADE;
DROP VIEW IF EXISTS student_performance CASCADE;
DROP VIEW IF EXISTS center_summary CASCADE;
DROP VIEW IF EXISTS debtors_view CASCADE;
DROP VIEW IF EXISTS group_occupancy_view CASCADE;

-- 1. Расписание занятий (группа, курс, преподаватель, время, кабинет)
CREATE VIEW schedule_view AS
SELECT
    g.id AS group_id,
    c.title AS course_title,
    c.language,
    c.level,
    TRIM(p.last_name || ' ' || p.first_name || ' ' || COALESCE(p.middle_name, '')) AS teacher_name,
    g.schedule,
    g.room,
    g.start_date,
    g.end_date,
    g.max_students,
    COUNT(en.id) AS current_students,
    (g.max_students - COUNT(en.id)) AS free_places,
    g.status AS group_status
FROM groups g
JOIN courses c ON g.course_id = c.id
LEFT JOIN employees e_emp ON g.teacher_id = e_emp.id
LEFT JOIN persons p ON e_emp.person_id = p.id
LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
GROUP BY g.id, c.title, c.language, c.level, p.last_name, p.first_name, p.middle_name,
         g.schedule, g.room, g.start_date, g.end_date, g.max_students, g.status;

-- 2. Отчёт об успеваемости студента
CREATE VIEW student_performance AS
SELECT
    cl.id AS client_id,
    p.last_name,
    p.first_name,
    p.middle_name,
    c.title AS course_title,
    c.language,
    c.level,
    g.id AS group_id,
    g.schedule,
    COUNT(CASE WHEN a.attended = true THEN 1 END) AS attended_lessons,
    COUNT(a.lesson_date) AS total_lessons,
    ROUND(CASE WHEN COUNT(a.lesson_date) > 0
        THEN COUNT(CASE WHEN a.attended = true THEN 1 END)::numeric / COUNT(a.lesson_date) * 100
        ELSE 0 END, 2) AS attendance_percent,
    STRING_AGG(DISTINCT gr.grade_value, ', ') AS grades,
    COUNT(gr.grade_value) AS grades_count
FROM clients cl
JOIN persons p ON cl.person_id = p.id
JOIN enrollments en ON cl.id = en.client_id AND en.status = 'активен'
JOIN groups g ON en.group_id = g.id
JOIN courses c ON g.course_id = c.id
LEFT JOIN attendance a ON en.id = a.enrollment_id
LEFT JOIN grades gr ON en.id = gr.enrollment_id
GROUP BY cl.id, p.last_name, p.first_name, p.middle_name, c.title, c.language, c.level, g.id, g.schedule;

-- 3. Сводный отчёт по центру
CREATE VIEW center_summary AS
SELECT
    (SELECT COUNT(*) FROM clients) AS total_students,
    (SELECT COUNT(*) FROM groups) AS total_groups,
    (SELECT COUNT(*) FROM courses) AS total_courses,
    (SELECT COUNT(*) FROM employees) AS total_employees,
    (SELECT COUNT(*) FROM applications) AS total_applications,
    (SELECT COUNT(*) FROM contracts) AS total_contracts,
    (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'оплачено') AS total_revenue,
    (SELECT COALESCE(SUM(total_amount), 0) FROM contracts) AS total_contract_amount,
    (SELECT COALESCE(ROUND(AVG(max_students), 2), 0) FROM groups) AS avg_group_capacity,
    (SELECT COALESCE(ROUND(AVG(cnt), 2), 0) FROM (
        SELECT COUNT(*) AS cnt
        FROM enrollments
        WHERE status = 'активен'
        GROUP BY group_id
    ) enrolled) AS avg_group_fill;

-- 4. Список должников (неполная оплата по договору)
CREATE VIEW debtors_view AS
SELECT
    cl.id AS client_id,
    p.last_name,
    p.first_name,
    p.middle_name,
    c.title AS course_title,
    con.id AS contract_id,
    con.total_amount,
    COALESCE(SUM(pay.amount), 0) AS paid_amount,
    (con.total_amount - COALESCE(SUM(pay.amount), 0)) AS debt_amount,
    con.status AS contract_status
FROM clients cl
JOIN persons p ON cl.person_id = p.id
JOIN contracts con ON cl.id = con.client_id
LEFT JOIN groups g ON con.group_id = g.id
LEFT JOIN courses c ON g.course_id = c.id
LEFT JOIN payments pay ON con.id = pay.contract_id AND pay.status = 'оплачено'
GROUP BY cl.id, p.last_name, p.first_name, p.middle_name, c.title, con.id, con.total_amount, con.status
HAVING con.total_amount > COALESCE(SUM(pay.amount), 0)
ORDER BY debt_amount DESC;

-- 5. Загруженность групп
CREATE VIEW group_occupancy_view AS
SELECT
    g.id AS group_id,
    c.title AS course_title,
    c.language,
    c.level,
    g.schedule,
    g.room,
    g.max_students,
    COUNT(en.id) AS current_students,
    ROUND(COUNT(en.id)::numeric / g.max_students * 100, 2) AS occupancy_percent,
    CASE
        WHEN COUNT(en.id) >= g.max_students THEN 'полная'
        WHEN COUNT(en.id) >= g.max_students * 0.8 THEN 'почти полная'
        ELSE 'есть места'
    END AS occupancy_status
FROM groups g
JOIN courses c ON g.course_id = c.id
LEFT JOIN enrollments en ON g.id = en.group_id AND en.status = 'активен'
GROUP BY g.id, c.title, c.language, c.level, g.schedule, g.room, g.max_students;

-- 6. Платежи за период реализованы функцией get_payments_by_period() (см. procedures.sql)
