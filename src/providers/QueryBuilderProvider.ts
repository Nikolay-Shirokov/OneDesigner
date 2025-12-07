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
  parseQueryText = 'parseQueryText',
  queryParsed = 'queryParsed',
  switchMode = 'switchMode',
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
  queryText?: string;
  mode?: 'visual' | 'text';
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
  private currentMode: 'visual' | 'text' = 'visual';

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
      case MessageType.parseQueryText:
        if (message.queryText) {
          this.handleParseQueryText(message.queryText);
        }
        break;
      case MessageType.switchMode:
        if (message.mode) {
          this.handleSwitchMode(message.mode);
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
   * Handle parse query text request
   */
  private handleParseQueryText(queryText: string): void {
    try {
      const query = this.parseQueryText(queryText);
      this.currentQuery = query;

      if (!this.panel) {
        return;
      }

      const message: ExtensionMessage = {
        type: MessageType.queryParsed,
        query,
      };

      this.panel.webview.postMessage(message);
    } catch (error) {
      if (!this.panel) {
        return;
      }

      const message: ExtensionMessage = {
        type: MessageType.error,
        error: error instanceof Error ? error.message : 'Failed to parse query text',
      };

      this.panel.webview.postMessage(message);
    }
  }

  /**
   * Handle mode switch request
   */
  private handleSwitchMode(mode: 'visual' | 'text'): void {
    this.currentMode = mode;

    if (!this.panel) {
      return;
    }

    // When switching to text mode, generate current query text
    if (mode === 'text') {
      this.generateAndSendQueryText();
    }
  }

  /**
   * Parse 1C query text into query definition
   */
  public parseQueryText(queryText: string): QueryDefinition {
    const query: QueryDefinition = {
      tables: [],
      fields: [],
      joins: [],
      conditions: [],
      groupBy: [],
      orderBy: [],
    };

    // Normalize line endings and split into lines
    const lines = queryText.replace(/\r\n/g, '\n').split('\n').map(line => line.trim());

    let currentSection: 'select' | 'from' | 'join' | 'where' | 'groupby' | 'orderby' | null = null;
    let joinBuffer: { type: string; lines: string[] } | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const upperLine = line.toUpperCase();

      // Skip empty lines
      if (!line) {
        continue;
      }

      // Detect section keywords
      if (upperLine.startsWith('ВЫБРАТЬ') || upperLine.startsWith('SELECT')) {
        currentSection = 'select';
        continue;
      } else if (upperLine.startsWith('ИЗ') || upperLine.startsWith('FROM')) {
        currentSection = 'from';
        continue;
      } else if (
        upperLine.includes('СОЕДИНЕНИЕ') ||
        upperLine.includes('JOIN')
      ) {
        // Handle JOIN
        const joinType = this.extractJoinType(upperLine);
        joinBuffer = { type: joinType, lines: [line] };
        currentSection = 'join';
        continue;
      } else if (upperLine.startsWith('ГДЕ') || upperLine.startsWith('WHERE')) {
        currentSection = 'where';
        continue;
      } else if (
        upperLine.startsWith('СГРУППИРОВАТЬ ПО') ||
        upperLine.startsWith('GROUP BY')
      ) {
        currentSection = 'groupby';
        continue;
      } else if (
        upperLine.startsWith('УПОРЯДОЧИТЬ ПО') ||
        upperLine.startsWith('ORDER BY')
      ) {
        currentSection = 'orderby';
        continue;
      }

      // Process line based on current section
      switch (currentSection) {
        case 'select':
          this.parseSelectField(line, query);
          break;
        case 'from':
          this.parseFromTable(line, query);
          break;
        case 'join':
          if (joinBuffer) {
            joinBuffer.lines.push(line);
            // Check if we have all parts of the join (table and condition)
            if (joinBuffer.lines.length >= 3) {
              this.parseJoin(joinBuffer.type, joinBuffer.lines, query);
              joinBuffer = null;
              currentSection = null;
            }
          }
          break;
        case 'where':
          this.parseWhereCondition(line, query);
          break;
        case 'groupby':
          this.parseGroupBy(line, query);
          break;
        case 'orderby':
          this.parseOrderBy(line, query);
          break;
      }
    }

    return query;
  }

  /**
   * Extract join type from line
   */
  private extractJoinType(line: string): string {
    const upperLine = line.toUpperCase();
    if (upperLine.includes('ВНУТРЕННЕЕ') || upperLine.includes('INNER')) {
      return 'INNER';
    } else if (upperLine.includes('ЛЕВОЕ') || upperLine.includes('LEFT')) {
      return 'LEFT';
    } else if (upperLine.includes('ПРАВОЕ') || upperLine.includes('RIGHT')) {
      return 'RIGHT';
    } else if (upperLine.includes('ПОЛНОЕ') || upperLine.includes('FULL')) {
      return 'FULL';
    }
    return 'INNER';
  }

  /**
   * Parse SELECT field
   */
  private parseSelectField(line: string, query: QueryDefinition): void {
    // Skip if line is just "*"
    if (line.trim() === '*') {
      return;
    }

    // Remove trailing comma
    const cleanLine = line.replace(/,$/, '').trim();

    // Parse field reference (Table.Field or Table.Field AS Alias)
    const asMatch = cleanLine.match(/^(.+?)\s+(?:КАК|AS)\s+(.+)$/i);
    if (asMatch) {
      const fieldRef = asMatch[1].trim();
      const alias = asMatch[2].trim();
      const parts = fieldRef.split('.');
      if (parts.length === 2) {
        query.fields.push({
          tableName: parts[0].trim(),
          fieldName: parts[1].trim(),
          alias,
        });
      }
    } else {
      const parts = cleanLine.split('.');
      if (parts.length === 2) {
        query.fields.push({
          tableName: parts[0].trim(),
          fieldName: parts[1].trim(),
        });
      }
    }
  }

  /**
   * Parse FROM table
   */
  private parseFromTable(line: string, query: QueryDefinition): void {
    // Parse table reference (Type.Name AS Alias)
    const asMatch = line.match(/^(.+?)\s+(?:КАК|AS)\s+(.+)$/i);
    if (asMatch) {
      const tableRef = asMatch[1].trim();
      const alias = asMatch[2].trim();
      const parts = tableRef.split('.');
      if (parts.length === 2) {
        const metadataType = this.getMetadataTypeFromRussian(parts[0].trim());
        query.tables.push({
          name: parts[1].trim(),
          alias,
          metadataType,
        });
      }
    }
  }

  /**
   * Parse JOIN
   */
  private parseJoin(joinType: string, lines: string[], query: QueryDefinition): void {
    // lines[0] contains join type (already processed)
    // lines[1] should contain table reference
    // lines[2] should contain "ПО" or "ON"
    // lines[3+] should contain condition

    if (lines.length < 3) {
      return;
    }

    // Parse table from lines[1]
    const tableLine = lines[1];
    const asMatch = tableLine.match(/^(.+?)\s+(?:КАК|AS)\s+(.+)$/i);
    if (!asMatch) {
      return;
    }

    const tableRef = asMatch[1].trim();
    const alias = asMatch[2].trim();
    const parts = tableRef.split('.');
    if (parts.length !== 2) {
      return;
    }

    const metadataType = this.getMetadataTypeFromRussian(parts[0].trim());
    const table: QueryTable = {
      name: parts[1].trim(),
      alias,
      metadataType,
    };

    // Parse condition from remaining lines
    const conditionLines = lines.slice(3);
    const condition = conditionLines.join(' ').trim();

    query.joins.push({
      type: joinType as 'INNER' | 'LEFT' | 'RIGHT' | 'FULL',
      table,
      condition,
    });
  }

  /**
   * Parse WHERE condition
   */
  private parseWhereCondition(line: string, query: QueryDefinition): void {
    // Remove leading "И" or "AND"
    const cleanLine = line.replace(/^(?:И|AND)\s+/i, '').trim();

    // Parse condition (field operator value)
    const match = cleanLine.match(/^(.+?)\s+(=|>|<|>=|<=|<>)\s+(.+)$/);
    if (match) {
      query.conditions.push({
        field: match[1].trim(),
        operator: match[2].trim(),
        value: match[3].trim(),
      });
    }
  }

  /**
   * Parse GROUP BY field
   */
  private parseGroupBy(line: string, query: QueryDefinition): void {
    // Remove trailing comma
    const cleanLine = line.replace(/,$/, '').trim();
    if (cleanLine) {
      query.groupBy.push(cleanLine);
    }
  }

  /**
   * Parse ORDER BY field
   */
  private parseOrderBy(line: string, query: QueryDefinition): void {
    // Remove trailing comma
    const cleanLine = line.replace(/,$/, '').trim();

    // Parse field and direction
    const match = cleanLine.match(/^(.+?)\s+(ВОЗР|УБЫВ|ASC|DESC)$/i);
    if (match) {
      const field = match[1].trim();
      const direction = match[2].trim().toUpperCase();
      query.orderBy.push({
        field,
        direction: direction === 'ВОЗР' || direction === 'ASC' ? 'ASC' : 'DESC',
      });
    }
  }

  /**
   * Get metadata type from Russian name
   */
  private getMetadataTypeFromRussian(russianName: string): string {
    const typeMap: Record<string, string> = {
      'Справочник': MetadataType.Catalog,
      'Документ': MetadataType.Document,
      'РегистрСведений': MetadataType.InformationRegister,
      'РегистрНакопления': MetadataType.AccumulationRegister,
      'РегистрБухгалтерии': MetadataType.AccountingRegister,
      'РегистрРасчета': MetadataType.CalculationRegister,
    };

    return typeMap[russianName] || russianName;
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

    .query-text-editor {
      font-family: 'Courier New', monospace;
      font-size: 13px;
      padding: 12px;
      background-color: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      width: 100%;
      min-height: 200px;
      resize: vertical;
    }

    .query-text-editor:focus {
      outline: 1px solid var(--vscode-focusBorder);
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
            <div>
              <button class="button" id="mode-button">Switch to Text Mode</button>
              <button class="button" id="copy-button">Copy</button>
            </div>
          </div>
          <div class="query-text" id="query-text-display">-- Query will appear here</div>
          <textarea class="query-text-editor" id="query-text-editor" style="display: none;">-- Edit query here</textarea>
          <div style="margin-top: 8px; display: none;" id="text-mode-actions">
            <button class="button" id="apply-button">Apply Changes</button>
            <button class="button" id="cancel-button">Cancel</button>
          </div>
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
    let currentMode = 'visual';
    let currentQueryText = '';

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
        case 'queryParsed':
          if (message.query) {
            currentQuery = message.query;
            renderQuery();
            generateQueryText();
          }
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

    // Mode switch button
    document.getElementById('mode-button').addEventListener('click', () => {
      toggleMode();
    });

    // Copy button
    document.getElementById('copy-button').addEventListener('click', () => {
      const queryText = currentMode === 'visual' 
        ? document.getElementById('query-text-display').textContent
        : document.getElementById('query-text-editor').value;
      navigator.clipboard.writeText(queryText).then(() => {
        const button = document.getElementById('copy-button');
        const originalText = button.textContent;
        button.textContent = 'Copied!';
        setTimeout(() => {
          button.textContent = originalText;
        }, 2000);
      });
    });

    // Apply button (text mode)
    document.getElementById('apply-button').addEventListener('click', () => {
      applyTextChanges();
    });

    // Cancel button (text mode)
    document.getElementById('cancel-button').addEventListener('click', () => {
      cancelTextChanges();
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
      currentQueryText = queryText;
      const queryTextElement = document.getElementById('query-text-display');
      queryTextElement.textContent = queryText;
      
      // Also update text editor if in text mode
      if (currentMode === 'text') {
        const editorElement = document.getElementById('query-text-editor');
        editorElement.value = queryText;
      }
    }

    function toggleMode() {
      if (currentMode === 'visual') {
        switchToTextMode();
      } else {
        switchToVisualMode();
      }
    }

    function switchToTextMode() {
      currentMode = 'text';
      
      // Hide visual elements
      document.getElementById('tables-section').parentElement.style.display = 'none';
      document.getElementById('fields-section').parentElement.style.display = 'none';
      
      // Show text editor
      document.getElementById('query-text-display').style.display = 'none';
      const editor = document.getElementById('query-text-editor');
      editor.style.display = 'block';
      editor.value = currentQueryText;
      
      // Show text mode actions
      document.getElementById('text-mode-actions').style.display = 'block';
      
      // Update button text
      document.getElementById('mode-button').textContent = 'Switch to Visual Mode';
      
      // Notify extension
      vscode.postMessage({
        type: 'switchMode',
        mode: 'text'
      });
    }

    function switchToVisualMode() {
      currentMode = 'visual';
      
      // Show visual elements
      document.getElementById('tables-section').parentElement.style.display = 'block';
      document.getElementById('fields-section').parentElement.style.display = 'block';
      
      // Hide text editor
      document.getElementById('query-text-display').style.display = 'block';
      document.getElementById('query-text-editor').style.display = 'none';
      
      // Hide text mode actions
      document.getElementById('text-mode-actions').style.display = 'none';
      
      // Update button text
      document.getElementById('mode-button').textContent = 'Switch to Text Mode';
      
      // Notify extension
      vscode.postMessage({
        type: 'switchMode',
        mode: 'visual'
      });
    }

    function applyTextChanges() {
      const editor = document.getElementById('query-text-editor');
      const queryText = editor.value;
      
      // Send to extension for parsing
      vscode.postMessage({
        type: 'parseQueryText',
        queryText: queryText
      });
      
      // Switch back to visual mode
      switchToVisualMode();
    }

    function cancelTextChanges() {
      // Just switch back to visual mode without applying changes
      switchToVisualMode();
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
