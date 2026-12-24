import { useState, FormEvent } from 'react';
import { Settings, KeyRound, CheckCircle2, User } from 'lucide-react';
import { authAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { PageHeader, Alert, Spinner } from '../components/ui';

const ROLE_TITLES: Record<string, string> = {
  директор: 'Директор',
  менеджер: 'Менеджер',
  преподаватель: 'Преподаватель',
  студент: 'Студент',
  бухгалтер: 'Бухгалтер',
  гость: 'Заявитель',
};

export default function ProfilePage() {
  const { user } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < 8) {
      setError('Новый пароль должен быть не короче 8 символов');
      return;
    }
    if (newPassword !== repeat) {
      setError('Пароли не совпадают');
      return;
    }

    setBusy(true);
    try {
      await authAPI.changePassword(currentPassword, newPassword);
      setSuccess('Пароль успешно изменён');
      setCurrentPassword('');
      setNewPassword('');
      setRepeat('');
    } catch (err) {
      setError(errorMessage(err, 'Не удалось изменить пароль'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Профиль" subtitle="Данные аккаунта и безопасность" />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Данные аккаунта */}
        <section className="card p-6">
          <div className="mb-5 flex items-center gap-2">
            <User className="h-4 w-4 text-brand-500" />
            <h2 className="text-[14px] font-bold text-ink-900">Аккаунт</h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded bg-brand-600 text-lg font-bold text-white">
              {user?.login?.slice(0, 2).toUpperCase() ?? '??'}
            </div>
            <div>
              <p className="text-lg font-semibold text-ink-900">
                {user?.login}
              </p>
              <p className="text-[13px] text-ink-500">
                {ROLE_TITLES[user?.role ?? ''] ?? user?.role}
              </p>
            </div>
          </div>

          <dl className="mt-5 space-y-2.5 border-t border-ink-100 pt-4 text-[13px]">
            <div className="flex items-center justify-between">
              <dt className="text-ink-500">Логин</dt>
              <dd className="font-medium text-ink-800">{user?.login}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-500">Роль</dt>
              <dd>
                <span className="badge bg-brand-100 text-brand-700">
                  {ROLE_TITLES[user?.role ?? ''] ?? user?.role}
                </span>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-500">ID аккаунта</dt>
              <dd className="font-mono text-[12px] text-ink-600">#{user?.id}</dd>
            </div>
          </dl>

          {user?.role === 'гость' && (
            <div className="mt-4 rounded bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-800">
              Ваша заявка на рассмотрении. После подтверждения оплаты менеджером
              аккаунт получит доступ студента.
            </div>
          )}
        </section>

        {/* Смена пароля */}
        <section className="card p-6">
          <div className="mb-5 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand-500" />
            <h2 className="text-[14px] font-bold text-ink-900">Смена пароля</h2>
          </div>

          <form onSubmit={submit} className="space-y-3">
            <div>
              <label htmlFor="current" className="label">
                Текущий пароль
              </label>
              <input
                id="current"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input"
                autoComplete="current-password"
                required
              />
            </div>
            <div>
              <label htmlFor="new" className="label">
                Новый пароль
              </label>
              <input
                id="new"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input"
                placeholder="не короче 5 символов"
                autoComplete="new-password"
                required
              />
            </div>
            <div>
              <label htmlFor="repeat" className="label">
                Повторите новый пароль
              </label>
              <input
                id="repeat"
                type="password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                className="input"
                autoComplete="new-password"
                required
              />
            </div>

            {error && <Alert>{error}</Alert>}
            {success && (
              <Alert kind="success">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  {success}
                </span>
              </Alert>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? <Spinner className="h-4 w-4" /> : <Settings className="h-4 w-4" />}
              Изменить пароль
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
