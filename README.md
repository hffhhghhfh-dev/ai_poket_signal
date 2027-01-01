# ai_poket_signal

AI Pocket Option Signals and Market Analysis

## Что здесь главное

`analyzer.html` — готовый анализатор в одном файле: открывается в браузере (в том числе на телефоне),
работает без сборки и без сервера. Внутри ядро расчёта, интерфейс, график, питомцы и лаборатория.

```
node src/run_tests.js   # 78 встроенных проверок ядра и клиента
node build.js           # пересобрать analyzer.html из src/
python3 tools_docx.py   # пересобрать analyzer_code.docx (весь код модулей)
```

Статусы готовности и честные ограничения — `CHECKLIST.md`, принятые решения и риски — `ASSUMPTIONS.md`.
Ключи Twelve Data вводятся в интерфейсе (⚙ Настройки → ключи) и остаются в IndexedDB этого браузера.

Файлы `index.html`, `server.js`, `analysis/`, `indicators/`, `services/` — прежнее приложение, к анализатору отношения не имеют.
