import { useState, useEffect, useCallback } from 'react';
import { GraduationCap, Search, RefreshCw, Phone, Mail, Pencil, CheckCircle2 } from 'lucide-react';
import { studentsAPI, managerAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  Modal,
  formatMoney,
  formatDate,
  Spinner,
} from '../components/ui';
import clsx from 'clsx';

export default function StudentsPage() {
  const { user } = useAuth();
  const canSeePayments = user?.role === 'директор' || user?.role === 'менеджер';
  // Править карточку студента может только менеджер и директор.
  const canEdit = user?.role === 'директор' || user?.role === 'менеджер';
  const isTeacher = user?.role === 'преподаватель';

  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [editTarget, setEditTarget] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = canSeePayments
        ? await managerAPI.getStudents()
        : await studentsAPI.getAll();
      setStudents(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить студентов'));
    } finally {
      setLoading(false);
    }
  }, [canSeePayments]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(t);
  }, [success]);

  const filtered = students.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const hay = `${s.last_name} ${s.first_name} ${s.middle_name ?? ''} ${s.phone ?? ''} ${s.email ?? ''} ${s.course_title ?? ''}`.toLowerCase();
    return hay.includes(q);
  });

  return (
    <>
      <PageHeader
        title={isTeacher ? 'Мои студенты' : 'Студенты'}
        subtitle={
          isTeacher
            ? `Студенты ваших групп · всего: ${students.length}`
            : `Всего: ${students.length}`
        }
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

      <div className="relative mb-4 max-w-sm">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по имени, телефону, курсу…"
          className="input pl-10"
        />
      </div>

      {loading ? (
        <LoadingBlock />
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={GraduationCap}
            title="Студенты не найдены"
            description={
              isTeacher
                ? 'У вас пока нет студентов в группах.'
                : 'Попробуйте изменить поисковый запрос.'
            }
          />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Студент</th>
                <th>Контакты</th>
                <th>Курс</th>
                <th>Группа</th>
                {canSeePayments && <th>Оплата</th>}
                {canEdit && <th className="text-right">Действия</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td>
                    <p className="font-medium text-ink-800">
                      {s.last_name} {s.first_name}
                      {s.middle_name ? ` ${s.middle_name}` : ''}
                    </p>
                    {s.registration_date && (
                      <p className="text-[11.5px] text-ink-400">
                        с {formatDate(s.registration_date)}
                      </p>
                    )}
                  </td>
                  <td>
                    <div className="space-y-0.5 text-[12px] text-ink-500">
                      {s.phone && (
                        <p className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {s.phone}
                        </p>
                      )}
                      {s.email && (
                        <p className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          {s.email}
                        </p>
                      )}
                    </div>
                  </td>
                  <td className="text-ink-700">{s.course_title ?? '—'}</td>
                  <td className="text-[12px] text-ink-500">
                    {s.schedule ?? '—'}
                    {s.room ? ` · каб. ${s.room}` : ''}
                  </td>
                  {canSeePayments && (
                    <td>
                      {Number(s.debt) > 0 ? (
                        <span className="badge badge-new">
                          долг {formatMoney(s.debt)}
                        </span>
                      ) : (
                        <span className="badge badge-approved">оплачено</span>
                      )}
                    </td>
                  )}
                  {canEdit && (
                    <td className="text-right">
                      <button
                        onClick={() => setEditTarget(s)}
                        className="btn-ghost px-2.5 py-1.5 text-[12px]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Изменить
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editTarget && (
        <EditStudentModal
          student={editTarget}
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
// Редактирование данных студента (менеджер/директор)
// ---------------------------------------------------------------------------
function EditStudentModal({
  student,
  onClose,
  onDone,
}: {
  student: any;
  onClose: () => void;
  onDone: (msg: string) => Promise<void>;
}) {
  const [form, setForm] = useState({
    last_name: student.last_name ?? '',
    first_name: student.first_name ?? '',
    middle_name: student.middle_name ?? '',
    email: student.email ?? '',
    phone: student.phone ?? '',
    birth_date: toDateInput(student.birth_date),
    passport_data: student.passport_data ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof typeof form) => (e: any) =>
    setForm({ ...form, [key]: e.target.value });

  const submit = async () => {
    setError('');

    if (!form.last_name.trim() || !form.first_name.trim()) {
      setError('Фамилия и имя обязательны');
      return;
    }
    if (form.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(form.birth_date)) {
      setError('Дата рождения должна быть в формате ГГГГ-ММ-ДД');
      return;
    }

    setBusy(true);
    try {
      await studentsAPI.update(student.id, {
        last_name: form.last_name.trim(),
        first_name: form.first_name.trim(),
        middle_name: form.middle_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        birth_date: form.birth_date,
        passport_data: form.passport_data.trim(),
      });
      await onDone(
        `Данные студента «${form.last_name} ${form.first_name}» сохранены.`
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
      title="Данные студента"
      description={`${student.last_name} ${student.first_name}`}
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
            <label className="label">Дата рождения</label>
            <input
              type="date"
              value={form.birth_date}
              onChange={set('birth_date')}
              className="input"
            />
          </div>
          <div>
            <label className="label">Паспортные данные</label>
            <input
              value={form.passport_data}
              onChange={set('passport_data')}
              className="input"
            />
          </div>
        </div>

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
