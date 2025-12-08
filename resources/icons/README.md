# Icons for 1C VS Code Extension

This directory contains custom SVG icons for the 1C VS Code extension.

## Directory Structure

- **metadata/** - Icons for 1C metadata object types
- **form-elements/** - Icons for form UI elements
- **status/** - Icons for status indicators (error, warning, info, success)

## Metadata Icons

All 1C metadata types have dedicated icons:

- `configuration.svg` - Configuration root
- `common-module.svg` - Common modules
- `subsystem.svg` - Subsystems
- `role.svg` - Security roles
- `catalog.svg` - Catalogs
- `document.svg` - Documents
- `document-journal.svg` - Document journals
- `enum.svg` - Enumerations
- `report.svg` - Reports
- `data-processor.svg` - Data processors
- `chart-of-characteristic-types.svg` - Charts of characteristic types
- `chart-of-accounts.svg` - Charts of accounts
- `chart-of-calculation-types.svg` - Charts of calculation types
- `information-register.svg` - Information registers
- `accumulation-register.svg` - Accumulation registers
- `accounting-register.svg` - Accounting registers
- `calculation-register.svg` - Calculation registers
- `business-process.svg` - Business processes
- `task.svg` - Tasks
- `external-data-source.svg` - External data sources

## Form Element Icons

Icons for form UI elements:

- `form.svg` - Form container
- `group.svg` - Group container
- `field.svg` - Input field
- `button.svg` - Button
- `table.svg` - Table/grid
- `label.svg` - Label
- `picture.svg` - Picture/image
- `chart.svg` - Chart/graph

## Status Icons

Icons for status indicators:

- `error.svg` - Error state (red)
- `warning.svg` - Warning state (yellow)
- `info.svg` - Information state (blue)
- `success.svg` - Success state (green)

## Usage

Icons are managed by the `IconProvider` class in `src/utils/iconProvider.ts`.

### Example

```typescript
import { getIconProvider } from "../utils/iconProvider";

const iconProvider = getIconProvider();

// Get metadata icon URI
const catalogIcon = iconProvider.getMetadataIconUri(MetadataType.Catalog);

// Get form element icon URI
const buttonIcon = iconProvider.getFormElementIconUri(FormElementType.Button);

// Get status icon URI
const errorIcon = iconProvider.getStatusIconUri(ValidationSeverity.Error);
```

## Icon Format

All icons are SVG format with:

- 16x16 viewBox
- `currentColor` fill for theme compatibility
- Minimal, clean design
- Scalable for different display resolutions

## Requirements

These icons fulfill requirements:

- **10.1**: Unique icons for each metadata object type
- **10.4**: SVG format for scalability across different display resolutions
