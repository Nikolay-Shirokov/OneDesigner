# Руководство разработчика

## Содержание

1. [Введение](#введение)
2. [Архитектура](#архитектура)
3. [Настройка окружения](#настройка-окружения)
4. [Структура проекта](#структура-проекта)
5. [Основные компоненты](#основные-компоненты)
6. [Разработка новых функций](#разработка-новых-функций)
7. [Тестирование](#тестирование)
8. [Отладка](#отладка)
9. [Публикация](#публикация)

## Введение

Это руководство предназначено для разработчиков, желающих внести вклад в проект или создать собственные расширения на основе этого кода.

### Технологический стек

- **TypeScript 5.x** - основной язык разработки
- **VS Code Extension API** - платформа для расширения
- **Node.js 18+** - среда выполнения
- **React 18** - UI компоненты в webview
- **fast-xml-parser** - парсинг XML
- **Mocha + Chai** - unit тестирование
- **fast-check** - property-based тестирование

### Предварительные требования

- Опыт работы с TypeScript
- Знание VS Code Extension API
- Понимание структуры конфигураций 1С
- Опыт работы с Git

## Архитектура

### Общая структура

Расширение построено на основе многоуровневой архитектуры:

```
┌─────────────────────────────────────────┐
│     VS Code Extension Host              │
├─────────────────────────────────────────┤
│  Providers Layer                        │
│  - TreeView Provider                    │
│  - WebView Providers                    │
│  - Custom Editor Providers              │
├─────────────────────────────────────────┤
│  Services Layer                         │
│  - Configuration Parser                 │
│  - Metadata Service                     │
│  - Validation Service                   │
│  - Error Handler                        │
├─────────────────────────────────────────┤
│  Models Layer                           │
│  - Configuration Models                 │
│  - Metadata Models                      │
│  - Form Models                          │
└─────────────────────────────────────────┘
```

### Принципы архитектуры

1. **Разделение ответственности** - каждый компонент имеет четкую роль
2. **Слабая связанность** - компоненты взаимодействуют через интерфейсы
3. **Расширяемость** - легко добавлять новые типы редакторов
4. **Тестируемость** - все компоненты покрыты тестами

## Настройка окружения

### Клонирование репозитория

```bash
git clone https://github.com/Nikolay-Shirokov/OneDesigner.git
cd OneDesigner
```

### Установка зависимостей

```bash
npm install
```

### Рекомендуемые расширения VS Code

При открытии проекта VS Code предложит установить рекомендуемые расширения:

- **ESLint** - линтинг кода
- **Prettier** - форматирование кода
- **TypeScript and JavaScript Language Features** - поддержка TypeScript
- **Debugger for Chrome** - отладка webview

### Настройка TypeScript

Проект использует строгий режим TypeScript. Конфигурация в `tsconfig.json`:

```json
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["ES2020"],
    "sourceMap": true,
    "rootDir": "src",
    "outDir": "out"
  }
}
```

### Настройка ESLint

Правила линтинга определены в `.eslintrc.json`. Для проверки кода:

```bash
npm run lint
```

Для автоматического исправления:

```bash
npm run lint:fix
```

## Структура проекта

### Основные директории

```
src/
├── extension.ts              # Точка входа
├── constants.ts              # Константы
├── types.ts                  # Определения типов
├── services/                 # Сервисы
│   ├── ConfigurationParser.ts
│   ├── MetadataService.ts
│   ├── ValidationService.ts
│   ├── ErrorHandlerService.ts
│   └── FileSystemWatcherService.ts
├── providers/                # Провайдеры
│   ├── MetadataTreeProvider.ts
│   ├── PropertiesPaletteProvider.ts
│   ├── FormEditorProvider.ts
│   ├── SpreadsheetEditorProvider.ts
│   └── QueryBuilderProvider.ts
├── models/                   # Модели данных
│   ├── Configuration.ts
│   ├── MetadataObject.ts
│   ├── FormDefinition.ts
│   ├── ModuleDefinition.ts
│   └── QueryDefinition.ts
├── utils/                    # Утилиты
│   ├── iconProvider.ts
│   ├── performanceMonitor.ts
│   └── performanceOptimizations.ts
└── test/                     # Тесты
    ├── unit/                 # Unit тесты
    ├── property/             # Property-based тесты
    └── suite/                # Интеграционные тесты
```

### Ключевые файлы

- **extension.ts** - точка входа, регистрация провайдеров
- **package.json** - манифест расширения, команды, конфигурация
- **tsconfig.json** - конфигурация TypeScript
- **webpack.config.js** - конфигурация сборки

## Основные компоненты

### Extension Activation

Файл `extension.ts` содержит функции активации и деактивации:

```typescript
export function activate(context: vscode.ExtensionContext) {
  // Инициализация сервисов
  const metadataService = new MetadataService();
  const validationService = new ValidationService();

  // Регистрация провайдеров
  const treeProvider = new MetadataTreeProvider(metadataService);
  vscode.window.registerTreeDataProvider("1cMetadataTree", treeProvider);

  // Регистрация команд
  context.subscriptions.push(
    vscode.commands.registerCommand("1c.openModule", openModule)
  );
}

export function deactivate() {
  // Очистка ресурсов
}
```

### Metadata Service

Центральный сервис для работы с метаданными:

```typescript
export class MetadataService {
  private configuration: Configuration | null = null;
  private cache: Map<string, MetadataObject> = new Map();

  async loadConfiguration(rootPath: string): Promise<void> {
    const parser = new ConfigurationParser();
    this.configuration = await parser.parseConfiguration(rootPath);
  }

  getMetadataTree(): MetadataNode[] {
    // Построение дерева метаданных
  }

  getMetadataObject(id: string): MetadataObject | undefined {
    return this.cache.get(id);
  }
}
```

### Configuration Parser

Парсинг XML-файлов конфигурации:

```typescript
export class ConfigurationParser {
  private xmlParser: XMLParser;

  constructor() {
    this.xmlParser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
    });
  }

  async parseConfiguration(rootPath: string): Promise<Configuration> {
    const configPath = path.join(rootPath, "Configuration.xml");
    const xmlContent = await fs.readFile(configPath, "utf-8");
    const parsed = this.xmlParser.parse(xmlContent);
    return this.buildConfiguration(parsed);
  }
}
```

### Tree Provider

Провайдер для дерева метаданных:

```typescript
export class MetadataTreeProvider
  implements vscode.TreeDataProvider<MetadataNode>
{
  private _onDidChangeTreeData = new vscode.EventEmitter<
    MetadataNode | undefined
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private metadataService: MetadataService) {}

  refresh(): void {
    this._onDidChangeTreeData.fire(undefined);
  }

  getTreeItem(element: MetadataNode): vscode.TreeItem {
    return {
      label: element.label,
      iconPath: element.iconPath,
      collapsibleState: element.collapsibleState,
    };
  }

  async getChildren(element?: MetadataNode): Promise<MetadataNode[]> {
    if (!element) {
      return this.metadataService.getMetadataTree();
    }
    return element.children || [];
  }
}
```

### WebView Provider

Провайдер для webview (палитра свойств, редакторы):

```typescript
export class PropertiesPaletteProvider {
  private panel: vscode.WebviewPanel | undefined;

  show(object: MetadataObject): void {
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        "propertiesPalette",
        "Свойства",
        vscode.ViewColumn.Two,
        { enableScripts: true }
      );
    }

    this.panel.webview.html = this.getHtmlContent(object);
    this.setupMessageHandling();
  }

  private setupMessageHandling(): void {
    this.panel?.webview.onDidReceiveMessage((message) => {
      switch (message.command) {
        case "updateProperty":
          this.handlePropertyUpdate(message.data);
          break;
      }
    });
  }
}
```

## Разработка новых функций

### Добавление нового типа метаданных

1. **Добавьте тип в enum:**

```typescript
// src/types.ts
export enum MetadataType {
  // ... существующие типы
  NewType = "NewType",
}
```

2. **Создайте модель:**

```typescript
// src/models/NewTypeObject.ts
export interface NewTypeObject extends MetadataObject {
  specificProperty: string;
}
```

3. **Добавьте парсинг:**

```typescript
// src/services/ConfigurationParser.ts
private parseNewType(xmlData: any): NewTypeObject {
  return {
    id: xmlData['@_id'],
    name: xmlData.Name,
    type: MetadataType.NewType,
    specificProperty: xmlData.SpecificProperty
  };
}
```

4. **Добавьте иконку:**

Создайте SVG-файл в `resources/icons/metadata/new-type.svg`

5. **Обновите провайдер иконок:**

```typescript
// src/utils/iconProvider.ts
export function getIconForMetadataType(type: MetadataType): string {
  const icons: Record<MetadataType, string> = {
    // ... существующие
    [MetadataType.NewType]: "new-type.svg",
  };
  return path.join(
    __dirname,
    "..",
    "resources",
    "icons",
    "metadata",
    icons[type]
  );
}
```

### Добавление новой команды

1. **Зарегистрируйте команду в package.json:**

```json
{
  "contributes": {
    "commands": [
      {
        "command": "1c.myNewCommand",
        "title": "Моя новая команда",
        "category": "1C"
      }
    ]
  }
}
```

2. **Реализуйте команду:**

```typescript
// src/extension.ts
function myNewCommand() {
  vscode.window.showInformationMessage("Команда выполнена!");
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand("1c.myNewCommand", myNewCommand)
  );
}
```

### Добавление нового редактора

1. **Создайте провайдер:**

```typescript
// src/providers/MyEditorProvider.ts
export class MyEditorProvider implements vscode.CustomTextEditorProvider {
  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    token: vscode.CancellationToken
  ): Promise<void> {
    // Настройка webview
    webviewPanel.webview.options = { enableScripts: true };
    webviewPanel.webview.html = this.getHtmlContent();

    // Обработка сообщений
    this.setupMessageHandling(document, webviewPanel);
  }
}
```

2. **Зарегистрируйте редактор:**

```typescript
// src/extension.ts
export function activate(context: vscode.ExtensionContext) {
  const provider = new MyEditorProvider();
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider("1c.myEditor", provider, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );
}
```

3. **Добавьте в package.json:**

```json
{
  "contributes": {
    "customEditors": [
      {
        "viewType": "1c.myEditor",
        "displayName": "Мой редактор",
        "selector": [{ "filenamePattern": "*.myext" }]
      }
    ]
  }
}
```

## Тестирование

### Unit тесты

Используем Mocha + Chai для unit тестов:

```typescript
// src/test/unit/ConfigurationParser.test.ts
import { expect } from "chai";
import { ConfigurationParser } from "../../services/ConfigurationParser";

describe("ConfigurationParser", () => {
  let parser: ConfigurationParser;

  beforeEach(() => {
    parser = new ConfigurationParser();
  });

  it("should parse valid configuration XML", async () => {
    const config = await parser.parseConfiguration("./test-config");
    expect(config.name).to.equal("TestConfiguration");
  });

  it("should handle malformed XML gracefully", async () => {
    try {
      await parser.parseConfiguration("./invalid-config");
      expect.fail("Should have thrown an error");
    } catch (error) {
      expect(error).to.be.instanceOf(Error);
    }
  });
});
```

### Property-based тесты

Используем fast-check для property-based тестирования:

```typescript
// src/test/property/parser.property.test.ts
import * as fc from "fast-check";
import { ConfigurationParser } from "../../services/ConfigurationParser";

/**
 * Feature: 1c-vscode-extension, Property 20: Корректный парсинг XML
 * Validates: Requirements 8.1
 */
describe("Property: Корректный парсинг XML", () => {
  it("should correctly parse any valid XML configuration", () => {
    fc.assert(
      fc.property(
        fc.record({
          name: fc.string(),
          version: fc.string(),
        }),
        async (config) => {
          const xml = generateValidXML(config);
          const parser = new ConfigurationParser();
          const parsed = await parser.parseXMLString(xml);

          expect(parsed.name).to.equal(config.name);
          expect(parsed.version).to.equal(config.version);
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

### Интеграционные тесты

Тесты полных сценариев использования:

```typescript
// src/test/suite/integration.test.ts
import * as vscode from 'vscode';
import { expect } from 'chai';

describe('Integration Tests', () => {
  it('should load configuration and display tree', async () => {
    // Открываем тестовую конфигурацию
    const uri = vscode.Uri.file('./test-config');
    await vscode.commands.executeCommand('vscode.openFolder', uri);

    // Ждем загрузки
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Проверяем, что дерево загружено
    const treeView = vscode.window.createTreeView('1cMetadataTree', {
      treeDataProvider: /* ... */
    });

    expect(treeView).to.not.be.undefined;
  });
});
```

### Запуск тестов

```bash
# Все тесты
npm test

# Только unit тесты
npm run test:unit

# Только property тесты
npm run test:property

# Только интеграционные тесты
npm run test:integration

# С покрытием кода
npm run test:coverage
```

### Написание тестов

**Правила:**

1. Каждый новый компонент должен иметь unit тесты
2. Критическая логика должна иметь property-based тесты
3. Новые функции должны иметь интеграционные тесты
4. Покрытие кода должно быть > 80%

**Структура теста:**

```typescript
describe("ComponentName", () => {
  // Настройка перед всеми тестами
  before(() => {});

  // Настройка перед каждым тестом
  beforeEach(() => {});

  // Группировка связанных тестов
  describe("methodName", () => {
    it("should do something", () => {
      // Arrange
      const input = createTestData();

      // Act
      const result = component.method(input);

      // Assert
      expect(result).to.equal(expected);
    });
  });

  // Очистка после каждого теста
  afterEach(() => {});

  // Очистка после всех тестов
  after(() => {});
});
```

## Отладка

### Отладка Extension Host

1. Откройте проект в VS Code
2. Нажмите `F5` или выберите **Run → Start Debugging**
3. Откроется новое окно VS Code (Extension Development Host)
4. Установите точки останова в коде
5. Выполните действия, которые нужно отладить
6. Используйте Debug Console для просмотра переменных

### Отладка WebView

WebView работает в отдельном контексте, поэтому требует особого подхода:

1. В Extension Development Host откройте webview
2. Нажмите `Ctrl+Shift+P` и выберите **Developer: Open Webview Developer Tools**
3. Откроется Chrome DevTools для webview
4. Используйте Console, Sources, Network для отладки

### Логирование

Используйте встроенный Output Channel:

```typescript
const outputChannel = vscode.window.createOutputChannel("1C Tools");

outputChannel.appendLine("Информационное сообщение");
outputChannel.appendLine(`Значение: ${value}`);
outputChannel.show(); // Показать панель вывода
```

### Мониторинг производительности

Используйте Performance Monitor:

```typescript
import { PerformanceMonitor } from "./utils/performanceMonitor";

const monitor = new PerformanceMonitor();

monitor.start("parseConfiguration");
await parser.parseConfiguration(path);
monitor.end("parseConfiguration");

console.log(monitor.getReport());
```

### Отладка тестов

```bash
# Запуск тестов с отладкой
npm run test:debug
```

Затем в VS Code:

1. Откройте Debug panel
2. Выберите конфигурацию "Attach to Test"
3. Нажмите F5

### Типичные проблемы

**Проблема: Breakpoints не срабатывают**

- Убедитесь, что код скомпилирован (`npm run compile`)
- Проверьте, что source maps включены в tsconfig.json
- Перезапустите отладку

**Проблема: WebView не обновляется**

- Проверьте, что `enableScripts: true` в опциях webview
- Убедитесь, что Content Security Policy настроен правильно
- Проверьте Console в WebView DevTools

**Проблема: Изменения не применяются**

- Остановите отладку
- Запустите `npm run compile`
- Перезапустите отладку

## Публикация

### Подготовка к релизу

1. **Обновите версию:**

```bash
npm version patch  # 0.1.0 -> 0.1.1
npm version minor  # 0.1.0 -> 0.2.0
npm version major  # 0.1.0 -> 1.0.0
```

2. **Обновите CHANGELOG.md:**

```markdown
## [0.2.0] - 2024-01-15

### Added

- Новая функция X
- Поддержка Y

### Fixed

- Исправлена ошибка Z

### Changed

- Улучшена производительность W
```

3. **Запустите все тесты:**

```bash
npm test
npm run lint
```

4. **Создайте пакет:**

```bash
npm run package
```

Это создаст файл `1c-vscode-extension-X.Y.Z.vsix`

### Публикация в Marketplace

1. **Получите Personal Access Token:**

   - Перейдите на https://dev.azure.com
   - Создайте новый PAT с правами Marketplace

2. **Установите vsce:**

```bash
npm install -g @vscode/vsce
```

3. **Опубликуйте:**

```bash
vsce publish -p <your-token>
```

Или используйте переменную окружения:

```bash
export VSCE_PAT=<your-token>
vsce publish
```

### Публикация на GitHub

1. **Создайте тег:**

```bash
git tag v0.2.0
git push origin v0.2.0
```

2. **Создайте Release на GitHub:**
   - Перейдите в Releases
   - Нажмите "Create a new release"
   - Выберите тег
   - Добавьте описание из CHANGELOG
   - Прикрепите .vsix файл

### CI/CD

Проект использует GitHub Actions для автоматизации:

```yaml
# .github/workflows/release.yml
name: Release

on:
  push:
    tags:
      - "v*"

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
      - run: npm install
      - run: npm test
      - run: npm run package
      - uses: actions/upload-artifact@v2
        with:
          name: vsix
          path: "*.vsix"
```

### Версионирование

Проект следует Semantic Versioning (SemVer):

- **MAJOR** (1.0.0) - несовместимые изменения API
- **MINOR** (0.1.0) - новая функциональность, обратно совместимая
- **PATCH** (0.0.1) - исправления ошибок

## Лучшие практики

### Код

1. **Используйте TypeScript строго:**

   - Избегайте `any`
   - Определяйте интерфейсы для всех структур данных
   - Используйте union types вместо перечислений где возможно

2. **Следуйте принципам SOLID:**

   - Single Responsibility
   - Open/Closed
   - Liskov Substitution
   - Interface Segregation
   - Dependency Inversion

3. **Обрабатывайте ошибки:**

   - Всегда используйте try-catch для async операций
   - Логируйте ошибки с контекстом
   - Показывайте понятные сообщения пользователю

4. **Оптимизируйте производительность:**
   - Используйте кэширование
   - Ленивая загрузка данных
   - Debouncing для частых операций

### Тестирование

1. **Пишите тесты первыми (TDD):**

   - Напишите тест
   - Реализуйте минимальный код
   - Рефакторинг

2. **Тестируйте граничные случаи:**

   - Пустые входные данные
   - Очень большие данные
   - Некорректные данные

3. **Используйте моки разумно:**
   - Мокайте внешние зависимости
   - Не мокайте то, что тестируете

### Документация

1. **Комментируйте код:**

   - JSDoc для всех публичных API
   - Комментарии для сложной логики
   - TODO для будущих улучшений

2. **Обновляйте документацию:**

   - При добавлении функций
   - При изменении API
   - При исправлении ошибок

3. **Примеры использования:**
   - Добавляйте примеры в документацию
   - Создавайте демо-проекты

## Вклад в проект

### Процесс

1. Fork репозитория
2. Создайте ветку для функции (`git checkout -b feature/amazing-feature`)
3. Commit изменений (`git commit -m 'Add amazing feature'`)
4. Push в ветку (`git push origin feature/amazing-feature`)
5. Откройте Pull Request

### Требования к PR

- Все тесты должны проходить
- Код должен соответствовать стилю проекта
- Добавлена документация для новых функций
- Обновлен CHANGELOG.md
- Описание PR содержит детали изменений

### Code Review

Все PR проходят code review:

- Проверка качества кода
- Проверка тестов
- Проверка документации
- Проверка производительности

## Ресурсы

### Документация

- [VS Code Extension API](https://code.visualstudio.com/api)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser)
- [React Documentation](https://react.dev/)

### Сообщество

- [GitHub Discussions](https://github.com/Nikolay-Shirokov/OneDesigner/discussions)
- [Issue Tracker](https://github.com/Nikolay-Shirokov/OneDesigner/issues)
- Telegram: @1c_vscode_dev

### Контакты

- Email: dev@1c-tools.dev
- GitHub: @1c-tools

Спасибо за вклад в проект!
