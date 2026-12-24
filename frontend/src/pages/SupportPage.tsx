import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LifeBuoy,
  Plus,
  Send,
  Search,
  MessageSquare,
  Clock,
  CheckCircle2,
  Lock,
  Bug,
  ChevronDown,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import { supportAPI, errorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  Modal,
  Spinner,
  formatDateTime,
} from '../components/ui';
import clsx from 'clsx';

// ---------------------------------------------------------------------------
// Справочники
// ---------------------------------------------------------------------------
const CATEGORIES = [
  { value: 'вопрос', label: 'Вопрос' },
  { value: 'ошибка', label: 'Ошибка сайта' },
  { value: 'оплата', label: 'Оплата' },
  { value: 'доступ', label: 'Доступ к аккаунту' },
  { value: 'другое', label: 'Другое' },
];

const PRIORITIES = [
  { value: 'низкий', label: 'Низкий' },
  { value: 'обычный', label: 'Обычный' },
  { value: 'высокий', label: 'Высокий' },
];

const STATUS_LABELS: Record<string, string> = {
  открыто: 'Открыто',
  'в работе': 'В работе',
  решено: 'Решено',
  закрыто: 'Закрыто',
};

const STATUS_BADGES: Record<string, string> = {
  открыто: 'badge-new',
  'в работе': 'badge-paid',
  решено: 'badge-approved',
  закрыто: 'badge-neutral',
};

const CATEGORY_BADGES: Record<string, string> = {
  ошибка: 'bg-red-100 text-red-700',
  оплата: 'bg-amber-100 text-amber-700',
  доступ: 'bg-purple-100 text-purple-700',
  вопрос: 'bg-brand-100 text-brand-700',
  другое: 'bg-ink-100 text-ink-600',
};

function categoryLabel(value: string) {
  return CATEGORIES.find((a) => a.value === value)?.label ?? value;
}

interface Ticket {
  id: number;
  subject: string;
  category: string;
  priority: string;
  status: string;
  page_url: string | null;
  contact_email: string | null;
  created_at: string;
  updated_at: string;
  author_login: string | null;
  author_name: string;
  assignee_login: string | null;
  messages_count: number;
  last_message: string | null;
  last_sender_role: string | null;
}

interface Message {
  id: number;
  body: string;
  is_internal: boolean;
  created_at: string;
  sender_id: number | null;
  sender_role: string;
  sender_name: string;
  sender_login: string | null;
}

export default function SupportPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const isSupport = user?.role === 'поддержка' || user?.role === 'директор';

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [presetCategory, setPresetCategory] = useState('вопрос');

  // Открытие формы по ссылке из кнопки поддержки: ?new=1&category=ошибка
  useEffect(() => {
    if (params.get('new') === '1') {
      const cat = params.get('category');
      setPresetCategory(cat && CATEGORIES.some((a) => a.value === cat) ? cat : 'вопрос');
      setCreateOpen(true);
      // Убираем параметры из адреса, чтобы форма не открывалась повторно
      params.delete('new');
      params.delete('category');
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Выбранное обращение (для чата)
  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{ ticket: Ticket; messages: Message[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await supportAPI.getTickets(statusFilter ? { status: statusFilter } : undefined);
      setTickets(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить обращения'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 5000);
    return () => clearTimeout(t);
  }, [success]);

  // Загрузка переписки
  const openTicket = async (id: number) => {
    setActiveId(id);
    setDetailLoading(true);
    setError('');
    try {
      const res = await supportAPI.getTicket(id);
      setDetail(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось открыть обращение'));
      setActiveId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (id: number) => {
    try {
      const res = await supportAPI.getTicket(id);
      setDetail(res.data);
    } catch {
      /* тихо игнорируем, основная ошибка покажется при действии */
    }
  };

  const filtered = tickets.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${t.subject} ${t.author_name} ${t.last_message ?? ''}`.toLowerCase().includes(q);
  });

  // --- Чат ---------------------------------------------------------------
  if (activeId !== null) {
    return (
      <TicketView
        ticketId={activeId}
        detail={detail}
        loading={detailLoading}
        isSupport={isSupport}
        onBack={() => {
          setActiveId(null);
          setDetail(null);
          load();
        }}
        onRefresh={() => refreshDetail(activeId)}
        onError={setError}
        error={error}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="Поддержка"
        subtitle={
          isSupport
            ? 'Обращения пользователей и сообщения об ошибках'
            : 'Ваши обращения в службу поддержки'
        }
        action={
          <div className="flex gap-2">
            <button onClick={load} className="btn-secondary" disabled={loading}>
              <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
              Обновить
            </button>
            <button onClick={() => setCreateOpen(true)} className="btn-primary">
              <Plus className="h-4 w-4" />
              {isSupport ? 'Зафиксировать ошибку' : 'Написать в поддержку'}
            </button>
          </div>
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
          {[
            { v: '', l: 'Все' },
            { v: 'открыто', l: 'Открытые' },
            { v: 'в работе', l: 'В работе' },
            { v: 'решено', l: 'Решённые' },
            { v: 'закрыто', l: 'Закрытые' },
          ].map((f) => (
            <button
              key={f.v}
              onClick={() => setStatusFilter(f.v)}
              className={clsx(
                'rounded px-3.5 py-1.5 text-[12.5px] font-semibold transition-all',
                statusFilter === f.v
                  ? 'bg-ink-900 text-white'
                  : 'bg-white text-ink-600 hover:bg-ink-100'
              )}
            >
              {f.l}
            </button>
          ))}
        </div>

        <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по теме или автору…"
            className="input pl-10"
          />
        </div>
      </div>

      {loading ? (
        <LoadingBlock label="Загружаем обращения…" />
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={LifeBuoy}
            title={isSupport ? 'Обращений нет' : 'У вас пока нет обращений'}
            description={
              isSupport
                ? 'Новые обращения появятся здесь.'
                : 'Если что-то не работает или остались вопросы — напишите в поддержку.'
            }
            action={
              <button onClick={() => setCreateOpen(true)} className="btn-primary">
                <Plus className="h-4 w-4" />
                Создать обращение
              </button>
            }
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((t) => (
            <button
              key={t.id}
              onClick={() => openTicket(t.id)}
              className="card w-full p-4 text-left hover:border-ink-300"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-ink-400">№{t.id}</span>
                    <span className={clsx('badge', STATUS_BADGES[t.status])}>
                      {STATUS_LABELS[t.status] ?? t.status}
                    </span>
                    <span className={clsx('badge', CATEGORY_BADGES[t.category])}>
                      {t.category === 'ошибка' && <Bug className="h-3 w-3" />}
                      {categoryLabel(t.category)}
                    </span>
                    {t.priority === 'высокий' && (
                      <span className="badge badge-rejected">высокий</span>
                    )}
                  </div>

                  <p className="text-[14px] font-semibold text-ink-900">
                    {t.subject}
                  </p>

                  {t.last_message && (
                    <p className="mt-1 line-clamp-1 text-[12.5px] text-ink-500">
                      {t.last_sender_role === 'поддержка' ? 'Поддержка: ' : ''}
                      {t.last_message}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-400">
                    <span>{t.author_name}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(t.created_at)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3 w-3" />
                      {t.messages_count}
                    </span>
                    {t.assignee_login && <span>ведёт: {t.assignee_login}</span>}
                  </div>
                </div>

                <ChevronDown className="h-4 w-4 -rotate-90 text-ink-300" />
              </div>
            </button>
          ))}
        </div>
      )}

      {createOpen && (
        <CreateTicketModal
          isSupport={isSupport}
          initialCategory={presetCategory}
          onClose={() => setCreateOpen(false)}
          onDone={async (msg) => {
            setSuccess(msg);
            setCreateOpen(false);
            await load();
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Просмотр обращения и чат
// ---------------------------------------------------------------------------
function TicketView({
  ticketId,
  detail,
  loading,
  isSupport,
  onBack,
  onRefresh,
  onError,
  error,
}: {
  ticketId: number;
  detail: { ticket: Ticket; messages: Message[] } | null;
  loading: boolean;
  isSupport: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onError: (m: string) => void;
  error: string;
}) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [updating, setUpdating] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [detail?.messages.length]);

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await supportAPI.addMessage(ticketId, text.trim(), internal && isSupport);
      setText('');
      onRefresh();
    } catch (err) {
      onError(errorMessage(err, 'Не удалось отправить сообщение'));
    } finally {
      setSending(false);
    }
  };

  const changeStatus = async (status: string) => {
    setUpdating(true);
    try {
      await supportAPI.updateTicket(ticketId, { status });
      onRefresh();
    } catch (err) {
      onError(errorMessage(err, 'Не удалось изменить статус'));
    } finally {
      setUpdating(false);
    }
  };

  if (loading && !detail) return <LoadingBlock label="Открываем обращение…" />;
  if (!detail) return null;

  const { ticket, messages } = detail;

  return (
    <>
      <button
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Все обращения
      </button>

      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr] lg:items-start">
        {/* Чат */}
        <section className="card flex h-[calc(100vh-190px)] min-h-[420px] flex-col overflow-hidden lg:h-[560px]">
          <div className="shrink-0 border-b border-ink-100 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-ink-400">№{ticket.id}</span>
              <span className={clsx('badge', STATUS_BADGES[ticket.status])}>
                {STATUS_LABELS[ticket.status] ?? ticket.status}
              </span>
              <span className={clsx('badge', CATEGORY_BADGES[ticket.category])}>
                {categoryLabel(ticket.category)}
              </span>
            </div>
            <p className="mt-1.5 text-[15px] font-semibold text-ink-900">
              {ticket.subject}
            </p>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-ink-50/40 px-5 py-4">
            {messages.length === 0 && (
              <p className="py-8 text-center text-[13px] text-ink-400">Сообщений пока нет</p>
            )}

            {messages.map((m) => {
              const mine = m.sender_id === user?.id;
              const fromSupport = m.sender_role === 'поддержка';

              return (
                <div
                  key={m.id}
                  className={clsx('flex', mine ? 'justify-end' : 'justify-start')}
                >
                  <div
                    className={clsx(
                      'max-w-[78%] rounded px-4 py-2.5',
                      m.is_internal
                        ? 'border border-dashed border-amber-300 bg-amber-50'
                        : mine
                          ? 'bg-brand-600 text-white'
                          : 'border border-ink-100 bg-white'
                    )}
                  >
                    <div
                      className={clsx(
                        'mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold',
                        mine && !m.is_internal ? 'text-white/70' : 'text-ink-400'
                      )}
                    >
                      {fromSupport && !mine && (
                        <span className="rounded bg-mint-100 px-1.5 py-0.5 text-mint-700">
                          поддержка
                        </span>
                      )}
                      <span>{m.sender_name}</span>
                      {m.is_internal && (
                        <span className="inline-flex items-center gap-0.5 text-amber-700">
                          <Lock className="h-2.5 w-2.5" />
                          заметка
                        </span>
                      )}
                    </div>
                    <p
                      className={clsx(
                        'whitespace-pre-wrap text-[13px] leading-relaxed',
                        mine && !m.is_internal ? 'text-white' : 'text-ink-800'
                      )}
                    >
                      {m.body}
                    </p>
                    <p
                      className={clsx(
                        'mt-1 text-[10px]',
                        mine && !m.is_internal ? 'text-white/50' : 'text-ink-400'
                      )}
                    >
                      {formatDateTime(m.created_at)}
                    </p>
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {/* Ввод */}
          <div className="shrink-0 border-t border-ink-100 p-3">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send();
              }}
              rows={2}
              placeholder={
                ticket.status === 'закрыто' && !isSupport
                  ? 'Обращение закрыто — создайте новое'
                  : 'Напишите сообщение… (Ctrl+Enter — отправить)'
              }
              disabled={ticket.status === 'закрыто' && !isSupport}
              className="input resize-none"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              {isSupport ? (
                <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-600">
                  <input
                    type="checkbox"
                    checked={internal}
                    onChange={(e) => setInternal(e.target.checked)}
                    className="h-3.5 w-3.5 accent-amber-500"
                  />
                  Внутренняя заметка (не видна клиенту)
                </label>
              ) : (
                <span />
              )}

              <button
                onClick={send}
                disabled={sending || !text.trim() || (ticket.status === 'закрыто' && !isSupport)}
                className="btn-primary px-4 py-2 text-[13px]"
              >
                {sending ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                Отправить
              </button>
            </div>
          </div>
        </section>

        {/* Боковая панель */}
        <aside className="space-y-3">
          <div className="card p-5">
            <h3 className="mb-3 text-[13px] font-bold text-ink-900">Информация</h3>
            <dl className="space-y-2 text-[12.5px]">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-500">Автор</dt>
                <dd className="text-right font-medium text-ink-800">{ticket.author_name}</dd>
              </div>
              {ticket.contact_email && (
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Email</dt>
                  <dd className="truncate text-right font-medium text-ink-800">
                    {ticket.contact_email}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-ink-500">Создано</dt>
                <dd className="text-right text-ink-700">{formatDateTime(ticket.created_at)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-500">Приоритет</dt>
                <dd className="text-right text-ink-700">{ticket.priority}</dd>
              </div>
              {ticket.assignee_login && (
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Ведёт</dt>
                  <dd className="text-right text-ink-700">{ticket.assignee_login}</dd>
                </div>
              )}
            </dl>

            {ticket.page_url && (
              <div className="mt-3 rounded bg-red-50 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-red-600">
                  Страница с ошибкой
                </p>
                <p className="mt-0.5 break-all font-mono text-[11.5px] text-red-800">
                  {ticket.page_url}
                </p>
              </div>
            )}
          </div>

          {isSupport && (
            <div className="card p-5">
              <h3 className="mb-3 text-[13px] font-bold text-ink-900">Статус обращения</h3>
              <div className="space-y-1.5">
                {(['открыто', 'в работе', 'решено', 'закрыто'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => changeStatus(s)}
                    disabled={updating || ticket.status === s}
                    className={clsx(
                      'flex w-full items-center justify-between rounded px-3 py-2 text-[12.5px] font-medium transition-all',
                      ticket.status === s
                        ? 'bg-ink-900 text-white'
                        : 'bg-ink-50 text-ink-600 hover:bg-ink-100'
                    )}
                  >
                    {STATUS_LABELS[s]}
                    {ticket.status === s && <CheckCircle2 className="h-3.5 w-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Создание обращения
// ---------------------------------------------------------------------------
function CreateTicketModal({
  isSupport,
  initialCategory = 'вопрос',
  onClose,
  onDone,
}: {
  isSupport: boolean;
  initialCategory?: string;
  onClose: () => void;
  onDone: (msg: string) => Promise<void>;
}) {
  const [form, setForm] = useState({
    subject: '',
    message: '',
    category: initialCategory,
    priority: 'обычный',
    page_url: '',
    contact_email: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (!form.subject.trim()) {
      setError('Укажите тему обращения');
      return;
    }
    if (!form.message.trim()) {
      setError('Опишите проблему или вопрос');
      return;
    }

    setBusy(true);
    try {
      await supportAPI.createTicket({
        subject: form.subject.trim(),
        message: form.message.trim(),
        category: form.category,
        priority: form.priority,
        page_url: form.page_url.trim() || undefined,
        contact_email: form.contact_email.trim() || undefined,
      });
      await onDone('Обращение создано. Поддержка ответит в ближайшее время.');
    } catch (err) {
      setError(errorMessage(err, 'Не удалось создать обращение'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={isSupport ? 'Зафиксировать ошибку' : 'Новое обращение'}
      description={
        isSupport
          ? 'Внутренняя регистрация проблемы для отслеживания'
          : 'Опишите ситуацию — мы ответим в этом же обращении'
      }
      footer={
        <>
          <button onClick={onClose} className="btn-ghost" disabled={busy}>
            Отмена
          </button>
          <button onClick={submit} className="btn-primary" disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            Отправить
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label">Тема</label>
          <input
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            className="input"
            placeholder="Кратко: что случилось"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Категория</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="input"
            >
              {CATEGORIES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Приоритет</label>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="input"
            >
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Описание</label>
          <textarea
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            rows={4}
            className="input resize-none"
            placeholder="Что вы делали, что ожидали и что произошло"
          />
        </div>

        {form.category === 'ошибка' && (
          <div>
            <label className="label">Страница с ошибкой</label>
            <input
              value={form.page_url}
              onChange={(e) => setForm({ ...form, page_url: e.target.value })}
              className="input font-mono text-[12.5px]"
              placeholder="/app/payments"
            />
            <p className="mt-1 text-[11.5px] text-ink-400">
              Помогает быстрее найти проблему
            </p>
          </div>
        )}

        <div>
          <label className="label">Email для ответа (если не авторизованы)</label>
          <input
            type="email"
            value={form.contact_email}
            onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
            className="input"
            placeholder="you@example.com"
          />
        </div>

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
