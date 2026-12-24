import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  ArrowRight,
  Clock,
  Users,
  ShieldCheck,
  LogIn,
  UserPlus,
  BookOpen,
  CheckCircle2,
} from 'lucide-react';
import { coursesAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { LoadingBlock, EmptyState, Alert, formatMoney } from '../components/ui';
import LanguageBadge from '../components/LanguageBadge';
import SupportButton from '../components/SupportButton';

interface Course {
  id: number;
  title: string;
  language: string;
  level: string;
  duration_weeks: number;
  price: string;
  description: string | null;
  groups_count: number;
}

// Сколько курсов показываем на главной
const POPULAR_LIMIT = 6;

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();

  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await coursesAPI.getAll();
        if (cancelled) return;
        setCourses(res.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить каталог курсов'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // На главной — только популярные курсы
  const popular = courses.slice(0, POPULAR_LIMIT);

  return (
    <div className="min-h-screen bg-ink-50">
      {/* ================= Шапка ================= */}
      <header className="border-b border-ink-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-brand-600 text-white">
              <GraduationCap className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <p className="text-[15px] font-semibold text-ink-900">
                DuoLanguage
              </p>
              <p className="text-[11px] text-ink-400">языковой центр</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <button onClick={() => navigate('/app')} className="btn-primary">
                <span className="hidden sm:inline">Личный кабинет</span>
                <span className="sm:hidden">Кабинет</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  onClick={() => navigate('/login')}
                  className="btn-ghost hidden sm:inline-flex"
                >
                  <LogIn className="h-4 w-4" />
                  Войти
                </button>
                <button onClick={() => navigate('/register')} className="btn-primary">
                  <UserPlus className="h-4 w-4" />
                  Записаться
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ================= Герой ================= */}
      <section>
        <div className="mx-auto max-w-6xl px-5 pb-10 pt-10 sm:px-6">
          <div className="grid items-start gap-10 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <span className="badge bg-brand-100 text-brand-700">
                Набор открыт
              </span>

              <h1 className="mt-4 text-[1.9rem] font-semibold leading-tight text-ink-950 sm:text-4xl">
                Языки, которые остаются с вами
              </h1>

              <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-ink-600">
                Небольшие группы, живые преподаватели и понятный прогресс от A1 до C1.
                Запишитесь онлайн — менеджер подтвердит оплату и зачислит вас на курс.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button onClick={() => navigate('/register')} className="btn-primary px-5 py-2.5">
                  <UserPlus className="h-4 w-4" />
                  Записаться на курс
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-500">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-mint-600" />
                  {courses.length || 8} курсов
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-brand-600" />
                  Группы до 12 человек
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-ink-500" />
                  Оплата через менеджера
                </span>
              </div>
            </div>

            {/* Карточка-вход в кабинеты */}
            <div>
              <div className="card p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">
                  Вход в личный кабинет
                </p>
                <p className="mt-1 text-lg font-semibold text-ink-900">
                  Выберите, как продолжить
                </p>

                <div className="mt-4 space-y-2">
                  <button
                    onClick={() => navigate('/login')}
                    className="flex w-full items-center justify-between rounded border border-ink-200 px-4 py-3 text-left hover:bg-ink-50"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded bg-ink-100 text-ink-600">
                        <LogIn className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-ink-900">Войти в кабинет</span>
                        <span className="block text-[11px] text-ink-500">
                          студент, преподаватель, менеджер
                        </span>
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-ink-400" />
                  </button>

                  <button
                    onClick={() => navigate('/register')}
                    className="flex w-full items-center justify-between rounded border border-ink-200 px-4 py-3 text-left hover:bg-ink-50"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded bg-ink-100 text-ink-600">
                        <UserPlus className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-ink-900">Регистрация</span>
                        <span className="block text-[11px] text-ink-500">
                          новая заявка на обучение
                        </span>
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-ink-400" />
                  </button>
                </div>

                {isAuthenticated && (
                  <p className="mt-4 rounded border border-ink-200 bg-ink-50 px-3 py-2 text-[11px] text-ink-600">
                    Вы вошли как <span className="font-semibold text-ink-900">{user?.login}</span>
                    {' · '}
                    {user?.role}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= Популярные курсы ================= */}
      <section className="mx-auto max-w-6xl px-5 pb-16 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="section-title">Популярные курсы</h2>
            <p className="muted mt-1">
              Несколько программ для старта — полный каталог по кнопке «Все курсы»
            </p>
          </div>
          <button onClick={() => navigate('/courses')} className="btn-secondary">
            Все курсы
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}

        {loading ? (
          <LoadingBlock label="Загружаем курсы…" />
        ) : popular.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={BookOpen}
              title="Курсы скоро появятся"
              description="Набор на программы откроется в ближайшее время."
            />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {popular.map((course) => (
              <article
                key={course.id}
                className="card flex flex-col p-4"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <LanguageBadge language={course.language} />
                  <span className="badge bg-ink-100 text-ink-600">{course.level}</span>
                </div>

                <h3 className="text-[15px] font-semibold leading-snug text-ink-900">
                  {course.title}
                </h3>

                {course.description && (
                  <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-500">
                    {course.description}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {course.duration_weeks} нед.
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {course.groups_count}{' '}
                    {course.groups_count === 1 ? 'группа' : 'групп'}
                  </span>
                </div>

                <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-ink-400">Стоимость</p>
                    <p className="text-lg font-semibold text-ink-900">
                      {formatMoney(course.price)}
                    </p>
                  </div>
                  <button
                    onClick={() => navigate(`/register?course=${course.id}`)}
                    className="btn-primary px-4 py-2 text-[13px]"
                  >
                    Записаться
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* ================= Подвал ================= */}
      <footer className="border-t border-ink-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-sm text-ink-500 sm:px-6">
          <p>© {new Date().getFullYear()} DuoLanguage — языковой учебный центр</p>
          <div className="flex items-center gap-4">
            <button onClick={() => navigate('/login')} className="hover:text-ink-800">
              Вход
            </button>
            <button onClick={() => navigate('/register')} className="hover:text-ink-800">
              Регистрация
            </button>
            <button onClick={() => navigate('/courses')} className="hover:text-ink-800">
              Каталог
            </button>
          </div>
        </div>
      </footer>

      <SupportButton />
    </div>
  );
}
