import { useState, FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  GraduationCap,
  ArrowLeft,
  LogIn,
  Eye,
  EyeOff,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import { authAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Alert, Spinner } from '../components/ui';

const DEMO_USERS = [
  { role: 'Директор', login: 'director', accent: 'bg-brand-100 text-brand-700' },
  { role: 'Менеджер', login: 'manager', accent: 'bg-mint-100 text-mint-700' },
  { role: 'Преподаватель', login: 'teacher1', accent: 'bg-amber-100 text-amber-700' },
  { role: 'Студент', login: 'student1', accent: 'bg-ink-100 text-ink-700' },
  { role: 'Бухгалтер', login: 'accountant', accent: 'bg-purple-100 text-purple-700' },
  { role: 'Поддержка', login: 'support1', accent: 'bg-teal-100 text-teal-700' },
];

// Дополнительные преподаватели (демонстрация нескольких сотрудников)
const MORE_TEACHERS = ['teacher2', 'teacher3', 'teacher4', 'teacher5'];

export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [loginValue, setLoginValue] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await authAPI.login(loginValue.trim(), password);
      login(res.data.token, res.data.user);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Не удалось войти'));
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoLogin: string) => {
    setLoginValue(demoLogin);
    setPassword('user1234');
    setError('');
  };

  return (
    <div className="flex min-h-screen">
      {/* Левая панель — брендинг */}
      <div className="relative hidden w-[45%] bg-ink-950 lg:block">
        <div className="flex h-full flex-col justify-between p-10">
          <Link to="/" className="flex items-center gap-2.5 text-white">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-white/10">
              <GraduationCap className="h-4 w-4" />
            </div>
            <span className="text-[15px] font-semibold">DuoLanguage</span>
          </Link>

          <div>
            <h2 className="text-2xl font-semibold leading-tight text-white">
              С возвращением
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/60">
              Войдите, чтобы посмотреть своё расписание, оплату и прогресс.
              Сотрудникам центра доступны заявки и отчёты.
            </p>
          </div>

          <p className="text-xs text-white/30">
            © {new Date().getFullYear()} DuoLanguage
          </p>
        </div>
      </div>

      {/* Правая панель — форма */}
      <div className="flex flex-1 items-center justify-center bg-ink-50 px-5 py-10">
        <div className="w-full max-w-[420px]">
          <button
            onClick={() => navigate('/')}
            className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-800"
          >
            <ArrowLeft className="h-4 w-4" />
            На главную
          </button>

          <div className="card p-6">
            <div className="mb-6 lg:hidden">
              <div className="flex h-9 w-9 items-center justify-center rounded bg-brand-600 text-white">
                <GraduationCap className="h-4 w-4" />
              </div>
            </div>

            <h1 className="text-2xl font-semibold text-ink-900">
              Вход в кабинет
            </h1>
            <p className="mt-1.5 text-sm text-ink-500">
              Используйте логин и пароль, выданные центром
            </p>

            {error && (
              <div className="mt-5">
                <Alert>{error}</Alert>
              </div>
            )}

            <form onSubmit={submit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login" className="label">
                  Логин
                </label>
                <input
                  id="login"
                  type="text"
                  autoComplete="username"
                  value={loginValue}
                  onChange={(e) => setLoginValue(e.target.value)}
                  className="input"
                  placeholder="например, student1"
                  required
                  autoFocus
                />
              </div>

              <div>
                <label htmlFor="password" className="label">
                  Пароль
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input pr-11"
                    placeholder="••••••••"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-700"
                    aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loading} className="btn-primary w-full py-3">
                {loading ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    Входим…
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" />
                    Войти
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 text-center text-sm text-ink-500">
              Нет аккаунта?{' '}
              <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">
                Записаться на курс
              </Link>
            </div>
          </div>

          {/* Демо-доступы */}
          <div className="mt-5 rounded border border-ink-100 bg-white/60 p-4">
            <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-400">
              <AlertCircle className="h-3.5 w-3.5" />
              Демо-доступы · пароль user1234
            </div>
            <div className="space-y-1">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.login}
                  onClick={() => fillDemo(u.login)}
                  className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[13px] hover:bg-ink-100/70"
                >
                  <span className="flex items-center gap-2">
                    <span className={`badge ${u.accent}`}>{u.role}</span>
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[12px] text-ink-500">
                    {u.login}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-2.5 border-t border-ink-100 pt-2.5">
              <p className="mb-1.5 px-2 text-[11px] text-ink-400">
                Другие преподаватели:
              </p>
              <div className="flex flex-wrap gap-1 px-2">
                {MORE_TEACHERS.map((t) => (
                  <button
                    key={t}
                    onClick={() => fillDemo(t)}
                    className="rounded-md bg-amber-50 px-2 py-1 font-mono text-[11.5px] text-amber-700 hover:bg-amber-100"
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
