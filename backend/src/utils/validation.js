// Валидация входных данных, общая для маршрутов.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(value) {
  return EMAIL_RE.test(String(value).trim());
}

// Проверка календарной даты в формате YYYY-MM-DD (или ISO-строки с временем).
// Возвращает true, только если дата реально существует (без 31 февраля).
function isValidDate(value) {
  const str = String(value).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(str);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function isValidDateRange(start, end) {
  if (!isValidDate(start) || !isValidDate(end)) return false;
  return new Date(start) <= new Date(end);
}

module.exports = { isValidEmail, isValidDate, isValidDateRange };
