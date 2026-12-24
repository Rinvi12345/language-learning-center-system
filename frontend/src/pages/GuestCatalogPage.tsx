import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  Search,
  ChevronDown,
  Clock,
  Users,
  ArrowLeft,
  LogIn,
  UserPlus,
  BookOpen,
  ArrowRight,
} from 'lucide-react';
import { coursesAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { LoadingBlock, EmptyState, Alert, formatMoney } from '../components/ui';
import LanguageBadge from '../components/LanguageBadge';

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
}

export default function GuestCatalogPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  const [courses, setCourses] = useState<Course[]>([]);
  const [meta, setMeta] = useState<{ languages: string[]; levels: string[] }>({
    languages: [],
    levels: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('');
  const [level, setLevel] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [c, m] = await Promise.all([coursesAPI.getAll(), coursesAPI.getMeta()]);
        if (cancelled) return;
        setCourses(c.data);
        setMeta(m.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить каталог'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
    <div className="min-h-screen bg-ink-50">
      {/* Шапка */}
      <header className="border-b border-ink-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <button onClick={() => navigate('/')} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded bg-brand-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-[15px] font-semibold text-ink-900">
              DuoLanguage
            </span>
          </button>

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
                  <span className="hidden sm:inline">Записаться</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <button
          onClick={() => navigate('/')}
          className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-800"
        >
          <ArrowLeft className="h-4 w-4" />
          На главную
        </button>

        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-ink-900">
            Все курсы
          </h1>
          <p className="mt-1.5 text-sm text-ink-500">
            Полный каталог программ центра. Выберите курс и подайте заявку.
          </p>
        </div>

        {/* Фильтры */}
        <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по названию или языку…"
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

        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}

        {loading ? (
          <LoadingBlock label="Загружаем курсы…" />
        ) : filtered.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={BookOpen}
              title="Курсы не найдены"
              description="Попробуйте изменить фильтры."
              action={
                <button
                  onClick={() => {
                    setSearch('');
                    setLanguage('');
                    setLevel('');
                  }}
                  className="btn-secondary"
                >
                  Сбросить
                </button>
              }
            />
          </div>
        ) : (
          <>
            <p className="mb-3 text-[13px] text-ink-500">
              Найдено курсов: <span className="font-semibold text-ink-800">{filtered.length}</span>
            </p>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((course, i) => (
                <article
                  key={course.id}
                  className="card flex flex-col p-4 hover:border-ink-300"
                  style={{ animationDelay: `${Math.min(i, 8) * 0.04}s` }}
                >
                  <div className="mb-3 flex items-start justify-between">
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

                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-ink-500">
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
                      <p className="text-[11px] uppercase tracking-wide text-ink-400">
                        Стоимость
                      </p>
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
          </>
        )}

        {/* Призыв к регистрации */}
        {!isAuthenticated && (
          <div className="mt-8 rounded border border-ink-200 bg-ink-950 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-lg font-semibold text-white">
                  Готовы начать обучение?
                </p>
                <p className="mt-1 text-sm text-white/60">
                  Создайте аккаунт и подайте заявку — это займёт минуту.
                </p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => navigate('/login')} className="btn-secondary">
                  <LogIn className="h-4 w-4" />
                  Войти
                </button>
                <button onClick={() => navigate('/register')} className="btn-primary">
                  <UserPlus className="h-4 w-4" />
                  Записаться
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
