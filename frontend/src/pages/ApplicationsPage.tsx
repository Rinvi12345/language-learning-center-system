import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileText,
  Search,
  CreditCard,
  GraduationCap,
  XCircle,
  RefreshCw,
  CheckCircle2,
  User,
  Phone,
  Mail,
  Calendar,
  Users,
  AlertTriangle,
} from 'lucide-react';
import { managerAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  Modal,
  ApplicationStatus,
  formatMoney,
  formatDateTime,
  Spinner,
} from '../components/ui';
import clsx from 'clsx';

interface Application {
  id: number;
  full_name: string;
  phone: string | null;
  email: string | null;
  course_id: number | null;
  course_title: string | null;
  language: string | null;
  level: string | null;
  course_price: string | null;
  status: string;
  created_at: string;
  processed_at: string | null;
  comment: string | null;
  user_id: number | null;
  user_login: string | null;
  client_id: number | null;
  group_id: number | null;
  contract_id: number | null;
  payment_checked_at: string | null;
  payment_confirmed: boolean;
  contract_amount: string | null;
  paid_amount: string;
  available_groups: number;
}

interface GroupOption {
  id: number;
  schedule: string | null;
  room: string | null;
  start_date: string;
  free_places: number;
  max_students: number;
  status: string;
}

type FilterKey = 'все' | 'новая' | 'оплачена' | 'одобрена' | 'отклонена';

export default function ApplicationsPage() {
  const { user } = useAuth();
  const isStaff = user?.role === 'менеджер' || user?.role === 'директор';

  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filter, setFilter] = useState<FilterKey>('все');
  const [search, setSearch] = useState('');

  // Модальные окна
  const [paymentTarget, setPaymentTarget] = useState<Application | null>(null);
  const [convertTarget, setConvertTarget] = useState<Application | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Application | null>(null);
  const [statusTarget, setStatusTarget] = useState<Application | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await managerAPI.getApplications();
      setApplications(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить заявки'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Автоскрытие уведомления об успехе
  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 4000);
    return () => clearTimeout(t);
  }, [success]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (filter !== 'все' && a.status !== filter) return false;
      if (q) {
        const hay = `${a.full_name} ${a.phone ?? ''} ${a.email ?? ''} ${a.course_title ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, filter, search]);

  const counts = useMemo(
    () => ({
      все: applications.length,
      новая: applications.filter((a) => a.status === 'новая').length,
      оплачена: applications.filter((a) => a.status === 'оплачена').length,
      одобрена: applications.filter((a) => a.status === 'одобрена').length,
      отклонена: applications.filter((a) => a.status === 'отклонена').length,
    }),
    [applications]
  );

  // --- Действия ---

  const confirmPayment = async () => {
    if (!paymentTarget) return;
    setBusy(true);
    setError('');
    try {
      const res = await managerAPI.confirmPayment(paymentTarget.id, {
        payment_type: 'перевод',
      });
      setSuccess(
        `Оплата по заявке №${paymentTarget.id} подтверждена. Договор на ${formatMoney(
          res.data.application.contract_amount
        )}.`
      );
      setPaymentTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Не удалось подтвердить оплату'));
      setPaymentTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const rejectApplication = async (comment: string) => {
    if (!rejectTarget) return;
    setBusy(true);
    setError('');
    try {
      await managerAPI.reject(rejectTarget.id, comment);
      setSuccess(`Заявка №${rejectTarget.id} отклонена.`);
      setRejectTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Не удалось отклонить заявку'));
      setRejectTarget(null);
    } finally {
      setBusy(false);
    }
  };

  // Ручная смена статуса (например, вернуть отклонённую заявку в работу)
  const changeStatus = async (status: string, comment: string) => {
    if (!statusTarget) return;
    setBusy(true);
    setError('');
    try {
      await managerAPI.setStatus(statusTarget.id, status, comment);
      setSuccess(
        `Статус заявки №${statusTarget.id} изменён на «${statusLabel(status)}».`
      );
      setStatusTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Не удалось изменить статус'));
    } finally {
      setBusy(false);
    }
  };

  if (!isStaff) {
    return (
      <div className="card">
        <EmptyState
          icon={AlertTriangle}
          title="Раздел доступен менеджеру"
          description="Обработка заявок и перевод заявителей в студенты выполняет менеджер или директор."
        />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Заявки на обучение"
        subtitle="Проверьте оплату курса и переведите заявителя в студенты"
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

      {/* Фильтры */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['все', 'новая', 'оплачена', 'одобрена', 'отклонена'] as FilterKey[]).map((key) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={clsx(
                'rounded px-3.5 py-1.5 text-[12.5px] font-semibold transition-all',
                filter === key
                  ? 'bg-ink-900 text-white'
                  : 'bg-white text-ink-600 hover:bg-ink-100'
              )}
            >
              {key === 'все' ? 'Все' : labelFor(key)}
              <span
                className={clsx(
                  'ml-1.5 rounded-md px-1.5 py-0.5 text-[10.5px]',
                  filter === key ? 'bg-white/20' : 'bg-ink-100 text-ink-500'
                )}
              >
                {counts[key]}
              </span>
            </button>
          ))}
        </div>

        <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по имени или курсу…"
            className="input pl-10"
          />
        </div>
      </div>

      {loading ? (
        <LoadingBlock label="Загружаем заявки…" />
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={FileText}
            title="Заявок нет"
            description={
              filter === 'все'
                ? 'Новые заявки появятся здесь после регистрации пользователей.'
                : 'В этом статусе пока нет заявок.'
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((app) => (
            <article
              key={app.id}
              className="card p-5 "
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-ink-400">№{app.id}</span>
                    <ApplicationStatus status={app.status} />
                    {app.payment_confirmed && (
                      <span className="badge bg-mint-100 text-mint-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Оплата подтверждена
                      </span>
                    )}
                  </div>

                  <h3 className="text-[15px] font-semibold text-ink-900">
                    {app.full_name}
                  </h3>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-ink-500">
                    {app.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5" />
                        {app.phone}
                      </span>
                    )}
                    {app.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3.5 w-3.5" />
                        {app.email}
                      </span>
                    )}
                    {app.user_login && (
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3.5 w-3.5" />
                        {app.user_login}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatDateTime(app.created_at)}
                    </span>
                  </div>
                </div>

                {/* Курс и сумма */}
                <div className="rounded bg-ink-50 px-4 py-2.5 text-right">
                  <p className="text-[11px] uppercase tracking-wide text-ink-400">Курс</p>
                  <p className="max-w-[220px] truncate text-[13px] font-semibold text-ink-800">
                    {app.course_title ?? '—'}
                  </p>
                  <p className="mt-1 text-[15px] font-semibold text-brand-700">
                    {formatMoney(app.course_price)}
                  </p>
                  {app.payment_confirmed && (
                    <p className="mt-0.5 text-[11px] text-mint-600">
                      оплачено {formatMoney(app.paid_amount)}
                    </p>
                  )}
                </div>
              </div>

              {app.comment && (
                <p className="mt-3 rounded bg-ink-50 px-3 py-2 text-[12.5px] text-ink-600">
                  Комментарий: {app.comment}
                </p>
              )}

              {/* Действия */}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3.5">
                {app.status === 'новая' && (
                  <>
                    <button
                      onClick={() => setPaymentTarget(app)}
                      className="btn-primary px-4 py-2 text-[13px]"
                    >
                      <CreditCard className="h-4 w-4" />
                      Проверить оплату
                    </button>
                    <button
                      onClick={() => setRejectTarget(app)}
                      className="btn-ghost px-3 py-2 text-[13px] text-red-600 hover:bg-red-50"
                    >
                      <XCircle className="h-4 w-4" />
                      Отклонить
                    </button>
                  </>
                )}

                {app.status === 'оплачена' && (
                  <>
                    <button
                      onClick={() => setConvertTarget(app)}
                      className="btn-mint px-4 py-2 text-[13px]"
                    >
                      <GraduationCap className="h-4 w-4" />
                      Перевести в студенты
                    </button>
                  </>
                )}

                {app.status === 'одобрена' && (
                  <>
                    <p className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-mint-700">
                      <CheckCircle2 className="h-4 w-4" />
                      Заявитель переведён в студенты
                      {app.group_id && (
                        <span className="text-ink-400">· группа №{app.group_id}</span>
                      )}
                    </p>
                  </>
                )}

                {app.status === 'отклонена' && (
                  <>
                    <p className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-500">
                      <XCircle className="h-4 w-4" />
                      Заявка отклонена
                    </p>
                    <button
                      onClick={() => setStatusTarget(app)}
                      className="btn-secondary ml-auto px-3 py-2 text-[13px]"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Изменить статус
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* ===== Модалка: подтверждение оплаты ===== */}
      <Modal
        open={!!paymentTarget}
        onClose={() => !busy && setPaymentTarget(null)}
        title="Подтверждение оплаты"
        description={
          paymentTarget
            ? `Заявка №${paymentTarget.id} · ${paymentTarget.full_name}`
            : undefined
        }
        footer={
          <>
            <button
              onClick={() => setPaymentTarget(null)}
              className="btn-ghost"
              disabled={busy}
            >
              Отмена
            </button>
            <button onClick={confirmPayment} className="btn-primary" disabled={busy}>
              {busy ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              Подтвердить оплату
            </button>
          </>
        }
      >
        {paymentTarget && (
          <div className="space-y-4">
            <div className="rounded bg-brand-50/70 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-brand-600">
                    Курс
                  </p>
                  <p className="mt-0.5 text-[14px] font-semibold text-ink-900">
                    {paymentTarget.course_title}
                  </p>
                  <p className="text-[12px] text-ink-500">
                    {paymentTarget.language} · {paymentTarget.level}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] uppercase tracking-wide text-brand-600">
                    К оплате
                  </p>
                  <p className="text-xl font-semibold text-brand-800">
                    {formatMoney(paymentTarget.course_price)}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded border border-ink-100 p-4">
              <p className="mb-2 text-[12.5px] font-semibold text-ink-800">
                Что произойдёт после подтверждения
              </p>
              <ul className="space-y-1.5 text-[12.5px] text-ink-600">
                <li className="flex gap-2">
                  <span className="text-brand-500">1.</span>
                  Создаётся договор на полную стоимость курса
                </li>
                <li className="flex gap-2">
                  <span className="text-brand-500">2.</span>
                  Регистрируется платёж со статусом «оплачено»
                </li>
                <li className="flex gap-2">
                  <span className="text-brand-500">3.</span>
                  Заявка переходит в статус «Оплачена»
                </li>
              </ul>
            </div>

            <p className="text-[12px] leading-relaxed text-ink-500">
              Подтверждайте оплату только после фактического поступления средств.
              Далее переведите заявителя в студенты.
            </p>
          </div>
        )}
      </Modal>

      {/* ===== Модалка: перевод в студенты ===== */}
      {convertTarget && (
        <ConvertModal
          application={convertTarget}
          onClose={() => !busy && setConvertTarget(null)}
          onDone={async (message) => {
            setSuccess(message);
            setConvertTarget(null);
            await load();
          }}
          onError={(message) => {
            setError(message);
            setConvertTarget(null);
          }}
        />
      )}

      {/* ===== Модалка: отклонение ===== */}
      <RejectModal
        open={!!rejectTarget}
        application={rejectTarget}
        busy={busy}
        onClose={() => !busy && setRejectTarget(null)}
        onConfirm={rejectApplication}
      />

      {/* ===== Модалка: изменение статуса ===== */}
      <StatusModal
        application={statusTarget}
        busy={busy}
        onClose={() => !busy && setStatusTarget(null)}
        onConfirm={changeStatus}
      />
    </>
  );
}

function statusLabel(status: string): string {
  const map: Record<string, string> = {
    новая: 'Новая',
    оплачена: 'Оплачена',
    одобрена: 'Студент',
    отклонена: 'Отклонена',
  };
  return map[status] ?? status;
}

function labelFor(key: FilterKey): string {
  const map: Record<FilterKey, string> = {
    все: 'Все',
    новая: 'Новые',
    оплачена: 'Оплачены',
    одобрена: 'Студенты',
    отклонена: 'Отклонены',
  };
  return map[key];
}

// ---------------------------------------------------------------------------
// Модалка перевода в студенты
// ---------------------------------------------------------------------------
function ConvertModal({
  application,
  onClose,
  onDone,
  onError,
}: {
  application: Application;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [groupId, setGroupId] = useState<number | null>(null);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await managerAPI.getGroupsForApplication(application.id);
        if (cancelled) return;
        setGroups(res.data);
        if (res.data.length > 0) setGroupId(res.data[0].id);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить группы'));
      } finally {
        if (!cancelled) setLoadingGroups(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [application.id]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await managerAPI.convert(application.id, groupId);
      await onDone(
        `${application.full_name} переведён(а) в студенты${
          groupId ? `, группа №${groupId}` : ''
        }. Доступ к кабинету студента открыт.`
      );
    } catch (err) {
      onError(errorMessage(err, 'Не удалось перевести в студенты'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Перевод в студенты"
      description={`${application.full_name} · ${application.course_title}`}
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button onClick={submit} className="btn-mint" disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <GraduationCap className="h-4 w-4" />}
            Перевести в студенты
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded bg-mint-50 p-4">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-mint-800">
            <CheckCircle2 className="h-4 w-4" />
            Оплата подтверждена
          </p>
          <p className="mt-1 text-[12.5px] text-mint-700">
            Договор на {formatMoney(application.contract_amount ?? application.course_price)},
            оплачено {formatMoney(application.paid_amount)}.
          </p>
        </div>

        <div>
          <label className="label">Группа для зачисления</label>
          {loadingGroups ? (
            <div className="flex items-center gap-2 text-sm text-ink-500">
              <Spinner className="h-4 w-4" />
              Загружаем группы…
            </div>
          ) : groups.length === 0 ? (
            <Alert>
              По этому курсу нет групп со свободными местами. Можно перевести студента без
              зачисления в группу — зачислить позже в разделе «Группы».
            </Alert>
          ) : (
            <div className="space-y-2">
              {groups.map((g) => (
                <label
                  key={g.id}
                  className={clsx(
                    'flex cursor-pointer items-center justify-between gap-3 rounded border p-3 transition-all',
                    groupId === g.id
                      ? 'border-brand-400 bg-brand-50/60 ring-2 ring-brand-500/15'
                      : 'border-ink-200 hover:border-ink-300'
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="group"
                      checked={groupId === g.id}
                      onChange={() => setGroupId(g.id)}
                      className="h-4 w-4 accent-brand-600"
                    />
                    <span>
                      <span className="block text-[13px] font-semibold text-ink-800">
                        Группа №{g.id}
                      </span>
                      <span className="block text-[12px] text-ink-500">
                        {g.schedule ?? 'расписание уточняется'}
                        {g.room ? ` · каб. ${g.room}` : ''}
                      </span>
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[12px] font-medium text-mint-700">
                    <Users className="h-3.5 w-3.5" />
                    {g.free_places} мест
                  </span>
                </label>
              ))}

              <label className="flex cursor-pointer items-center gap-2.5 rounded border border-ink-200 p-3 hover:border-ink-300">
                <input
                  type="radio"
                  name="group"
                  checked={groupId === null}
                  onChange={() => setGroupId(null)}
                  className="h-4 w-4 accent-brand-600"
                />
                <span className="text-[13px] text-ink-600">
                  Без зачисления в группу (позже)
                </span>
              </label>
            </div>
          )}
        </div>

        {error && <Alert>{error}</Alert>}

        <p className="text-[12px] leading-relaxed text-ink-500">
          При переводе создаётся профиль студента, роль аккаунта меняется на «Студент»,
          и открывается доступ к личному кабинету.
        </p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Модалка отклонения
// ---------------------------------------------------------------------------
function RejectModal({
  open,
  application,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  application: Application | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (comment: string) => void;
}) {
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (open) setComment('');
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Отклонить заявку"
      description={application ? `${application.full_name} · заявка №${application.id}` : undefined}
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button
            onClick={() => onConfirm(comment)}
            className="btn-danger"
            disabled={busy}
          >
            {busy ? <Spinner className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            Отклонить
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="rejeat-aomment" className="label">
            Причина (необязательно)
          </label>
          <textarea
            id="rejeat-aomment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            className="input resize-none"
            placeholder="Например: оплата не поступила"
          />
        </div>
        <p className="text-[12px] text-ink-500">
          Заявитель увидит причину отклонения в своём кабинете.
        </p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Модалка изменения статуса заявки
// ---------------------------------------------------------------------------
const STATUS_OPTIONS: { value: string; label: string; hint: string }[] = [
  {
    value: 'новая',
    label: 'Вернуть в работу',
    hint: 'Заявка снова станет «Новой». Оплата и перевод в студенты — отдельными действиями.',
  },
];

function StatusModal({
  application,
  busy,
  onClose,
  onConfirm,
}: {
  application: Application | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (status: string, comment: string) => void;
}) {
  const [status, setStatus] = useState('');
  const [comment, setComment] = useState('');

  // Сбрасываем форму при открытии новой заявки
  useEffect(() => {
    if (application) {
      // Единственное ручное действие — возврат отклонённой заявки в работу.
      setStatus('новая');
      setComment('');
    }
  }, [application]);

  if (!application) return null;

  // Подсказка, почему переход может быть недоступен
  const disabledReason: Record<string, string | null> = {
    новая: application.contract_id
      ? 'Оплата уже подтверждена — вернуть в «новую» нельзя'
      : null,
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Вернуть заявку в работу"
      description={`${application.full_name} · заявка №${application.id}`}
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button
            onClick={() => onConfirm(status, comment)}
            className="btn-primary"
            disabled={busy || status === application.status || !!disabledReason[status]}
          >
            {busy ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            Сохранить статус
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="label">Действие</p>
          <div className="space-y-2">
            {STATUS_OPTIONS.map((opt) => {
              const blocked = !!disabledReason[opt.value];
              const isCurrent = application.status === opt.value;

              return (
                <label
                  key={opt.value}
                  className={clsx(
                    'flex cursor-pointer items-start gap-3 rounded border p-3 transition-all',
                    blocked && 'cursor-not-allowed opacity-55',
                    status === opt.value
                      ? 'border-brand-400 bg-brand-50/60 ring-2 ring-brand-500/15'
                      : 'border-ink-200 hover:border-ink-300'
                  )}
                >
                  <input
                    type="radio"
                    name="status"
                    value={opt.value}
                    checked={status === opt.value}
                    disabled={blocked || busy}
                    onChange={() => setStatus(opt.value)}
                    className="mt-0.5 h-4 w-4 accent-brand-600"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-800">
                      {opt.label}
                      {isCurrent && (
                        <span className="badge bg-ink-100 text-ink-500">текущий</span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-relaxed text-ink-500">
                      {blocked ? disabledReason[opt.value] : opt.hint}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="status-aomment" className="label">
            Комментарий (необязательно)
          </label>
          <textarea
            id="status-aomment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            className="input resize-none"
            placeholder="Например: оплата подтверждена по квитанции №123"
          />
        </div>

        <p className="text-[12px] leading-relaxed text-ink-500">
          Изменение статуса фиксируется в истории заявки. Заявитель увидит новый
          статус в своём кабинете.
        </p>
      </div>
    </Modal>
  );
}
