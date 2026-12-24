import { useState, useEffect, useCallback } from 'react';
import {
  UserCog,
  Mail,
  Phone,
  RefreshCw,
  Users,
  Pencil,
  CheckCircle2,
} from 'lucide-react';
import { teachersAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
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

export default function TeachersPage() {
  const { user } = useAuth();
  // Править карточку преподавателя может только менеджер и директор.
  const canEdit = user?.role === 'директор' || user?.role === 'менеджер';

  const [teachers, setTeachers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editTarget, setEditTarget] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await teachersAPI.getAll();
      setTeachers(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить преподавателей'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(t);
  }, [success]);

  return (
    <>
      <PageHeader
        title="Преподаватели"
        subtitle={`В центре: ${teachers.length}`}
        action={
          <button onClick={load} className="btn-secondary" disabled={loading}>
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
      {success && (
        <div className="mb-4">
          <Alert kind="success">{success}</Alert>
        </div>
      )}

      {loading ? (
        <LoadingBlock />
      ) : teachers.length === 0 ? (
        <div className="card">
          <EmptyState icon={UserCog} title="Преподавателей нет" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teachers.map((t) => (
            <article key={t.id} className="card flex flex-col p-5">
              <div className="mb-3 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded bg-brand-50 text-[15px] font-bold text-brand-700">
                  {(t.last_name?.[0] ?? '') + (t.first_name?.[0] ?? '')}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-ink-900">
                    {t.last_name} {t.first_name}
                  </p>
                  <p className="text-[12px] text-ink-500">{t.position_title}</p>
                </div>
              </div>

              <div className="space-y-1 text-[12px] text-ink-500">
                {t.email && (
                  <p className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.email}</span>
                  </p>
                )}
                {t.phone && (
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.phone}</span>
                  </p>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-3 text-[12px]">
                <span className="inline-flex items-center gap-1.5 text-ink-500">
                  <Users className="h-3.5 w-3.5" />
                  групп: {t.groups_count}
                </span>
                <span className="text-ink-400">с {formatDate(t.hire_date)}</span>
              </div>

              {canEdit && (
                <button
                  onClick={() => setEditTarget(t)}
                  className="btn-ghost mt-2 w-full px-2.5 py-1.5 text-[12px]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Изменить данные
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      {editTarget && (
        <EditTeacherModal
          teacher={editTarget}
          onClose={() => setEditTarget(null)}
          onDone={async (msg) => {
            setSuccess(msg);
            setEditTarget(null);
            await load();
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Редактирование данных преподавателя (менеджер/директор)
// ---------------------------------------------------------------------------
function EditTeacherModal({
  teacher,
  onClose,
  onDone,
}: {
  teacher: any;
  onClose: () => void;
  onDone: (msg: string) => Promise<void>;
}) {
  const [form, setForm] = useState({
    last_name: teacher.last_name ?? '',
    first_name: teacher.first_name ?? '',
    middle_name: teacher.middle_name ?? '',
    email: teacher.email ?? '',
    phone: teacher.phone ?? '',
    position_id: teacher.position_id ? String(teacher.position_id) : '',
    salary: teacher.salary != null ? String(Number(teacher.salary)) : '',
    hire_date: toDateInput(teacher.hire_date),
    status: teacher.status ?? 'работает',
  });
  const [positions, setPositions] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Справочник должностей нужен для выбора должности
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await teachersAPI.getPositions();
        if (!cancelled) setPositions(res.data);
      } catch {
        // Список необязателен — должность можно оставить прежней
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const set = (key: keyof typeof form) => (e: any) =>
    setForm({ ...form, [key]: e.target.value });

  const submit = async () => {
    setError('');

    if (!form.last_name.trim() || !form.first_name.trim()) {
      setError('Фамилия и имя обязательны');
      return;
    }
    if (form.hire_date && !/^\d{4}-\d{2}-\d{2}$/.test(form.hire_date)) {
      setError('Дата приёма должна быть в формате ГГГГ-ММ-ДД');
      return;
    }
    if (form.salary !== '' && (!Number.isFinite(Number(form.salary)) || Number(form.salary) < 0)) {
      setError('Оклад должен быть неотрицательным числом');
      return;
    }

    setBusy(true);
    try {
      await teachersAPI.update(teacher.id, {
        last_name: form.last_name.trim(),
        first_name: form.first_name.trim(),
        middle_name: form.middle_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        position_id: form.position_id ? Number(form.position_id) : undefined,
        salary: form.salary !== '' ? Number(form.salary) : undefined,
        hire_date: form.hire_date,
        status: form.status,
      });
      await onDone(
        `Данные преподавателя «${form.last_name} ${form.first_name}» сохранены.`
      );
    } catch (err) {
      setError(errorMessage(err, 'Не удалось сохранить изменения'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Данные преподавателя"
      description={`${teacher.last_name} ${teacher.first_name}`}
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
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Фамилия</label>
            <input value={form.last_name} onChange={set('last_name')} className="input" />
          </div>
          <div>
            <label className="label">Имя</label>
            <input value={form.first_name} onChange={set('first_name')} className="input" />
          </div>
        </div>

        <div>
          <label className="label">Отчество</label>
          <input value={form.middle_name} onChange={set('middle_name')} className="input" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Телефон</label>
            <input
              value={form.phone}
              onChange={set('phone')}
              className="input"
              placeholder="+7(900)000-00-00"
            />
          </div>
          <div>
            <label className="label">E-mail</label>
            <input value={form.email} onChange={set('email')} className="input" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Должность</label>
            <select
              value={form.position_id}
              onChange={set('position_id')}
              className="input"
            >
              <option value="">— не менять —</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Оклад, ₽</label>
            <input
              type="number"
              value={form.salary}
              onChange={set('salary')}
              className="input"
              min={0}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Дата приёма</label>
            <input
              type="date"
              value={form.hire_date}
              onChange={set('hire_date')}
              className="input"
            />
          </div>
          <div>
            <label className="label">Статус</label>
            <select value={form.status} onChange={set('status')} className="input">
              <option value="работает">работает</option>
              <option value="уволен">уволен</option>
            </select>
          </div>
        </div>

        {form.salary !== '' && (
          <p className="rounded bg-amber-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-amber-800">
            Оклад хранится в справочнике должностей: изменение применится ко всей
            должности «
            {positions.find((p) => String(p.id) === form.position_id)?.title ??
              teacher.position_title}
            ».
          </p>
        )}

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

/** Приводит дату с сервера к формату input[type=date] (YYYY-MM-DD) */
function toDateInput(value: string | null | undefined): string {
  if (!value) return '';
  const s = String(value);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}
