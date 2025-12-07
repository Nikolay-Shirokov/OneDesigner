# OneDesigner

> VS Code extension for working with 1C:Enterprise configuration source files

## Features

This extension provides a comprehensive development environment for 1C:Enterprise configurations directly in VS Code:

### 🌲 Metadata Tree View

- Hierarchical view of configuration objects
- Quick navigation through configuration structure
- Automatic synchronization with file system changes

### 🎨 Properties Palette

- View and edit object properties
- Grouped by categories
- Real-time validation
- Instant file updates

### 📝 Visual Form Editor

- Dual-pane interface (tree + visual layout)
- Drag-and-drop form elements
- Synchronized with properties palette
- Direct XML editing support

### 📊 Spreadsheet Document Editor

- Visual editing of tabular documents
- Cell formatting and merged regions
- Row/column operations
- Print form templates

### 🔍 Query Builder

- Visual query construction
- Metadata-aware field selection
- Real-time query text generation
- Switch between visual and text modes

## Requirements

- VS Code 1.80.0 or higher
- 1C:Enterprise configuration source files (exported to XML format)

## Installation

### From VS Code Marketplace

1. Open VS Code
2. Go to Extensions (Ctrl+Shift+X)
3. Search for "OneDesigner"
4. Click Install

### From Source

```bash
# Clone repository
git clone https://github.com/Nikolay-Shirokov/OneDesigner.git
cd OneDesigner

# Install dependencies
npm install

# Compile
npm run compile

# Package
npm run package

# Install .vsix file in VS Code
code --install-extension 1c-vscode-extension-0.1.0.vsix
```

## Usage

1. Open a folder containing 1C configuration source files
2. The extension activates automatically when it detects `Configuration.xml`
3. Use the Metadata Tree view in the sidebar to navigate
4. Double-click objects to open them
5. Right-click for context menu options

## Development

### Setup

```bash
npm install
```

### Build

```bash
# Compile TypeScript
npm run compile

# Watch mode for development
npm run watch
```

### Testing

```bash
# Run all tests
npm test

# Compile tests
npm run compile-tests

# Watch tests
npm run watch-tests
```

### Debugging

1. Open the project in VS Code
2. Press F5 to launch Extension Development Host
3. Set breakpoints in TypeScript files
4. Debug in the Extension Development Host window

### Linting

```bash
npm run lint
```

### Package

```bash
npm run package
```

### Documentation

- [QUICKSTART.md](QUICKSTART.md) - Quick start guide
- [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) - Detailed project structure
- [SETUP.md](SETUP.md) - Setup documentation
- [CONTRIBUTING.md](CONTRIBUTING.md) - Contribution guidelines

## Project Structure

```
.
├── src/
│   ├── extension.ts          # Extension entry point
│   ├── services/             # Core services
│   ├── providers/            # VS Code providers
│   ├── models/               # Data models
│   └── test/                 # Tests
│       ├── unit/             # Unit tests
│       ├── property/         # Property-based tests
│       └── suite/            # Integration tests
├── dist/                     # Compiled extension
├── out/                      # Compiled tests
└── package.json              # Extension manifest
```

## Contributing

Contributions are welcome! Please read our contributing guidelines before submitting PRs.

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT License - see [LICENSE](LICENSE) file for details

## Documentation

### English

- [Quick Start Guide](QUICKSTART.md)
- [Project Structure](PROJECT_STRUCTURE.md)
- [Setup Guide](SETUP.md)
- [Contributing Guidelines](CONTRIBUTING.md)

### Русский (Russian)

- [README на русском](README.ru.md)
- [Руководство пользователя](docs/USER_GUIDE.ru.md)
- [Руководство разработчика](docs/DEVELOPER_GUIDE.ru.md)
- [Архитектура](docs/ARCHITECTURE.ru.md)
- [Примеры использования](docs/EXAMPLES.ru.md)

## Support

- 📖 [Documentation](https://github.com/Nikolay-Shirokov/OneDesigner/wiki)
- 🐛 [Issue Tracker](https://github.com/Nikolay-Shirokov/OneDesigner/issues)
- 💬 [Discussions](https://github.com/Nikolay-Shirokov/OneDesigner/discussions)

## Acknowledgments

Built with:

- [VS Code Extension API](https://code.visualstudio.com/api)
- [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser)
- [React](https://reactjs.org/)
- [TypeScript](https://www.typescriptlang.org/)
