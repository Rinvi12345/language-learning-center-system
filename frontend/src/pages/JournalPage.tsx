import { useState, useEffect, useCallback } from 'react';
import {
  ClipboardCheck,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  Save,
} from 'lucide-react';
import { journalAPI, errorMessage } from '../services/api';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  Modal,
  formatDate,
  Spinner,
} from '../components/ui';
import clsx from 'clsx';

interface JournalGroup {
  id: number;
  course_title: string;
  language: string;
  level: string;
  schedule: string | null;
  room: string | null;
  status: string;
  teacher_name: string | null;
  students_count: number;
}

interface JournalStudent {
  enrollment_id: number;
  client_id: number;
  last_name: string;
  first_name: string;
  middle_name: string | null;
  total_lessons: number;
  attended_lessons: number;
  attendance_percent: string | number;
  grades_count: number;
}

interface AttendanceRow {
  id: number;
  enrollment_id: number;
  lesson_date: string;
  attended: boolean;
}

interface GradeRow {
  id: number;
  enrollment_id: number;
  grade_type: string;
  grade_value: string;
  lesson_date: string | null;
  comment: string | null;
}

interface GroupJournalData {
  group: {
    id: number;
    course_title: string;
    language: string;
    level: string;
    schedule: string | null;
    room: string | null;
    start_date: string;
    end_date: string | null;
    status: string;
  };
  students: JournalStudent[];
  attendance: AttendanceRow[];
  grades: GradeRow[];
  grade_types: string[];
}

function formatISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// «Пн, Ср 18:00-19:30» → дни недели [1, 3] (0 = воскресенье).
function scheduleDays(schedule: string | null | undefined): number[] {
  if (!schedule) return [];
  const map: Record<string, number> = {
    Пн: 1, Вт: 2, Ср: 3, Чт: 4, Пт: 5, Сб: 6, Вс: 0,
  };
  const days: number[] = [];
  for (const part of schedule.split(/[,;]/)) {
    const d = part.trim().slice(0, 2);
    if (map[d] !== undefined) days.push(map[d]);
  }
  return days;
}

// Даты занятий от старта до сегодняшнего дня по дням расписания (последние 12).
function suggestedDates(start: string, days: number[], maxCount = 12): string[] {
  const result: string[] = [];
  if (!start || days.length === 0) return result;
  const startDate = new Date(`${start.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(startDate.getTime())) return result;
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  const cursor = new Date(startDate);
  let guard = 0;
  while (cursor <= today && result.length < maxCount && guard < 1000) {
    guard++;
    if (days.includes(cursor.getDay())) result.push(formatISODate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return result.reverse();
}

type Tab = 'attendance' | 'grades';

export default function JournalPage() {
  const [groups, setGroups] = useState<JournalGroup[]>([]);
  const [groupId, setGroupId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await journalAPI.getGroups();
      const list: JournalGroup[] = res.data;
      setGroups(list);
      if (list.length > 0) setGroupId((prev) => prev ?? list[0].id);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить группы'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  return (
    <>
      <PageHeader
        title="Журнал занятий"
        subtitle="Посещаемость и оценки студентов по вашим группам"
        action={
          <button onClick={loadGroups} className="btn-secondary" disabled={loading}>
            <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
            Обновить
          </button>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {loading && groups.length === 0 ? (
        <LoadingBlock />
      ) : groups.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ClipboardCheck}
            title="Групп для журнала нет"
            description="Журнал доступен по группам, где вы ведёте занятия."
          />
        </div>
      ) : (
        <>
          <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
            <div className="min-w-[240px] flex-1">
              <label htmlFor="journal-group" className="label">
                Группа
              </label>
              <select
                id="journal-group"
                className="input"
                value={groupId ?? ''}
                onChange={(e) => setGroupId(Number(e.target.value))}
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    №{g.id} · {g.course_title} · {g.schedule ?? '—'} · студентов: {g.students_count}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {groupId !== null && <GroupJournal key={groupId} groupId={groupId} />}
          {/* Нижний отступ: фиксированная кнопка поддержки не должна
              перекрывать последнюю строку таблицы. */}
          <div aria-hidden="true" className="h-24" />
        </>
      )}
    </>
  );
}

function GroupJournal({ groupId }: { groupId: number }) {
  const [data, setData] = useState<GroupJournalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [tab, setTab] = useState<Tab>('attendance');
  const [lessonDate, setLessonDate] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);
  const [gradeTarget, setGradeTarget] = useState<JournalStudent | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await journalAPI.getGroup(groupId);
      const journal: GroupJournalData = res.data;
      setData(journal);
      setLessonDate((prev) => {
        if (prev) return prev;
        const dates = suggestedDates(
          journal.group.start_date,
          scheduleDays(journal.group.schedule)
        );
        return dates[0] ?? formatISODate(new Date());
      });
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить журнал'));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(t);
  }, [success]);

  const mark = async (enrollmentId: number, attended: boolean) => {
    if (!lessonDate) {
      setError('Укажите дату занятия');
      return;
    }
    setSavingId(enrollmentId);
    setError('');
    setSuccess('');
    try {
      await journalAPI.markAttendance(groupId, {
        enrollment_id: enrollmentId,
        lesson_date: lessonDate,
        attended,
      });
      setSuccess(`Отметка на ${formatDate(lessonDate)} сохранена`);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Не удалось сохранить посещаемость'));
    } finally {
      setSavingId(null);
    }
  };

  const removeGrade = async (id: number) => {
    setError('');
    try {
      await journalAPI.deleteGrade(id);
      setSuccess('Оценка удалена');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Не удалось удалить оценку'));
    }
  };

  if (loading && !data) return <LoadingBlock label="Загрузка журнала…" />;
  if (!data) return error ? <Alert>{error}</Alert> : null;

  const group = data.group;
  const students = data.students;
  const attendance = data.attendance;
  const grades = data.grades;

  const markFor = (enrollmentId: number) =>
    attendance.find(
      (a) =>
        a.enrollment_id === enrollmentId &&
        String(a.lesson_date).slice(0, 10) === lessonDate
    );

  const gradesFor = (enrollmentId: number) =>
    grades.filter((g) => g.enrollment_id === enrollmentId);

  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}
      {success && <Alert kind="success">{success}</Alert>}

      <div className="card flex flex-wrap items-end gap-4 p-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
            Группа
          </p>
          <p className="mt-1 font-semibold text-ink-800">
            №{group.id} · {group.course_title}
          </p>
          <p className="text-[12.5px] text-ink-500">
            {group.language} · {group.level} · {group.schedule ?? 'расписание не задано'}
          </p>
        </div>
        <div className="ml-auto flex items-end gap-3">
          <div>
            <label htmlFor="lesson-date" className="label">
              Дата занятия
            </label>
            <input
              id="lesson-date"
              type="date"
              className="input"
              value={lessonDate}
              onChange={(e) => setLessonDate(e.target.value)}
            />
          </div>
          <button onClick={load} className="btn-secondary" disabled={loading}>
            <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      <div className="mb-1 flex gap-1.5">
        {(
          [
            ['attendance', 'Посещаемость'],
            ['grades', 'Оценки'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={clsx(
              'rounded px-4 py-2 text-[12.5px] font-semibold transition-all',
              tab === key
                ? 'bg-ink-900 text-white'
                : 'bg-white text-ink-600 hover:bg-ink-100'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {students.length === 0 ? (
        <div className="card">
          <EmptyState icon={ClipboardCheck} title="В группе нет активных студентов" />
        </div>
      ) : tab === 'attendance' ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Студент</th>
                <th>Посещено</th>
                <th>%</th>
                <th className="text-right">Отметка на {formatDate(lessonDate)}</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => {
                const current = markFor(s.enrollment_id);
                const busy = savingId === s.enrollment_id;
                return (
                  <tr key={s.enrollment_id}>
                    <td className="font-medium text-ink-800">
                      {s.last_name} {s.first_name} {s.middle_name ?? ''}
                    </td>
                    <td className="text-ink-600">
                      {s.attended_lessons} / {s.total_lessons}
                    </td>
                    <td className="text-ink-600">{s.attendance_percent}%</td>
                    <td>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => mark(s.enrollment_id, true)}
                          disabled={busy || lessonDate === ''}
                          className={clsx(
                            'btn-secondary px-2.5 py-1.5 text-[12px]',
                            current?.attended === true &&
                              'border-mint-300 bg-mint-50 text-mint-700'
                          )}
                        >
                          {busy ? (
                            <Spinner className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Присутствовал
                        </button>
                        <button
                          onClick={() => mark(s.enrollment_id, false)}
                          disabled={busy || lessonDate === ''}
                          className={clsx(
                            'btn-secondary px-2.5 py-1.5 text-[12px]',
                            current?.attended === false &&
                              'border-red-300 bg-red-50 text-red-700'
                          )}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Отсутствовал
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Студент</th>
                  <th>Оценок</th>
                  <th>Оценки</th>
                  <th className="text-right">Действие</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const own = gradesFor(s.enrollment_id);
                  return (
                    <tr key={s.enrollment_id}>
                      <td className="font-medium text-ink-800">
                        {s.last_name} {s.first_name} {s.middle_name ?? ''}
                      </td>
                      <td className="text-ink-600">{s.grades_count}</td>
                      <td>
                        {own.length === 0 ? (
                          <span className="text-ink-400">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {own.map((g) => (
                              <span
                                key={g.id}
                                className="badge bg-ink-100 text-ink-700"
                                title={`${g.grade_type}${g.lesson_date ? ' от ' + formatDate(g.lesson_date) : ''}${g.comment ? ': ' + g.comment : ''}`}
                              >
                                {g.grade_type}: {g.grade_value}
                                <button
                                  onClick={() => removeGrade(g.id)}
                                  className="ml-1 rounded p-0.5 text-ink-400 hover:bg-red-50 hover:text-red-600"
                                  aria-label="Удалить оценку"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="text-right">
                        <button
                          onClick={() => setGradeTarget(s)}
                          className="btn-secondary px-2.5 py-1.5 text-[12px]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Оценка
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {gradeTarget && (
            <GradeModal
              groupId={groupId}
              student={gradeTarget}
              gradeTypes={data.grade_types}
              defaultDate={lessonDate}
              onClose={() => setGradeTarget(null)}
              onDone={async () => {
                setGradeTarget(null);
                setSuccess('Оценка добавлена');
                await load();
              }}
              onError={(msg: string) => {
                setError(msg);
                setGradeTarget(null);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function GradeModal({
  groupId,
  student,
  gradeTypes,
  defaultDate,
  onClose,
  onDone,
  onError,
}: {
  groupId: number;
  student: JournalStudent;
  gradeTypes: string[];
  defaultDate: string;
  onClose: () => void;
  onDone: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [gradeType, setGradeType] = useState(gradeTypes[0] ?? 'зачёт');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (!value.trim()) {
      setError('Укажите оценку');
      return;
    }
    setBusy(true);
    try {
      await journalAPI.addGrade(groupId, {
        enrollment_id: student.enrollment_id,
        grade_type: gradeType,
        grade_value: value.trim(),
        lesson_date: date || null,
        comment: comment.trim() || null,
      });
      await onDone();
    } catch (err) {
      onError(errorMessage(err, 'Не удалось добавить оценку'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Новая оценка"
      description={`${student.last_name} ${student.first_name} ${student.middle_name ?? ''}`}
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button onClick={submit} className="btn-primary" disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            Сохранить
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        <div>
          <label htmlFor="grade-type" className="label">
            Вид оценки
          </label>
          <select
            id="grade-type"
            className="input"
            value={gradeType}
            onChange={(e) => setGradeType(e.target.value)}
          >
            {gradeTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="grade-value" className="label">
              Оценка
            </label>
            <input
              id="grade-value"
              className="input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="например 85 или отлично"
              maxLength={10}
            />
          </div>
          <div>
            <label htmlFor="grade-date" className="label">
              Дата занятия
            </label>
            <input
              id="grade-date"
              type="date"
              className="input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label htmlFor="grade-comment" className="label">
            Комментарий
          </label>
          <textarea
            id="grade-comment"
            className="input resize-none"
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Необязательно"
          />
        </div>
      </div>
    </Modal>
  );
}
