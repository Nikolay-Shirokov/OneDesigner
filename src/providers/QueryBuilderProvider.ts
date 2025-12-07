import * as vscode from 'vscode';
import { QueryDefinition, QueryMetadata, QueryTableMetadata, QueryField, QueryTable } from '../models/QueryDefinition';
import { MetadataService } from '../services/MetadataService';
import { MetadataType } from '../types';

/**
 * Message types for webview communication
 */
enum MessageType {
  updateMetadata = 'updateMetadata',
  updateQuery = 'updateQuery',
  tableAdded = 'tableAdded',
  fieldAdded = 'fieldAdded',
  generateQueryText = 'generateQueryText',
  queryTextGenerated = 'queryTextGenerated',
  error = 'error',
}

/**
 * Message from extension to webview
 */
interface ExtensionMessage {
  type: MessageType;
  metadata?: QueryMetadata;
  query?: QueryDefinition;
  queryText?: string;
  error?: string;
}

/**
 * Message from webview to extension
 */
interface WebviewMessage {
  type: MessageType;
  table?: QueryTable;
  field?: QueryField;
  query?: QueryDefinition;
}

/**
 * Query Builder Provider
 * Provides visual query building interface
 */
export class QueryBuilderProvider {
  private panel: vscode.WebviewPanel | undefined;
  private currentQuery: QueryDefinition;
  private readonly extensionUri: vscode.Uri;
  private readonly metadataService: MetadataService;

  constructor(extensionUri: vscode.Uri, metadataService: MetadataService) {
    this.extensionUri = extensionUri;
    this.metadataService = metadataService;
    this.currentQuery = {
      tables: [],
      fields: [],
      joins: [],
      conditions: [],
      groupBy: [],
      orderBy: [],
    };
  }

  /**
   * Show the query builder
   */
  public show(): void {
    if (this.panel) {
      // Panel already exists, just reveal it
      this.panel.reveal(vscode.ViewColumn.One);
    } else {
      // Create new panel
      this.panel = vscode.window.createWebviewPanel(
        'queryBuilder',
        'Query Builder',
        vscode.ViewColumn.One,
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

      // Send initial metadata to webview
      this.updateMetadata();
    }
  }

  /**
   * Hide the query builder
   */
  public hide(): void {
    if (this.panel) {
      this.panel.dispose();
      this.panel = undefined;
    }
  }

  /**
   * Update metadata displayed in the query builder
   */
  private updateMetadata(): void {
    if (!this.panel) {
      return;
    }

    const metadata = this.extractMetadata();

    const message: ExtensionMessage = {
      type: MessageType.updateMetadata,
      metadata,
    };

    this.panel.webview.postMessage(message);
  }

  /**
   * Extract metadata from metadata service
   */
  private extractMetadata(): QueryMetadata {
    const tables: QueryTableMetadata[] = [];

    // Get all metadata objects that can be queried
    const metadataTree = this.metadataService.getMetadataTree();

    // Extract queryable metadata types
    const queryableTypes = [
      MetadataType.Catalog,
      MetadataType.Document,
      MetadataType.InformationRegister,
      MetadataType.AccumulationRegister,
      MetadataType.AccountingRegister,
      MetadataType.CalculationRegister,
    ];

    // Traverse metadata tree to find queryable objects
    for (const rootNode of metadataTree) {
      if (rootNode.children) {
        for (const typeNode of rootNode.children) {
          if (typeNode.children) {
            for (const objectNode of typeNode.children) {
              const metadataObject = this.metadataService.getMetadataObject(objectNode.id);
              
              if (metadataObject && queryableTypes.includes(metadataObject.type)) {
                // Extract fields from properties
                const fields: { name: string; displayName: string; type: string }[] = [];
                
                // Add standard fields
                fields.push({ name: 'Ref', displayName: 'Ссылка', type: 'Reference' });
                
                // Add properties as fields
                metadataObject.properties.forEach((value, key) => {
                  fields.push({
                    name: key,
                    displayName: key,
                    type: typeof value === 'string' ? 'String' : typeof value === 'number' ? 'Number' : 'Unknown',
                  });
                });

                tables.push({
                  name: metadataObject.name,
                  displayName: metadataObject.name,
                  type: metadataObject.type,
                  fields,
                });
              }
            }
          }
        }
      }
    }

    return { tables };
  }

  /**
   * Handle messages from webview
   */
  private async handleWebviewMessage(message: WebviewMessage): Promise<void> {
    switch (message.type) {
      case MessageType.tableAdded:
        if (message.table) {
          this.handleTableAdded(message.table);
        }
        break;
      case MessageType.fieldAdded:
        if (message.field) {
          this.handleFieldAdded(message.field);
        }
        break;
      case MessageType.generateQueryText:
        if (message.query) {
          this.handleGenerateQueryText(message.query);
        }
        break;
    }
  }

  /**
   * Handle table added to query
   */
  private handleTableAdded(table: QueryTable): void {
    // Add table to current query
    this.currentQuery.tables.push(table);

    // Generate and send query text
    this.generateAndSendQueryText();
  }

  /**
   * Handle field added to query
   */
  private handleFieldAdded(field: QueryField): void {
    // Add field to current query
    this.currentQuery.fields.push(field);

    // Generate and send query text
    this.generateAndSendQueryText();
  }

  /**
   * Handle generate query text request
   */
  private handleGenerateQueryText(query: QueryDefinition): void {
    this.currentQuery = query;
    this.generateAndSendQueryText();
  }

  /**
   * Generate query text and send to webview
   */
  private generateAndSendQueryText(): void {
    if (!this.panel) {
      return;
    }

    const queryText = this.generateQueryText(this.currentQuery);

    const message: ExtensionMessage = {
      type: MessageType.queryTextGenerated,
      queryText,
    };

    this.panel.webview.postMessage(message);
  }

  /**
   * Generate 1C query text from query definition
   */
  public generateQueryText(query: QueryDefinition): string {
    const lines: string[] = [];

    // SELECT clause
    if (query.fields.length > 0) {
      lines.push('ВЫБРАТЬ');
      const fieldLines = query.fields.map((field, index) => {
        const fieldRef = field.alias 
          ? `${field.tableName}.${field.fieldName} КАК ${field.alias}`
          : `${field.tableName}.${field.fieldName}`;
        return index === query.fields.length - 1 ? `\t${fieldRef}` : `\t${fieldRef},`;
      });
      lines.push(...fieldLines);
    } else {
      lines.push('ВЫБРАТЬ');
      lines.push('\t*');
    }

    // FROM clause
    if (query.tables.length > 0) {
      const mainTable = query.tables[0];
      lines.push('ИЗ');
      lines.push(`\t${this.getTableTypeName(mainTable.metadataType)}.${mainTable.name} КАК ${mainTable.alias}`);
    }

    // JOIN clauses
    for (const join of query.joins) {
      const joinType = this.getJoinTypeName(join.type);
      lines.push(`${joinType} СОЕДИНЕНИЕ`);
      lines.push(`\t${this.getTableTypeName(join.table.metadataType)}.${join.table.name} КАК ${join.table.alias}`);
      lines.push(`ПО`);
      lines.push(`\t${join.condition}`);
    }

    // WHERE clause
    if (query.conditions.length > 0) {
      lines.push('ГДЕ');
      const conditionLines = query.conditions.map((condition, index) => {
        const conditionText = `${condition.field} ${condition.operator} ${condition.value}`;
        return index === 0 ? `\t${conditionText}` : `\tИ ${conditionText}`;
      });
      lines.push(...conditionLines);
    }

    // GROUP BY clause
    if (query.groupBy.length > 0) {
      lines.push('СГРУППИРОВАТЬ ПО');
      const groupByLines = query.groupBy.map((field, index) => {
        return index === query.groupBy.length - 1 ? `\t${field}` : `\t${field},`;
      });
      lines.push(...groupByLines);
    }

    // ORDER BY clause
    if (query.orderBy.length > 0) {
      lines.push('УПОРЯДОЧИТЬ ПО');
      const orderByLines = query.orderBy.map((order, index) => {
        const orderText = `${order.field} ${order.direction === 'ASC' ? 'ВОЗР' : 'УБЫВ'}`;
        return index === query.orderBy.length - 1 ? `\t${orderText}` : `\t${orderText},`;
      });
      lines.push(...orderByLines);
    }

    return lines.join('\n');
  }

  /**
   * Get table type name in 1C query language
   */
  private getTableTypeName(metadataType: string): string {
    const typeMap: Record<string, string> = {
      [MetadataType.Catalog]: 'Справочник',
      [MetadataType.Document]: 'Документ',
      [MetadataType.InformationRegister]: 'РегистрСведений',
      [MetadataType.AccumulationRegister]: 'РегистрНакопления',
      [MetadataType.AccountingRegister]: 'РегистрБухгалтерии',
      [MetadataType.CalculationRegister]: 'РегистрРасчета',
    };

    return typeMap[metadataType] || metadataType;
  }

  /**
   * Get join type name in 1C query language
   */
  private getJoinTypeName(joinType: string): string {
    const joinMap: Record<string, string> = {
      INNER: 'ВНУТРЕННЕЕ',
      LEFT: 'ЛЕВОЕ',
      RIGHT: 'ПРАВОЕ',
      FULL: 'ПОЛНОЕ',
    };

    return joinMap[joinType] || 'ВНУТРЕННЕЕ';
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
  <title>Query Builder</title>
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
      display: flex;
      flex-direction: column;
      border-right: 1px solid var(--vscode-panel-border);
      overflow: hidden;
    }

    .panel.metadata {
      flex: 0 0 300px;
    }

    .panel.query-builder {
      flex: 1;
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

    /* Metadata Panel Styles */
    .metadata-search {
      width: 100%;
      padding: 6px;
      margin-bottom: 10px;
      background-color: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
    }

    .metadata-search:focus {
      outline: 1px solid var(--vscode-focusBorder);
    }

    .table-list {
      list-style: none;
    }

    .table-item {
      padding: 8px;
      cursor: pointer;
      border-bottom: 1px solid var(--vscode-panel-border);
      user-select: none;
    }

    .table-item:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .table-item.expanded {
      background-color: var(--vscode-list-activeSelectionBackground);
    }

    .table-name {
      font-weight: 500;
      display: flex;
      align-items: center;
    }

    .table-type {
      font-size: 11px;
      opacity: 0.7;
      margin-left: 8px;
    }

    .table-icon {
      margin-right: 6px;
    }

    .field-list {
      margin-left: 20px;
      margin-top: 6px;
      display: none;
    }

    .field-list.visible {
      display: block;
    }

    .field-item {
      padding: 4px 8px;
      cursor: pointer;
      border-radius: 3px;
      margin-bottom: 2px;
    }

    .field-item:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .field-name {
      font-size: 13px;
    }

    .field-type {
      font-size: 11px;
      opacity: 0.6;
      margin-left: 6px;
    }

    /* Query Builder Panel Styles */
    .query-section {
      margin-bottom: 20px;
    }

    .section-header {
      font-weight: bold;
      padding: 6px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .section-content {
      padding: 8px;
      border: 1px solid var(--vscode-panel-border);
      min-height: 60px;
      background-color: var(--vscode-input-background);
    }

    .query-item {
      padding: 6px;
      margin-bottom: 4px;
      background-color: var(--vscode-editor-background);
      border: 1px solid var(--vscode-input-border);
      border-radius: 3px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .query-item-text {
      flex: 1;
    }

    .query-item-remove {
      cursor: pointer;
      padding: 2px 6px;
      color: var(--vscode-errorForeground);
      font-weight: bold;
    }

    .query-item-remove:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .empty-message {
      text-align: center;
      padding: 20px;
      color: var(--vscode-descriptionForeground);
      font-style: italic;
    }

    /* Query Text Panel */
    .query-text-panel {
      margin-top: 20px;
      border-top: 2px solid var(--vscode-panel-border);
      padding-top: 10px;
    }

    .query-text {
      font-family: 'Courier New', monospace;
      font-size: 13px;
      padding: 12px;
      background-color: var(--vscode-editor-background);
      border: 1px solid var(--vscode-input-border);
      white-space: pre;
      overflow-x: auto;
      min-height: 200px;
    }

    .button {
      padding: 6px 12px;
      background-color: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      cursor: pointer;
      border-radius: 2px;
    }

    .button:hover {
      background-color: var(--vscode-button-hoverBackground);
    }

    .button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Metadata Panel -->
    <div class="panel metadata">
      <div class="panel-header">Available Tables</div>
      <div class="panel-content">
        <input type="text" class="metadata-search" placeholder="Search tables..." id="search-input" />
        <ul class="table-list" id="table-list"></ul>
      </div>
    </div>

    <!-- Query Builder Panel -->
    <div class="panel query-builder">
      <div class="panel-header">Query Builder</div>
      <div class="panel-content">
        <!-- Tables Section -->
        <div class="query-section">
          <div class="section-header">
            <span>Tables</span>
          </div>
          <div class="section-content" id="tables-section">
            <div class="empty-message">No tables added. Click on a table in the left panel to add it.</div>
          </div>
        </div>

        <!-- Fields Section -->
        <div class="query-section">
          <div class="section-header">
            <span>Fields</span>
          </div>
          <div class="section-content" id="fields-section">
            <div class="empty-message">No fields added. Click on a field in the left panel to add it.</div>
          </div>
        </div>

        <!-- Query Text Section -->
        <div class="query-text-panel">
          <div class="section-header">
            <span>Query Text</span>
            <button class="button" id="copy-button">Copy</button>
          </div>
          <div class="query-text" id="query-text">-- Query will appear here</div>
        </div>
      </div>
    </div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    let metadata = { tables: [] };
    let currentQuery = {
      tables: [],
      fields: [],
      joins: [],
      conditions: [],
      groupBy: [],
      orderBy: []
    };
    let expandedTables = new Set();

    // Handle messages from extension
    window.addEventListener('message', event => {
      const message = event.data;

      switch (message.type) {
        case 'updateMetadata':
          metadata = message.metadata || { tables: [] };
          renderMetadata();
          break;
        case 'queryTextGenerated':
          displayQueryText(message.queryText);
          break;
        case 'error':
          showError(message.error);
          break;
      }
    });

    // Search functionality
    document.getElementById('search-input').addEventListener('input', (e) => {
      renderMetadata(e.target.value.toLowerCase());
    });

    // Copy button
    document.getElementById('copy-button').addEventListener('click', () => {
      const queryText = document.getElementById('query-text').textContent;
      navigator.clipboard.writeText(queryText).then(() => {
        const button = document.getElementById('copy-button');
        const originalText = button.textContent;
        button.textContent = 'Copied!';
        setTimeout(() => {
          button.textContent = originalText;
        }, 2000);
      });
    });

    function renderMetadata(searchTerm = '') {
      const tableList = document.getElementById('table-list');
      tableList.innerHTML = '';

      const filteredTables = metadata.tables.filter(table => 
        searchTerm === '' || 
        table.name.toLowerCase().includes(searchTerm) ||
        table.displayName.toLowerCase().includes(searchTerm)
      );

      if (filteredTables.length === 0) {
        tableList.innerHTML = '<div class="empty-message">No tables found</div>';
        return;
      }

      filteredTables.forEach(table => {
        const li = document.createElement('li');
        li.className = 'table-item';
        if (expandedTables.has(table.name)) {
          li.classList.add('expanded');
        }

        const tableName = document.createElement('div');
        tableName.className = 'table-name';
        tableName.innerHTML = \`
          <span class="table-icon">\${getTableIcon(table.type)}</span>
          <span>\${table.displayName}</span>
          <span class="table-type">(\${table.type})</span>
        \`;

        tableName.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleTableExpansion(table.name);
        });

        tableName.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          addTable(table);
        });

        li.appendChild(tableName);

        // Add fields list
        const fieldList = document.createElement('div');
        fieldList.className = 'field-list';
        if (expandedTables.has(table.name)) {
          fieldList.classList.add('visible');
        }

        table.fields.forEach(field => {
          const fieldItem = document.createElement('div');
          fieldItem.className = 'field-item';
          fieldItem.innerHTML = \`
            <span class="field-name">\${field.displayName}</span>
            <span class="field-type">(\${field.type})</span>
          \`;

          fieldItem.addEventListener('click', (e) => {
            e.stopPropagation();
            addField(table, field);
          });

          fieldList.appendChild(fieldItem);
        });

        li.appendChild(fieldList);
        tableList.appendChild(li);
      });
    }

    function toggleTableExpansion(tableName) {
      if (expandedTables.has(tableName)) {
        expandedTables.delete(tableName);
      } else {
        expandedTables.add(tableName);
      }
      renderMetadata(document.getElementById('search-input').value.toLowerCase());
    }

    function addTable(table) {
      // Check if table already added
      if (currentQuery.tables.some(t => t.name === table.name)) {
        return;
      }

      const queryTable = {
        name: table.name,
        alias: table.name,
        metadataType: table.type
      };

      currentQuery.tables.push(queryTable);

      // Notify extension
      vscode.postMessage({
        type: 'tableAdded',
        table: queryTable
      });

      renderQuery();
      generateQueryText();
    }

    function addField(table, field) {
      // Use table alias if table is in query, otherwise use table name
      const tableInQuery = currentQuery.tables.find(t => t.name === table.name);
      const tableName = tableInQuery ? tableInQuery.alias : table.name;

      // Check if field already added
      if (currentQuery.fields.some(f => f.tableName === tableName && f.fieldName === field.name)) {
        return;
      }

      const queryField = {
        tableName: tableName,
        fieldName: field.name,
        alias: undefined
      };

      currentQuery.fields.push(queryField);

      // Notify extension
      vscode.postMessage({
        type: 'fieldAdded',
        field: queryField
      });

      renderQuery();
      generateQueryText();
    }

    function removeTable(index) {
      currentQuery.tables.splice(index, 1);
      renderQuery();
      generateQueryText();
    }

    function removeField(index) {
      currentQuery.fields.splice(index, 1);
      renderQuery();
      generateQueryText();
    }

    function renderQuery() {
      // Render tables
      const tablesSection = document.getElementById('tables-section');
      if (currentQuery.tables.length === 0) {
        tablesSection.innerHTML = '<div class="empty-message">No tables added. Click on a table in the left panel to add it.</div>';
      } else {
        tablesSection.innerHTML = '';
        currentQuery.tables.forEach((table, index) => {
          const item = document.createElement('div');
          item.className = 'query-item';
          item.innerHTML = \`
            <span class="query-item-text">\${table.name} AS \${table.alias}</span>
            <span class="query-item-remove" onclick="removeTable(\${index})">×</span>
          \`;
          tablesSection.appendChild(item);
        });
      }

      // Render fields
      const fieldsSection = document.getElementById('fields-section');
      if (currentQuery.fields.length === 0) {
        fieldsSection.innerHTML = '<div class="empty-message">No fields added. Click on a field in the left panel to add it.</div>';
      } else {
        fieldsSection.innerHTML = '';
        currentQuery.fields.forEach((field, index) => {
          const item = document.createElement('div');
          item.className = 'query-item';
          const fieldText = field.alias 
            ? \`\${field.tableName}.\${field.fieldName} AS \${field.alias}\`
            : \`\${field.tableName}.\${field.fieldName}\`;
          item.innerHTML = \`
            <span class="query-item-text">\${fieldText}</span>
            <span class="query-item-remove" onclick="removeField(\${index})">×</span>
          \`;
          fieldsSection.appendChild(item);
        });
      }
    }

    function generateQueryText() {
      // Request query text generation from extension
      vscode.postMessage({
        type: 'generateQueryText',
        query: currentQuery
      });
    }

    function displayQueryText(queryText) {
      const queryTextElement = document.getElementById('query-text');
      queryTextElement.textContent = queryText;
    }

    function getTableIcon(type) {
      const icons = {
        'Catalog': '📚',
        'Document': '📄',
        'InformationRegister': '📊',
        'AccumulationRegister': '📈',
        'AccountingRegister': '💰',
        'CalculationRegister': '🧮'
      };
      return icons[type] || '📦';
    }

    function showError(message) {
      console.error('Query Builder Error:', message);
    }

    // Make functions globally available
    window.removeTable = removeTable;
    window.removeField = removeField;
  </script>
</body>
</html>`;
  }
}
