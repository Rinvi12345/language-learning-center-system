import { useState, useEffect, useCallback } from 'react';
import { CreditCard, RefreshCw, Wallet, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { paymentsAPI, errorMessage } from '../services/api';
import {
  PageHeader,
  LoadingBlock,
  EmptyState,
  Alert,
  formatMoney,
  formatDate,
} from '../components/ui';
import clsx from 'clsx';

export default function PaymentsPage() {
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await paymentsAPI.getAll();
      setPayments(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Не удалось загрузить платежи'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const paid = payments.filter((p) => p.status === 'оплачено');
  const totalPaid = paid.reduce((s, p) => s + Number(p.amount), 0);
  const pending = payments.filter((p) => p.status !== 'оплачено');
  const totalPending = pending.reduce((s, p) => s + Number(p.amount), 0);

  return (
    <>
      <PageHeader
        title="Платежи"
        subtitle="История поступлений и статусы"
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

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="stat-card">
          <div className="flex items-start justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
              Поступило
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-mint-50 text-mint-600">
              <ArrowDownRight className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-semibold text-ink-900">
            {formatMoney(totalPaid)}
          </p>
          <p className="text-[11.5px] text-ink-400">{paid.length} платежей</p>
        </div>

        <div className="stat-card">
          <div className="flex items-start justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
              Ожидает
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-amber-50 text-amber-600">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-semibold text-ink-900">
            {formatMoney(totalPending)}
          </p>
          <p className="text-[11.5px] text-ink-400">{pending.length} платежей</p>
        </div>

        <div className="stat-card">
          <div className="flex items-start justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-400">
              Всего операций
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-brand-50 text-brand-600">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-semibold text-ink-900">
            {payments.length}
          </p>
          <p className="text-[11.5px] text-ink-400">за всё время</p>
        </div>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : payments.length === 0 ? (
        <div className="card">
          <EmptyState icon={CreditCard} title="Платежей нет" />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>№</th>
                <th>Клиент</th>
                <th>Курс</th>
                <th>Сумма</th>
                <th>Дата</th>
                <th>Тип</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="font-mono text-[12px] text-ink-400">{p.id}</td>
                  <td className="font-medium text-ink-800">{p.client_name}</td>
                  <td className="text-ink-600">{p.course_title ?? '—'}</td>
                  <td className="font-semibold text-ink-900">{formatMoney(p.amount)}</td>
                  <td className="text-ink-500">{formatDate(p.payment_date)}</td>
                  <td className="text-ink-500">{p.payment_type ?? '—'}</td>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
