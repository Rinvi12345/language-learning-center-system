// ============================================================================
// tools/start-gui.js — запуск графического приложения DuoLanguage
//
// Что делает:
//   1. проверяет наличие собранного фронтенда (frontend/dist);
//   2. при необходимости собирает его (npm run build);
//   3. поднимает API-сервер (backend/src/index.js);
//   4. открывает интерфейс в браузере по умолчанию.
//
// Запуск: node tools/start-gui.js (из корня проекта)
// ============================================================================

const path = require('path');
const fs = require('fs');
const { spawn, exec } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BACKEND_DIR = path.join(ROOT, 'backend');
const FRONTEND_DIR = path.join(ROOT, 'frontend');
const DIST_DIR = path.join(FRONTEND_DIR, 'dist');
const ENV_PATH = path.join(BACKEND_DIR, '.env');
const SERVER_ENTRY = path.join(BACKEND_DIR, 'src', 'index.js');

const PORT = Number(process.env.PORT || readEnv('PORT', '3001'));
const URL = `http://localhost:${PORT}`;

function line(char = '=') {
  console.log(char.repeat(64));
}

function readEnv(key, fallback) {
  if (!fs.existsSync(ENV_PATH)) return fallback;
  const text = fs.readFileSync(ENV_PATH, 'utf8');
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(new RegExp('^\\s*' + key + '\\s*=\\s*(.*)$'));
    if (m) return m[1].trim();
  }
  return fallback;
}

function fail(message, hint) {
  console.log('');
  console.log('ОШИБКА: ' + message);
  if (hint) {
    console.log('');
    console.log(hint);
  }
  console.log('');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Сборка фронтенда
// ---------------------------------------------------------------------------
function buildFrontend() {
  return new Promise((resolve, reject) => {
    console.log('Сборка интерфейса (первый запуск, это займёт немного времени)...');
    console.log('');

    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

    const child = spawn(npmCmd, ['run', 'build'], {
      cwd: FRONTEND_DIR,
      stdio: 'inherit',
      shell: true
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`сборка завершилась с кодом ${code}`));
    });
  });
}

// ---------------------------------------------------------------------------
// Открытие браузера
// ---------------------------------------------------------------------------
function openBrowser(url) {
  const cmd =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;

  exec(cmd, (err) => {
    if (err) {
      console.log(`Не удалось открыть браузер автоматически. Откройте вручную: ${url}`);
    }
  });
}

// ---------------------------------------------------------------------------
// Ожидание готовности сервера
// ---------------------------------------------------------------------------
async function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return true;
    } catch {
      // сервер ещё поднимается
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

// ---------------------------------------------------------------------------
// Проверка, свободен ли порт
// ---------------------------------------------------------------------------
async function isPortBusy(url) {
  try {
    const res = await fetch(`${url}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  line();
  console.log('  DuoLanguage — языковой учебный центр');
  console.log('  Графическое приложение');
  line();
  console.log('');

  // --- Проверка файлов ---
  if (!fs.existsSync(SERVER_ENTRY)) {
    fail('не найден сервер приложения: ' + SERVER_ENTRY, 'Проверьте целостность папки проекта.');
  }
  if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
    fail('не установлены зависимости сервера.', 'Выполните: cd backend && npm install');
  }
  if (!fs.existsSync(path.join(FRONTEND_DIR, 'node_modules'))) {
    fail('не установлены зависимости интерфейса.', 'Выполните: cd frontend && npm install');
  }

  // --- Если сервер уже запущен, просто открываем браузер ---
  if (await isPortBusy(URL)) {
    console.log('Сервер уже запущен.');
    console.log(`Открываю интерфейс: ${URL}`);
    console.log('');
    openBrowser(URL);
    setTimeout(() => process.exit(0), 1500);
    return;
  }

  // --- Сборка интерфейса при необходимости ---
  if (!fs.existsSync(DIST_DIR) || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    try {
      await buildFrontend();
    } catch (err) {
      fail('не удалось собрать интерфейс: ' + err.message,
        'Проверьте, что зависимости установлены: cd frontend && npm install');
    }
  }

  // --- Запуск сервера ---
  console.log('');
  console.log(`Запуск сервера на порту ${PORT}...`);

  const server = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: BACKEND_DIR,
    stdio: 'inherit',
    env: { ...process.env, PORT: String(PORT) }
  });

  server.on('error', (err) => {
    fail('не удалось запустить сервер: ' + err.message);
  });

  server.on('close', (code) => {
    // Сервер завершился — закрываем и лаунчер
    process.exit(code ?? 0);
  });

  // --- Ждём готовности и открываем браузер ---
  const ready = await waitForServer(URL);

  console.log('');
  if (!ready) {
    console.log(`Сервер не ответил за отведённое время. Проверьте окно сервера.`);
    console.log(`Попробуйте открыть вручную: ${URL}`);
    return;
  }

  line();
  console.log('  Приложение запущено');
  console.log(`  Адрес: ${URL}`);
  line();
  console.log('');
  console.log('Интерфейс открывается в браузере.');
  console.log('Чтобы остановить приложение, закройте это окно или нажмите Ctrl+C.');
  console.log('');

  openBrowser(URL);

  // Держим процесс живым, пока работает сервер
  process.on('SIGINT', () => {
    console.log('\nОстановка сервера...');
    server.kill();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Критическая ошибка:', err.message);
  process.exit(1);
});
