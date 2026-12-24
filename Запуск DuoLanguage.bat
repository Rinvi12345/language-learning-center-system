@echo off
rem ============================================================================
rem  DuoLanguage - запуск консольного приложения языкового учебного центра
rem
rem  Все проверки окружения выполняет само приложение (backend\src\cli\console-app.js),
rem  чтобы не терять ввод пользователя.
rem
rem  Важно: "chcp" вызывается с "<nul", иначе он вычитывает перенаправленный
rem  stdin, и приложение сразу получает конец ввода.
rem ============================================================================
chcp 65001 >nul <nul
setlocal
title DuoLanguage - Языковой учебный центр

set "SCRIPT_DIR=%~dp0"
set "APP_DIR=%SCRIPT_DIR%backend"

rem --- Проверка наличия Node.js ---
where node >nul 2>&1
if errorlevel 1 (
    echo.
    echo ОШИБКА: Node.js не установлен.
    echo Установите Node.js LTS с https://nodejs.org и запустите приложение снова.
    echo.
    pause
    exit /b 1
)

if not exist "%APP_DIR%\src\cli\console-app.js" (
    echo.
    echo ОШИБКА: не найден файл "%APP_DIR%\src\cli\console-app.js"
    echo Проверьте целостность папки проекта.
    echo.
    pause
    exit /b 1
)

rem --- Установка зависимостей при первом запуске ---
if not exist "%APP_DIR%\node_modules" (
    echo.
    echo Установка зависимостей... Это может занять несколько минут.
    echo.
    pushd "%APP_DIR%"
    call npm install
    if errorlevel 1 (
        popd
        echo.
        echo ОШИБКА: не удалось установить зависимости.
        echo Запустите вручную: cd backend ^&^& npm install
        echo.
        pause
        exit /b 1
    )
    popd
)

rem --- Запуск приложения ---
cd /d "%APP_DIR%"
call node src\cli\console-app.js
set "APP_EXIT=%ERRORLEVEL%"

echo.
pause
endlocal & exit /b %APP_EXIT%
