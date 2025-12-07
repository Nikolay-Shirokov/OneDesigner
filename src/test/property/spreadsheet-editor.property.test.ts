import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ConfigurationParser } from '../../services/ConfigurationParser';
import { SpreadsheetCell, CellFormatting, MergedArea } from '../../providers/SpreadsheetEditorProvider';

/**
 * **Feature: 1c-vscode-extension, Property 12: Корректная отрисовка табличного документа**
 * **Feature: 1c-vscode-extension, Property 13: Обновление файла при изменении ячейки**
 * 
 * Property-based tests for Spreadsheet Editor
 * Validates: Requirements 6.2, 6.3
 */
describe('Spreadsheet Editor Property-Based Tests', () => {
  
  const parser = new ConfigurationParser();

  // Generator for cell value (simple strings to avoid XML issues)
  const cellValueArb = fc.oneof(
    fc.string({ maxLength: 50 }).filter(s => !s.includes('<') && !s.includes('>')),
    fc.integer({ min: 0, max: 10000 }).map(n => n.toString()),
    fc.double({ min: 0, max: 1000, noNaN: true }).map(n => n.toFixed(2))
  );

  // Generator for cell formatting
  const cellFormattingArb: fc.Arbitrary<CellFormatting> = fc.record({
    bold: fc.option(fc.boolean(), { nil: undefined }),
    italic: fc.option(fc.boolean(), { nil: undefined }),
    underline: fc.option(fc.boolean(), { nil: undefined }),
    fontSize: fc.option(fc.integer({ min: 8, max: 24 }), { nil: undefined }),
    fontColor: fc.option(fc.constantFrom('#000000', '#FF0000', '#00FF00', '#0000FF'), { nil: undefined }),
    backgroundColor: fc.option(fc.constantFrom('#FFFFFF', '#FFFF00', '#00FFFF', '#FF00FF'), { nil: undefined }),
    horizontalAlign: fc.option(fc.constantFrom('left' as const, 'center' as const, 'right' as const), { nil: undefined }),
    verticalAlign: fc.option(fc.constantFrom('top' as const, 'middle' as const, 'bottom' as const), { nil: undefined }),
    borderTop: fc.option(fc.boolean(), { nil: undefined }),
    borderBottom: fc.option(fc.boolean(), { nil: undefined }),
    borderLeft: fc.option(fc.boolean(), { nil: undefined }),
    borderRight: fc.option(fc.boolean(), { nil: undefined }),
  });

  // Generator for spreadsheet cell
  const spreadsheetCellArb = (maxRow: number, maxCol: number): fc.Arbitrary<SpreadsheetCell> => 
    fc.record({
      row: fc.integer({ min: 0, max: maxRow - 1 }),
      col: fc.integer({ min: 0, max: maxCol - 1 }),
      value: cellValueArb,
      formatting: fc.option(cellFormattingArb, { nil: undefined }),
    });

  // Generator for merged area
  const mergedAreaArb = (maxRow: number, maxCol: number): fc.Arbitrary<MergedArea> =>
    fc.record({
      startRow: fc.integer({ min: 0, max: maxRow - 2 }),
      startCol: fc.integer({ min: 0, max: maxCol - 2 }),
    }).chain(start => 
      fc.record({
        startRow: fc.constant(start.startRow),
        startCol: fc.constant(start.startCol),
        endRow: fc.integer({ min: start.startRow, max: Math.min(start.startRow + 3, maxRow - 1) }),
        endCol: fc.integer({ min: start.startCol, max: Math.min(start.startCol + 3, maxCol - 1) }),
      })
    );

  // Helper to create spreadsheet XML
  function createSpreadsheetXML(
    name: string,
    cells: SpreadsheetCell[],
    mergedAreas: MergedArea[],
    rowCount: number,
    colCount: number
  ): string {
    // Build rows structure
    const rows: string[] = [];
    
    for (let row = 0; row < rowCount; row++) {
      const rowCells = cells.filter(c => c.row === row);
      const cellsXml: string[] = [];
      
      for (let col = 0; col < colCount; col++) {
        // Use reverse().find() to get the last cell if there are duplicates
        const cell = rowCells.slice().reverse().find(c => c.col === col);
        
        if (cell) {
          let formatXml = '';
          if (cell.formatting) {
            const fmt = cell.formatting;
            let fontXml = '';
            
            if (fmt.bold !== undefined || fmt.italic !== undefined || fmt.underline !== undefined || 
                fmt.fontSize !== undefined || fmt.fontColor !== undefined) {
              fontXml = '<Font>';
              if (fmt.bold !== undefined) {fontXml += `<Bold>${fmt.bold}</Bold>`;}
              if (fmt.italic !== undefined) {fontXml += `<Italic>${fmt.italic}</Italic>`;}
              if (fmt.underline !== undefined) {fontXml += `<Underline>${fmt.underline}</Underline>`;}
              if (fmt.fontSize) {fontXml += `<Size>${fmt.fontSize}</Size>`;}
              if (fmt.fontColor) {fontXml += `<Color>${fmt.fontColor}</Color>`;}
              fontXml += '</Font>';
            }
            
            let bgColorXml = '';
            if (fmt.backgroundColor) {
              bgColorXml = `<BackgroundColor>${fmt.backgroundColor}</BackgroundColor>`;
            }
            
            let alignXml = '';
            if (fmt.horizontalAlign) {
              alignXml += `<HorizontalAlign>${fmt.horizontalAlign}</HorizontalAlign>`;
            }
            if (fmt.verticalAlign) {
              alignXml += `<VerticalAlign>${fmt.verticalAlign}</VerticalAlign>`;
            }
            
            let borderXml = '';
            if (fmt.borderTop !== undefined || fmt.borderBottom !== undefined || 
                fmt.borderLeft !== undefined || fmt.borderRight !== undefined) {
              borderXml = '<Border>';
              if (fmt.borderTop !== undefined) {borderXml += `<Top>${fmt.borderTop}</Top>`;}
              if (fmt.borderBottom !== undefined) {borderXml += `<Bottom>${fmt.borderBottom}</Bottom>`;}
              if (fmt.borderLeft !== undefined) {borderXml += `<Left>${fmt.borderLeft}</Left>`;}
              if (fmt.borderRight !== undefined) {borderXml += `<Right>${fmt.borderRight}</Right>`;}
              borderXml += '</Border>';
            }
            
            if (fontXml || bgColorXml || alignXml || borderXml) {
              formatXml = `<Format>${fontXml}${bgColorXml}${alignXml}${borderXml}</Format>`;
            }
          }
          
          cellsXml.push(`<Cell><Value>${escapeXml(cell.value)}</Value>${formatXml}</Cell>`);
        } else {
          cellsXml.push('<Cell><Value></Value></Cell>');
        }
      }
      
      rows.push(`<Row><Cells>${cellsXml.join('')}</Cells></Row>`);
    }

    // Build merged areas XML
    let mergedAreasXml = '';
    if (mergedAreas.length > 0) {
      const areasXml = mergedAreas.map(area => 
        `<Area><StartRow>${area.startRow}</StartRow><StartCol>${area.startCol}</StartCol><EndRow>${area.endRow}</EndRow><EndCol>${area.endCol}</EndCol></Area>`
      ).join('');
      mergedAreasXml = `<MergedAreas>${areasXml}</MergedAreas>`;
    }

    return `<?xml version="1.0" encoding="UTF-8"?>
<SpreadsheetDocument xmlns="http://v8.1c.ru/8.1/data/spreadsheet" name="${name}">
  <Rows>${rows.join('')}</Rows>
  ${mergedAreasXml}
</SpreadsheetDocument>`;
  }

  function escapeXml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  describe('Property 12: Корректная отрисовка табличного документа', () => {
    
    it('should parse spreadsheet and preserve all cell values', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 10 }), // rowCount
          fc.integer({ min: 1, max: 10 }), // colCount
          async (rowCount, colCount) => {
            // Generate cells for the spreadsheet
            const cellsArb = fc.array(
              spreadsheetCellArb(rowCount, colCount),
              { minLength: 1, maxLength: Math.min(rowCount * colCount, 20) }
            );
            
            const cells = await fc.sample(cellsArb, 1)[0];
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create spreadsheet XML
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', cells, [], rowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: All cell values should be preserved
              expect(spreadsheetDoc.cells).to.be.an('array');
              expect(spreadsheetDoc.rowCount).to.equal(rowCount);
              expect(spreadsheetDoc.colCount).to.equal(colCount);
              
              // Property: Each input cell should have corresponding parsed cell with same value
              // Create a map of unique cells (last one wins if there are duplicates)
              const uniqueCells = new Map<string, SpreadsheetCell>();
              for (const cell of cells) {
                const key = `${cell.row},${cell.col}`;
                uniqueCells.set(key, cell);
              }
              
              for (const inputCell of uniqueCells.values()) {
                const parsedCell = spreadsheetDoc.cells.find(
                  c => c.row === inputCell.row && c.col === inputCell.col
                );
                
                expect(parsedCell, `Cell at (${inputCell.row}, ${inputCell.col}) should exist`).to.not.be.undefined;
                expect(parsedCell!.value).to.equal(inputCell.value);
              }
              
            } finally {
              // Cleanup
              if (fs.existsSync(spreadsheetFile)) {
                fs.unlinkSync(spreadsheetFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should parse and preserve cell formatting', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 2, max: 5 }), // rowCount
          fc.integer({ min: 2, max: 5 }), // colCount
          async (rowCount, colCount) => {
            // Generate cells with formatting
            const cellsArb = fc.array(
              spreadsheetCellArb(rowCount, colCount),
              { minLength: 1, maxLength: Math.min(rowCount * colCount, 10) }
            );
            
            const cells = await fc.sample(cellsArb, 1)[0];
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-fmt-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', cells, [], rowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Cells with formatting should preserve formatting properties
              // Create a map of unique cells (last one wins if there are duplicates)
              const uniqueCells = new Map<string, SpreadsheetCell>();
              for (const cell of cells) {
                const key = `${cell.row},${cell.col}`;
                uniqueCells.set(key, cell);
              }
              
              for (const inputCell of uniqueCells.values()) {
                if (inputCell.formatting) {
                  const parsedCell = spreadsheetDoc.cells.find(
                    c => c.row === inputCell.row && c.col === inputCell.col
                  );
                  
                  expect(parsedCell).to.not.be.undefined;
                  
                  if (inputCell.formatting.bold !== undefined) {
                    expect(parsedCell!.formatting?.bold).to.equal(inputCell.formatting.bold);
                  }
                  if (inputCell.formatting.italic !== undefined) {
                    expect(parsedCell!.formatting?.italic).to.equal(inputCell.formatting.italic);
                  }
                  if (inputCell.formatting.fontSize !== undefined) {
                    expect(parsedCell!.formatting?.fontSize).to.equal(inputCell.formatting.fontSize);
                  }
                }
              }
              
            } finally {
              if (fs.existsSync(spreadsheetFile)) {
                fs.unlinkSync(spreadsheetFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should parse and preserve merged areas', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 3, max: 8 }), // rowCount
          fc.integer({ min: 3, max: 8 }), // colCount
          async (rowCount, colCount) => {
            // Generate merged areas
            const mergedAreasArb = fc.array(
              mergedAreaArb(rowCount, colCount),
              { minLength: 0, maxLength: 3 }
            );
            
            const mergedAreas = await fc.sample(mergedAreasArb, 1)[0];
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-merged-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', [], mergedAreas, rowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: All merged areas should be preserved
              expect(spreadsheetDoc.mergedAreas).to.be.an('array');
              expect(spreadsheetDoc.mergedAreas.length).to.equal(mergedAreas.length);
              
              // Property: Each merged area should match input
              for (const inputArea of mergedAreas) {
                const parsedArea = spreadsheetDoc.mergedAreas.find(
                  a => a.startRow === inputArea.startRow && 
                       a.startCol === inputArea.startCol &&
                       a.endRow === inputArea.endRow &&
                       a.endCol === inputArea.endCol
                );
                
                expect(parsedArea, `Merged area (${inputArea.startRow},${inputArea.startCol})-(${inputArea.endRow},${inputArea.endCol}) should exist`).to.not.be.undefined;
              }
              
            } finally {
              if (fs.existsSync(spreadsheetFile)) {
                fs.unlinkSync(spreadsheetFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should handle empty spreadsheets', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-empty-'));
      const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
      
      try {
        const spreadsheetXml = createSpreadsheetXML('EmptySpreadsheet', [], [], 0, 0);
        fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
        
        const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
        
        // Property: Empty spreadsheet should have zero dimensions
        expect(spreadsheetDoc.cells).to.be.an('array').that.is.empty;
        expect(spreadsheetDoc.mergedAreas).to.be.an('array').that.is.empty;
        expect(spreadsheetDoc.rowCount).to.equal(0);
        expect(spreadsheetDoc.colCount).to.equal(0);
        
      } finally {
        if (fs.existsSync(spreadsheetFile)) {
          fs.unlinkSync(spreadsheetFile);
        }
        if (fs.existsSync(tempDir)) {
          fs.rmdirSync(tempDir);
        }
      }
    });
  });

  describe('Property 13: Обновление файла при изменении ячейки', () => {
    
    it('should update file when cell value changes', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 2, max: 5 }), // rowCount
          fc.integer({ min: 2, max: 5 }), // colCount
          cellValueArb,
          cellValueArb,
          async (rowCount, colCount, initialValue, newValue) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-update-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create initial spreadsheet with one cell
              const initialCells: SpreadsheetCell[] = [{
                row: 0,
                col: 0,
                value: initialValue,
              }];
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, [], rowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Update cell value
              const cell = spreadsheetDoc.cells.find(c => c.row === 0 && c.col === 0);
              expect(cell).to.not.be.undefined;
              cell!.value = newValue;
              
              // Save spreadsheet
              await parser.saveSpreadsheetDocument(spreadsheetDoc);
              
              // Re-parse to verify update
              const updatedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Updated cell value should be persisted
              const updatedCell = updatedDoc.cells.find(c => c.row === 0 && c.col === 0);
              expect(updatedCell).to.not.be.undefined;
              expect(updatedCell!.value).to.equal(newValue);
              
            } finally {
              if (fs.existsSync(spreadsheetFile)) {
                fs.unlinkSync(spreadsheetFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should update file when cell formatting changes', async () => {
      await fc.assert(
        fc.asyncProperty(
          cellFormattingArb,
          async (newFormatting) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-fmt-update-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create initial spreadsheet
              const initialCells: SpreadsheetCell[] = [{
                row: 0,
                col: 0,
                value: 'Test',
              }];
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, [], 2, 2);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Update cell formatting
              const cell = spreadsheetDoc.cells.find(c => c.row === 0 && c.col === 0);
              expect(cell).to.not.be.undefined;
              cell!.formatting = newFormatting;
              
              // Save spreadsheet
              await parser.saveSpreadsheetDocument(spreadsheetDoc);
              
              // Re-parse to verify update
              const updatedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Updated cell formatting should be persisted
              const updatedCell = updatedDoc.cells.find(c => c.row === 0 && c.col === 0);
              expect(updatedCell).to.not.be.undefined;
              
              if (newFormatting.bold !== undefined) {
                expect(updatedCell!.formatting?.bold).to.equal(newFormatting.bold);
              }
              if (newFormatting.italic !== undefined) {
                expect(updatedCell!.formatting?.italic).to.equal(newFormatting.italic);
              }
              if (newFormatting.fontSize !== undefined) {
                expect(updatedCell!.formatting?.fontSize).to.equal(newFormatting.fontSize);
              }
              
            } finally {
              if (fs.existsSync(spreadsheetFile)) {
                fs.unlinkSync(spreadsheetFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should preserve all cells when updating one cell', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 3, max: 6 }), // rowCount
          fc.integer({ min: 3, max: 6 }), // colCount
          cellValueArb,
          async (rowCount, colCount, newValue) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-preserve-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create spreadsheet with multiple cells
              const cellsArb = fc.array(
                spreadsheetCellArb(rowCount, colCount),
                { minLength: 3, maxLength: Math.min(rowCount * colCount, 10) }
              );
              
              const initialCells = await fc.sample(cellsArb, 1)[0];
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, [], rowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Update one cell
              if (spreadsheetDoc.cells.length > 0) {
                const cellToUpdate = spreadsheetDoc.cells[0];
                cellToUpdate.value = newValue;
                
                // Save spreadsheet
                await parser.saveSpreadsheetDocument(spreadsheetDoc);
                
                // Re-parse to verify
                const updatedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
                
                // Property: All cells should still exist
                expect(updatedDoc.cells.length).to.equal(spreadsheetDoc.cells.length);
                
                // Property: Updated cell should have new value
                const updatedCell = updatedDoc.cells.find(
                  c => c.row === cellToUpdate.row && c.col === cellToUpdate.col
                );
                expect(updatedCell).to.not.be.undefined;
                expect(updatedCell!.value).to.equal(newValue);
                
                // Property: Other cells should remain unchanged
                for (const cell of spreadsheetDoc.cells) {
                  if (cell.row !== cellToUpdate.row || cell.col !== cellToUpdate.col) {
                    const otherCell = updatedDoc.cells.find(
                      c => c.row === cell.row && c.col === cell.col
                    );
                    expect(otherCell).to.not.be.undefined;
                    expect(otherCell!.value).to.equal(cell.value);
                  }
                }
              }
              
            } finally {
              if (fs.existsSync(spreadsheetFile)) {
                fs.unlinkSync(spreadsheetFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
