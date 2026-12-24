import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LifeBuoy, X, MessageSquare, Bug, Mail } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import clsx from 'clsx';

/**
 * Плавающая кнопка поддержки.
 * Открывает небольшое меню с быстрыми действиями:
 *  - написать в поддержку (вопрос);
 *  - сообщить об ошибке сайта;
 *  - перейти к своим обращениям.
 */
export default function SupportButton() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);

  // На самой странице поддержки кнопка не нужна — она перекрывает контент
  if (location.pathname === '/app/support') return null;

  const go = (params: string) => {
    setOpen(false);
    if (isAuthenticated) {
      navigate(`/app/support${params}`);
    } else {
      // Без входа — на страницу входа, чтобы ответить было куда
      navigate(`/login?next=/app/support`);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2.5">
      {open && (
        <div className="w-[268px] overflow-hidden rounded border border-ink-100 bg-white">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-brand-600" />
              <p className="text-[13px] font-bold text-ink-900">Поддержка</p>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-ink-400 hover:bg-ink-100"
              aria-label="Закрыть"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-2">
            <button
              onClick={() => go('?new=1&category=вопрос')}
              className="flex w-full items-start gap-2.5 rounded px-3 py-2.5 text-left hover:bg-ink-50"
            >
              <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <span>
                <span className="block text-[12.5px] font-semibold text-ink-800">
                  Задать вопрос
                </span>
                <span className="block text-[11px] text-ink-500">
                  Ответим в личном кабинете
                </span>
              </span>
            </button>

            <button
              onClick={() => go('?new=1&category=ошибка')}
              className="flex w-full items-start gap-2.5 rounded px-3 py-2.5 text-left hover:bg-ink-50"
            >
              <Bug className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <span>
                <span className="block text-[12.5px] font-semibold text-ink-800">
                  Сообщить об ошибке
                </span>
                <span className="block text-[11px] text-ink-500">
                  Что-то не работает на сайте
                </span>
              </span>
            </button>

            <button
              onClick={() => go('')}
              className="flex w-full items-start gap-2.5 rounded px-3 py-2.5 text-left hover:bg-ink-50"
            >
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
              <span>
                <span className="block text-[12.5px] font-semibold text-ink-800">
                  Мои обращения
                </span>
                <span className="block text-[11px] text-ink-500">
                  Переписка и статусы
                </span>
              </span>
            </button>
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          'flex h-10 items-center gap-2 rounded px-4 text-[13px] font-medium',
          open
            ? 'bg-ink-900 text-white'
            : 'bg-brand-600 text-white hover:bg-brand-700'
        )}
        aria-label="Поддержка"
      >
        {open ? <X className="h-4 w-4" /> : <LifeBuoy className="h-4 w-4" />}
        {!open && <span className="hidden sm:inline">Поддержка</span>}
      </button>
    </div>
  );
}
