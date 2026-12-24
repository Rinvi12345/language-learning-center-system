import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BookOpen,
  Search,
  ChevronDown,
  Clock,
  Users,
  Plus,
  Send,
  CheckCircle2,
  Pencil,
  Lock,
  Unlock,
} from 'lucide-react';
import { coursesAPI, applicationsAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  Modal,
  formatMoney,
  Spinner,
} from '../components/ui';
import LanguageBadge from '../components/LanguageBadge';
import clsx from 'clsx';

interface Course {
  id: number;
  title: string;
  language: string;
  level: string;
  duration_weeks: number;
  price: string;
  description: string | null;
  groups_count: number;
  enrollment_open?: boolean;
  is_active?: boolean;
}

export default function CoursesPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'директор' || user?.role === 'менеджер';
  const canApply = user?.role === 'гость' || user?.role === 'студент';
  const isTeacher = user?.role === 'преподаватель';

  const [courses, setCourses] = useState<Course[]>([]);
  const [meta, setMeta] = useState<{ languages: string[]; levels: string[] }>({
    languages: [],
    levels: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('');
  const [level, setLevel] = useState('');

  const [applyTarget, setApplyTarget] = useState<Course | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Course | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // Персонал и преподаватели видят все свои курсы, включая закрытые для набора
      const params = canManage || isTeacher ? { all: '1' } : undefined;
      const [c, m] = await Promise.all([
        coursesAPI.getAll(params),
        coursesAPI.getMeta(),
      ]);
      setCourses(c.data);
      setMeta(m.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить курсы'));
    } finally {
      setLoading(false);
    }
  }, [canManage, isTeacher]);

  useEffect(() => {
    load();
  }, [load]);

  // Открыть/закрыть набор на курс
  const toggleEnrollment = async (course: Course) => {
    const next = !course.enrollment_open;
    setTogglingId(course.id);
    setError('');
    try {
      await coursesAPI.setEnrollment(course.id, next);
      setSuccess(
        next
          ? `Набор на «${course.title}» открыт`
          : `Набор на «${course.title}» закрыт`
      );
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Не удалось изменить набор'));
    } finally {
      setTogglingId(null);
    }
  };

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(t);
  }, [success]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (language && c.language !== language) return false;
      if (level && c.level !== level) return false;
      if (q) {
        const hay = `${c.title} ${c.language} ${c.level} ${c.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courses, search, language, level]);

  return (
    <>
      <PageHeader
        title={isTeacher ? 'Мои курсы' : 'Каталог курсов'}
        subtitle={
          isTeacher
            ? 'Курсы, по которым у вас есть группы'
            : canApply
              ? 'Выберите курс и подайте заявку — менеджер подтвердит оплату'
              : 'Учебные программы центра'
        }
        action={
          canManage && (
            <button onClick={() => setCreateOpen(true)} className="btn-primary">
              <Plus className="h-4 w-4" />
              Добавить курс
            </button>
          )
        }
      />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {success && (
        <div className="mb-4">
          <Alert kind="success">{success}</Alert>
        </div>
      )}

      {/* Фильтры */}
      <div className="card mb-4 flex flex-wrap items-center gap-2.5 p-3.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск курса…"
            className="input pl-10"
          />
        </div>

        <div className="relative">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="input appearance-none pr-9"
          >
            <option value="">Все языки</option>
            {meta.languages.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        </div>

        <div className="relative">
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="input appearance-none pr-9"
          >
            <option value="">Любой уровень</option>
            {meta.levels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        </div>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={BookOpen}
            title="Курсы не найдены"
            description="Измените фильтры или сбросьте поиск."
          />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c, i) => (
            <article
              key={c.id}
              className="card flex flex-col p-5 hover:border-ink-300"
              style={{ animationDelay: `${Math.min(i, 8) * 0.04}s` }}
            >
              <div className="mb-3 flex items-start justify-between">
                <LanguageBadge language={c.language} />
                <div className="flex items-center gap-1.5">
                  <span className="badge bg-ink-100 text-ink-600">{c.level}</span>
                  {canManage && (
                    <span
                      className={clsx(
                        'badge',
                        c.enrollment_open ? 'badge-approved' : 'badge-neutral'
                      )}
                    >
                      {c.enrollment_open ? 'набор' : 'закрыт'}
                    </span>
                  )}
                </div>
              </div>

              <h3 className="text-[15px] font-semibold leading-snug text-ink-900">
                {c.title}
              </h3>

              {c.description && (
                <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-500">
                  {c.description}
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-ink-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {c.duration_weeks} нед.
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  {c.groups_count} {c.groups_count === 1 ? 'группа' : 'групп'}
                </span>
              </div>

              <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-ink-400">
                    Стоимость
                  </p>
                  <p className="text-lg font-semibold text-ink-900">
                    {formatMoney(c.price)}
                  </p>
                </div>
                {canApply && c.enrollment_open !== false && (
                  <button
                    onClick={() => setApplyTarget(c)}
                    className="btn-primary px-4 py-2 text-[13px]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Записаться
                  </button>
                )}
                {canApply && c.enrollment_open === false && (
                  <span className="badge badge-neutral">набор закрыт</span>
                )}
              </div>

              {/* Управление курсом — только персонал */}
              {canManage && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink-100 pt-3">
                  <button
                    onClick={() => setEditTarget(c)}
                    className="btn-ghost px-2.5 py-1.5 text-[12px]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Изменить
                  </button>
                  <button
                    onClick={() => toggleEnrollment(c)}
                    disabled={togglingId === c.id}
                    className={clsx(
                      'btn-ghost px-2.5 py-1.5 text-[12px]',
                      c.enrollment_open
                        ? 'text-amber-700 hover:bg-amber-50'
                        : 'text-mint-700 hover:bg-mint-50'
                    )}
                  >
                    {togglingId === c.id ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : c.enrollment_open ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : (
                      <Unlock className="h-3.5 w-3.5" />
                    )}
                    {c.enrollment_open ? 'Закрыть набор' : 'Открыть набор'}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Модалка подачи заявки */}
      <ApplyModal
        course={applyTarget}
        onClose={() => setApplyTarget(null)}
        onDone={async (msg) => {
          setSuccess(msg);
          setApplyTarget(null);
          await load();
        }}
        onError={(msg) => {
          setError(msg);
          setApplyTarget(null);
        }}
      />

      {/* Модалка создания курса */}
      {createOpen && (
        <CreateCourseModal
          onClose={() => setCreateOpen(false)}
          onDone={async (msg) => {
            setSuccess(msg);
            setCreateOpen(false);
            await load();
          }}
          onError={(msg) => {
            setError(msg);
            setCreateOpen(false);
          }}
        />
      )}

      {/* Модалка редактирования курса */}
      {editTarget && (
        <EditCourseModal
          course={editTarget}
          onClose={() => setEditTarget(null)}
          onDone={async (msg) => {
            setSuccess(msg);
            setEditTarget(null);
            await load();
          }}
          onError={(msg) => {
            setError(msg);
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Подача заявки на курс
// ---------------------------------------------------------------------------
function ApplyModal({
  course,
  onClose,
  onDone,
  onError,
}: {
  course: Course | null;
  onClose: () => void;
  onDone: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!course) return null;

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await applicationsAPI.create({ course_id: course.id });
      await onDone(`Заявка на курс «${course.title}» отправлена менеджеру.`);
    } catch (err) {
      const msg = errorMessage(err, 'Не удалось подать заявку');
      setError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Заявка на курс"
      description={course.title}
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button onClick={submit} className="btn-primary" disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            Подать заявку
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded bg-brand-50/70 p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[12px] text-brand-600">{course.language} · {course.level}</p>
              <p className="mt-0.5 text-[14px] font-semibold text-ink-900">{course.title}</p>
            </div>
            <p className="text-lg font-semibold text-brand-800">
              {formatMoney(course.price)}
            </p>
          </div>
        </div>

        <ul className="space-y-1.5 text-[12.5px] text-ink-600">
          <li className="flex gap-2">
            <span className="text-brand-500">1.</span>
            Заявка поступит менеджеру центра
          </li>
          <li className="flex gap-2">
            <span className="text-brand-500">2.</span>
            Менеджер проверит оплату курса
          </li>
          <li className="flex gap-2">
            <span className="text-brand-500">3.</span>
            После подтверждения вы станете студентом
          </li>
        </ul>

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Создание курса (менеджер/директор)
// ---------------------------------------------------------------------------
function CreateCourseModal({
  onClose,
  onDone,
  onError,
}: {
  onClose: () => void;
  onDone: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [form, setForm] = useState({
    title: '',
    language: '',
    level: 'A1',
    duration_weeks: '8',
    price: '',
    description: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await coursesAPI.create({
        title: form.title.trim(),
        language: form.language.trim(),
        level: form.level,
        duration_weeks: Number(form.duration_weeks),
        price: Number(form.price),
        description: form.description.trim() || undefined,
      });
      await onDone(`Курс «${form.title}» добавлен.`);
    } catch (err) {
      const msg = errorMessage(err, 'Не удалось создать курс');
      setError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Новый курс"
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button
            onClick={submit}
            className="btn-primary"
            disabled={busy || !form.title || !form.language || !form.price}
          >
            {busy ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            Создать
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label">Название</label>
          <input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="input"
            placeholder="Английский для начинающих"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Язык</label>
            <input
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value })}
              className="input"
              placeholder="Английский"
            />
          </div>
          <div>
            <label className="label">Уровень</label>
            <select
              value={form.level}
              onChange={(e) => setForm({ ...form, level: e.target.value })}
              className="input"
            >
              {['A1', 'A2', 'B1', 'B2', 'C1'].map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Недель</label>
            <input
              type="number"
              value={form.duration_weeks}
              onChange={(e) => setForm({ ...form, duration_weeks: e.target.value })}
              className="input"
              min={1}
            />
          </div>
          <div>
            <label className="label">Стоимость, ₽</label>
            <input
              type="number"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="input"
              min={1}
            />
          </div>
        </div>
        <div>
          <label className="label">Описание</label>
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={2}
            className="input resize-none"
          />
        </div>

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Редактирование курса (менеджер/директор)
// ---------------------------------------------------------------------------
function EditCourseModal({
  course,
  onClose,
  onDone,
  onError,
}: {
  course: Course;
  onClose: () => void;
  onDone: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [form, setForm] = useState({
    title: course.title,
    language: course.language,
    level: course.level,
    duration_weeks: String(course.duration_weeks),
    price: String(Number(course.price)),
    description: course.description ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');

    // Локальная проверка перед отправкой
    const weeks = Number(form.duration_weeks);
    const price = Number(form.price);
    if (!form.title.trim() || !form.language.trim()) {
      setError('Название и язык обязательны');
      return;
    }
    if (!Number.isInteger(weeks) || weeks <= 0) {
      setError('Длительность должна быть положительным числом');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setError('Стоимость должна быть положительным числом');
      return;
    }

    setBusy(true);
    try {
      await coursesAPI.update(course.id, {
        title: form.title.trim(),
        language: form.language.trim(),
        level: form.level,
        duration_weeks: weeks,
        price,
        description: form.description.trim(),
      });
      await onDone(`Курс «${form.title}» обновлён.`);
    } catch (err) {
      const msg = errorMessage(err, 'Не удалось сохранить изменения');
      setError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Редактировать курс"
      description={course.title}
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button onClick={submit} className="btn-primary" disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            Сохранить
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label">Название</label>
          <input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="input"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Язык</label>
            <input
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label className="label">Уровень</label>
            <select
              value={form.level}
              onChange={(e) => setForm({ ...form, level: e.target.value })}
              className="input"
            >
              {['A1', 'A2', 'B1', 'B2', 'C1'].map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Недель</label>
            <input
              type="number"
              value={form.duration_weeks}
              onChange={(e) => setForm({ ...form, duration_weeks: e.target.value })}
              className="input"
              min={1}
            />
          </div>
          <div>
            <label className="label">Стоимость, ₽</label>
            <input
              type="number"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="input"
              min={1}
            />
          </div>
        </div>
        <div>
          <label className="label">Описание</label>
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3}
            className="input resize-none"
          />
        </div>

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}