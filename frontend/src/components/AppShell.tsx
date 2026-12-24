import { useMemo, useState, type ReactNode } from 'react';
import { Routes, Route, NavLink, Navigate, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  BookOpen,
  Users,
  GraduationCap,
  UserCog,
  CreditCard,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Home,
  LifeBuoy,
  ClipboardCheck,
} from 'lucide-react';
import { useAuth, Role } from '../contexts/AuthContext';
import clsx from 'clsx';

import DashboardPage from '../pages/DashboardPage';
import ApplicationsPage from '../pages/ApplicationsPage';
import CoursesPage from '../pages/CoursesPage';
import GroupsPage from '../pages/GroupsPage';
import StudentsPage from '../pages/StudentsPage';
import TeachersPage from '../pages/TeachersPage';
import PaymentsPage from '../pages/PaymentsPage';
import ReportsPage from '../pages/ReportsPage';
import ProfilePage from '../pages/ProfilePage';
import SupportPage from '../pages/SupportPage';
import JournalPage from '../pages/JournalPage';
import SupportButton from './SupportButton';

interface NavItem {
  to: string;
  label: string;
  icon: any;
  roles: Role[];
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/app',
    label: 'Обзор',
    icon: LayoutDashboard,
    roles: [
      'директор',
      'менеджер',
      'преподаватель',
      'студент',
      'бухгалтер',
      'гость',
      'поддержка',
    ],
    end: true,
  },
  {
    to: '/app/applications',
    label: 'Заявки',
    icon: FileText,
    roles: ['директор', 'менеджер', 'гость'],
  },
  {
    to: '/app/courses',
    label: 'Курсы',
    icon: BookOpen,
    roles: ['директор', 'менеджер', 'преподаватель', 'студент', 'гость'],
  },
  {
    to: '/app/groups',
    label: 'Группы',
    icon: Users,
    roles: ['директор', 'менеджер', 'преподаватель'],
  },
  {
    to: '/app/students',
    label: 'Студенты',
    icon: GraduationCap,
    roles: ['директор', 'менеджер', 'преподаватель'],
  },
  {
    to: '/app/journal',
    label: 'Журнал',
    icon: ClipboardCheck,
    roles: ['директор', 'менеджер', 'преподаватель'],
  },
  {
    to: '/app/teachers',
    label: 'Преподаватели',
    icon: UserCog,
    roles: ['директор', 'менеджер'],
  },
  {
    to: '/app/payments',
    label: 'Платежи',
    icon: CreditCard,
    roles: ['директор', 'менеджер', 'бухгалтер', 'студент'],
  },
  {
    to: '/app/reports',
    label: 'Отчёты',
    icon: BarChart3,
    roles: ['директор', 'менеджер', 'бухгалтер'],
  },
  {
    to: '/app/support',
    label: 'Поддержка',
    icon: LifeBuoy,
    roles: ['директор', 'менеджер', 'преподаватель', 'студент', 'бухгалтер', 'гость', 'поддержка'],
  },
  {
    to: '/app/profile',
    label: 'Профиль',
    icon: Settings,
    roles: [
      'директор',
      'менеджер',
      'преподаватель',
      'студент',
      'бухгалтер',
      'гость',
      'поддержка',
    ],
  },
];

const ROLE_TITLES: Record<string, string> = {
  директор: 'Директор',
  менеджер: 'Менеджер',
  преподаватель: 'Преподаватель',
  студент: 'Студент',
  бухгалтер: 'Бухгалтер',
  гость: 'Заявитель',
  поддержка: 'Поддержка',
};

const ROLE_ACCENTS: Record<string, string> = {
  директор: 'bg-brand-100 text-brand-700',
  менеджер: 'bg-mint-100 text-mint-700',
  преподаватель: 'bg-amber-100 text-amber-700',
  студент: 'bg-ink-100 text-ink-700',
  бухгалтер: 'bg-purple-100 text-purple-700',
  гость: 'bg-slate-100 text-slate-600',
  поддержка: 'bg-teal-100 text-teal-700',
};

// ---------------------------------------------------------------------------
// Защита маршрута по роли.
// Скрыть пункт в меню недостаточно: страницу можно открыть по прямой ссылке.
// Права берём из того же NAV_ITEMS, чтобы меню и маршруты не разъезжались.
// ---------------------------------------------------------------------------
function RoleRoute({
  path,
  children,
}: {
  path: string;
  children: ReactNode;
}) {
  const { user } = useAuth();
  const role = (user?.role ?? 'гость') as Role;
  const item = NAV_ITEMS.find((i) => i.to === path);

  // Неизвестный маршрут не ограничиваем — пусть решает сам компонент.
  if (item && !item.roles.includes(role)) {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const role = (user?.role ?? 'гость') as Role;

  const navItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.roles.includes(role)),
    [role]
  );

  const currentLabel =
    navItems.find((i) =>
      i.end ? location.pathname === i.to : location.pathname.startsWith(i.to)
    )?.label ?? 'Кабинет';

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded bg-brand-600 text-white">
          <GraduationCap className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <p className="text-[14px] font-semibold text-white">
            DuoLanguage
          </p>
          <p className="text-[11px] text-white/40">личный кабинет</p>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              clsx(
                'flex items-center gap-2.5 rounded px-3 py-2 text-[13.5px] font-medium',
                isActive
                  ? 'bg-white/15 text-white'
                  : 'text-white/60 hover:bg-white/5 hover:text-white/90'
              )
            }
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-white/10 p-2">
        <div className="mb-2 rounded bg-white/5 px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white/10 text-[12px] font-bold text-white">
              {user?.login?.slice(0, 2).toUpperCase() ?? '??'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-semibold text-white">{user?.login}</p>
              <p className="text-[11px] text-white/40">{ROLE_TITLES[role] ?? role}</p>
            </div>
          </div>
        </div>

        <button
          onClick={() => navigate('/')}
          className="mb-1 flex w-full items-center gap-2.5 rounded px-3 py-2 text-[13px] font-medium text-white/50 hover:bg-white/5 hover:text-white/90"
        >
          <Home className="h-4 w-4" />
          На главную
        </button>

        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded px-3 py-2 text-[13px] font-medium text-red-300/80 hover:bg-red-500/10 hover:text-red-300"
        >
          <LogOut className="h-4 w-4" />
          Выйти
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-ink-50">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 bg-ink-950 lg:block">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-ink-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative h-full w-[260px] bg-ink-950">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded p-1.5 text-white/60 hover:bg-white/10"
              aria-label="Закрыть меню"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-ink-200 bg-white">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setMobileOpen(true)}
                className="rounded p-1.5 text-ink-500 hover:bg-ink-100 lg:hidden"
                aria-label="Открыть меню"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-1.5 text-[13px]">
                <span className="hidden text-ink-400 sm:inline">Кабинет</span>
                <ChevronRight className="hidden h-3.5 w-3.5 text-ink-300 sm:inline" />
                <span className="font-semibold text-ink-800">{currentLabel}</span>
              </div>
            </div>

            <span className={clsx('badge', ROLE_ACCENTS[role] ?? 'badge-neutral')}>
              {ROLE_TITLES[role] ?? role}
            </span>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <Routes>
              <Route index element={<DashboardPage />} />
              <Route path="applications" element={<RoleRoute path="/app/applications"><ApplicationsPage /></RoleRoute>} />
              <Route path="courses" element={<RoleRoute path="/app/courses"><CoursesPage /></RoleRoute>} />
              <Route path="groups" element={<RoleRoute path="/app/groups"><GroupsPage /></RoleRoute>} />
              <Route path="students" element={<RoleRoute path="/app/students"><StudentsPage /></RoleRoute>} />
              <Route path="journal" element={<RoleRoute path="/app/journal"><JournalPage /></RoleRoute>} />
              <Route path="teachers" element={<RoleRoute path="/app/teachers"><TeachersPage /></RoleRoute>} />
              <Route path="payments" element={<RoleRoute path="/app/payments"><PaymentsPage /></RoleRoute>} />
              <Route path="reports" element={<RoleRoute path="/app/reports"><ReportsPage /></RoleRoute>} />
              <Route path="support" element={<RoleRoute path="/app/support"><SupportPage /></RoleRoute>} />
              <Route path="profile" element={<RoleRoute path="/app/profile"><ProfilePage /></RoleRoute>} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Routes>
          </div>
        </main>
      </div>

      <SupportButton />
    </div>
  );
}
