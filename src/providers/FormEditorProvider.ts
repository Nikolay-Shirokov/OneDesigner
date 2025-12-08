import * as vscode from 'vscode';
import { FormDefinition, FormElement } from '../models/FormDefinition';
import { ConfigurationParser } from '../services/ConfigurationParser';
import { PropertiesPaletteProvider } from './PropertiesPaletteProvider';
import { debounce } from '../utils/performanceOptimizations';

/**
 * Message types for webview communication
 */
enum MessageType {
  updateForm = 'updateForm',
  elementSelected = 'elementSelected',
  elementUpdated = 'elementUpdated',
  elementAdded = 'elementAdded',
  elementDeleted = 'elementDeleted',
  propertyChanged = 'propertyChanged',
  error = 'error',
}

/**
 * Message from extension to webview
 */
interface ExtensionMessage {
  type: MessageType;
  form?: FormDefinition;
  error?: string;
}

/**
 * Message from webview to extension
 */
interface WebviewMessage {
  type: MessageType;
  elementId?: string;
  element?: FormElement;
  parentId?: string;
  propertyName?: string;
  propertyValue?: unknown;
}

/**
 * Form Editor Provider
 * Provides visual editing for 1C forms
 */
export class FormEditorProvider implements vscode.CustomTextEditorProvider {
  private readonly configurationParser: ConfigurationParser;
  private readonly propertiesPalette: PropertiesPaletteProvider;
  private readonly extensionUri: vscode.Uri;
  
  // Debounced webview update function
  private debouncedWebviewUpdate: Map<vscode.Webview, (form: FormDefinition) => void> = new Map();

  constructor(
    extensionUri: vscode.Uri,
    configurationParser: ConfigurationParser,
    propertiesPalette: PropertiesPaletteProvider
  ) {
    this.extensionUri = extensionUri;
    this.configurationParser = configurationParser;
    this.propertiesPalette = propertiesPalette;
  }

  /**
   * Get or create debounced update function for a webview
   */
  private getDebouncedUpdate(webview: vscode.Webview): (form: FormDefinition) => void {
    if (!this.debouncedWebviewUpdate.has(webview)) {
      const debouncedFn = debounce((form: FormDefinition) => {
        this.sendUpdateToWebview(webview, form);
      }, 150);
      
      this.debouncedWebviewUpdate.set(webview, debouncedFn);
    }
    
    return this.debouncedWebviewUpdate.get(webview)!;
  }

  /**
   * Resolve custom text editor
   */
  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    // Configure webview
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    // Set HTML content
    webviewPanel.webview.html = this.getWebviewContent(webviewPanel.webview);

    // Parse form from document
    let formDefinition: FormDefinition;
    try {
      formDefinition = await this.configurationParser.parseForm(document.uri.fsPath);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to parse form: ${error instanceof Error ? error.message : String(error)}`
      );
      return;
    }

    // Send initial form data to webview
    this.updateWebview(webviewPanel.webview, formDefinition);

    // Handle messages from webview
    webviewPanel.webview.onDidReceiveMessage(
      async (message: WebviewMessage) => {
        await this.handleWebviewMessage(message, formDefinition, document, webviewPanel.webview);
      },
      undefined,
      []
    );

    // Handle document changes
    const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
      if (e.document.uri.toString() === document.uri.toString()) {
        // Document changed externally, reload form
        this.configurationParser.parseForm(document.uri.fsPath)
          .then(updatedForm => {
            formDefinition = updatedForm;
            this.updateWebview(webviewPanel.webview, formDefinition);
          })
          .catch(error => {
            console.error('Failed to reload form:', error);
          });
      }
    });

    // Cleanup on panel disposal
    webviewPanel.onDidDispose(() => {
      changeDocumentSubscription.dispose();
    });
  }

  /**
   * Update webview with form data (debounced)
   */
  private updateWebview(webview: vscode.Webview, form: FormDefinition): void {
    // Use debounced update to batch rapid changes
    const debouncedUpdate = this.getDebouncedUpdate(webview);
    debouncedUpdate(form);
  }

  /**
   * Send update to webview (internal, non-debounced)
   */
  private sendUpdateToWebview(webview: vscode.Webview, form: FormDefinition): void {
    // Remove circular references (parent) before sending to webview
    const serializableForm = this.removeCircularReferences(form);
    
    const message: ExtensionMessage = {
      type: MessageType.updateForm,
      form: serializableForm,
    };

    webview.postMessage(message);
  }

  /**
   * Remove circular references from form definition
   * Removes parent references to avoid JSON serialization errors
   */
  private removeCircularReferences(form: FormDefinition): FormDefinition {
    const cleanElements = (elements: FormElement[]): FormElement[] => {
      return elements.map(element => {
        const cleanElement: FormElement = {
          id: element.id,
          name: element.name,
          type: element.type,
          properties: element.properties,
          children: element.children.length > 0 ? cleanElements(element.children) : [],
          parent: null, // Remove parent reference
        };
        return cleanElement;
      });
    };

    return {
      id: form.id,
      name: form.name,
      elements: cleanElements(form.elements),
      attributes: form.attributes,
      commands: form.commands,
      filePath: form.filePath,
    };
  }

  /**
   * Handle messages from webview
   */
  private async handleWebviewMessage(
    message: WebviewMessage,
    formDefinition: FormDefinition,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    switch (message.type) {
      case MessageType.elementSelected:
        await this.handleElementSelection(message.elementId, formDefinition);
        break;
      case MessageType.elementUpdated:
        await this.handleElementUpdate(message.element, formDefinition, document, webview);
        break;
      case MessageType.propertyChanged:
        await this.handlePropertyChange(message.elementId, message.propertyName, message.propertyValue, formDefinition, document, webview);
        break;
      case MessageType.elementAdded:
        await this.handleElementAdd(message.element, message.parentId, formDefinition, document, webview);
        break;
      case MessageType.elementDeleted:
        await this.handleElementDelete(message.elementId, formDefinition, document, webview);
        break;
    }
  }

  /**
   * Handle element selection
   */
  private async handleElementSelection(
    elementId: string | undefined,
    formDefinition: FormDefinition
  ): Promise<void> {
    if (!elementId) {
      return;
    }

    // Find element in form
    const element = this.findElementById(formDefinition.elements, elementId);

    if (element) {
      // Show properties palette for selected element
      this.propertiesPalette.show(element);
    }
  }

  /**
   * Handle element update
   */
  private async handleElementUpdate(
    element: FormElement | undefined,
    formDefinition: FormDefinition,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (!element) {
      return;
    }

    try {
      // Find and update element in form definition
      const existingElement = this.findElementById(formDefinition.elements, element.id);
      
      if (existingElement) {
        // Update element properties
        existingElement.name = element.name;
        existingElement.type = element.type;
        
        // Update properties map
        existingElement.properties.clear();
        if (element.properties instanceof Map) {
          element.properties.forEach((value, key) => {
            existingElement.properties.set(key, value);
          });
        } else {
          // Handle case where properties come as plain object from webview
          Object.entries(element.properties).forEach(([key, value]) => {
            existingElement.properties.set(key, value);
          });
        }

        // Save form to file
        await this.saveFormToFile(formDefinition, document);

        // Update webview with latest form
        this.updateWebview(webview, formDefinition);

        // Update properties palette if element is selected
        this.propertiesPalette.show(existingElement);
      }
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to update element: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle property change from properties palette
   */
  private async handlePropertyChange(
    elementId: string | undefined,
    propertyName: string | undefined,
    propertyValue: unknown,
    formDefinition: FormDefinition,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (!elementId || !propertyName) {
      return;
    }

    try {
      // Find element in form
      const element = this.findElementById(formDefinition.elements, elementId);

      if (element) {
        // Update property
        element.properties.set(propertyName, propertyValue);

        // Save form to file
        await this.saveFormToFile(formDefinition, document);

        // Update webview with latest form
        this.updateWebview(webview, formDefinition);
      }
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to update property: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle element addition
   */
  private async handleElementAdd(
    element: FormElement | undefined,
    parentId: string | undefined,
    formDefinition: FormDefinition,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (!element) {
      return;
    }

    try {
      // Convert properties to Map if needed
      const newElement: FormElement = {
        ...element,
        properties: element.properties instanceof Map 
          ? element.properties 
          : new Map(Object.entries(element.properties)),
        children: [],
        parent: null,
      };

      if (parentId) {
        // Add to parent element
        const parent = this.findElementById(formDefinition.elements, parentId);
        if (parent) {
          newElement.parent = parent;
          parent.children.push(newElement);
        }
      } else {
        // Add to root level
        formDefinition.elements.push(newElement);
      }

      // Save form to file
      await this.saveFormToFile(formDefinition, document);

      // Update webview with latest form
      this.updateWebview(webview, formDefinition);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to add element: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle element deletion
   */
  private async handleElementDelete(
    elementId: string | undefined,
    formDefinition: FormDefinition,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (!elementId) {
      return;
    }

    try {
      // Find and remove element
      const removed = this.removeElementById(formDefinition.elements, elementId);

      if (removed) {
        // Save form to file
        await this.saveFormToFile(formDefinition, document);

        // Update webview with latest form
        this.updateWebview(webview, formDefinition);
      }
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to delete element: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Save form definition to file
   */
  private async saveFormToFile(
    formDefinition: FormDefinition,
    _document: vscode.TextDocument
  ): Promise<void> {
    // Save using configuration parser
    await this.configurationParser.saveForm(formDefinition);

    // Trigger document update (this will cause VS Code to reload the document)
    // The document change event will be handled by the existing listener
  }

  /**
   * Find element by ID in element tree
   */
  private findElementById(elements: FormElement[], id: string): FormElement | null {
    for (const element of elements) {
      if (element.id === id) {
        return element;
      }

      if (element.children.length > 0) {
        const found = this.findElementById(element.children, id);
        if (found) {
          return found;
        }
      }
    }

    return null;
  }

  /**
   * Remove element by ID from element tree
   * Returns true if element was found and removed
   */
  private removeElementById(elements: FormElement[], id: string): boolean {
    for (let i = 0; i < elements.length; i++) {
      if (elements[i].id === id) {
        elements.splice(i, 1);
        return true;
      }

      if (elements[i].children.length > 0) {
        if (this.removeElementById(elements[i].children, id)) {
          return true;
        }
      }
    }

    return false;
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
  <title>Form Editor</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
      height: 100vh;
      overflow: hidden;
    }

    .container {
      display: flex;
      height: 100vh;
      width: 100%;
    }

    .panel {
      flex: 1;
      display: flex;
      flex-direction: column;
      border-right: 1px solid var(--vscode-panel-border);
      overflow: hidden;
    }

    .panel:last-child {
      border-right: none;
    }

    .panel-header {
      padding: 10px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      border-bottom: 1px solid var(--vscode-panel-border);
      font-weight: bold;
    }

    .panel-content {
      flex: 1;
      overflow: auto;
      padding: 10px;
    }

    /* Element Tree Styles */
    .tree-node {
      padding: 4px 8px;
      cursor: pointer;
      user-select: none;
      display: flex;
      align-items: center;
    }

    .tree-node:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .tree-node.selected {
      background-color: var(--vscode-list-activeSelectionBackground);
      color: var(--vscode-list-activeSelectionForeground);
    }

    .tree-node-icon {
      margin-right: 4px;
      font-size: 12px;
    }

    .tree-node-label {
      flex: 1;
    }

    .tree-node-type {
      font-size: 11px;
      opacity: 0.7;
      margin-left: 8px;
    }

    .tree-children {
      margin-left: 16px;
    }

    /* Visual Layout Styles */
    .layout-container {
      border: 1px solid var(--vscode-panel-border);
      padding: 20px;
      min-height: 400px;
      background-color: var(--vscode-editor-background);
    }

    .layout-element {
      border: 1px solid var(--vscode-input-border);
      padding: 8px;
      margin: 4px;
      background-color: var(--vscode-input-background);
      cursor: pointer;
      position: relative;
    }

    .layout-element:hover {
      border-color: var(--vscode-focusBorder);
      background-color: var(--vscode-list-hoverBackground);
    }

    .layout-element.selected {
      border-color: var(--vscode-focusBorder);
      border-width: 2px;
      background-color: var(--vscode-list-activeSelectionBackground);
    }

    .layout-element-label {
      font-weight: 500;
      margin-bottom: 4px;
    }

    .layout-element-type {
      font-size: 11px;
      opacity: 0.7;
    }

    .layout-group {
      border: 2px dashed var(--vscode-input-border);
      padding: 12px;
      margin: 4px;
      min-height: 60px;
    }

    .layout-group-label {
      font-weight: bold;
      margin-bottom: 8px;
      color: var(--vscode-descriptionForeground);
    }

    .empty-message {
      text-align: center;
      padding: 40px;
      color: var(--vscode-descriptionForeground);
    }

    /* Tabs for attributes and commands */
    .tabs {
      display: flex;
      border-bottom: 1px solid var(--vscode-panel-border);
      margin-bottom: 10px;
    }

    .tab {
      padding: 8px 16px;
      cursor: pointer;
      border-bottom: 2px solid transparent;
      user-select: none;
    }

    .tab:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .tab.active {
      border-bottom-color: var(--vscode-focusBorder);
      font-weight: bold;
    }

    .tab-content {
      display: none;
    }

    .tab-content.active {
      display: block;
    }

    .list-item {
      padding: 6px 8px;
      border-bottom: 1px solid var(--vscode-panel-border);
    }

    .list-item-name {
      font-weight: 500;
    }

    .list-item-type {
      font-size: 11px;
      opacity: 0.7;
      margin-left: 8px;
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Element Tree Panel -->
    <div class="panel">
      <div class="panel-header">Form Elements</div>
      <div class="panel-content">
        <div class="tabs">
          <div class="tab active" data-tab="elements">Elements</div>
          <div class="tab" data-tab="attributes">Attributes</div>
          <div class="tab" data-tab="commands">Commands</div>
        </div>
        <div class="tab-content active" id="elements-tab">
          <div id="element-tree"></div>
        </div>
        <div class="tab-content" id="attributes-tab">
          <div id="attributes-list"></div>
        </div>
        <div class="tab-content" id="commands-tab">
          <div id="commands-list"></div>
        </div>
      </div>
    </div>

    <!-- Visual Layout Panel -->
    <div class="panel">
      <div class="panel-header">Visual Layout</div>
      <div class="panel-content">
        <div id="visual-layout"></div>
      </div>
    </div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    let formDefinition = null;
    let selectedElementId = null;

    // Handle messages from extension
    window.addEventListener('message', event => {
      const message = event.data;

      switch (message.type) {
        case 'updateForm':
          formDefinition = message.form;
          render();
          break;
        case 'error':
          showError(message.error);
          break;
      }
    });

    // Tab switching
    document.querySelectorAll('.tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const tabName = tab.getAttribute('data-tab');
        switchTab(tabName);
      });
    });

    function switchTab(tabName) {
      // Update tab buttons
      document.querySelectorAll('.tab').forEach(t => {
        t.classList.remove('active');
      });
      document.querySelector(\`.tab[data-tab="\${tabName}"]\`).classList.add('active');

      // Update tab content
      document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
      });
      document.getElementById(\`\${tabName}-tab\`).classList.add('active');
    }

    function render() {
      if (!formDefinition) {
        document.getElementById('element-tree').innerHTML = 
          '<div class="empty-message">No form loaded</div>';
        document.getElementById('visual-layout').innerHTML = 
          '<div class="empty-message">No form loaded</div>';
        return;
      }

      renderElementTree();
      renderVisualLayout();
      renderAttributes();
      renderCommands();
    }

    function renderElementTree() {
      const container = document.getElementById('element-tree');

      if (!formDefinition.elements || formDefinition.elements.length === 0) {
        container.innerHTML = '<div class="empty-message">No elements</div>';
        return;
      }

      // Use document fragment for better performance
      const fragment = document.createDocumentFragment();
      formDefinition.elements.forEach(element => {
        fragment.appendChild(createTreeNode(element));
      });
      
      container.innerHTML = '';
      container.appendChild(fragment);
    }

    function createTreeNode(element) {
      const node = document.createElement('div');

      const nodeHeader = document.createElement('div');
      nodeHeader.className = 'tree-node';
      if (element.id === selectedElementId) {
        nodeHeader.classList.add('selected');
      }

      const icon = document.createElement('span');
      icon.className = 'tree-node-icon';
      icon.textContent = getElementIcon(element.type);

      const label = document.createElement('span');
      label.className = 'tree-node-label';
      label.textContent = element.name;

      const type = document.createElement('span');
      type.className = 'tree-node-type';
      type.textContent = element.type;

      nodeHeader.appendChild(icon);
      nodeHeader.appendChild(label);
      nodeHeader.appendChild(type);

      nodeHeader.addEventListener('click', (e) => {
        e.stopPropagation();
        selectElement(element.id);
      });

      node.appendChild(nodeHeader);

      // Render children
      if (element.children && element.children.length > 0) {
        const childrenContainer = document.createElement('div');
        childrenContainer.className = 'tree-children';

        element.children.forEach(child => {
          childrenContainer.appendChild(createTreeNode(child));
        });

        node.appendChild(childrenContainer);
      }

      return node;
    }

    function renderVisualLayout() {
      const container = document.getElementById('visual-layout');

      if (!formDefinition.elements || formDefinition.elements.length === 0) {
        container.innerHTML = '<div class="empty-message">No elements to display</div>';
        return;
      }

      container.innerHTML = '<div class="layout-container" id="layout-root"></div>';
      const layoutRoot = document.getElementById('layout-root');

      // Use document fragment for better performance
      const fragment = document.createDocumentFragment();
      formDefinition.elements.forEach(element => {
        fragment.appendChild(createLayoutElement(element));
      });
      
      layoutRoot.appendChild(fragment);
    }

    function createLayoutElement(element) {
      const isGroup = element.type === 'Group';
      const div = document.createElement('div');
      div.className = isGroup ? 'layout-group' : 'layout-element';
      if (element.id === selectedElementId) {
        div.classList.add('selected');
      }

      const label = document.createElement('div');
      label.className = isGroup ? 'layout-group-label' : 'layout-element-label';
      label.textContent = element.name;

      const type = document.createElement('div');
      type.className = 'layout-element-type';
      type.textContent = element.type;

      div.appendChild(label);
      if (!isGroup) {
        div.appendChild(type);
      }

      div.addEventListener('click', (e) => {
        e.stopPropagation();
        selectElement(element.id);
      });

      // Render children for groups
      if (element.children && element.children.length > 0) {
        element.children.forEach(child => {
          div.appendChild(createLayoutElement(child));
        });
      }

      return div;
    }

    function renderAttributes() {
      const container = document.getElementById('attributes-list');

      if (!formDefinition.attributes || formDefinition.attributes.length === 0) {
        container.innerHTML = '<div class="empty-message">No attributes</div>';
        return;
      }

      container.innerHTML = '';
      formDefinition.attributes.forEach(attr => {
        const item = document.createElement('div');
        item.className = 'list-item';

        const name = document.createElement('span');
        name.className = 'list-item-name';
        name.textContent = attr.name;

        const type = document.createElement('span');
        type.className = 'list-item-type';
        type.textContent = attr.type;

        item.appendChild(name);
        item.appendChild(type);
        container.appendChild(item);
      });
    }

    function renderCommands() {
      const container = document.getElementById('commands-list');

      if (!formDefinition.commands || formDefinition.commands.length === 0) {
        container.innerHTML = '<div class="empty-message">No commands</div>';
        return;
      }

      container.innerHTML = '';
      formDefinition.commands.forEach(cmd => {
        const item = document.createElement('div');
        item.className = 'list-item';

        const name = document.createElement('span');
        name.className = 'list-item-name';
        name.textContent = cmd.name;

        const action = document.createElement('span');
        action.className = 'list-item-type';
        action.textContent = cmd.action || 'No action';

        item.appendChild(name);
        item.appendChild(action);
        container.appendChild(item);
      });
    }

    function selectElement(elementId) {
      selectedElementId = elementId;
      render();

      // Notify extension
      vscode.postMessage({
        type: 'elementSelected',
        elementId: elementId
      });
    }

    function getElementIcon(type) {
      const icons = {
        'Form': '📄',
        'Group': '📁',
        'Field': '📝',
        'Button': '🔘',
        'Table': '📊',
        'Label': '🏷️',
        'Picture': '🖼️',
        'Chart': '📈'
      };
      return icons[type] || '📦';
    }

    function showError(message) {
      console.error('Form Editor Error:', message);
    }
  </script>
</body>
</html>`;
  }
}
