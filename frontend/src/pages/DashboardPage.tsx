import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  Users,
  BookOpen,
  CreditCard,
  FileText,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Wallet,
  LifeBuoy,
} from 'lucide-react';
import {
  applicationsAPI,
  studentsAPI,
  directorAPI,
  paymentsAPI,
  groupsAPI,
  supportAPI,
  coursesAPI,
  errorMessage,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  LoadingBlock,
  Alert,
  ApplicationStatus,
  formatMoney,
  formatDate,
  PageHeader,
} from '../components/ui';
import clsx from 'clsx';

export default function DashboardPage() {
  const { user } = useAuth();
  const role = user?.role ?? 'гость';

  if (role === 'студент') return <StudentDashboard />;
  if (role === 'гость') return <ApplicantDashboard />;
  if (role === 'преподаватель') return <TeacherDashboard />;
  if (role === 'бухгалтер') return <AccountantDashboard />;
  if (role === 'поддержка') return <SupportDashboard />;
  return <StaffDashboard />;
}

// ---------------------------------------------------------------------------
// Общая карточка статистики
// ---------------------------------------------------------------------------
function StatCard({
  label,
  value,
  icon: Icon,
  tone = 'brand',
  hint,
}: {
  label: string;
  value: string | number;
  icon: any;
  tone?: 'brand' | 'mint' | 'amber' | 'ink';
  hint?: string;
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
      {hint && <p className="text-[11.5px] text-ink-400">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Кабинет сотрудника (директор/менеджер)
// ---------------------------------------------------------------------------
function StaffDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isDirector = user?.role === 'директор';

  const [stats, setStats] = useState<any>(null);
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [appsRes, coursesRes] = await Promise.all([
        applicationsAPI.getAll(),
        coursesAPI.getAll({ all: '1' }),
      ]);
      setApplications(appsRes.data);

      if (isDirector) {
        const dash = await directorAPI.getDashboard();
        setStats(dash.data);
      } else {
        // У менеджера нет директорского дашборда, поэтому число курсов
        // берём из каталога, а не оставляем карточку с прочерком.
        setStats({ total_courses: Array.isArray(coursesRes.data) ? coursesRes.data.length : 0 });
      }
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить данные'));
    } finally {
      setLoading(false);
    }
  }, [isDirector]);

  useEffect(() => {
    load();
  }, [load]);

  const pending = applications.filter((a) => a.status === 'новая');
  const paid = applications.filter((a) => a.status === 'оплачена');

  if (loading) return <LoadingBlock />;

  return (
    <>
      <PageHeader
        title={`Добрый день, ${user?.login}`}
        subtitle={
          isDirector
            ? 'Сводная статистика центра и заявки, требующие внимания'
            : 'Заявки и работа с заявителями'
        }
      />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {/* Статистика */}
      <div className="mb-6 grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Новые заявки"
          value={pending.length}
          icon={FileText}
          tone="amber"
          hint="ожидают проверки оплаты"
        />
        <StatCard
          label="Оплачено"
          value={paid.length}
          icon={CreditCard}
          tone="brand"
          hint="готовы к переводу в студенты"
        />
        {isDirector && stats ? (
          <>
            <StatCard
              label="Студентов"
              value={stats.total_students}
              icon={GraduationCap}
              tone="mint"
            />
            <StatCard
              label="Выручка"
              value={formatMoney(stats.total_revenue)}
              icon={TrendingUp}
              tone="ink"
            />
          </>
        ) : (
          <>
            <StatCard
              label="Всего заявок"
              value={applications.length}
              icon={Users}
              tone="mint"
            />
            <StatCard
              label="Курсов"
              value={stats?.total_courses ?? '—'}
              icon={BookOpen}
              tone="ink"
            />
          </>
        )}
      </div>

      {/* Требуют внимания */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[14px] font-bold text-ink-900">
              Заявки, ожидающие проверки
            </h2>
            <button
              onClick={() => navigate('/app/applications')}
              className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-600 hover:text-brand-700"
            >
              Все заявки
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {pending.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <CheckCircle2 className="h-8 w-8 text-mint-400" />
              <p className="text-[13px] font-medium text-ink-700">Нет новых заявок</p>
              <p className="text-[12px] text-ink-400">
                Новые регистрации появятся здесь
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {pending.slice(0, 5).map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded bg-amber-50/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-ink-800">
                      {a.full_name}
                    </p>
                    <p className="truncate text-[11.5px] text-ink-500">
                      {a.course_title}
                    </p>
                  </div>
                  <button
                    onClick={() => navigate('/app/applications')}
                    className="shrink-0 rounded bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-brand-600 hover:bg-brand-50"
                  >
                    Проверить
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[14px] font-bold text-ink-900">
              Оплачены — перевести в студенты
            </h2>
            <span className="badge badge-paid">{paid.length}</span>
          </div>

          {paid.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <CreditCard className="h-8 w-8 text-ink-300" />
              <p className="text-[13px] font-medium text-ink-700">Пока пусто</p>
              <p className="text-[12px] text-ink-400">
                Заявки с подтверждённой оплатой
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {paid.slice(0, 5).map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded bg-brand-50/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-ink-800">
                      {a.full_name}
                    </p>
                    <p className="truncate text-[11.5px] text-ink-500">
                      {a.course_title} · {formatMoney(a.course_price)}
                    </p>
                  </div>
                  <button
                    onClick={() => navigate('/app/applications')}
                    className="shrink-0 rounded bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-mint-700 hover:bg-mint-50"
                  >
                    Перевести
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Кабинет заявителя (роль «гость»)
// ---------------------------------------------------------------------------
function ApplicantDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await applicationsAPI.getMy();
        if (!cancelled) setApplications(res.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить заявки'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <LoadingBlock />;

  const latest = applications[0];
  const steps = buildSteps(latest);

  return (
    <>
      <PageHeader
        title="Ваша заявка"
        subtitle={`Аккаунт ${user?.login} · статус заявки обновляется менеджером`}
      />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {!latest ? (
        <div className="card p-8 text-center">
          <FileText className="mx-auto h-10 w-10 text-ink-300" />
          <p className="mt-3 font-semibold text-ink-800">Заявок пока нет</p>
          <p className="mt-1 text-sm text-ink-500">
            Выберите курс в каталоге и подайте заявку
          </p>
          <button onClick={() => navigate('/app/courses')} className="btn-primary mt-4">
            <BookOpen className="h-4 w-4" />
            Перейти в каталог
          </button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          {/* Статус заявки */}
          <section className="card p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                  Заявка №{latest.id}
                </p>
                <h2 className="mt-0.5 text-lg font-semibold text-ink-900">
                  {latest.course_title}
                </h2>
                <p className="text-[12.5px] text-ink-500">
                  {latest.language} · {latest.level} · {latest.duration_weeks} недель
                </p>
              </div>
              <ApplicationStatus status={latest.status} />
            </div>

            {/* Прогресс */}
            <ol className="space-y-0">
              {steps.map((step, i) => (
                <li key={step.title} className="relative flex gap-3.5 pb-5 last:pb-0">
                  {i < steps.length - 1 && (
                    <span
                      className={clsx(
                        'absolute left-[13px] top-7 h-full w-0.5',
                        step.done ? 'bg-mint-400' : 'bg-ink-100'
                      )}
                      aria-hidden
                    />
                  )}
                  <span
                    className={clsx(
                      'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                      step.done
                        ? 'bg-mint-500 text-white'
                        : step.active
                          ? 'bg-brand-600 text-white'
                          : 'bg-ink-100 text-ink-400'
                    )}
                  >
                    {step.done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                  </span>
                  <div className="pt-0.5">
                    <p
                      className={clsx(
                        'text-[13px] font-semibold',
                        step.done || step.active ? 'text-ink-900' : 'text-ink-400'
                      )}
                    >
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-500">
                      {step.text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            {latest.comment && (
              <div className="mt-4 rounded bg-ink-50 px-3.5 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                  Комментарий менеджера
                </p>
                <p className="mt-0.5 text-[12.5px] text-ink-700">{latest.comment}</p>
              </div>
            )}
          </section>

          {/* Детали */}
          <section className="space-y-3">
            <div className="card p-5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                Стоимость курса
              </p>
              <p className="mt-1 text-2xl font-semibold text-ink-900">
                {formatMoney(latest.course_price)}
              </p>
              <div className="mt-3 space-y-1.5 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <span className="text-ink-500">Оплата</span>
                  <span
                    className={clsx(
                      'font-semibold',
                      latest.payment_confirmed ? 'text-mint-600' : 'text-amber-600'
                    )}
                  >
                    {latest.payment_confirmed ? 'подтверждена' : 'ожидает проверки'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-500">Дата заявки</span>
                  <span className="font-medium text-ink-800">
                    {formatDate(latest.created_at)}
                  </span>
                </div>
              </div>
            </div>

            {latest.status === 'новая' && (
              <div className="rounded border border-amber-200 bg-amber-50 p-4">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-amber-800">
                  <Clock className="h-4 w-4" />
                  Ожидает подтверждения оплаты
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-amber-700">
                  Оплатите курс и сообщите менеджеру. После проверки поступления средств
                  он подтвердит оплату — доступ откроется автоматически.
                </p>
              </div>
            )}

            {latest.status === 'отклонена' && (
              <div className="rounded border border-red-200 bg-red-50 p-4">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-red-800">
                  <AlertCircle className="h-4 w-4" />
                  Заявка отклонена
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-red-700">
                  Свяжитесь с центром, чтобы уточнить причину и подать заявку заново.
                </p>
              </div>
            )}

            <button
              onClick={() => navigate('/app/courses')}
              className="btn-secondary w-full"
            >
              <BookOpen className="h-4 w-4" />
              Подать ещё одну заявку
            </button>
          </section>
        </div>
      )}

      {/* Все заявки */}
      {applications.length > 1 && (
        <section className="mt-6">
          <h2 className="mb-3 text-[14px] font-bold text-ink-900">Все заявки</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>№</th>
                  <th>Курс</th>
                  <th>Стоимость</th>
                  <th>Дата</th>
                  <th>Статус</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((a) => (
                  <tr key={a.id}>
                    <td className="font-mono text-[12px] text-ink-400">{a.id}</td>
                    <td className="font-medium text-ink-800">{a.course_title}</td>
                    <td>{formatMoney(a.course_price)}</td>
                    <td className="text-ink-500">{formatDate(a.created_at)}</td>
                    <td>
                      <ApplicationStatus status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function buildSteps(app: any) {
  const status = app?.status;
  const paid = app?.payment_confirmed;

  return [
    {
      title: 'Заявка отправлена',
      text: 'Мы получили вашу заявку на курс.',
      done: true,
      active: false,
    },
    {
      title: 'Проверка оплаты',
      text: paid
        ? 'Оплата подтверждена менеджером.'
        : 'Менеджер проверяет поступление оплаты.',
      done: !!paid,
      active: !paid && status !== 'отклонена',
    },
    {
      title: 'Зачисление на курс',
      text:
        status === 'одобрена'
          ? 'Вы зачислены! Кабинет студента открыт.'
          : 'После подтверждения оплаты вы станете студентом.',
      done: status === 'одобрена',
      active: paid && status !== 'одобрена',
    },
  ];
}

// ---------------------------------------------------------------------------
// Кабинет студента
// ---------------------------------------------------------------------------
function StudentDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await studentsAPI.getMy();
        if (!cancelled) setData(res.data);
      } catch (err: any) {
        if (!cancelled) {
          if (err?.response?.status === 404) {
            setError('Профиль студента ещё не создан. Обратитесь к менеджеру.');
          } else {
            setError(errorMessage(err, 'Не удалось загрузить данные'));
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <LoadingBlock />;

  const student = data?.student;
  const groups = data?.groups ?? [];
  const payments = data?.payments ?? [];
  const grades = data?.grades ?? [];
  const attendanceSummary = data?.attendance_summary ?? [];
  const paidTotal = payments
    .filter((p: any) => p.status === 'оплачено')
    .reduce((s: number, p: any) => s + Number(p.amount), 0);
  const debt = payments.reduce(
    (s: number, p: any) => s + Math.max(0, Number(p.total_amount) - Number(p.amount)),
    0
  );

  return (
    <>
      <PageHeader
        title={student ? `${student.last_name} ${student.first_name}` : 'Мой кабинет'}
        subtitle="Ваши группы, расписание и платежи"
      />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Активных групп" value={groups.length} icon={Users} tone="brand" />
        <StatCard label="Оплачено" value={formatMoney(paidTotal)} icon={Wallet} tone="mint" />
        <StatCard
          label="Задолженность"
          value={formatMoney(debt)}
          icon={AlertCircle}
          tone={debt > 0 ? 'amber' : 'ink'}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Группы */}
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[14px] font-bold text-ink-900">Мои группы</h2>
            <span className="badge badge-neutral">{groups.length}</span>
          </div>

          {groups.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-400">
              Пока нет активных групп
            </p>
          ) : (
            <ul className="space-y-2.5">
              {groups.map((g: any) => (
                <li key={g.id} className="rounded border border-ink-100 p-3.5">
                  <p className="text-[13px] font-semibold text-ink-800">{g.course_title}</p>
                  <p className="text-[12px] text-ink-500">
                    {g.language} · {g.level}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-500">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {g.schedule ?? 'расписание уточняется'}
                    </span>
                    {g.room && (
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="h-3.5 w-3.5" />
                        каб. {g.room}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Платежи */}
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[14px] font-bold text-ink-900">Платежи</h2>
            <button
              onClick={() => navigate('/app/payments')}
              className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-600 hover:text-brand-700"
            >
              Все
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {payments.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-400">Платежей пока нет</p>
          ) : (
            <ul className="space-y-2">
              {payments.slice(0, 5).map((p: any) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded bg-ink-50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-semibold text-ink-800">
                      {p.course_title ?? 'Курс'}
                    </p>
                    <p className="text-[11.5px] text-ink-500">{formatDate(p.payment_date)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[13px] font-semibold text-ink-900">
                      {formatMoney(p.amount)}
                    </p>
                    <p
                      className={clsx(
                        'text-[11px] font-semibold',
                        p.status === 'оплачено' ? 'text-mint-600' : 'text-amber-600'
                      )}
                    >
                      {p.status}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Успеваемость и посещаемость */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[14px] font-bold text-ink-900">Мои оценки</h2>
            <span className="badge badge-neutral">{grades.length}</span>
          </div>

          {grades.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-400">
              Оценок пока нет
            </p>
          ) : (
            <ul className="space-y-2">
              {grades.slice(0, 8).map((gr: any, idx: number) => (
                <li
                  key={`${gr.lesson_date}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded bg-ink-50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-semibold text-ink-800">
                      {gr.grade_type} · {gr.course_title}
                    </p>
                    <p className="text-[11.5px] text-ink-500">
                      {formatDate(gr.lesson_date)}
                      {gr.comment ? ` · ${gr.comment}` : ''}
                    </p>
                  </div>
                  <span className="badge bg-mint-100 text-mint-700">{gr.grade_value}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[14px] font-bold text-ink-900">Посещаемость</h2>
            <span className="badge badge-neutral">{attendanceSummary.length}</span>
          </div>

          {attendanceSummary.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-400">
              Данных о посещаемости пока нет
            </p>
          ) : (
            <ul className="space-y-3">
              {attendanceSummary.map((a: any) => (
                <li key={a.group_id}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="truncate font-semibold text-ink-800">
                      {a.course_title}
                    </span>
                    <span className="text-ink-500">
                      {a.attended_lessons} / {a.total_lessons} · {a.attendance_percent}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                    <div
                      className={clsx(
                        'h-full rounded-full',
                        Number(a.attendance_percent) >= 80
                          ? 'bg-mint-400'
                          : Number(a.attendance_percent) >= 50
                            ? 'bg-amber-400'
                            : 'bg-red-400'
                      )}
                      style={{ width: `${Math.min(100, Number(a.attendance_percent))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Кабинет преподавателя
// ---------------------------------------------------------------------------
function TeacherDashboard() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Сервер отдаёт преподавателю только его собственные группы
        const res = await groupsAPI.getAll();
        if (!cancelled) setGroups(res.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить группы'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <LoadingBlock />;

  const active = groups.filter((g) => g.status !== 'закрыт');

  return (
    <>
      <PageHeader
        title="Мои занятия"
        subtitle="Только ваши группы, расписание и студенты"
        action={
          <button onClick={() => navigate('/app/groups')} className="btn-secondary">
            <Users className="h-4 w-4" />
            Все мои группы
          </button>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Всего групп" value={groups.length} icon={Users} tone="brand" />
        <StatCard label="Активные" value={active.length} icon={CheckCircle2} tone="mint" />
        <StatCard
          label="Студентов"
          value={groups.reduce((s, g) => s + Number(g.current_students ?? 0), 0)}
          icon={GraduationCap}
          tone="ink"
        />
      </div>

      {groups.length === 0 ? (
        <div className="card">
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <Users className="h-9 w-9 text-ink-300" />
            <p className="text-[13px] font-medium text-ink-700">Групп пока нет</p>
            <p className="max-w-sm text-[12px] text-ink-400">
              Когда менеджер закрепит за вами группу, она появится в этом списке.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <article key={g.id} className="card p-4">
              <div className="mb-2 flex items-start justify-between">
                <span className="text-[11px] font-bold text-ink-400">№{g.id}</span>
                <span
                  className={clsx(
                    'badge',
                    g.status === 'закрыт' ? 'badge-neutral' : 'badge-approved'
                  )}
                >
                  {g.status}
                </span>
              </div>
              <h3 className="text-[13.5px] font-semibold text-ink-900">{g.course_title}</h3>
              <p className="text-[12px] text-ink-500">
                {g.language} · {g.level}
              </p>
              <div className="mt-2.5 space-y-1 text-[12px] text-ink-500">
                <p className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  {g.schedule ?? '—'}
                </p>
                <p className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  {g.current_students} / {g.max_students} студентов
                </p>
                {g.room && (
                  <p className="flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                    каб. {g.room}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Кабинет бухгалтера
// ---------------------------------------------------------------------------
function AccountantDashboard() {
  const [payments, setPayments] = useState<any[]>([]);
  const [debtors, setDebtors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, d] = await Promise.all([
          paymentsAPI.getAll(),
          directorAPI.getDebtors(),
        ]);
        if (cancelled) return;
        setPayments(p.data);
        setDebtors(d.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить данные'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <LoadingBlock />;

  const total = payments
    .filter((p) => p.status === 'оплачено')
    .reduce((s, p) => s + Number(p.amount), 0);
  const debtTotal = debtors.reduce((s, d) => s + Number(d.debt_amount), 0);

  return (
    <>
      <PageHeader title="Финансы" subtitle="Платежи и задолженности" />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label="Поступило" value={formatMoney(total)} icon={Wallet} tone="mint" />
        <StatCard label="Платежей" value={payments.length} icon={CreditCard} tone="brand" />
        <StatCard
          label="Задолженность"
          value={formatMoney(debtTotal)}
          icon={AlertCircle}
          tone="amber"
        />
      </div>

      <section className="card overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-4">
          <h2 className="text-[14px] font-bold text-ink-900">Должники</h2>
        </div>
        {debtors.length === 0 ? (
          <p className="py-10 text-center text-[13px] text-ink-400">Задолженностей нет</p>
        ) : (
          <div className="table-wrap border-0 shadow-none">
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
                    <td>{d.course_title}</td>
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
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Кабинет сотрудника поддержки
// ---------------------------------------------------------------------------
function SupportDashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await supportAPI.getStats();
        if (!cancelled) setStats(res.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить сводку'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <LoadingBlock />;

  const counts = stats?.counts ?? {};

  return (
    <>
      <PageHeader
        title="Служба поддержки"
        subtitle="Обращения пользователей и сообщения об ошибках сайта"
        action={
          <button onClick={() => navigate('/app/support')} className="btn-primary">
            <LifeBuoy className="h-4 w-4" />
            Все обращения
          </button>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="stat-card">
          <div className="flex items-start justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
              Открыто
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-amber-50 text-amber-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-semibold text-ink-900">{counts.open ?? 0}</p>
          <p className="text-[11.5px] text-ink-400">ожидают ответа</p>
        </div>

        <div className="stat-card">
          <div className="flex items-start justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
              В работе
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-brand-50 text-brand-600">
              <FileText className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-semibold text-ink-900">
            {counts.in_progress ?? 0}
          </p>
          <p className="text-[11.5px] text-ink-400">взяты в работу</p>
        </div>

        <div className="stat-card">
          <div className="flex items-start justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
              Ошибки сайта
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-red-50 text-red-600">
              <AlertCircle className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-semibold text-ink-900">{counts.errors ?? 0}</p>
          <p className="text-[11.5px] text-ink-400">сообщений об ошибках</p>
        </div>

        <div className="stat-card">
          <div className="flex items-start justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
              Решено
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-mint-50 text-mint-600">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-semibold text-ink-900">
            {counts.resolved ?? 0}
          </p>
          <p className="text-[11.5px] text-ink-400">всего решено</p>
        </div>
      </div>

      <section className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[14px] font-bold text-ink-900">Требуют внимания</h2>
          <button
            onClick={() => navigate('/app/support')}
            className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-600 hover:text-brand-700"
          >
            Все обращения
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {!stats?.recent?.length ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <CheckCircle2 className="h-8 w-8 text-mint-400" />
            <p className="text-[13px] font-medium text-ink-700">Нет активных обращений</p>
            <p className="text-[12px] text-ink-400">Все вопросы обработаны</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {stats.recent.map((t: any) => (
              <li
                key={t.id}
                className="flex items-center justify-between gap-3 rounded bg-ink-50 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-ink-800">
                    №{t.id} · {t.subject}
                  </p>
                  <p className="truncate text-[11.5px] text-ink-500">
                    {t.author_name} · {t.category}
                    {t.priority === 'высокий' ? ' · высокий приоритет' : ''}
                  </p>
                </div>
                <button
                  onClick={() => navigate('/app/support')}
                  className="shrink-0 rounded bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-brand-600 hover:bg-brand-50"
                >
                  Открыть
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
