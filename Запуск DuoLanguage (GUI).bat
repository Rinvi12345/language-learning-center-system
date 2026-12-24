@echo off
rem ============================================================================
rem  DuoLanguage - графическое приложение языкового учебного центра
rem  Запускает сервер и открывает интерфейс в браузере.
rem  Внимание: "chcp" вызывается с "<nul", иначе он вычитывает stdin.
rem ============================================================================
chcp 65001 >nul <nul
setlocal
title DuoLanguage - Языковой учебный центр

set "SCRIPT_DIR=%~dp0"
set "APP_ROOT=%SCRIPT_DIR%"

rem --- Проверка Node.js ---
where node >nul 2>&1
if errorlevel 1 (
    echo.
    echo ОШИБКА: Node.js не установлен.
    echo Установите Node.js LTS с https://nodejs.org и запустите приложение снова.
    echo.
    pause
    exit /b 1
)

if not exist "%APP_ROOT%tools\start-gui.js" (
    echo.
    echo ОШИБКА: не найден файл "%APP_ROOT%tools\start-gui.js"
    echo Проверьте целостность папки проекта.
    echo.
    pause
    exit /b 1
)

rem --- Зависимости сервера ---
if not exist "%APP_ROOT%backend\node_modules" (
    echo.
    echo Установка зависимостей сервера...
    echo.
    pushd "%APP_ROOT%backend"
    call npm install --no-audit --no-fund --ignore-scripts
    if errorlevel 1 (
        popd
        echo.
        echo ОШИБКА: не удалось установить зависимости сервера.
        echo Запустите вручную: cd backend ^&^& npm install
        echo.
        pause
        exit /b 1
    )
    popd
)

rem --- Зависимости интерфейса ---
if not exist "%APP_ROOT%frontend\node_modules" (
    echo.
    echo Установка зависимостей интерфейса... Это может занять несколько минут.
    echo.
    pushd "%APP_ROOT%frontend"
    call npm install --no-audit --no-fund --ignore-scripts
    if errorlevel 1 (
        popd
        echo.
        echo ОШИБКА: не удалось установить зависимости интерфейса.
        echo Запустите вручную: cd frontend ^&^& npm install
        echo.
        pause
        exit /b 1
    )
    popd
)

rem --- Запуск приложения ---
cd /d "%APP_ROOT%"
call node tools\start-gui.js
set "APP_EXIT=%ERRORLEVEL%"

echo.
pause
endlocal & exit /b %APP_EXIT%
