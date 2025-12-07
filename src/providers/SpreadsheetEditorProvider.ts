import * as vscode from 'vscode';
import { ConfigurationParser } from '../services/ConfigurationParser';

/**
 * Spreadsheet cell data
 */
export interface SpreadsheetCell {
  row: number;
  col: number;
  value: string;
  formatting?: CellFormatting;
}

/**
 * Cell formatting information
 */
export interface CellFormatting {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSize?: number;
  fontColor?: string;
  backgroundColor?: string;
  horizontalAlign?: 'left' | 'center' | 'right';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  borderTop?: boolean;
  borderBottom?: boolean;
  borderLeft?: boolean;
  borderRight?: boolean;
}

/**
 * Merged cell area
 */
export interface MergedArea {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

/**
 * Spreadsheet document definition
 */
export interface SpreadsheetDocument {
  id: string;
  name: string;
  cells: SpreadsheetCell[];
  mergedAreas: MergedArea[];
  rowCount: number;
  colCount: number;
  filePath: string;
}

/**
 * Message types for webview communication
 */
enum MessageType {
  updateSpreadsheet = 'updateSpreadsheet',
  cellUpdated = 'cellUpdated',
  cellFormattingUpdated = 'cellFormattingUpdated',
  rowAdded = 'rowAdded',
  rowDeleted = 'rowDeleted',
  columnAdded = 'columnAdded',
  columnDeleted = 'columnDeleted',
  error = 'error',
}

/**
 * Message from extension to webview
 */
interface ExtensionMessage {
  type: MessageType;
  spreadsheet?: SpreadsheetDocument;
  error?: string;
}

/**
 * Message from webview to extension
 */
interface WebviewMessage {
  type: MessageType;
  row?: number;
  col?: number;
  value?: string;
  formatting?: CellFormatting;
}

/**
 * Spreadsheet Editor Provider
 * Provides visual editing for 1C spreadsheet documents
 */
export class SpreadsheetEditorProvider implements vscode.CustomTextEditorProvider {
  private readonly configurationParser: ConfigurationParser;
  private readonly extensionUri: vscode.Uri;

  constructor(
    extensionUri: vscode.Uri,
    configurationParser: ConfigurationParser
  ) {
    this.extensionUri = extensionUri;
    this.configurationParser = configurationParser;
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

    // Parse spreadsheet from document
    let spreadsheetDoc: SpreadsheetDocument;
    try {
      spreadsheetDoc = await this.parseSpreadsheet(document.uri.fsPath);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to parse spreadsheet: ${error instanceof Error ? error.message : String(error)}`
      );
      return;
    }

    // Send initial spreadsheet data to webview
    this.updateWebview(webviewPanel.webview, spreadsheetDoc);

    // Handle messages from webview
    webviewPanel.webview.onDidReceiveMessage(
      async (message: WebviewMessage) => {
        await this.handleWebviewMessage(message, spreadsheetDoc, document, webviewPanel.webview);
      },
      undefined,
      []
    );

    // Handle document changes
    const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
      if (e.document.uri.toString() === document.uri.toString()) {
        // Document changed externally, reload spreadsheet
        this.parseSpreadsheet(document.uri.fsPath)
          .then(updatedSpreadsheet => {
            spreadsheetDoc = updatedSpreadsheet;
            this.updateWebview(webviewPanel.webview, spreadsheetDoc);
          })
          .catch(error => {
            console.error('Failed to reload spreadsheet:', error);
          });
      }
    });

    // Cleanup on panel disposal
    webviewPanel.onDidDispose(() => {
      changeDocumentSubscription.dispose();
    });
  }

  /**
   * Parse spreadsheet document from file
   */
  private async parseSpreadsheet(filePath: string): Promise<SpreadsheetDocument> {
    // Use configuration parser to read and parse the spreadsheet XML
    const content = await this.configurationParser.parseSpreadsheetDocument(filePath);
    return content;
  }

  /**
   * Update webview with spreadsheet data
   */
  private updateWebview(webview: vscode.Webview, spreadsheet: SpreadsheetDocument): void {
    const message: ExtensionMessage = {
      type: MessageType.updateSpreadsheet,
      spreadsheet: spreadsheet,
    };

    webview.postMessage(message);
  }

  /**
   * Handle messages from webview
   */
  private async handleWebviewMessage(
    message: WebviewMessage,
    spreadsheetDoc: SpreadsheetDocument,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    switch (message.type) {
      case MessageType.cellUpdated:
        await this.handleCellUpdate(message.row, message.col, message.value, spreadsheetDoc, document, webview);
        break;
      case MessageType.cellFormattingUpdated:
        await this.handleCellFormattingUpdate(message.row, message.col, message.formatting, spreadsheetDoc, document, webview);
        break;
      case MessageType.rowAdded:
        await this.handleRowAdd(message.row, spreadsheetDoc, document, webview);
        break;
      case MessageType.rowDeleted:
        await this.handleRowDelete(message.row, spreadsheetDoc, document, webview);
        break;
      case MessageType.columnAdded:
        await this.handleColumnAdd(message.col, spreadsheetDoc, document, webview);
        break;
      case MessageType.columnDeleted:
        await this.handleColumnDelete(message.col, spreadsheetDoc, document, webview);
        break;
    }
  }

  /**
   * Handle cell content update
   */
  private async handleCellUpdate(
    row: number | undefined,
    col: number | undefined,
    value: string | undefined,
    spreadsheetDoc: SpreadsheetDocument,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (row === undefined || col === undefined || value === undefined) {
      return;
    }

    try {
      // Find or create cell
      let cell = spreadsheetDoc.cells.find(c => c.row === row && c.col === col);
      
      if (!cell) {
        cell = {
          row,
          col,
          value: '',
        };
        spreadsheetDoc.cells.push(cell);
      }

      // Update cell value
      cell.value = value;

      // Save spreadsheet to file
      await this.saveSpreadsheetToFile(spreadsheetDoc, document);

      // Update webview with latest spreadsheet
      this.updateWebview(webview, spreadsheetDoc);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to update cell: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle cell formatting update
   */
  private async handleCellFormattingUpdate(
    row: number | undefined,
    col: number | undefined,
    formatting: CellFormatting | undefined,
    spreadsheetDoc: SpreadsheetDocument,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (row === undefined || col === undefined || !formatting) {
      return;
    }

    try {
      // Find or create cell
      let cell = spreadsheetDoc.cells.find(c => c.row === row && c.col === col);
      
      if (!cell) {
        cell = {
          row,
          col,
          value: '',
        };
        spreadsheetDoc.cells.push(cell);
      }

      // Update cell formatting
      cell.formatting = { ...cell.formatting, ...formatting };

      // Save spreadsheet to file
      await this.saveSpreadsheetToFile(spreadsheetDoc, document);

      // Update webview with latest spreadsheet
      this.updateWebview(webview, spreadsheetDoc);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to update cell formatting: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle row addition
   */
  private async handleRowAdd(
    row: number | undefined,
    spreadsheetDoc: SpreadsheetDocument,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (row === undefined) {
      return;
    }

    try {
      // Shift all cells at or after this row down by 1
      for (const cell of spreadsheetDoc.cells) {
        if (cell.row >= row) {
          cell.row++;
        }
      }

      // Update merged areas
      for (const area of spreadsheetDoc.mergedAreas) {
        if (area.startRow >= row) {
          area.startRow++;
        }
        if (area.endRow >= row) {
          area.endRow++;
        }
      }

      // Increment row count
      spreadsheetDoc.rowCount++;

      // Save spreadsheet to file
      await this.saveSpreadsheetToFile(spreadsheetDoc, document);

      // Update webview with latest spreadsheet
      this.updateWebview(webview, spreadsheetDoc);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to add row: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle row deletion
   */
  private async handleRowDelete(
    row: number | undefined,
    spreadsheetDoc: SpreadsheetDocument,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (row === undefined) {
      return;
    }

    try {
      // Remove all cells in this row
      spreadsheetDoc.cells = spreadsheetDoc.cells.filter(c => c.row !== row);

      // Shift all cells after this row up by 1
      for (const cell of spreadsheetDoc.cells) {
        if (cell.row > row) {
          cell.row--;
        }
      }

      // Update merged areas
      spreadsheetDoc.mergedAreas = spreadsheetDoc.mergedAreas.filter(
        area => !(area.startRow === row && area.endRow === row)
      );

      for (const area of spreadsheetDoc.mergedAreas) {
        if (area.startRow > row) {
          area.startRow--;
        }
        if (area.endRow > row) {
          area.endRow--;
        }
      }

      // Decrement row count
      spreadsheetDoc.rowCount = Math.max(0, spreadsheetDoc.rowCount - 1);

      // Save spreadsheet to file
      await this.saveSpreadsheetToFile(spreadsheetDoc, document);

      // Update webview with latest spreadsheet
      this.updateWebview(webview, spreadsheetDoc);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to delete row: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle column addition
   */
  private async handleColumnAdd(
    col: number | undefined,
    spreadsheetDoc: SpreadsheetDocument,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (col === undefined) {
      return;
    }

    try {
      // Shift all cells at or after this column right by 1
      for (const cell of spreadsheetDoc.cells) {
        if (cell.col >= col) {
          cell.col++;
        }
      }

      // Update merged areas
      for (const area of spreadsheetDoc.mergedAreas) {
        if (area.startCol >= col) {
          area.startCol++;
        }
        if (area.endCol >= col) {
          area.endCol++;
        }
      }

      // Increment column count
      spreadsheetDoc.colCount++;

      // Save spreadsheet to file
      await this.saveSpreadsheetToFile(spreadsheetDoc, document);

      // Update webview with latest spreadsheet
      this.updateWebview(webview, spreadsheetDoc);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to add column: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Handle column deletion
   */
  private async handleColumnDelete(
    col: number | undefined,
    spreadsheetDoc: SpreadsheetDocument,
    document: vscode.TextDocument,
    webview: vscode.Webview
  ): Promise<void> {
    if (col === undefined) {
      return;
    }

    try {
      // Remove all cells in this column
      spreadsheetDoc.cells = spreadsheetDoc.cells.filter(c => c.col !== col);

      // Shift all cells after this column left by 1
      for (const cell of spreadsheetDoc.cells) {
        if (cell.col > col) {
          cell.col--;
        }
      }

      // Update merged areas
      spreadsheetDoc.mergedAreas = spreadsheetDoc.mergedAreas.filter(
        area => !(area.startCol === col && area.endCol === col)
      );

      for (const area of spreadsheetDoc.mergedAreas) {
        if (area.startCol > col) {
          area.startCol--;
        }
        if (area.endCol > col) {
          area.endCol--;
        }
      }

      // Decrement column count
      spreadsheetDoc.colCount = Math.max(0, spreadsheetDoc.colCount - 1);

      // Save spreadsheet to file
      await this.saveSpreadsheetToFile(spreadsheetDoc, document);

      // Update webview with latest spreadsheet
      this.updateWebview(webview, spreadsheetDoc);
    } catch (error) {
      vscode.window.showErrorMessage(
        `Failed to delete column: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Save spreadsheet document to file
   */
  private async saveSpreadsheetToFile(
    spreadsheetDoc: SpreadsheetDocument,
    _document: vscode.TextDocument
  ): Promise<void> {
    // Save using configuration parser
    await this.configurationParser.saveSpreadsheetDocument(spreadsheetDoc);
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
  <title>Spreadsheet Editor</title>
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
      flex-direction: column;
      height: 100vh;
      width: 100%;
    }

    .toolbar {
      padding: 8px;
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      border-bottom: 1px solid var(--vscode-panel-border);
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .toolbar button {
      padding: 4px 12px;
      background-color: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      cursor: pointer;
      border-radius: 2px;
    }

    .toolbar button:hover {
      background-color: var(--vscode-button-hoverBackground);
    }

    .spreadsheet-container {
      flex: 1;
      overflow: auto;
      padding: 10px;
    }

    .spreadsheet-table {
      border-collapse: collapse;
      background-color: var(--vscode-editor-background);
    }

    .spreadsheet-table th,
    .spreadsheet-table td {
      border: 1px solid var(--vscode-panel-border);
      padding: 4px 8px;
      min-width: 80px;
      height: 24px;
      text-align: left;
      vertical-align: middle;
    }

    .spreadsheet-table th {
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      font-weight: bold;
      text-align: center;
      position: sticky;
      top: 0;
      z-index: 10;
    }

    .spreadsheet-table td {
      background-color: var(--vscode-input-background);
      cursor: cell;
    }

    .spreadsheet-table td:hover {
      background-color: var(--vscode-list-hoverBackground);
    }

    .spreadsheet-table td.selected {
      background-color: var(--vscode-list-activeSelectionBackground);
      color: var(--vscode-list-activeSelectionForeground);
      outline: 2px solid var(--vscode-focusBorder);
    }

    .spreadsheet-table td.merged {
      background-color: var(--vscode-editor-selectionBackground);
    }

    .spreadsheet-table td input {
      width: 100%;
      border: none;
      background: transparent;
      color: inherit;
      font: inherit;
      padding: 0;
      outline: none;
    }

    .row-header {
      background-color: var(--vscode-editor-inactiveSelectionBackground);
      font-weight: bold;
      text-align: center;
      min-width: 40px;
      position: sticky;
      left: 0;
      z-index: 5;
    }

    .empty-message {
      text-align: center;
      padding: 40px;
      color: var(--vscode-descriptionForeground);
    }

    /* Formatting styles */
    .cell-bold {
      font-weight: bold;
    }

    .cell-italic {
      font-style: italic;
    }

    .cell-underline {
      text-decoration: underline;
    }

    .cell-align-left {
      text-align: left;
    }

    .cell-align-center {
      text-align: center;
    }

    .cell-align-right {
      text-align: right;
    }

    .cell-valign-top {
      vertical-align: top;
    }

    .cell-valign-middle {
      vertical-align: middle;
    }

    .cell-valign-bottom {
      vertical-align: bottom;
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Toolbar -->
    <div class="toolbar">
      <button id="add-row-btn">Add Row</button>
      <button id="delete-row-btn">Delete Row</button>
      <button id="add-col-btn">Add Column</button>
      <button id="delete-col-btn">Delete Column</button>
      <span style="margin-left: auto; color: var(--vscode-descriptionForeground);">
        Selected: <span id="selected-cell">None</span>
      </span>
    </div>

    <!-- Spreadsheet -->
    <div class="spreadsheet-container">
      <div id="spreadsheet-content"></div>
    </div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    let spreadsheetDoc = null;
    let selectedCell = null;

    // Handle messages from extension
    window.addEventListener('message', event => {
      const message = event.data;

      switch (message.type) {
        case 'updateSpreadsheet':
          spreadsheetDoc = message.spreadsheet;
          render();
          break;
        case 'error':
          showError(message.error);
          break;
      }
    });

    // Toolbar button handlers
    document.getElementById('add-row-btn').addEventListener('click', () => {
      if (selectedCell) {
        vscode.postMessage({
          type: 'rowAdded',
          row: selectedCell.row
        });
      } else {
        vscode.postMessage({
          type: 'rowAdded',
          row: spreadsheetDoc ? spreadsheetDoc.rowCount : 0
        });
      }
    });

    document.getElementById('delete-row-btn').addEventListener('click', () => {
      if (selectedCell) {
        vscode.postMessage({
          type: 'rowDeleted',
          row: selectedCell.row
        });
      }
    });

    document.getElementById('add-col-btn').addEventListener('click', () => {
      if (selectedCell) {
        vscode.postMessage({
          type: 'columnAdded',
          col: selectedCell.col
        });
      } else {
        vscode.postMessage({
          type: 'columnAdded',
          col: spreadsheetDoc ? spreadsheetDoc.colCount : 0
        });
      }
    });

    document.getElementById('delete-col-btn').addEventListener('click', () => {
      if (selectedCell) {
        vscode.postMessage({
          type: 'columnDeleted',
          col: selectedCell.col
        });
      }
    });

    function render() {
      const container = document.getElementById('spreadsheet-content');

      if (!spreadsheetDoc) {
        container.innerHTML = '<div class="empty-message">No spreadsheet loaded</div>';
        return;
      }

      // Create table
      const table = document.createElement('table');
      table.className = 'spreadsheet-table';

      // Create header row with column letters
      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');
      
      // Empty cell for row header column
      const emptyHeader = document.createElement('th');
      emptyHeader.className = 'row-header';
      headerRow.appendChild(emptyHeader);

      // Column headers (A, B, C, ...)
      for (let col = 0; col < spreadsheetDoc.colCount; col++) {
        const th = document.createElement('th');
        th.textContent = getColumnLetter(col);
        headerRow.appendChild(th);
      }
      
      thead.appendChild(headerRow);
      table.appendChild(thead);

      // Create table body with cells
      const tbody = document.createElement('tbody');
      
      for (let row = 0; row < spreadsheetDoc.rowCount; row++) {
        const tr = document.createElement('tr');
        
        // Row header
        const rowHeader = document.createElement('td');
        rowHeader.className = 'row-header';
        rowHeader.textContent = (row + 1).toString();
        tr.appendChild(rowHeader);

        // Data cells
        for (let col = 0; col < spreadsheetDoc.colCount; col++) {
          const td = document.createElement('td');
          
          // Find cell data
          const cellData = spreadsheetDoc.cells.find(c => c.row === row && c.col === col);
          
          if (cellData) {
            td.textContent = cellData.value;
            
            // Apply formatting
            if (cellData.formatting) {
              applyFormatting(td, cellData.formatting);
            }
          }

          // Check if cell is part of merged area
          const mergedArea = spreadsheetDoc.mergedAreas.find(
            area => row >= area.startRow && row <= area.endRow && 
                    col >= area.startCol && col <= area.endCol
          );

          if (mergedArea) {
            td.classList.add('merged');
            
            // Only show content in top-left cell of merged area
            if (row !== mergedArea.startRow || col !== mergedArea.startCol) {
              td.textContent = '';
              td.style.display = 'none';
            } else {
              // Set colspan and rowspan for merged cell
              const colspan = mergedArea.endCol - mergedArea.startCol + 1;
              const rowspan = mergedArea.endRow - mergedArea.startRow + 1;
              if (colspan > 1) {td.colSpan = colspan;}
              if (rowspan > 1) {td.rowSpan = rowspan;}
            }
          }

          // Add click handler
          td.addEventListener('click', () => {
            selectCell(row, col, td);
          });

          // Add double-click handler for editing
          td.addEventListener('dblclick', () => {
            editCell(row, col, td);
          });

          tr.appendChild(td);
        }

        tbody.appendChild(tr);
      }

      table.appendChild(tbody);
      container.innerHTML = '';
      container.appendChild(table);
    }

    function selectCell(row, col, element) {
      // Remove previous selection
      document.querySelectorAll('.spreadsheet-table td.selected').forEach(td => {
        td.classList.remove('selected');
      });

      // Add selection to clicked cell
      element.classList.add('selected');
      
      selectedCell = { row, col };
      
      // Update selected cell display
      document.getElementById('selected-cell').textContent = 
        \`\${getColumnLetter(col)}\${row + 1}\`;
    }

    function editCell(row, col, element) {
      const currentValue = element.textContent;
      
      // Create input element
      const input = document.createElement('input');
      input.type = 'text';
      input.value = currentValue;
      
      // Replace cell content with input
      element.textContent = '';
      element.appendChild(input);
      input.focus();
      input.select();

      // Handle blur (save changes)
      const saveChanges = () => {
        const newValue = input.value;
        element.textContent = newValue;
        
        // Notify extension
        vscode.postMessage({
          type: 'cellUpdated',
          row: row,
          col: col,
          value: newValue
        });
      };

      input.addEventListener('blur', saveChanges);
      
      // Handle Enter key
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          input.blur();
        } else if (e.key === 'Escape') {
          element.textContent = currentValue;
        }
      });
    }

    function applyFormatting(element, formatting) {
      if (formatting.bold) {element.classList.add('cell-bold');}
      if (formatting.italic) {element.classList.add('cell-italic');}
      if (formatting.underline) {element.classList.add('cell-underline');}
      
      if (formatting.fontSize) {
        element.style.fontSize = \`\${formatting.fontSize}px\`;
      }
      
      if (formatting.fontColor) {
        element.style.color = formatting.fontColor;
      }
      
      if (formatting.backgroundColor) {
        element.style.backgroundColor = formatting.backgroundColor;
      }
      
      if (formatting.horizontalAlign) {
        element.classList.add(\`cell-align-\${formatting.horizontalAlign}\`);
      }
      
      if (formatting.verticalAlign) {
        element.classList.add(\`cell-valign-\${formatting.verticalAlign}\`);
      }
      
      if (formatting.borderTop) {
        element.style.borderTop = '2px solid var(--vscode-foreground)';
      }
      if (formatting.borderBottom) {
        element.style.borderBottom = '2px solid var(--vscode-foreground)';
      }
      if (formatting.borderLeft) {
        element.style.borderLeft = '2px solid var(--vscode-foreground)';
      }
      if (formatting.borderRight) {
        element.style.borderRight = '2px solid var(--vscode-foreground)';
      }
    }

    function getColumnLetter(col) {
      let letter = '';
      let num = col;
      
      while (num >= 0) {
        letter = String.fromCharCode(65 + (num % 26)) + letter;
        num = Math.floor(num / 26) - 1;
      }
      
      return letter;
    }

    function showError(message) {
      console.error('Spreadsheet Editor Error:', message);
    }
  </script>
</body>
</html>`;
  }
}
