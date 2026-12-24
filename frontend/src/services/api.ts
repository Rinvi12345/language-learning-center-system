import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Сбрасываем сессию только при 401 — токен отсутствует или недействителен.
    // 403 означает «недостаточно прав»: сессия валидна, разлогинивать нельзя,
    // иначе любая попытка открыть недоступный раздел выбрасывает из кабинета.
    if (error.response?.status === 401) {
      const hadToken = !!localStorage.getItem('token');
      if (hadToken) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.dispatchEvent(new Event('auth:expired'));
      }
    }
    return Promise.reject(error);
  }
);

/** Достаёт понятное сообщение об ошибке из ответа сервера */
export function errorMessage(error: any, fallback = 'Что-то пошло не так'): string {
  return (
    error?.response?.data?.error ||
    error?.response?.data?.message ||
    error?.message ||
    fallback
  );
}

// ---------------------------------------------------------------------------
// Авторизация
// ---------------------------------------------------------------------------
export const authAPI = {
  login: (login: string, password: string) => api.post('/auth/login', { login, password }),
  register: (data: {
    login: string;
    password: string;
    last_name: string;
    first_name: string;
    middle_name?: string;
    phone: string;
    email?: string;
    course_id: number;
  }) => api.post('/auth/register', data),
  me: () => api.get('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post('/auth/change-password', { currentPassword, newPassword }),
};

// ---------------------------------------------------------------------------
// Курсы (публичный каталог)
// ---------------------------------------------------------------------------
export const coursesAPI = {
  getAll: (params?: {
    language?: string;
    level?: string;
    minPrice?: string;
    maxPrice?: string;
    search?: string;
    all?: string;
  }) => api.get('/courses', { params }),
  getMeta: () => api.get('/courses/meta'),
  getById: (id: number | string) => api.get(`/courses/${id}`),
  create: (data: any) => api.post('/courses', data),
  update: (id: number | string, data: any) => api.put(`/courses/${id}`, data),
  delete: (id: number | string) => api.delete(`/courses/${id}`),
  setEnrollment: (id: number | string, open: boolean) =>
    api.patch(`/courses/${id}/enrollment`, { enrollment_open: open }),
};

// ---------------------------------------------------------------------------
// Заявки
// ---------------------------------------------------------------------------
export const applicationsAPI = {
  getMy: () => api.get('/applications/my'),
  getAll: (params?: { status?: string }) => api.get('/applications', { params }),
  create: (data: { course_id: number; phone?: string; email?: string; full_name?: string }) =>
    api.post('/applications', data),
};

// ---------------------------------------------------------------------------
// Менеджер: обработка заявок
// ---------------------------------------------------------------------------
export const managerAPI = {
  getApplications: (params?: { status?: string }) =>
    api.get('/manager/applications', { params }),
  confirmPayment: (id: number, data?: { payment_type?: string; receipt_number?: string }) =>
    api.post(`/manager/applications/${id}/confirm-payment`, data ?? {}),
  convert: (id: number, groupId?: number | null) =>
    api.post(`/manager/applications/${id}/convert`, { group_id: groupId ?? null }),
  reject: (id: number, comment?: string) =>
    api.post(`/manager/applications/${id}/reject`, { comment }),
  setStatus: (id: number, status: string, comment?: string) =>
    api.post(`/manager/applications/${id}/status`, { status, comment }),
  getGroupsForApplication: (id: number) =>
    api.get(`/manager/groups-for-application/${id}`),
  getStudents: () => api.get('/manager/students'),
  enroll: (data: { client_id: number; group_id: number }) =>
    api.post('/manager/enroll', data),
  expel: (data: { client_id: number; group_id: number }) =>
    api.post('/manager/expel', data),
};

// ---------------------------------------------------------------------------
// Группы
// ---------------------------------------------------------------------------
export const groupsAPI = {
  getAll: (params?: any) => api.get('/groups', { params }),
  getById: (id: number | string) => api.get(`/groups/${id}`),
  create: (data: any) => api.post('/groups', data),
  update: (id: number | string, data: any) => api.put(`/groups/${id}`, data),
  delete: (id: number | string) => api.delete(`/groups/${id}`),
};

// ---------------------------------------------------------------------------
// Студенты
// ---------------------------------------------------------------------------
export const studentsAPI = {
  getAll: (params?: any) => api.get('/students', { params }),
  getById: (id: number | string) => api.get(`/students/${id}`),
  getMy: () => api.get('/students/my'),
  create: (data: any) => api.post('/students', data),
  update: (id: number | string, data: any) => api.put(`/students/${id}`, data),
};

// ---------------------------------------------------------------------------
// Преподаватели
// ---------------------------------------------------------------------------
export const teachersAPI = {
  getAll: () => api.get('/teachers'),
  getById: (id: number | string) => api.get(`/teachers/${id}`),
  update: (id: number | string, data: any) => api.put(`/teachers/${id}`, data),
  getPositions: () => api.get('/teachers/positions'),
};

// ---------------------------------------------------------------------------
// Платежи
// ---------------------------------------------------------------------------
export const paymentsAPI = {
  getAll: (params?: any) => api.get('/payments', { params }),
  create: (data: any) => api.post('/payments', data),
  getDebt: (clientId: number | string) => api.get(`/payments/debt/${clientId}`),
};

// ---------------------------------------------------------------------------
// Директор / отчёты
// ---------------------------------------------------------------------------
export const directorAPI = {
  getDashboard: () => api.get('/director/dashboard'),
  getSummary: (start_date: string, end_date: string) =>
    api.get('/director/report/summary', { params: { start_date, end_date } }),
  getSchedule: () => api.get('/director/report/schedule'),
  getPerformance: (params?: any) => api.get('/director/report/performance', { params }),
  getDebtors: () => api.get('/director/report/debtors'),
  getOccupancy: () => api.get('/director/report/occupancy'),
};

export const reportsAPI = {
  getSchedule: () => api.get('/reports/schedule'),
  getPerformance: (params?: any) => api.get('/reports/performance', { params }),
  getDebtors: () => api.get('/reports/debtors'),
  getOccupancy: () => api.get('/reports/occupancy'),
  getPaymentsByPeriod: (start_date: string, end_date: string) =>
    api.get('/reports/payments-by-period', { params: { start_date, end_date } }),
  getTeachersByLanguage: (language: string) =>
    api.get('/reports/teachers-by-language', { params: { language } }),
  searchStudents: (params?: any) => api.get('/reports/students-search', { params }),
};

// ---------------------------------------------------------------------------
// Поддержка
// ---------------------------------------------------------------------------
export const supportAPI = {
  createTicket: (data: {
    subject: string;
    message: string;
    category?: string;
    priority?: string;
    page_url?: string;
    contact_email?: string;
  }) => api.post('/support/tickets', data),
  getTickets: (params?: { status?: string; category?: string; scope?: string }) =>
    api.get('/support/tickets', { params }),
  getTicket: (id: number | string) => api.get(`/support/tickets/${id}`),
  addMessage: (id: number | string, body: string, isInternal?: boolean) =>
    api.post(`/support/tickets/${id}/messages`, { body, is_internal: isInternal ?? false }),
  updateTicket: (id: number | string, data: { status?: string; priority?: string }) =>
    api.patch(`/support/tickets/${id}`, data),
  getStats: () => api.get('/support/stats'),
};

// ---------------------------------------------------------------------------
// Журнал занятий: посещаемость и оценки
// ---------------------------------------------------------------------------
export const journalAPI = {
  getGroups: () => api.get('/journal/groups'),
  getGroup: (id: number | string) => api.get(`/journal/groups/${id}`),
  markAttendance: (
    groupId: number | string,
    data: { enrollment_id: number; lesson_date: string; attended: boolean }
  ) => api.post(`/journal/groups/${groupId}/attendance`, data),
  addGrade: (
    groupId: number | string,
    data: {
      enrollment_id: number;
      grade_type: string;
      grade_value: string;
      lesson_date?: string | null;
      comment?: string | null;
    }
  ) => api.post(`/journal/groups/${groupId}/grades`, data),
  deleteGrade: (id: number | string) => api.delete(`/journal/grades/${id}`),
};

export default api;
