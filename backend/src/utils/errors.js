// Единая обработка ошибок БД в API.
// Клиенту отдаём только контролируемые сообщения (RAISE EXCEPTION из
// процедур/триггеров — код P0001) или обобщённый текст. Детали ошибок
// PostgreSQL (синтаксис, имена полей и т.п.) остаются в логах сервера.

function sendDbError(res, err, fallback = 'Ошибка сервера') {
  if (err && err.code === 'P0001') {
    return res.status(400).json({ error: err.message });
  }
  if (err && (err.code === '22007' || err.code === '22008')) {
    return res.status(400).json({ error: 'Некорректная дата' });
  }
  if (err && err.code === '23505') {
    return res.status(400).json({ error: 'Такая запись уже существует' });
  }
  if (err && err.code === '23503') {
    return res.status(400).json({ error: 'Нарушена ссылочная целостность данных' });
  }

  console.error(err);
  return res.status(500).json({ error: fallback });
}

module.exports = { sendDbError };
