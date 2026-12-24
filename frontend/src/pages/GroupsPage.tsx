import { useState, useEffect, useCallback } from 'react';
import { Users, RefreshCw, CalendarDays, Clock, DoorOpen, User, Mail, Phone } from 'lucide-react';
import { groupsAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  Modal,
  formatDate,
} from '../components/ui';
import clsx from 'clsx';

export default function GroupsPage() {
  const { user } = useAuth();
  const isTeacher = user?.role === 'преподаватель';

  const [groups, setGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailId, setDetailId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await groupsAPI.getAll();
      setGroups(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить группы'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title={isTeacher ? 'Мои группы' : 'Группы'}
        subtitle={
          isTeacher
            ? 'Группы, в которых вы ведёте занятия'
            : 'Расписание, преподаватели и заполненность'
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

      {loading ? (
        <LoadingBlock />
      ) : groups.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Users}
            title={isTeacher ? 'У вас пока нет групп' : 'Групп нет'}
            description={
              isTeacher
                ? 'Когда менеджер закрепит за вами группу, она появится здесь.'
                : undefined
            }
          />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>№</th>
                <th>Курс</th>
                <th>Преподаватель</th>
                <th>Расписание</th>
                <th>Каб.</th>
                <th>Начало</th>
                <th>Заполнено</th>
                <th>Статус</th>
                <th className="text-right">Студенты</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id}>
                  <td className="font-mono text-[12px] text-ink-400">{g.id}</td>
                  <td>
                    <p className="font-medium text-ink-800">{g.course_title}</p>
                    <p className="text-[11.5px] text-ink-500">
                      {g.language} · {g.level}
                    </p>
                  </td>
                  <td className="text-ink-600">{g.teacher_name ?? '—'}</td>
                  <td className="text-ink-600">{g.schedule ?? '—'}</td>
                  <td className="text-ink-600">{g.room ?? '—'}</td>
                  <td className="text-ink-500">{formatDate(g.start_date)}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] font-medium text-ink-700">
                        {g.current_students}/{g.max_students}
                      </span>
                      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-ink-100">
                        <div
                          className={clsx(
                            'h-full rounded-full',
                            g.free_places <= 0
                              ? 'bg-red-400'
                              : g.free_places <= 2
                                ? 'bg-amber-400'
                                : 'bg-mint-400'
                          )}
                          style={{
                            width: `${Math.min(
                              100,
                              (Number(g.current_students) / Number(g.max_students)) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      className={clsx(
                        'badge',
                        g.status === 'закрыт'
                          ? 'badge-neutral'
                          : g.status === 'активен'
                            ? 'badge-approved'
                            : 'badge-paid'
                      )}
                    >
                      {g.status}
                    </span>
                  </td>
                  <td className="text-right">
                    <button
                      onClick={() => setDetailId(g.id)}
                      className="btn-ghost px-2.5 py-1.5 text-[12px]"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Список
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detailId !== null && (
        <GroupDetailModal groupId={detailId} onClose={() => setDetailId(null)} />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Состав группы: карточка группы + список студентов
// ---------------------------------------------------------------------------
function GroupDetailModal({
  groupId,
  onClose,
}: {
  groupId: number;
  onClose: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await groupsAPI.getById(groupId);
        if (!cancelled) setData(res.data);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Не удалось загрузить группу'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  const group = data?.group;
  const students = data?.students ?? [];

  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-2xl"
      title={group ? group.course_title : `Группа №${groupId}`}
      description={
        group ? `${group.language} · ${group.level}` : 'Состав группы'
      }
      footer={
        <button onClick={onClose} className="btn-secondary">
          Закрыть
        </button>
      }
    >
      {loading ? (
        <LoadingBlock label="Загрузка состава группы…" />
      ) : error ? (
        <Alert>{error}</Alert>
      ) : (
        <div className="space-y-4">
          {/* Карточка группы */}
          <div className="grid grid-cols-2 gap-3 rounded bg-ink-50 p-4 text-[12.5px] sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                Преподаватель
              </p>
              <p className="mt-0.5 font-medium text-ink-800">
                {group.teacher_name ?? '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                Расписание
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 font-medium text-ink-800">
                <Clock className="h-3.5 w-3.5 text-ink-400" />
                {group.schedule ?? '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                Кабинет
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 font-medium text-ink-800">
                <DoorOpen className="h-3.5 w-3.5 text-ink-400" />
                {group.room ?? '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-400">
                Период
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 font-medium text-ink-800">
                <CalendarDays className="h-3.5 w-3.5 text-ink-400" />
                {formatDate(group.start_date)}
              </p>
            </div>
          </div>

          {/* Студенты */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[13.5px] font-bold text-ink-900">
                Студенты группы
              </h3>
              <span className="badge badge-neutral">
                {students.length} / {group.max_students}
              </span>
            </div>

            {students.length === 0 ? (
              <EmptyState
                icon={User}
                title="В группе пока нет студентов"
                description="Студенты появятся после зачисления менеджером."
              />
            ) : (
              <ul className="divide-y divide-ink-100 rounded border border-ink-100">
                {students.map((s: any) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-ink-800">
                        {s.last_name} {s.first_name}
                        {s.middle_name ? ` ${s.middle_name}` : ''}
                      </p>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-ink-500">
                        {s.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {s.phone}
                          </span>
                        )}
                        {s.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3 w-3" />
                            {s.email}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11.5px] text-ink-400">
                      с {formatDate(s.enrollment_date)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
