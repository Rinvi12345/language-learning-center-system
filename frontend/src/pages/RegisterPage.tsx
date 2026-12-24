import { useState, useEffect, FormEvent } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  GraduationCap,
  ArrowLeft,
  UserPlus,
  Check,
  ChevronDown,
  Clock,
  Sparkles,
  Info,
} from 'lucide-react';
import { authAPI, coursesAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Alert, Spinner, formatMoney } from '../components/ui';
import clsx from 'clsx';

interface Course {
  id: number;
  title: string;
  language: string;
  level: string;
  duration_weeks: number;
  price: string;
  description: string | null;
}

interface FormState {
  last_name: string;
  first_name: string;
  middle_name: string;
  phone: string;
  email: string;
  login: string;
  password: string;
  passwordRepeat: string;
}

const EMPTY: FormState = {
  last_name: '',
  first_name: '',
  middle_name: '',
  phone: '',
  email: '',
  login: '',
  password: '',
  passwordRepeat: '',
};

export default function RegisterPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [params] = useSearchParams();

  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Загрузка курсов и предвыбор курса из ?course=
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await coursesAPI.getAll();
        if (cancelled) return;
        setCourses(res.data);

        const preselected = Number(params.get('course'));
        if (preselected && res.data.some((c: Course) => c.id === preselected)) {
          setCourseId(preselected);
        } else if (res.data.length > 0) {
          setCourseId(res.data[0].id);
        }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить курсы'));
      } finally {
        if (!cancelled) setLoadingCourses(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setField = (key: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const selectedCourse = courses.find((c) => c.id === courseId) ?? null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    // Локальная валидация
    if (!courseId) {
      setError('Выберите курс');
      return;
    }
    if (form.password.length < 8) {
      setError('Пароль должен быть не короче 8 символов');
      return;
    }
    if (form.password !== form.passwordRepeat) {
      setError('Пароли не совпадают');
      return;
    }
    if (form.login.trim().length < 3) {
      setError('Логин должен быть не короче 3 символов');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authAPI.register({
        login: form.login.trim(),
        password: form.password,
        last_name: form.last_name.trim(),
        first_name: form.first_name.trim(),
        middle_name: form.middle_name.trim() || undefined,
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        course_id: courseId,
      });

      // Автоматический вход — пользователь попадает в свой кабинет
      login(res.data.token, res.data.user);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Не удалось зарегистрироваться'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ink-50">
      {/* Шапка */}
      <header className="border-b border-ink-100 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded bg-brand-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-[15px] font-semibold text-ink-900">
              DuoLanguage
            </span>
          </Link>
          <Link to="/login" className="text-sm font-medium text-ink-500 hover:text-ink-800">
            Уже есть аккаунт? <span className="text-brand-600">Войти</span>
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <button
          onClick={() => navigate('/')}
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-800"
        >
          <ArrowLeft className="h-4 w-4" />
          На главную
        </button>

        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-start">
          {/* ================= Форма ================= */}
          <div>
            <h1 className="text-2xl font-semibold text-ink-900">
              Запись на обучение
            </h1>
            <p className="mt-1.5 text-sm text-ink-500">
              Создайте аккаунт и подайте заявку — менеджер свяжется с вами для подтверждения оплаты.
            </p>

            <form onSubmit={submit} className="card mt-5 space-y-5 p-6">
              {/* Шаг 1 — курс */}
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <StepBadge n={1} done={!!courseId} />
                  <h2 className="text-sm font-bold text-ink-800">Выберите курс</h2>
                </div>

                {loadingCourses ? (
                  <div className="flex items-center gap-2 text-sm text-ink-500">
                    <Spinner className="h-4 w-4" /> Загружаем курсы…
                  </div>
                ) : (
                  <div className="relative">
                    <select
                      value={courseId ?? ''}
                      onChange={(e) => setCourseId(Number(e.target.value))}
                      className="input appearance-none pr-10"
                      required
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} · {c.level} · {formatMoney(c.price)}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  </div>
                )}

                {selectedCourse && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded bg-brand-50/60 px-3.5 py-2.5 text-[12.5px] text-brand-800">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {selectedCourse.duration_weeks} недель
                    </span>
                    <span className="font-semibold">{formatMoney(selectedCourse.price)}</span>
                    <span className="text-brand-600/70">оплата через менеджера</span>
                  </div>
                )}
              </section>

              <hr className="border-ink-100" />

              {/* Шаг 2 — личные данные */}
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <StepBadge n={2} done={!!(form.last_name && form.first_name && form.phone)} />
                  <h2 className="text-sm font-bold text-ink-800">Личные данные</h2>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="last_name" className="label">
                      Фамилия <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="last_name"
                      value={form.last_name}
                      onChange={(e) => setField('last_name', e.target.value)}
                      className="input"
                      placeholder="Иванова"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="first_name" className="label">
                      Имя <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="first_name"
                      value={form.first_name}
                      onChange={(e) => setField('first_name', e.target.value)}
                      className="input"
                      placeholder="Анна"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="middle_name" className="label">
                      Отчество
                    </label>
                    <input
                      id="middle_name"
                      value={form.middle_name}
                      onChange={(e) => setField('middle_name', e.target.value)}
                      className="input"
                      placeholder="Сергеевна"
                    />
                  </div>
                  <div>
                    <label htmlFor="phone" className="label">
                      Телефон <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setField('phone', e.target.value)}
                      className="input"
                      placeholder="+7 (900) 123-45-67"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="email" className="label">
                      Email
                    </label>
                    <input
                      id="email"
                      type="email"
                      value={form.email}
                      onChange={(e) => setField('email', e.target.value)}
                      className="input"
                      placeholder="anna@example.com"
                    />
                  </div>
                </div>
              </section>

              <hr className="border-ink-100" />

              {/* Шаг 3 — аккаунт */}
              <section>
                <div className="mb-3 flex items-center gap-2">
                  <StepBadge n={3} done={!!(form.login && form.password)} />
                  <h2 className="text-sm font-bold text-ink-800">Данные для входа</h2>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="login" className="label">
                      Логин <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="login"
                      value={form.login}
                      onChange={(e) => setField('login', e.target.value)}
                      className="input"
                      placeholder="anna_ivanova"
                      autoComplete="username"
                      required
                    />
                    <p className="mt-1 text-[11.5px] text-ink-400">
                      Латиница, не короче 3 символов
                    </p>
                  </div>
                  <div>
                    <label htmlFor="password" className="label">
                      Пароль <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="password"
                      type="password"
                      value={form.password}
                      onChange={(e) => setField('password', e.target.value)}
                      className="input"
                      placeholder="не короче 5 символов"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="passwordRepeat" className="label">
                      Повторите пароль <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="passwordRepeat"
                      type="password"
                      value={form.passwordRepeat}
                      onChange={(e) => setField('passwordRepeat', e.target.value)}
                      className="input"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>
              </section>

              {error && <Alert>{error}</Alert>}

              <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    Отправляем заявку…
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    Создать аккаунт и подать заявку
                  </>
                )}
              </button>

              <p className="text-center text-[11.5px] leading-relaxed text-ink-400">
                Нажимая кнопку, вы подаёте заявку на выбранный курс.
                Доступ к кабинету студента откроется после подтверждения оплаты менеджером.
              </p>
            </form>
          </div>

          {/* ================= Что дальше ================= */}
          <aside className="space-y-4 lg:sticky lg:top-6">
            <div className="card p-6">
              <div className="mb-4 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand-500" />
                <h2 className="text-sm font-bold text-ink-800">Что будет дальше</h2>
              </div>

              <ol className="space-y-4">
                <TimelineItem
                  n={1}
                  title="Заявка отправлена"
                  text="Аккаунт создаётся сразу, заявка попадает менеджеру."
                  active
                />
                <TimelineItem
                  n={2}
                  title="Менеджер проверяет оплату"
                  text="После оплаты курса менеджер подтверждает её в системе."
                />
                <TimelineItem
                  n={3}
                  title="Вы становитесь студентом"
                  text="Открывается личный кабинет с группой, расписанием и платежами."
                  last
                />
              </ol>
            </div>

            <div className="rounded border border-brand-100 bg-brand-50/60 p-4">
              <div className="flex gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
                <p className="text-[12.5px] leading-relaxed text-brand-900/80">
                  После регистрации вы увидите статус заявки в личном кабинете.
                  Как только менеджер подтвердит оплату — доступ к материалам курса откроется автоматически.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function StepBadge({ n, done }: { n: number; done?: boolean }) {
  return (
    <span
      className={clsx(
        'flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold',
        done ? 'bg-mint-500 text-white' : 'bg-ink-100 text-ink-500'
      )}
    >
      {done ? <Check className="h-3.5 w-3.5" /> : n}
    </span>
  );
}

function TimelineItem({
  n,
  title,
  text,
  active,
  last,
}: {
  n: number;
  title: string;
  text: string;
  active?: boolean;
  last?: boolean;
}) {
  return (
    <li className="relative flex gap-3">
      {!last && (
        <span className="absolute left-[11px] top-7 h-full w-px bg-ink-100" aria-hidden />
      )}
      <span
        className={clsx(
          'relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
          active ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-500'
        )}
      >
        {n}
      </span>
      <div className="pb-1">
        <p className="text-[13px] font-semibold text-ink-800">{title}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-ink-500">{text}</p>
      </div>
    </li>
  );
}
