import { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, TrendingUp, Users, BookOpen, Wallet, CalendarDays } from 'lucide-react';
import { directorAPI, reportsAPI, errorMessage } from '../services/api';
import { useAuth, Role } from '../contexts/AuthContext';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  formatMoney,
  formatDate,
} from '../components/ui';
import clsx from 'clsx';

type Tab = 'occupancy' | 'debtors' | 'schedule' | 'payments';

// Какие вкладки доступны каждой роли (совпадает с правами API)
const TAB_ROLES: Record<Tab, Role[]> = {
  occupancy: ['директор', 'менеджер'],
  debtors: ['директор', 'менеджер', 'бухгалтер'],
  schedule: ['директор', 'менеджер', 'преподаватель'],
  payments: ['директор', 'менеджер', 'бухгалтер'],
};

const TAB_LABELS: Record<Tab, string> = {
  occupancy: 'Загруженность',
  debtors: 'Должники',
  schedule: 'Расписание',
  payments: 'Платежи за период',
};

const TAB_ORDER: Tab[] = ['occupancy', 'debtors', 'schedule', 'payments'];

export default function ReportsPage() {
  const { user } = useAuth();
  const role = (user?.role ?? 'гость') as Role;
  const isDirector = role === 'директор';

  // Вкладки, доступные текущей роли
  const allowedTabs = useMemo(
    () => TAB_ORDER.filter((t) => TAB_ROLES[t].includes(role)),
    [role]
  );

  const [tab, setTab] = useState<Tab>(allowedTabs[0] ?? 'debtors');
  const [dashboard, setDashboard] = useState<any>(null);
  const [occupancy, setOccupancy] = useState<any[]>([]);
  const [debtors, setDebtors] = useState<any[]>([]);
  const [schedule, setSchedule] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [period, setPeriod] = useState({ start: '', end: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Держим активную вкладку в пределах доступных роли
  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(tab)) {
      setTab(allowedTabs[0]);
    }
  }, [allowedTabs, tab]);

  // Загружаем только то, что роли разрешено — иначе 403.
  // Каждый запрос кладём в свой именованный слот: раньше dashboard и occupancy
  // писались в один ключ 'occupancy', из-за чего в состояние попадал объект
  // сводки вместо массива групп и рендер падал с белым экраном.
  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const wantOccupancy = TAB_ROLES.occupancy.includes(role);
      const wantDebtors = TAB_ROLES.debtors.includes(role);
      const wantSchedule = TAB_ROLES.schedule.includes(role);

      const [occRes, debtorsRes, scheduleRes, dashRes] = await Promise.all([
        wantOccupancy ? directorAPI.getOccupancy() : null,
        wantDebtors ? reportsAPI.getDebtors() : null,
        wantSchedule ? reportsAPI.getSchedule() : null,
        isDirector ? directorAPI.getDashboard() : null,
      ]);

      // Array.isArray — страховка от неожиданной формы ответа:
      // таблица должна получить массив, иначе map() уронит всю страницу.
      setOccupancy(Array.isArray(occRes?.data) ? occRes.data : []);
      setDebtors(Array.isArray(debtorsRes?.data) ? debtorsRes.data : []);
      setSchedule(Array.isArray(scheduleRes?.data) ? scheduleRes.data : []);
      setDashboard(dashRes?.data ?? null);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить отчёты'));
    } finally {
      setLoading(false);
    }
  }, [role, isDirector]);

  useEffect(() => {
    load();
  }, [load]);

  // Платежи за период грузим по запросу
  const loadPayments = async () => {
    if (!period.start || !period.end) {
      setError('Укажите начало и конец периода');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await reportsAPI.getPaymentsByPeriod(period.start, period.end);
      setPayments(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить платежи'));
    } finally {
      setLoading(false);
    }
  };

  const debtTotal = debtors.reduce((s, d) => s + Number(d.debt_amount), 0);
  const paymentsTotal = payments
    .filter((p) => p.status === 'оплачено')
    .reduce((s, p) => s + Number(p.amount), 0);

  // Роли без доступа к отчётам
  if (allowedTabs.length === 0) {
    return (
      <>
        <PageHeader title="Отчёты" />
        <div className="card">
          <EmptyState
            icon={BookOpen}
            title="Раздел недоступен"
            description="Отчёты доступны директору, менеджеру, бухгалтеру и преподавателю."
          />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Отчёты"
        subtitle="Аналитика по группам, оплатам и расписанию"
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

      {/* Сводка для директора */}
      {isDirector && dashboard && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard
            label="Студентов"
            value={dashboard.total_students}
            icon={Users}
            tone="mint"
          />
          <SummaryCard
            label="Курсов"
            value={dashboard.total_courses}
            icon={BookOpen}
            tone="brand"
          />
          <SummaryCard
            label="Выручка"
            value={formatMoney(dashboard.total_revenue)}
            icon={TrendingUp}
            tone="ink"
          />
          <SummaryCard
            label="Новых заявок"
            value={dashboard.new_applications}
            icon={Wallet}
            tone="amber"
          />
        </div>
      )}

      {/* Табы */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {allowedTabs.map((key) => (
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
            {TAB_LABELS[key]}
          </button>
        ))}
      </div>

      {loading && tab !== 'payments' ? (
        <LoadingBlock />
      ) : tab === 'occupancy' ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Группа</th>
                <th>Курс</th>
                <th>Уровень</th>
                <th>Заполнено</th>
                <th>%</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {occupancy.map((g) => {
                // Функция get_group_occupancy() возвращает заполняемость в
                // occupancy_percent, но не текстовый статус. Выводим его сами,
                // иначе бейдж в колонке «Статус» остаётся пустым.
                const pct = Number(g.occupancy_percent ?? 0);
                const occStatus =
                  pct >= 100 ? 'полная' : pct >= 80 ? 'почти полная' : 'есть места';

                return (
                  <tr key={g.group_id}>
                    <td className="font-mono text-[12px] text-ink-400">№{g.group_id}</td>
                    <td className="font-medium text-ink-800">{g.course_title}</td>
                    <td>
                      <span className="badge bg-ink-100 text-ink-600">{g.level}</span>
                    </td>
                    <td className="text-ink-600">
                      {g.current_students} / {g.max_students}
                    </td>
                    <td className="font-semibold text-ink-800">{g.occupancy_percent}%</td>
                    <td>
                      <span
                        className={clsx(
                          'badge whitespace-nowrap',
                          occStatus === 'полная'
                            ? 'badge-rejected'
                            : occStatus === 'почти полная'
                              ? 'badge-new'
                              : 'badge-approved'
                        )}
                      >
                        {occStatus}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : tab === 'debtors' ? (
        <>
          <div className="mb-3 rounded bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
            Общая задолженность: <span className="font-bold">{formatMoney(debtTotal)}</span>
            {' · '}
            должников: <span className="font-bold">{debtors.length}</span>
          </div>

          {debtors.length === 0 ? (
            <div className="card">
              <EmptyState icon={Wallet} title="Задолженностей нет" />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Студент</th>
                    <th>Курс</th>
                    <th>Договор</th>
                    <th>Оплачено</th>
                    <th>Долг</th>
                  </tr>
                </thead>
                <tbody>
                  {debtors.map((d) => (
                    <tr key={`${d.client_id}-${d.contract_id}`}>
                      <td className="font-medium text-ink-800">
                        {d.last_name} {d.first_name}
                      </td>
                      <td className="text-ink-600">{d.course_title}</td>
                      <td>{formatMoney(d.total_amount)}</td>
                      <td className="text-mint-700">{formatMoney(d.paid_amount)}</td>
                      <td className="font-semibold text-red-600">
                        {formatMoney(d.debt_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : tab === 'schedule' ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Группа</th>
                <th>Курс</th>
                <th>Преподаватель</th>
                <th>Расписание</th>
                <th>Каб.</th>
                <th>Студентов</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((s) => (
                <tr key={s.group_id}>
                  <td className="font-mono text-[12px] text-ink-400">№{s.group_id}</td>
                  <td className="font-medium text-ink-800">{s.course_title}</td>
                  <td className="text-ink-600">{s.teacher_name || '—'}</td>
                  <td className="text-ink-600">{s.schedule ?? '—'}</td>
                  <td className="text-ink-600">{s.room ?? '—'}</td>
                  <td className="text-ink-600">
                    {s.current_students} / {s.max_students}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* Платежи за период */
        <>
          <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
            <div>
              <label htmlFor="start" className="label">
                Начало периода
              </label>
              <input
                id="start"
                type="date"
                value={period.start}
                onChange={(e) => setPeriod({ ...period, start: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="end" className="label">
                Конец периода
              </label>
              <input
                id="end"
                type="date"
                value={period.end}
                onChange={(e) => setPeriod({ ...period, end: e.target.value })}
                className="input"
              />
            </div>
            <button onClick={loadPayments} className="btn-primary" disabled={loading}>
              {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
              Показать
            </button>
          </div>

          {payments.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={CalendarDays}
                title="Платежей за период нет"
                description="Выберите период и нажмите «Показать»."
              />
            </div>
          ) : (
            <>
              <div className="mb-3 rounded bg-mint-50 px-4 py-3 text-[13px] text-mint-800">
                Оплачено за период:{' '}
                <span className="font-bold">{formatMoney(paymentsTotal)}</span>
                {' · '}
                операций: <span className="font-bold">{payments.length}</span>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>№</th>
                      <th>Клиент</th>
                      <th>Сумма</th>
                      <th>Дата</th>
                      <th>Статус</th>
                      <th>Квитанция</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.payment_id}>
                        <td className="font-mono text-[12px] text-ink-400">
                          {p.payment_id}
                        </td>
                        <td className="font-medium text-ink-800">{p.client_name}</td>
                        <td className="font-semibold text-ink-900">
                          {formatMoney(p.amount)}
                        </td>
                        <td className="text-ink-500">
                          {formatDate(p.payment_date)}
                        </td>
                        <td>
                          <span
                            className={clsx(
                              'badge',
                              p.status === 'оплачено' ? 'badge-approved' : 'badge-new'
                            )}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="text-ink-500">{p.receipt_number ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function SummaryCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: any;
  tone: 'brand' | 'mint' | 'amber' | 'ink';
}) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    mint: 'bg-mint-50 text-mint-600',
    amber: 'bg-amber-50 text-amber-600',
    ink: 'bg-ink-100 text-ink-600',
  };

  return (
    <div className="stat-card">
      <div className="flex items-start justify-between">
        <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
          {label}
        </p>
        <span className={clsx('flex h-8 w-8 items-center justify-center rounded', tones[tone])}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="text-2xl font-semibold text-ink-900">{value}</p>
    </div>
  );
}
