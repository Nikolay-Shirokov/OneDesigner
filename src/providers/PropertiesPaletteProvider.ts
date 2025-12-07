import * as vscode from 'vscode';
import { MetadataObject } from '../models/MetadataObject';
import { PropertyDefinition, ValidationResult } from '../models/PropertyDefinition';
import { PropertyType } from '../types';
import { debounce } from '../utils/performanceOptimizations';

/**
 * Represents an object that can have properties displayed in the palette
 */
export type PropertyTarget = MetadataObject | FormElement;

/**
 * Form element interface (simplified for now)
 */
export interface FormElement {
  id: string;
  name: string;
  type: string;
  properties: Map<string, unknown>;
}

/**
 * Message types for webview communication
 */
enum MessageType {
  updateProperties = 'updateProperties',
  propertyChanged = 'propertyChanged',
  validationError = 'validationError',
}

/**
 * Message from extension to webview
 */
interface ExtensionMessage {
  type: MessageType;
  properties?: PropertyDefinition[];
  error?: string;
}

/**
 * Message from webview to extension
 */
interface WebviewMessage {
  type: MessageType;
  propertyName?: string;
  propertyValue?: unknown;
}

/**
 * Properties Palette Provider
 * Displays and manages property editing in a webview panel
 */
export class PropertiesPaletteProvider {
  private panel: vscode.WebviewPanel | undefined;
  private currentTarget: PropertyTarget | undefined;
  private readonly extensionUri: vscode.Uri;
  private readonly validationService: IValidationService;
  private readonly configurationParser: IConfigurationParser;
  
  // Debounced update function to batch UI updates
  private debouncedUpdate: (properties: PropertyDefinition[]) => void;

  constructor(
    extensionUri: vscode.Uri,
    validationService: IValidationService,
    configurationParser: IConfigurationParser
  ) {
    this.extensionUri = extensionUri;
    this.validationService = validationService;
    this.configurationParser = configurationParser;
    
    // Create debounced update function (150ms delay)
    this.debouncedUpdate = debounce((properties: PropertyDefinition[]) => {
      this.sendUpdateToWebview(properties);
    }, 150);
  }

  /**
   * Show the properties palette for a target object
   */
  public show(target: PropertyTarget): void {
    this.currentTarget = target;

    if (this.panel) {
      // Panel already exists, just reveal it and update content
      this.panel.reveal(vscode.ViewColumn.Two);
      this.updateProperties(this.extractProperties(target));
    } else {
      // Create new panel
      this.panel = vscode.window.createWebviewPanel(
        'propertiesPalette',
        'Properties',
        vscode.ViewColumn.Two,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [this.extensionUri],
        }
      );

      // Set HTML content
      this.panel.webview.html = this.getWebviewContent(this.panel.webview);

      // Handle messages from webview
      this.panel.webview.onDidReceiveMessage(
        (message: WebviewMessage) => this.handleWebviewMessage(message),
        undefined,
        []
      );

      // Handle panel disposal
      this.panel.onDidDispose(
        () => {
          this.panel = undefined;
        },
        undefined,
        []
      );

      // Update properties after panel is created
      this.updateProperties(this.extractProperties(target));
    }
  }

  /**
   * Hide the properties palette
   */
  public hide(): void {
    if (this.panel) {
      this.panel.dispose();
      this.panel = undefined;
    }
  }

  /**
   * Update properties displayed in the palette (debounced)
   */
  public updateProperties(properties: PropertyDefinition[]): void {
    if (!this.panel) {
      return;
    }

    // Use debounced update to batch rapid changes
    this.debouncedUpdate(properties);
  }

  /**
   * Send update message to webview (internal, non-debounced)
   */
  private sendUpdateToWebview(properties: PropertyDefinition[]): void {
    if (!this.panel) {
      return;
    }

    const message: ExtensionMessage = {
      type: MessageType.updateProperties,
      properties,
    };

    this.panel.webview.postMessage(message);
  }

  /**
   * Extract properties from a target object
   */
  private extractProperties(target: PropertyTarget): PropertyDefinition[] {
    const properties: PropertyDefinition[] = [];

    // Convert Map to PropertyDefinition array
    target.properties.forEach((value, key) => {
      properties.push({
        name: key,
        value,
        type: this.inferPropertyType(value),
        category: this.categorizeProperty(key),
        readonly: false,
      });
    });

    return properties;
  }

  /**
   * Infer property type from value
   */
  private inferPropertyType(value: unknown): PropertyType {
    if (typeof value === 'string') {
      return PropertyType.String;
    } else if (typeof value === 'number') {
      return PropertyType.Number;
    } else if (typeof value === 'boolean') {
      return PropertyType.Boolean;
    } else if (value instanceof Date) {
      return PropertyType.Date;
    } else if (Array.isArray(value)) {
      return PropertyType.Array;
    } else if (typeof value === 'object' && value !== null) {
      return PropertyType.Object;
    }
    return PropertyType.String;
  }

  /**
   * Categorize property by name
   */
  private categorizeProperty(propertyName: string): string {
    // Simple categorization based on common patterns
    const lowerName = propertyName.toLowerCase();

    if (lowerName.includes('name') || lowerName.includes('synonym')) {
      return 'General';
    } else if (lowerName.includes('data') || lowerName.includes('type')) {
      return 'Data';
    } else if (lowerName.includes('use') || lowerName.includes('enable')) {
      return 'Behavior';
    } else if (lowerName.includes('right') || lowerName.includes('access')) {
      return 'Security';
    }

    return 'Other';
  }

  /**
   * Handle messages from webview
   */
  private async handleWebviewMessage(message: WebviewMessage): Promise<void> {
    if (message.type === MessageType.propertyChanged) {
      await this.handlePropertyChange(message.propertyName!, message.propertyValue);
    }
  }

  /**
   * Handle property value change
   */
  private async handlePropertyChange(propertyName: string, newValue: unknown): Promise<void> {
    if (!this.currentTarget) {
      return;
    }

    // Find property definition
    const properties = this.extractProperties(this.currentTarget);
    const property = properties.find(p => p.name === propertyName);

    if (!property) {
      return;
    }

    // Validate new value
    const validationResult = this.validationService.validateProperty(property, newValue);

    if (!validationResult.valid) {
      // Send validation error to webview
      const message: ExtensionMessage = {
        type: MessageType.validationError,
        error: validationResult.errors.map(e => e.message).join(', '),
      };
      this.panel?.webview.postMessage(message);
      return;
    }

    // Update property value
    this.currentTarget.properties.set(propertyName, newValue);

    // Save changes to file
    await this.saveChanges(this.currentTarget);

    // Refresh properties display
    this.updateProperties(this.extractProperties(this.currentTarget));
  }

  /**
   * Save changes to configuration file
   */
  private async saveChanges(target: PropertyTarget): Promise<void> {
    try {
      if ('filePath' in target && target.filePath) {
        // For MetadataObject, save to its file
        await this.configurationParser.saveMetadataObject(target as MetadataObject);
      }
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to save changes: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Get HTML content for webview
   */
  private getWebviewContent(_webview: vscode.Webview): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Properties</title>
  <style>
    body {
      padding: 10px;
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
    }
    
    .category {
      margin-bottom: 20px;
    }
    
    .category-header {
      font-weight: bold;
      padding: 5px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      cursor: pointer;
      user-select: none;
      display: flex;
      align-items: center;
    }
    
    .category-header:hover {
      background-color: var(--vscode-list-hoverBackground);
    }
    
    .category-icon {
      margin-right: 5px;
    }
    
    .category-content {
      padding: 5px;
    }
    
    .category-content.collapsed {
      display: none;
    }
    
    .property-row {
      display: flex;
      align-items: center;
      padding: 5px;
      border-bottom: 1px solid var(--vscode-panel-border);
    }
    
    .property-name {
      flex: 0 0 40%;
      padding-right: 10px;
      font-weight: 500;
    }
    
    .property-value {
      flex: 1;
    }
    
    .property-input {
      width: 100%;
      padding: 4px;
      background-color: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
    }
    
    .property-input:focus {
      outline: 1px solid var(--vscode-focusBorder);
    }
    
    .property-input:read-only {
      opacity: 0.6;
      cursor: not-allowed;
    }
    
    .error-message {
      color: var(--vscode-errorForeground);
      padding: 10px;
      margin: 10px 0;
      background-color: var(--vscode-inputValidation-errorBackground);
      border: 1px solid var(--vscode-inputValidation-errorBorder);
    }
    
    .no-properties {
      padding: 20px;
      text-align: center;
      color: var(--vscode-descriptionForeground);
    }
  </style>
</head>
<body>
  <div id="root"></div>
  
  <script>
    const vscode = acquireVsCodeApi();
    let properties = [];
    let collapsedCategories = new Set();
    
    // Handle messages from extension
    window.addEventListener('message', event => {
      const message = event.data;
      
      switch (message.type) {
        case 'updateProperties':
          properties = message.properties || [];
          render();
          break;
        case 'validationError':
          showError(message.error);
          break;
      }
    });
    
    function render() {
      const root = document.getElementById('root');
      
      if (!properties || properties.length === 0) {
        root.innerHTML = '<div class="no-properties">No properties to display</div>';
        return;
      }
      
      // Group properties by category
      const categories = {};
      properties.forEach(prop => {
        if (!categories[prop.category]) {
          categories[prop.category] = [];
        }
        categories[prop.category].push(prop);
      });
      
      // Use document fragment for better performance
      const fragment = document.createDocumentFragment();
      
      // Render categories
      for (const [category, props] of Object.entries(categories)) {
        const isCollapsed = collapsedCategories.has(category);
        const icon = isCollapsed ? '▶' : '▼';
        
        const categoryDiv = document.createElement('div');
        categoryDiv.className = 'category';
        
        const headerDiv = document.createElement('div');
        headerDiv.className = 'category-header';
        headerDiv.onclick = () => toggleCategory(category);
        headerDiv.innerHTML = \`
          <span class="category-icon">\${icon}</span>
          <span>\${category}</span>
        \`;
        
        const contentDiv = document.createElement('div');
        contentDiv.className = \`category-content \${isCollapsed ? 'collapsed' : ''}\`;
        contentDiv.id = \`category-\${category}\`;
        
        // Render properties in this category
        props.forEach(prop => {
          const propElement = createPropertyElement(prop);
          contentDiv.appendChild(propElement);
        });
        
        categoryDiv.appendChild(headerDiv);
        categoryDiv.appendChild(contentDiv);
        fragment.appendChild(categoryDiv);
      }
      
      root.innerHTML = '';
      root.appendChild(fragment);
    }
    
    function createPropertyElement(prop) {
      const row = document.createElement('div');
      row.className = 'property-row';
      
      const nameDiv = document.createElement('div');
      nameDiv.className = 'property-name';
      nameDiv.textContent = prop.name;
      
      const valueDiv = document.createElement('div');
      valueDiv.className = 'property-value';
      
      const input = document.createElement('input');
      input.type = getInputType(prop.type);
      input.className = 'property-input';
      input.value = formatValue(prop.value);
      if (prop.readonly) {
        input.readOnly = true;
      }
      input.onchange = () => handlePropertyChange(prop.name, input.value, prop.type);
      
      valueDiv.appendChild(input);
      row.appendChild(nameDiv);
      row.appendChild(valueDiv);
      
      return row;
    }
    
    function renderProperty(prop) {
      const inputType = getInputType(prop.type);
      const readonlyAttr = prop.readonly ? 'readonly' : '';
      const value = formatValue(prop.value);
      
      return \`
        <div class="property-row">
          <div class="property-name">\${prop.name}</div>
          <div class="property-value">
            <input 
              type="\${inputType}" 
              class="property-input" 
              value="\${value}"
              \${readonlyAttr}
              onchange="handlePropertyChange('\${prop.name}', this.value, '\${prop.type}')"
            />
          </div>
        </div>
      \`;
    }
    
    function getInputType(propType) {
      switch (propType) {
        case 'Number':
          return 'number';
        case 'Boolean':
          return 'checkbox';
        case 'Date':
          return 'date';
        default:
          return 'text';
      }
    }
    
    function formatValue(value) {
      if (value === null || value === undefined) {
        return '';
      }
      if (typeof value === 'object') {
        return JSON.stringify(value);
      }
      return String(value);
    }
    
    function handlePropertyChange(propertyName, newValue, propertyType) {
      // Convert value based on type
      let convertedValue = newValue;
      
      switch (propertyType) {
        case 'Number':
          convertedValue = parseFloat(newValue);
          break;
        case 'Boolean':
          convertedValue = newValue === 'true' || newValue === true;
          break;
      }
      
      // Send message to extension
      vscode.postMessage({
        type: 'propertyChanged',
        propertyName,
        propertyValue: convertedValue
      });
    }
    
    function toggleCategory(category) {
      if (collapsedCategories.has(category)) {
        collapsedCategories.delete(category);
      } else {
        collapsedCategories.add(category);
      }
      render();
    }
    
    function showError(message) {
      const root = document.getElementById('root');
      const errorDiv = document.createElement('div');
      errorDiv.className = 'error-message';
      errorDiv.textContent = message;
      root.insertBefore(errorDiv, root.firstChild);
      
      // Remove error after 5 seconds
      setTimeout(() => {
        errorDiv.remove();
      }, 5000);
    }
  </script>
</body>
</html>`;
  }
}

/**
 * Validation service interface
 */
interface IValidationService {
  validateProperty(property: PropertyDefinition, value: unknown): ValidationResult;
}

/**
 * Configuration parser interface
 */
interface IConfigurationParser {
  saveMetadataObject(object: MetadataObject): Promise<void>;
}
