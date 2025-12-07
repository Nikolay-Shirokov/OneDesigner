# Архитектура расширения

## Обзор

Расширение построено на основе многоуровневой архитектуры с четким разделением ответственности между компонентами.

## Архитектурная диаграмма

```
┌─────────────────────────────────────────────────────────────┐
│                      VS Code Extension Host                  │
├─────────────────────────────────────────────────────────────┤
│  Extension Activation & Registration                         │
│  ├─ TreeView Provider (Metadata Tree)                       │
│  ├─ WebView Provider (Properties Palette)                   │
│  ├─ Custom Editor Provider (Form Editor)                    │
│  ├─ Custom Editor Provider (Spreadsheet Editor)             │
│  └─ WebView Provider (Query Builder)                        │
├─────────────────────────────────────────────────────────────┤
│  Core Services Layer                                         │
│  ├─ Configuration Parser Service                            │
│  ├─ Metadata Service                                         │
│  ├─ File System Watcher Service                             │
│  ├─ Validation Service                                       │
│  └─ Error Handler Service                                    │
├─────────────────────────────────────────────────────────────┤
│  Data Models Layer                                           │
│  ├─ Configuration Models                                     │
│  ├─ Metadata Models                                          │
│  ├─ Form Models                                              │
│  └─ Module Models                                            │
└─────────────────────────────────────────────────────────────┘
```

## Слои архитектуры

### 1. Extension Activation Layer

**Ответственность:** Инициализация и регистрация компонентов расширения

**Компоненты:**

- `extension.ts` - точка входа
- Регистрация провайдеров
- Регистрация команд
- Управление жизненным циклом

**Взаимодействие:**

- Создает экземпляры сервисов
- Регистрирует провайдеры в VS Code API
- Подписывается на события

### 2. Providers Layer

**Ответственность:** Реализация интерфейсов VS Code API

#### MetadataTreeProvider

```typescript
interface IMetadataTreeProvider extends vscode.TreeDataProvider<MetadataNode> {
  refresh(): void;
  getTreeItem(element: MetadataNode): vscode.TreeItem;
  getChildren(element?: MetadataNode): Promise<MetadataNode[]>;
}
```

**Функции:**

- Предоставление данных для дерева метаданных
- Обработка событий выбора узлов
- Обновление дерева при изменениях

#### PropertiesPaletteProvider

```typescript
interface IPropertiesPaletteProvider {
  show(object: MetadataObject | FormElement): void;
  hide(): void;
  updateProperties(properties: PropertyDefinition[]): void;
}
```

**Функции:**

- Отображение webview с палитрой свойств
- Двусторонняя коммуникация с webview
- Обработка изменений свойств

#### FormEditorProvider

```typescript
interface IFormEditorProvider extends vscode.CustomTextEditorProvider {
  resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    token: vscode.CancellationToken
  ): Promise<void>;
}
```

**Функции:**

- Визуальное редактирование форм
- Синхронизация с XML-документом
- Интеграция с палитрой свойств

#### SpreadsheetEditorProvider

**Функции:**

- Редактирование табличных документов
- Операции с ячейками, строками, столбцами
- Сохранение форматирования

#### QueryBuilderProvider

**Функции:**

- Визуальное построение запросов
- Генерация текста запроса
- Парсинг текста в визуальное представление

### 3. Services Layer

**Ответственность:** Бизнес-логика и операции с данными

#### ConfigurationParser

```typescript
interface IConfigurationParser {
  parseConfiguration(rootPath: string): Promise<Configuration>;
  parseMetadataObject(filePath: string): Promise<MetadataObject>;
  parseForm(filePath: string): Promise<FormDefinition>;
  parseModule(filePath: string): Promise<ModuleDefinition>;
}
```

**Функции:**

- Парсинг XML-файлов конфигурации
- Обработка различных кодировок
- Обработка ошибок парсинга

**Зависимости:**

- fast-xml-parser
- iconv-lite (для кодировок)

#### MetadataService

```typescript
interface IMetadataService {
  loadConfiguration(rootPath: string): Promise<void>;
  getMetadataTree(): MetadataNode[];
  getMetadataObject(id: string): MetadataObject | undefined;
  updateMetadataObject(
    id: string,
    updates: Partial<MetadataObject>
  ): Promise<void>;
}
```

**Функции:**

- Управление метаданными конфигурации
- Кэширование загруженных данных
- Построение иерархического дерева
- Обновление объектов

**Кэширование:**

```typescript
class MetadataService {
  private cache: Map<string, MetadataObject> = new Map();
  private treeCache: MetadataNode[] | null = null;

  private invalidateCache(): void {
    this.cache.clear();
    this.treeCache = null;
  }
}
```

#### ValidationService

```typescript
interface IValidationService {
  validateProperty(property: PropertyDefinition, value: any): ValidationResult;
  validateMetadataObject(object: MetadataObject): ValidationResult[];
  validateForm(form: FormDefinition): ValidationResult[];
}
```

**Функции:**

- Валидация значений свойств
- Валидация структуры объектов
- Проверка правил 1С

**Правила валидации:**

- Уникальность имен
- Допустимые символы
- Диапазоны значений
- Обязательные поля
- Ссылочная целостность

#### FileSystemWatcherService

```typescript
interface IFileSystemWatcher {
  watch(pattern: string): void;
  onFileChanged(handler: (uri: vscode.Uri) => void): vscode.Disposable;
  onFileCreated(handler: (uri: vscode.Uri) => void): vscode.Disposable;
  onFileDeleted(handler: (uri: vscode.Uri) => void): vscode.Disposable;
}
```

**Функции:**

- Отслеживание изменений файлов
- Уведомление подписчиков
- Инкрементальное обновление

**Паттерны отслеживания:**

```typescript
const patterns = [
  "**/*.xml", // Все XML файлы
  "**/*.bsl", // Модули
  "**/Configuration.xml", // Основной файл
];
```

#### ErrorHandlerService

```typescript
interface IErrorHandler {
  handleParsingError(error: Error, context: ParsingContext): void;
  handleValidationError(error: ValidationError): void;
  handleFileOperationError(error: Error, operation: FileOperation): void;
  showErrorMessage(message: string, details?: string): void;
}
```

**Функции:**

- Централизованная обработка ошибок
- Логирование с контекстом
- Отображение ошибок пользователю
- Создание резервных копий

### 4. Models Layer

**Ответственность:** Определение структур данных

#### Configuration Model

```typescript
interface Configuration {
  name: string;
  version: string;
  rootPath: string;
  metadata: MetadataCollection;
}

interface MetadataCollection {
  commonModules: CommonModule[];
  catalogs: Catalog[];
  documents: Document[];
  reports: Report[];
  dataProcessors: DataProcessor[];
  // ... другие типы
}
```

#### MetadataObject Model

```typescript
interface MetadataObject {
  id: string;
  name: string;
  type: MetadataType;
  properties: Map<string, any>;
  modules: ModuleReference[];
  forms: FormReference[];
  filePath: string;
}

enum MetadataType {
  CommonModule = "CommonModule",
  Catalog = "Catalog",
  Document = "Document",
  // ... другие типы
}
```

#### Form Model

```typescript
interface FormDefinition {
  id: string;
  name: string;
  elements: FormElement[];
  attributes: FormAttribute[];
  commands: FormCommand[];
  filePath: string;
}

interface FormElement {
  id: string;
  type: FormElementType;
  name: string;
  properties: Map<string, any>;
  children: FormElement[];
  parent: FormElement | null;
}
```

## Потоки данных

### Загрузка конфигурации

```
User opens folder
       ↓
Extension activates
       ↓
MetadataService.loadConfiguration()
       ↓
ConfigurationParser.parseConfiguration()
       ↓
Parse Configuration.xml
       ↓
Parse metadata objects
       ↓
Build metadata tree
       ↓
Cache results
       ↓
TreeProvider.refresh()
       ↓
Display tree in UI
```

### Редактирование свойства

```
User selects object
       ↓
TreeProvider fires selection event
       ↓
PropertiesPaletteProvider.show()
       ↓
Display properties in webview
       ↓
User changes property
       ↓
Webview sends message
       ↓
ValidationService.validateProperty()
       ↓
MetadataService.updateMetadataObject()
       ↓
Update XML file
       ↓
FileSystemWatcher detects change
       ↓
TreeProvider.refresh()
```

### Редактирование формы

```
User opens form
       ↓
FormEditorProvider.resolveCustomTextEditor()
       ↓
Parse form XML
       ↓
Display in webview (tree + layout)
       ↓
User selects element
       ↓
PropertiesPaletteProvider.show()
       ↓
User changes property
       ↓
Update form model
       ↓
Update webview
       ↓
Update XML document
       ↓
Save to file
```

## Паттерны проектирования

### Observer Pattern

Используется для уведомления об изменениях:

```typescript
class MetadataService {
  private _onDidChangeMetadata = new vscode.EventEmitter<void>();
  readonly onDidChangeMetadata = this._onDidChangeMetadata.event;

  private notifyChange(): void {
    this._onDidChangeMetadata.fire();
  }
}
```

### Factory Pattern

Для создания объектов метаданных:

```typescript
class MetadataObjectFactory {
  create(type: MetadataType, data: any): MetadataObject {
    switch (type) {
      case MetadataType.Catalog:
        return new Catalog(data);
      case MetadataType.Document:
        return new Document(data);
      // ...
    }
  }
}
```

### Strategy Pattern

Для валидации разных типов свойств:

```typescript
interface ValidationStrategy {
  validate(value: any): ValidationResult;
}

class StringValidator implements ValidationStrategy {
  validate(value: any): ValidationResult {
    // Валидация строки
  }
}

class NumberValidator implements ValidationStrategy {
  validate(value: any): ValidationResult {
    // Валидация числа
  }
}
```

### Singleton Pattern

Для сервисов:

```typescript
class MetadataService {
  private static instance: MetadataService;

  static getInstance(): MetadataService {
    if (!MetadataService.instance) {
      MetadataService.instance = new MetadataService();
    }
    return MetadataService.instance;
  }
}
```

## Оптимизации производительности

### Кэширование

**Уровни кэширования:**

1. Результаты парсинга XML
2. Построенное дерево метаданных
3. Загруженные объекты метаданных

```typescript
class MetadataService {
  private parseCache = new Map<string, any>();
  private treeCache: MetadataNode[] | null = null;
  private objectCache = new Map<string, MetadataObject>();
}
```

### Ленивая загрузка

Узлы дерева загружаются только при раскрытии:

```typescript
async getChildren(element?: MetadataNode): Promise<MetadataNode[]> {
  if (!element) {
    return this.getRootNodes();
  }

  if (!element.childrenLoaded) {
    element.children = await this.loadChildren(element);
    element.childrenLoaded = true;
  }

  return element.children || [];
}
```

### Debouncing

Для частых операций обновления UI:

```typescript
private updateDebounced = debounce(() => {
  this.actualUpdate();
}, 300);
```

### Виртуализация

Для больших списков в webview используется виртуализация:

```typescript
// React компонент с виртуализацией
import { FixedSizeList } from "react-window";

<FixedSizeList height={600} itemCount={items.length} itemSize={35}>
  {Row}
</FixedSizeList>;
```

## Обработка ошибок

### Стратегия обработки

```
Error occurs
     ↓
Catch in component
     ↓
Log with context
     ↓
ErrorHandlerService.handle()
     ↓
Create backup (if file operation)
     ↓
Show user notification
     ↓
Add to Problems panel
     ↓
Continue execution (graceful degradation)
```

### Типы ошибок

1. **Parsing Errors** - ошибки парсинга XML
2. **Validation Errors** - ошибки валидации
3. **File Operation Errors** - ошибки работы с файлами
4. **Runtime Errors** - ошибки выполнения

### Логирование

```typescript
interface LogEntry {
  timestamp: Date;
  level: "info" | "warning" | "error";
  message: string;
  context: any;
  stackTrace?: string;
}
```

## Безопасность

### Content Security Policy

Для webview:

```typescript
const csp = `
  default-src 'none';
  script-src ${webview.cspSource} 'unsafe-inline';
  style-src ${webview.cspSource} 'unsafe-inline';
  img-src ${webview.cspSource} https:;
`;
```

### Валидация путей

Все пути к файлам валидируются:

```typescript
function validatePath(filePath: string): boolean {
  const normalized = path.normalize(filePath);
  return normalized.startsWith(workspaceRoot);
}
```

### Санитизация данных

Данные от пользователя санитизируются перед использованием:

```typescript
function sanitizeInput(input: string): string {
  return input.replace(/[<>]/g, "").trim();
}
```

## Расширяемость

### Extension API

Расширение предоставляет API для других расширений:

```typescript
export interface I1CExtensionAPI {
  registerMetadataType(type: MetadataTypeDefinition): void;
  registerCustomEditor(editor: CustomEditorDefinition): void;
  registerValidator(validator: ValidatorDefinition): void;
  getMetadataService(): IMetadataService;
}
```

### Точки расширения

1. Регистрация новых типов метаданных
2. Регистрация кастомных редакторов
3. Регистрация валидаторов
4. Подписка на события

## Тестирование

### Тестовая архитектура

```
Unit Tests
  ↓
Test individual components in isolation
  ↓
Mock dependencies

Property-Based Tests
  ↓
Test properties across many inputs
  ↓
Use generators for test data

Integration Tests
  ↓
Test component interactions
  ↓
Use real VS Code API
```

### Покрытие

- **Unit Tests**: > 80% покрытие кода
- **Property Tests**: Критическая логика
- **Integration Tests**: Основные сценарии

## Заключение

Архитектура расширения обеспечивает:

- **Модульность** - компоненты независимы и переиспользуемы
- **Расширяемость** - легко добавлять новые функции
- **Тестируемость** - все компоненты покрыты тестами
- **Производительность** - оптимизации для больших конфигураций
- **Надежность** - комплексная обработка ошибок
