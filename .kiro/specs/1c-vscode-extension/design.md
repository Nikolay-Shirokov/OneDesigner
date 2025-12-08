# Документ проектирования

## Обзор

Расширение для VS Code предоставляет разработчикам 1С полнофункциональную среду для работы с исходниками конфигурации, воссоздавая привычный интерфейс конфигуратора 1С. Основные компоненты включают:

- **Дерево метаданных** - иерархическое представление объектов конфигурации в боковой панели
- **Палитра свойств** - универсальная панель для просмотра и редактирования свойств любых объектов
- **Редактор форм** - визуальный редактор с деревом элементов и макетом формы
- **Редактор табличных документов** - специализированный редактор для макетов отчетов
- **Конструктор запросов** - визуальный инструмент для создания запросов

Расширение полностью интегрируется с VS Code API и использует стандартные механизмы редактора для управления файлами, представлениями и жизненным циклом.

## Архитектура

### Общая структура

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
│  └─ Validation Service                                       │
├─────────────────────────────────────────────────────────────┤
│  Data Models Layer                                           │
│  ├─ Metadata Models                                          │
│  ├─ Form Models                                              │
│  └─ Configuration Models                                     │
└─────────────────────────────────────────────────────────────┘
```

### Архитектурные принципы

1. **Разделение ответственности**: Каждый компонент имеет четко определенную роль
2. **Слабая связанность**: Компоненты взаимодействуют через интерфейсы и события
3. **Расширяемость**: Архитектура позволяет добавлять новые типы редакторов и представлений
4. **Производительность**: Ленивая загрузка и кэширование для больших конфигураций

## Компоненты и интерфейсы

### 1. Extension Activation

**Ответственность**: Инициализация расширения и регистрация всех провайдеров

```typescript
interface IExtensionContext {
  activate(context: vscode.ExtensionContext): void;
  deactivate(): void;
}
```

**Основные задачи**:
- Регистрация TreeView для дерева метаданных
- Регистрация Custom Editor Providers
- Регистрация команд
- Инициализация сервисов

### 2. Metadata Tree Provider

**Ответственность**: Предоставление данных для дерева метаданных

```typescript
interface IMetadataTreeProvider extends vscode.TreeDataProvider<MetadataNode> {
  refresh(): void;
  getTreeItem(element: MetadataNode): vscode.TreeItem;
  getChildren(element?: MetadataNode): Promise<MetadataNode[]>;
}

interface MetadataNode {
  id: string;
  label: string;
  type: MetadataType;
  iconPath: vscode.ThemeIcon | string;
  collapsibleState: vscode.TreeItemCollapsibleState;
  children?: MetadataNode[];
  resourceUri?: vscode.Uri;
}
```

### 3. Configuration Parser Service

**Ответственность**: Парсинг XML-файлов конфигурации 1С

```typescript
interface IConfigurationParser {
  parseConfiguration(rootPath: string): Promise<Configuration>;
  parseMetadataObject(filePath: string): Promise<MetadataObject>;
  parseForm(filePath: string): Promise<FormDefinition>;
  parseModule(filePath: string): Promise<ModuleDefinition>;
}
```

### 4. Metadata Service

**Ответственность**: Управление метаданными конфигурации

```typescript
interface IMetadataService {
  loadConfiguration(rootPath: string): Promise<void>;
  getMetadataTree(): MetadataNode[];
  getMetadataObject(id: string): MetadataObject | undefined;
  updateMetadataObject(id: string, updates: Partial<MetadataObject>): Promise<void>;
}
```

### 5. Properties Palette Provider

**Ответственность**: Отображение и редактирование свойств объектов

```typescript
interface IPropertiesPaletteProvider {
  show(object: MetadataObject | FormElement): void;
  hide(): void;
  updateProperties(properties: PropertyDefinition[]): void;
}

interface PropertyDefinition {
  name: string;
  value: any;
  type: PropertyType;
  category: string;
  readonly: boolean;
  validator?: (value: any) => ValidationResult;
}
```

### 6. Form Editor Provider

**Ответственность**: Визуальное редактирование форм

```typescript
interface IFormEditorProvider extends vscode.CustomTextEditorProvider {
  resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    token: vscode.CancellationToken
  ): Promise<void>;
}

interface FormEditorState {
  elements: FormElement[];
  selectedElement: FormElement | null;
  layout: LayoutDefinition;
}
```

### 7. File System Watcher Service

**Ответственность**: Отслеживание изменений файлов конфигурации

```typescript
interface IFileSystemWatcher {
  watch(pattern: string): void;
  onFileChanged(handler: (uri: vscode.Uri) => void): vscode.Disposable;
  onFileCreated(handler: (uri: vscode.Uri) => void): vscode.Disposable;
  onFileDeleted(handler: (uri: vscode.Uri) => void): vscode.Disposable;
}
```

### 8. Validation Service

**Ответственность**: Валидация значений свойств и структуры конфигурации

```typescript
interface IValidationService {
  validateProperty(property: PropertyDefinition, value: any): ValidationResult;
  validateMetadataObject(object: MetadataObject): ValidationResult[];
  validateForm(form: FormDefinition): ValidationResult[];
}

interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

interface ValidationError {
  message: string;
  severity: 'error' | 'warning';
  path: string;
}
```

## Модели данных

### Configuration Model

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
  // ... другие типы метаданных
}
```

### Metadata Object Model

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
  CommonModule = 'CommonModule',
  Catalog = 'Catalog',
  Document = 'Document',
  Report = 'Report',
  // ... другие типы
}
```

### Form Model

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

enum FormElementType {
  Form = 'Form',
  Group = 'Group',
  Field = 'Field',
  Button = 'Button',
  Table = 'Table',
  // ... другие типы элементов
}
```

### Module Model

```typescript
interface ModuleDefinition {
  id: string;
  type: ModuleType;
  content: string;
  filePath: string;
}

enum ModuleType {
  ObjectModule = 'ObjectModule',
  ManagerModule = 'ManagerModule',
  FormModule = 'FormModule',
  CommonModule = 'CommonModule',
}
```

## Обработка ошибок

### Стратегия обработки ошибок

1. **Парсинг файлов**:
   - Логирование ошибок с полным контекстом (путь к файлу, строка, позиция)
   - Продолжение обработки других файлов
   - Отображение ошибок в панели Problems VS Code

2. **Валидация**:
   - Немедленная валидация при изменении свойств
   - Отображение ошибок в UI с понятными сообщениями
   - Предотвращение сохранения невалидных данных

3. **Операции с файлами**:
   - Создание резервных копий перед изменением
   - Откат изменений при ошибке
   - Уведомление пользователя о проблемах

### Error Handling Service

```typescript
interface IErrorHandler {
  handleParsingError(error: Error, context: ParsingContext): void;
  handleValidationError(error: ValidationError): void;
  handleFileOperationError(error: Error, operation: FileOperation): void;
  showErrorMessage(message: string, details?: string): void;
}

interface ParsingContext {
  filePath: string;
  line?: number;
  column?: number;
  objectType?: string;
}
```

## Стратегия тестирования

### Unit Testing

**Фреймворк**: Mocha + Chai

**Покрытие**:
- Configuration Parser Service - парсинг различных типов XML-файлов
- Metadata Service - операции с метаданными
- Validation Service - валидация свойств и структур
- Data Models - создание и манипуляция моделями

**Примеры тестов**:
```typescript
describe('ConfigurationParser', () => {
  it('should parse valid configuration XML', async () => {
    const parser = new ConfigurationParser();
    const config = await parser.parseConfiguration(testConfigPath);
    expect(config.name).to.equal('TestConfiguration');
  });

  it('should handle malformed XML gracefully', async () => {
    const parser = new ConfigurationParser();
    await expect(parser.parseConfiguration(malformedXmlPath))
      .to.be.rejectedWith('Invalid XML');
  });
});
```

### Integration Testing

**Покрытие**:
- Взаимодействие между TreeView и Metadata Service
- Синхронизация между редакторами и файловой системой
- Обновление Properties Palette при выборе объектов

### End-to-End Testing

**Фреймворк**: VS Code Extension Test Runner

**Сценарии**:
- Открытие конфигурации и отображение дерева метаданных
- Редактирование формы и сохранение изменений
- Изменение свойств объекта через палитру свойств


## Свойства корректности

*Свойство - это характеристика или поведение, которое должно выполняться во всех валидных выполнениях системы - по сути, формальное утверждение о том, что система должна делать. Свойства служат мостом между человекочитаемыми спецификациями и машинно-проверяемыми гарантиями корректности.*

### Property 1: Иерархическая структура дерева метаданных

*Для любой* загруженной конфигурации 1С, дерево метаданных должно иметь корневой узел с именем конфигурации, узел группы "Общие" и узлы для всех типов метаданных, организованные в правильной иерархии

**Validates: Requirements 1.2**

### Property 2: Полнота отображения объектов метаданных

*Для любого* типа метаданных в конфигурации, при раскрытии узла этого типа должны отображаться все объекты данного типа, найденные в файловой системе

**Validates: Requirements 1.3**

### Property 3: Контекстное меню для объектов с модулями

*Для любого* объекта метаданных, имеющего связанный файл модуля, контекстное меню должно содержать опцию "Открыть модуль" или подменю с вариантами модулей

**Validates: Requirements 2.2, 2.5**

### Property 4: Синхронизация палитры свойств с выбором

*Для любого* выбранного объекта метаданных или элемента формы, палитра свойств должна автоматически обновляться и отображать свойства выбранного объекта

**Validates: Requirements 3.2**

### Property 5: Группировка свойств по категориям

*Для любого* набора свойств объекта, отображаемых в палитре свойств, свойства должны быть сгруппированы по категориям

**Validates: Requirements 3.3**

### Property 6: Сохранение изменений свойств

*Для любого* изменения значения свойства в палитре свойств, соответствующий файл конфигурации должен быть обновлен с новым значением

**Validates: Requirements 3.4**

### Property 7: Валидация изменений свойств

*Для любого* изменения свойства, новое значение должно быть провалидировано согласно правилам конфигурации 1С перед сохранением

**Validates: Requirements 3.5**

### Property 8: Иерархическая структура элементов формы

*Для любой* формы, дерево элементов должно отображать все элементы управления, команды и реквизиты в их иерархической структуре

**Validates: Requirements 5.2**

### Property 9: Синхронизация редактора форм с палитрой свойств

*Для любого* выбранного элемента формы в дереве или на визуальном макете, палитра свойств должна обновляться для отображения свойств этого элемента

**Validates: Requirements 5.3**

### Property 10: Синхронизация изменений формы

*Для любого* изменения свойств элемента формы, визуальное представление и базовый XML-файл должны быть синхронизированы

**Validates: Requirements 5.4**

### Property 11: Синхронизация структуры формы

*Для любого* добавления или удаления элемента формы, изменения должны быть синхронизированы между деревом элементов, визуальным представлением и XML-файлом

**Validates: Requirements 5.5**

### Property 12: Корректная отрисовка табличного документа

*Для любого* табличного документа, редактор должен корректно отрисовать все ячейки, форматирование и объединенные области

**Validates: Requirements 6.2**

### Property 13: Обновление файла при изменении ячейки

*Для любого* изменения содержимого или форматирования ячейки, базовый файл табличного документа должен быть обновлен

**Validates: Requirements 6.3**

### Property 14: Корректность структуры после изменений

*Для любого* добавления или удаления строк и столбцов, структура табличного документа должна быть скорректирована корректно

**Validates: Requirements 6.4**

### Property 15: Round trip для табличного документа

*Для любого* табличного документа, сохранение и последующая загрузка должны сохранить всю информацию о форматировании и структуре

**Validates: Requirements 6.5**

### Property 16: Доступность метаданных в конструкторе запросов

*Для любой* конфигурации, конструктор запросов должен показывать все доступные таблицы и поля из метаданных

**Validates: Requirements 7.2**

### Property 17: Генерация текста запроса

*Для любого* набора таблиц и полей, добавленных в конструктор запросов, должен генерироваться корректный текст запроса на языке запросов 1С

**Validates: Requirements 7.3**

### Property 18: Синхронизация визуального и текстового представления запроса

*Для любого* запроса, изменения в визуальном представлении должны немедленно отражаться в текстовом представлении

**Validates: Requirements 7.4**

### Property 19: Round trip для запросов

*Для любого* запроса, переключение между визуальным и текстовым режимом должно сохранять эквивалентность представлений

**Validates: Requirements 7.5**

### Property 20: Корректный парсинг XML

*Для любого* валидного XML-файла конфигурации 1С, парсер должен корректно извлечь все метаданные согласно спецификации формата

**Validates: Requirements 8.1**

### Property 21: Идентификация всех типов объектов

*Для любой* конфигурации, при построении дерева метаданных должны быть корректно идентифицированы все типы объектов и их взаимосвязи

**Validates: Requirements 8.3**

### Property 22: Round trip для модулей

*Для любого* файла модуля, парсинг и сохранение должны сохранить все содержимое кода, включая комментарии и форматирование

**Validates: Requirements 8.5**

### Property 23: Уникальные иконки для типов объектов

*Для любого* типа объекта метаданных, должна отображаться уникальная иконка, соответствующая этому типу

**Validates: Requirements 10.1**

### Property 24: Вложенность дочерних элементов

*Для любого* объекта метаданных с дочерними элементами (формы, модули, реквизиты), они должны отображаться как вложенные узлы в дереве

**Validates: Requirements 10.5**

### Property 25: Информативные сообщения об ошибках

*Для любой* ошибки парсинга, должно отображаться понятное пользователю сообщение с деталями (путь к файлу, тип ошибки)

**Validates: Requirements 11.1**

### Property 26: Предотвращение потери данных

*Для любой* неудачной операции с файлом, исходный файл не должен быть изменен или поврежден

**Validates: Requirements 11.2**

### Property 27: Диагностическая информация при ошибках загрузки

*Для любой* ошибки загрузки дерева метаданных, должна предоставляться диагностическая информация о структуре конфигурации

**Validates: Requirements 11.3**

### Property 28: Объяснение недопустимых операций

*Для любой* недопустимой операции, должно отображаться четкое объяснение, почему операция не может быть выполнена

**Validates: Requirements 11.4**

### Property 29: Контекст в логах ошибок

*Для любой* ошибки, записываемой в лог, должен быть включен достаточный контекст (пути к файлам, имена объектов, тип операции)

**Validates: Requirements 11.5**


## Технологический стек

### Основные технологии

- **TypeScript 5.x** - основной язык разработки
- **VS Code Extension API** - платформа для расширения
- **Node.js 18+** - среда выполнения
- **fast-xml-parser** - парсинг XML-файлов конфигурации
- **iconv-lite** - обработка различных кодировок

### UI компоненты

- **VS Code TreeView API** - для дерева метаданных
- **VS Code Webview API** - для палитры свойств, редактора форм, конструктора запросов
- **React 18** - для сложных UI компонентов в webview
- **Monaco Editor** - для редактирования кода модулей

### Тестирование

- **Mocha** - фреймворк для unit тестов
- **Chai** - библиотека assertions
- **fast-check** - библиотека для property-based testing
- **@vscode/test-electron** - для интеграционных тестов расширения

### Инструменты разработки

- **ESLint** - линтинг кода
- **Prettier** - форматирование кода
- **Webpack** - сборка расширения
- **TypeDoc** - генерация документации

## Производительность и оптимизация

### Стратегии оптимизации

1. **Ленивая загрузка дерева метаданных**
   - Загрузка узлов только при раскрытии
   - Кэширование загруженных узлов
   - Виртуализация для больших деревьев

2. **Инкрементальный парсинг**
   - Парсинг только измененных файлов
   - Кэширование результатов парсинга
   - Использование file system watcher для отслеживания изменений

3. **Оптимизация webview**
   - Виртуализация списков в палитре свойств
   - Debouncing для обновлений UI
   - Минимизация сообщений между extension host и webview

4. **Управление памятью**
   - Освобождение ресурсов при закрытии редакторов
   - Ограничение размера кэша
   - Использование WeakMap для ссылок на объекты

### Метрики производительности

- Время загрузки конфигурации: < 2 секунды для конфигурации с 1000 объектов
- Время отклика UI: < 100 мс для большинства операций
- Потребление памяти: < 200 МБ для типичной конфигурации
- Время обновления дерева при изменении файла: < 500 мс

## Безопасность

### Меры безопасности

1. **Валидация входных данных**
   - Проверка всех XML-файлов на корректность
   - Санитизация путей к файлам
   - Валидация значений свойств

2. **Безопасность файловых операций**
   - Проверка прав доступа перед операциями
   - Создание резервных копий перед изменениями
   - Атомарные операции записи

3. **Безопасность webview**
   - Content Security Policy для webview
   - Санитизация HTML контента
   - Ограничение доступа к VS Code API

4. **Обработка ошибок**
   - Graceful degradation при ошибках
   - Предотвращение утечки чувствительной информации в логах
   - Безопасное завершение при критических ошибках

## Расширяемость

### Точки расширения

1. **Кастомные типы метаданных**
   - Регистрация новых типов объектов
   - Кастомные иконки и обработчики

2. **Кастомные редакторы**
   - Регистрация редакторов для новых типов файлов
   - Интеграция с палитрой свойств

3. **Кастомные валидаторы**
   - Регистрация валидаторов для свойств
   - Кастомные правила валидации

4. **Плагины**
   - API для сторонних расширений
   - Система событий для интеграции

### Extension API

```typescript
interface I1CExtensionAPI {
  registerMetadataType(type: MetadataTypeDefinition): void;
  registerCustomEditor(editor: CustomEditorDefinition): void;
  registerValidator(validator: ValidatorDefinition): void;
  getMetadataService(): IMetadataService;
  getConfigurationParser(): IConfigurationParser;
}
```

## Интернационализация

### Поддержка языков

- Русский (основной)
- Английский

### Стратегия локализации

- Использование VS Code i18n API
- Файлы локализации в формате JSON
- Поддержка RTL для будущих языков

## Документация

### Типы документации

1. **Пользовательская документация**
   - Руководство по началу работы
   - Описание функций
   - FAQ и troubleshooting

2. **Документация для разработчиков**
   - Архитектура системы
   - API документация
   - Руководство по расширению

3. **Inline документация**
   - JSDoc комментарии для всех публичных API
   - README для каждого модуля
   - Примеры использования

## Развертывание и распространение

### Каналы распространения

1. **VS Code Marketplace**
   - Основной канал распространения
   - Автоматические обновления
   - Метрики использования

2. **GitHub Releases**
   - Альтернативный канал
   - VSIX файлы для ручной установки

### Версионирование

- Semantic Versioning (SemVer)
- Changelog для каждой версии
- Migration guides для breaking changes

### CI/CD

- Автоматическая сборка на GitHub Actions
- Автоматическое тестирование
- Автоматическая публикация в Marketplace

## Зависимости и лицензирование

### Основные зависимости

- VS Code Engine: ^1.80.0
- TypeScript: ^5.0.0
- React: ^18.0.0
- fast-xml-parser: ^4.0.0

### Лицензия

- MIT License для основного кода
- Соблюдение лицензий всех зависимостей
- Attribution для сторонних ресурсов (иконки, и т.д.)

