# Руководство по быстрому старту

## Требования

- Node.js 18.x или выше
- VS Code 1.80.0 или выше
- Git

## Установка

```bash
# Установить зависимости
npm install
```

## Разработка

### Запуск расширения

1. Откройте проект в VS Code
2. Нажмите `F5` для запуска Extension Development Host
3. Откроется новое окно VS Code с загруженным расширением

### Режим отслеживания

```bash
npm run watch
```

Автоматически перекомпилирует при изменении файлов.

### Отладка

- Установите точки останова в TypeScript файлах
- Нажмите `F5` для начала отладки
- Отладка происходит в окне Extension Development Host

## Тестирование

### Запуск всех тестов

```bash
npm test
```

### Отслеживание тестов

```bash
npm run watch-tests
```

### Типы тестов

- **Unit тесты**: `src/test/unit/*.test.ts`
- **Property тесты**: `src/test/property/*.property.test.ts`
- **Интеграционные тесты**: `src/test/suite/*.test.ts`

## Сборка

### Сборка для разработки

```bash
npm run compile
```

### Продакшн сборка

```bash
npm run package
```

Создаёт оптимизированный bundle в `dist/`.

## Качество кода

### Линтинг

```bash
npm run lint
```

### Автоисправление

ESLint автоматически исправляет при сохранении (настроено в `.vscode/settings.json`).

## Структура проекта

```
src/
├── extension.ts       # Точка входа
├── types.ts           # Общие типы
├── constants.ts       # Константы
├── models/            # Модели данных
├── services/          # Основные сервисы
├── providers/         # VS Code провайдеры
├── utils/             # Утилиты
└── test/              # Тесты
```

## Следующие шаги

1. Прочитайте [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) для детальной структуры
2. Прочитайте [CONTRIBUTING.md](CONTRIBUTING.md) для руководства по вкладу
3. Проверьте [SETUP.md](SETUP.md) для деталей настройки
4. Начните реализацию функций из `tasks.md`

## Полезные команды

| Команда           | Описание               |
| ----------------- | ---------------------- |
| `npm run compile` | Компиляция TypeScript  |
| `npm run watch`   | Режим отслеживания     |
| `npm test`        | Запуск всех тестов     |
| `npm run lint`    | Проверка кода          |
| `npm run package` | Сборка продакшн bundle |
| `F5`              | Отладка расширения     |

## Решение проблем

### Расширение не активируется

- Проверьте наличие `Configuration.xml` в рабочей области
- Проверьте события активации в `package.json`
- Проверьте консоль на наличие ошибок

### Тесты не проходят

- Сначала запустите `npm run compile-tests`
- Проверьте пути к тестовым файлам
- Проверьте совместимость версии VS Code

### Ошибки сборки

- Очистите директории `dist/` и `out/`
- Запустите `npm install` снова
- Проверьте версию TypeScript

## Ресурсы

- [VS Code Extension API](https://code.visualstudio.com/api)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- [Документация Mocha](https://mochajs.org/)
- [Документация fast-check](https://fast-check.dev/)
