const jwt = require('jsonwebtoken');
const { pool } = require('../db');

// Секрет должен задаваться в backend/.env. Без него приложение не запускается:
// иначе токены можно было бы подделывать известным ключом.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET не задан в backend/.env');
}

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

// ---------------------------------------------------------------------------
// Загрузка актуального пользователя из БД по id из токена.
// Роль и person_id берутся из БД, а не из токена: это гарантирует, что после
// перевода гостя в студента или блокировки пользователя его права меняются
// сразу, без перелогина.
// ---------------------------------------------------------------------------
async function loadCurrentUser(token) {
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }

  const result = await pool.query(
    `SELECT u.id, u.login, u.person_id, u.is_active, r.name AS role
     FROM users u
     JOIN roles r ON u.role_id = r.id
     WHERE u.id = $1`,
    [payload.id]
  );

  if (result.rows.length === 0 || !result.rows[0].is_active) {
    return null;
  }

  const u = result.rows[0];
  return { id: u.id, login: u.login, role: u.role, person_id: u.person_id };
}

function bearerToken(req) {
  const authHeader = req.headers['authorization'];
  return authHeader && authHeader.split(' ')[1];
}

// ---------------------------------------------------------------------------
// Проверка токена.
// 401 — токена нет, он недействителен, истёк или пользователь заблокирован.
// ---------------------------------------------------------------------------
function authenticateToken(req, res, next) {
  const token = bearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Требуется аутентификация' });
  }

  loadCurrentUser(token)
    .then((user) => {
      if (!user) {
        return res.status(401).json({ error: 'Неверный или истекший токен' });
      }
      req.user = user;
      next();
    })
    .catch((err) => {
      console.error(err);
      res.status(500).json({ error: 'Ошибка сервера' });
    });
}

// ---------------------------------------------------------------------------
// Проверка ролей.
// 403 — пользователь авторизован, но прав недостаточно.
// ---------------------------------------------------------------------------
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Недостаточно прав доступа' });
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Необязательная авторизация (публичные маршруты).
// Недействительный токен не блокирует запрос — пользователь считается гостем.
// ---------------------------------------------------------------------------
function optionalAuth(req, res, next) {
  const token = bearerToken(req);
  if (!token) {
    return next();
  }

  loadCurrentUser(token)
    .then((user) => {
      if (user) req.user = user;
      next();
    })
    .catch(() => next());
}

// Генерация токена. Роль в токене оставлена для совместимости, но права
// проверяются по актуальной роли из БД (см. loadCurrentUser).
function generateToken(user) {
  return jwt.sign(
    {
      id: user.id,
      login: user.login,
      role: user.role,
      person_id: user.person_id,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

module.exports = {
  authenticateToken,
  optionalAuth,
  authorizeRoles,
  generateToken,
  JWT_SECRET,
};
