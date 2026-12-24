# Автотест консольного приложения DuoLanguage.
# Для каждой роли запускает приложение с подготовленным вводом
# и проверяет, что нужные разделы отображаются без ошибок.

$ErrorActionPreference = 'Stop'
$backendDir = Split-Path $PSScriptRoot -Parent
$tmpDir = Join-Path $env:TEMP ("dl_tests_" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

$scenarios = @(
  @{
    Name = 'директор: все разделы'
    Inputs = @(
      '1','director','user1234',
      '1','1','','0',
      '2','1','','0',
      '3','1','','','0',
      '4','1','','0',
      '5','1','','0',
      '6','1','','0',
      '7','1','','2','','3','','4','2024-09-01','2024-12-31','','0',
      '0','0'
    )
    Expect = @('СВОДНЫЙ ОТЧЁТ ПО ЦЕНТРУ','СПИСОК ДОЛЖНИКОВ','ЗАГРУЖЕННОСТЬ ГРУПП','ПЛАТЕЖИ ЗА ПЕРИОД','Итого оплачено за период')
  },
  @{
    Name = 'менеджер: все разделы'
    Inputs = @(
      '1','manager','user1234',
      '1','1','','0',
      '2','1','','0',
      '3','1','','','0',
      '4','1','','0',
      '5','1','','0',
      '6','1','','0',
      '7','1','','2','','0',
      '0','0'
    )
    Expect = @('ГЛАВНОЕ МЕНЮ — МЕНЕДЖЕР','СПИСОК ДОЛЖНИКОВ')
  },
  @{
    Name = 'преподаватель: просмотр'
    Inputs = @(
      '1','teacher1','user1234',
      '1','1','','0',
      '2','1','','0',
      '3','1','','','0',
      '0','0'
    )
    Expect = @('ГЛАВНОЕ МЕНЮ — ПРЕПОДАВАТЕЛЬ','СПИСОК КУРСОВ','СПИСОК ГРУПП','СПИСОК СТУДЕНТОВ')
  },
  @{
    Name = 'студент: профиль'
    Inputs = @(
      '1','student1','user1234',
      '1','1','','0',
      '3','','0',
      '0','0'
    )
    Expect = @('ГЛАВНОЕ МЕНЮ — СТУДЕНТ','МОЙ ПРОФИЛЬ','Мои группы','Мои платежи')
  },
  @{
    Name = 'бухгалтер: платежи и должники'
    Inputs = @(
      '1','accountant','user1234',
      '1','1','','0',
      '2','','0',
      '0'
    )
    Expect = @('ГЛАВНОЕ МЕНЮ — БУХГАЛТЕР','ПЛАТЕЖИ','СПИСОК ДОЛЖНИКОВ')
  },
  @{
    Name = 'неверный пароль'
    Inputs = @('1','director','wrongpass','','0')
    Expect = @('Ошибка: неверный логин или пароль')
  },
  @{
    Name = 'несуществующий пользователь'
    Inputs = @('1','nobody','whatever','','0')
    Expect = @('Ошибка: неверный логин или пароль')
  }
)

$errorMarkers = @(
  'Критическая ошибка',
  'does not match function result type',
  'отсутствует в предложении FROM',
  'ERR_USE_AFTER_CLOSE',
  'UnhandledPromiseRejection',
  'is not a function',
  'ReferenceError',
  'TypeError'
)

$failed = 0
$idx = 0

foreach ($sc in $scenarios) {
  $idx++
  $inFile = Join-Path $tmpDir "in_$idx.txt"
  $outFile = Join-Path $tmpDir "out_$idx.txt"
  $errFile = Join-Path $tmpDir "err_$idx.txt"

  Set-Content -Path $inFile -Value $sc.Inputs -Encoding ascii

  $p = Start-Process -FilePath 'cmd.exe' `
        -ArgumentList "/c node src\cli\console-app.js < `"$inFile`" > `"$outFile`" 2> `"$errFile`"" `
        -WorkingDirectory $backendDir -WindowStyle Hidden -PassThru -Wait

  $out = ''
  if (Test-Path $outFile) { $out += (Get-Content $outFile -Raw -Encoding UTF8) }
  if (Test-Path $errFile) { $out += (Get-Content $errFile -Raw -Encoding UTF8) }
  if ($null -eq $out) { $out = '' }

  $missing = @($sc.Expect | Where-Object { -not $out.Contains($_) })

  $unexpected = @()
  foreach ($m in $errorMarkers) {
    if ($out.Contains($m)) { $unexpected += $m }
  }
  # «Ошибка:» допустима только в негативных сценариях
  $expectsError = @($sc.Expect | Where-Object { $_ -like 'Ошибка*' }).Count -gt 0
  if (-not $expectsError -and $out.Contains('Ошибка:')) {
    $unexpected += 'Ошибка: (в успешном сценарии)'
  }

  $ok = ($missing.Count -eq 0) -and ($unexpected.Count -eq 0)
  if (-not $ok) { $failed++ }

  if ($ok) {
    Write-Host "OK   $($sc.Name)" -ForegroundColor Green
  } else {
    Write-Host "FAIL $($sc.Name)" -ForegroundColor Red
    if ($missing.Count) { Write-Host "     нет в выводе: $($missing -join ', ')" }
    if ($unexpected.Count) { Write-Host "     неожиданные ошибки: $($unexpected -join ', ')" }
  }
}

Write-Host ''
if ($failed -eq 0) {
  Write-Host 'Все сценарии консольного приложения прошли' -ForegroundColor Green
} else {
  Write-Host "Провалено сценариев: $failed" -ForegroundColor Red
}

Remove-Item -Path $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
exit $failed
