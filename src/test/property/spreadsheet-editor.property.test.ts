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
 * **Feature: 1c-vscode-extension, Property 14: Корректность структуры после изменений**
 * **Feature: 1c-vscode-extension, Property 15: Round trip для табличного документа**
 * 
 * Property-based tests for Spreadsheet Editor
 * Validates: Requirements 6.2, 6.3, 6.4, 6.5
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

  describe('Property 14: Корректность структуры после изменений', () => {
    
    it('should maintain correct structure after adding rows', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 3, max: 8 }), // initial rowCount
          fc.integer({ min: 2, max: 5 }), // colCount
          fc.integer({ min: 0, max: 7 }), // row position to insert
          async (initialRowCount, colCount, insertRow) => {
            // Ensure insertRow is within bounds
            const rowToInsert = Math.min(insertRow, initialRowCount);
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-add-row-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create initial spreadsheet with cells
              const cellsArb = fc.array(
                spreadsheetCellArb(initialRowCount, colCount),
                { minLength: 2, maxLength: Math.min(initialRowCount * colCount, 15) }
              );
              
              const initialCells = await fc.sample(cellsArb, 1)[0];
              
              // Create a map of unique cells (last one wins if there are duplicates)
              const uniqueInitialCells = new Map<string, SpreadsheetCell>();
              for (const cell of initialCells) {
                const key = `${cell.row},${cell.col}`;
                uniqueInitialCells.set(key, cell);
              }
              
              // Add some merged areas
              const mergedAreasArb = fc.array(
                mergedAreaArb(initialRowCount, colCount),
                { minLength: 0, maxLength: 2 }
              );
              const initialMergedAreas = await fc.sample(mergedAreasArb, 1)[0];
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, initialMergedAreas, initialRowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Simulate adding a row at position rowToInsert
              // Shift all cells at or after this row down by 1
              for (const cell of spreadsheetDoc.cells) {
                if (cell.row >= rowToInsert) {
                  cell.row++;
                }
              }
              
              // Update merged areas
              for (const area of spreadsheetDoc.mergedAreas) {
                if (area.startRow >= rowToInsert) {
                  area.startRow++;
                }
                if (area.endRow >= rowToInsert) {
                  area.endRow++;
                }
              }
              
              // Increment row count
              spreadsheetDoc.rowCount++;
              
              // Save spreadsheet
              await parser.saveSpreadsheetDocument(spreadsheetDoc);
              
              // Re-parse to verify structure
              const updatedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Row count should be incremented
              expect(updatedDoc.rowCount).to.equal(initialRowCount + 1);
              
              // Property: Column count should remain unchanged
              expect(updatedDoc.colCount).to.equal(colCount);
              
              // Property: Cells before insertRow should remain at same position
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.row < rowToInsert) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row && c.col === initialCell.col
                  );
                  expect(updatedCell, `Cell at (${initialCell.row}, ${initialCell.col}) should remain`).to.not.be.undefined;
                  expect(updatedCell!.value).to.equal(initialCell.value);
                }
              }
              
              // Property: Cells at or after insertRow should be shifted down by 1
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.row >= rowToInsert) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row + 1 && c.col === initialCell.col
                  );
                  expect(updatedCell, `Cell originally at (${initialCell.row}, ${initialCell.col}) should be at (${initialCell.row + 1}, ${initialCell.col})`).to.not.be.undefined;
                  expect(updatedCell!.value).to.equal(initialCell.value);
                }
              }
              
              // Property: Merged areas should be adjusted correctly
              for (const initialArea of initialMergedAreas) {
                const expectedStartRow = initialArea.startRow >= rowToInsert ? initialArea.startRow + 1 : initialArea.startRow;
                const expectedEndRow = initialArea.endRow >= rowToInsert ? initialArea.endRow + 1 : initialArea.endRow;
                
                const updatedArea = updatedDoc.mergedAreas.find(
                  a => a.startRow === expectedStartRow && 
                       a.startCol === initialArea.startCol &&
                       a.endRow === expectedEndRow &&
                       a.endCol === initialArea.endCol
                );
                
                expect(updatedArea, `Merged area should be adjusted correctly`).to.not.be.undefined;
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

    it('should maintain correct structure after deleting rows', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 4, max: 8 }), // initial rowCount (at least 4 to have rows to delete)
          fc.integer({ min: 2, max: 5 }), // colCount
          async (initialRowCount, colCount) => {
            // Choose a row to delete (not the last row to test shifting)
            const rowToDelete = Math.floor(initialRowCount / 2);
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-del-row-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create initial spreadsheet with cells
              const cellsArb = fc.array(
                spreadsheetCellArb(initialRowCount, colCount),
                { minLength: 3, maxLength: Math.min(initialRowCount * colCount, 15) }
              );
              
              const initialCells = await fc.sample(cellsArb, 1)[0];
              
              // Create a map of unique cells (last one wins if there are duplicates)
              const uniqueInitialCells = new Map<string, SpreadsheetCell>();
              for (const cell of initialCells) {
                const key = `${cell.row},${cell.col}`;
                uniqueInitialCells.set(key, cell);
              }
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, [], initialRowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Simulate deleting a row
              // Remove all cells in this row
              spreadsheetDoc.cells = spreadsheetDoc.cells.filter(c => c.row !== rowToDelete);
              
              // Shift all cells after this row up by 1
              for (const cell of spreadsheetDoc.cells) {
                if (cell.row > rowToDelete) {
                  cell.row--;
                }
              }
              
              // Decrement row count
              spreadsheetDoc.rowCount = Math.max(0, spreadsheetDoc.rowCount - 1);
              
              // Save spreadsheet
              await parser.saveSpreadsheetDocument(spreadsheetDoc);
              
              // Re-parse to verify structure
              const updatedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Row count should be decremented
              expect(updatedDoc.rowCount).to.equal(initialRowCount - 1);
              
              // Property: Column count should remain unchanged
              expect(updatedDoc.colCount).to.equal(colCount);
              
              // Property: No cells should exist at or beyond the new row count
              const cellsBeyondBounds = updatedDoc.cells.filter(c => c.row >= updatedDoc.rowCount);
              expect(cellsBeyondBounds, 'No cells should exist beyond row count').to.be.empty;
              
              // Property: Cells before deleted row should remain at same position
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.row < rowToDelete) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row && c.col === initialCell.col
                  );
                  if (updatedCell) {
                    expect(updatedCell.value).to.equal(initialCell.value);
                  }
                }
              }
              
              // Property: Cells after deleted row should be shifted up by 1
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.row > rowToDelete) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row - 1 && c.col === initialCell.col
                  );
                  if (updatedCell) {
                    expect(updatedCell.value).to.equal(initialCell.value);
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

    it('should maintain correct structure after adding columns', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 2, max: 5 }), // rowCount
          fc.integer({ min: 3, max: 8 }), // initial colCount
          fc.integer({ min: 0, max: 7 }), // col position to insert
          async (rowCount, initialColCount, insertCol) => {
            // Ensure insertCol is within bounds
            const colToInsert = Math.min(insertCol, initialColCount);
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-add-col-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create initial spreadsheet with cells
              const cellsArb = fc.array(
                spreadsheetCellArb(rowCount, initialColCount),
                { minLength: 2, maxLength: Math.min(rowCount * initialColCount, 15) }
              );
              
              const initialCells = await fc.sample(cellsArb, 1)[0];
              
              // Create a map of unique cells (last one wins if there are duplicates)
              const uniqueInitialCells = new Map<string, SpreadsheetCell>();
              for (const cell of initialCells) {
                const key = `${cell.row},${cell.col}`;
                uniqueInitialCells.set(key, cell);
              }
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, [], rowCount, initialColCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Simulate adding a column at position colToInsert
              // Shift all cells at or after this column right by 1
              for (const cell of spreadsheetDoc.cells) {
                if (cell.col >= colToInsert) {
                  cell.col++;
                }
              }
              
              // Increment column count
              spreadsheetDoc.colCount++;
              
              // Save spreadsheet
              await parser.saveSpreadsheetDocument(spreadsheetDoc);
              
              // Re-parse to verify structure
              const updatedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Column count should be incremented
              expect(updatedDoc.colCount).to.equal(initialColCount + 1);
              
              // Property: Row count should remain unchanged
              expect(updatedDoc.rowCount).to.equal(rowCount);
              
              // Property: Cells before insertCol should remain at same position
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.col < colToInsert) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row && c.col === initialCell.col
                  );
                  if (updatedCell) {
                    expect(updatedCell.value).to.equal(initialCell.value);
                  }
                }
              }
              
              // Property: Cells at or after insertCol should be shifted right by 1
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.col >= colToInsert) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row && c.col === initialCell.col + 1
                  );
                  if (updatedCell) {
                    expect(updatedCell.value).to.equal(initialCell.value);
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

    it('should maintain correct structure after deleting columns', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 2, max: 5 }), // rowCount
          fc.integer({ min: 4, max: 8 }), // initial colCount (at least 4 to have cols to delete)
          async (rowCount, initialColCount) => {
            // Choose a column to delete (not the last column to test shifting)
            const colToDelete = Math.floor(initialColCount / 2);
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-del-col-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create initial spreadsheet with cells
              const cellsArb = fc.array(
                spreadsheetCellArb(rowCount, initialColCount),
                { minLength: 3, maxLength: Math.min(rowCount * initialColCount, 15) }
              );
              
              const initialCells = await fc.sample(cellsArb, 1)[0];
              
              // Create a map of unique cells (last one wins if there are duplicates)
              const uniqueInitialCells = new Map<string, SpreadsheetCell>();
              for (const cell of initialCells) {
                const key = `${cell.row},${cell.col}`;
                uniqueInitialCells.set(key, cell);
              }
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, [], rowCount, initialColCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Simulate deleting a column
              // Remove all cells in this column
              spreadsheetDoc.cells = spreadsheetDoc.cells.filter(c => c.col !== colToDelete);
              
              // Shift all cells after this column left by 1
              for (const cell of spreadsheetDoc.cells) {
                if (cell.col > colToDelete) {
                  cell.col--;
                }
              }
              
              // Decrement column count
              spreadsheetDoc.colCount = Math.max(0, spreadsheetDoc.colCount - 1);
              
              // Save spreadsheet
              await parser.saveSpreadsheetDocument(spreadsheetDoc);
              
              // Re-parse to verify structure
              const updatedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Column count should be decremented
              expect(updatedDoc.colCount).to.equal(initialColCount - 1);
              
              // Property: Row count should remain unchanged
              expect(updatedDoc.rowCount).to.equal(rowCount);
              
              // Property: No cells should exist at or beyond the new column count
              const cellsBeyondBounds = updatedDoc.cells.filter(c => c.col >= updatedDoc.colCount);
              expect(cellsBeyondBounds, 'No cells should exist beyond column count').to.be.empty;
              
              // Property: Cells before deleted column should remain at same position
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.col < colToDelete) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row && c.col === initialCell.col
                  );
                  if (updatedCell) {
                    expect(updatedCell.value).to.equal(initialCell.value);
                  }
                }
              }
              
              // Property: Cells after deleted column should be shifted left by 1
              for (const initialCell of uniqueInitialCells.values()) {
                if (initialCell.col > colToDelete) {
                  const updatedCell = updatedDoc.cells.find(
                    c => c.row === initialCell.row && c.col === initialCell.col - 1
                  );
                  if (updatedCell) {
                    expect(updatedCell.value).to.equal(initialCell.value);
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

  describe('Property 15: Round trip для табличного документа', () => {
    
    it('should preserve all data through save and load cycle', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 2, max: 8 }), // rowCount
          fc.integer({ min: 2, max: 8 }), // colCount
          async (rowCount, colCount) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-roundtrip-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Generate cells with values and formatting
              const cellsArb = fc.array(
                spreadsheetCellArb(rowCount, colCount),
                { minLength: 1, maxLength: Math.min(rowCount * colCount, 20) }
              );
              
              const cells = await fc.sample(cellsArb, 1)[0];
              
              // Generate merged areas
              const mergedAreasArb = fc.array(
                mergedAreaArb(rowCount, colCount),
                { minLength: 0, maxLength: 3 }
              );
              
              const mergedAreas = await fc.sample(mergedAreasArb, 1)[0];
              
              // Create initial spreadsheet XML
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', cells, mergedAreas, rowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet (load)
              const spreadsheetDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Save spreadsheet
              await parser.saveSpreadsheetDocument(spreadsheetDoc);
              
              // Re-parse spreadsheet (reload)
              const reloadedDoc = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: Row and column counts should be preserved
              expect(reloadedDoc.rowCount).to.equal(spreadsheetDoc.rowCount);
              expect(reloadedDoc.colCount).to.equal(spreadsheetDoc.colCount);
              
              // Property: All cell values should be preserved
              expect(reloadedDoc.cells.length).to.equal(spreadsheetDoc.cells.length);
              
              for (const originalCell of spreadsheetDoc.cells) {
                const reloadedCell = reloadedDoc.cells.find(
                  c => c.row === originalCell.row && c.col === originalCell.col
                );
                
                expect(reloadedCell, `Cell at (${originalCell.row}, ${originalCell.col}) should exist after round trip`).to.not.be.undefined;
                expect(reloadedCell!.value).to.equal(originalCell.value);
                
                // Property: Cell formatting should be preserved
                if (originalCell.formatting) {
                  expect(reloadedCell!.formatting, `Cell at (${originalCell.row}, ${originalCell.col}) should have formatting`).to.not.be.undefined;
                  
                  if (originalCell.formatting.bold !== undefined) {
                    expect(reloadedCell!.formatting!.bold).to.equal(originalCell.formatting.bold);
                  }
                  if (originalCell.formatting.italic !== undefined) {
                    expect(reloadedCell!.formatting!.italic).to.equal(originalCell.formatting.italic);
                  }
                  if (originalCell.formatting.underline !== undefined) {
                    expect(reloadedCell!.formatting!.underline).to.equal(originalCell.formatting.underline);
                  }
                  if (originalCell.formatting.fontSize !== undefined) {
                    expect(reloadedCell!.formatting!.fontSize).to.equal(originalCell.formatting.fontSize);
                  }
                  if (originalCell.formatting.fontColor !== undefined) {
                    expect(reloadedCell!.formatting!.fontColor).to.equal(originalCell.formatting.fontColor);
                  }
                  if (originalCell.formatting.backgroundColor !== undefined) {
                    expect(reloadedCell!.formatting!.backgroundColor).to.equal(originalCell.formatting.backgroundColor);
                  }
                  if (originalCell.formatting.horizontalAlign !== undefined) {
                    expect(reloadedCell!.formatting!.horizontalAlign).to.equal(originalCell.formatting.horizontalAlign);
                  }
                  if (originalCell.formatting.verticalAlign !== undefined) {
                    expect(reloadedCell!.formatting!.verticalAlign).to.equal(originalCell.formatting.verticalAlign);
                  }
                  if (originalCell.formatting.borderTop !== undefined) {
                    expect(reloadedCell!.formatting!.borderTop).to.equal(originalCell.formatting.borderTop);
                  }
                  if (originalCell.formatting.borderBottom !== undefined) {
                    expect(reloadedCell!.formatting!.borderBottom).to.equal(originalCell.formatting.borderBottom);
                  }
                  if (originalCell.formatting.borderLeft !== undefined) {
                    expect(reloadedCell!.formatting!.borderLeft).to.equal(originalCell.formatting.borderLeft);
                  }
                  if (originalCell.formatting.borderRight !== undefined) {
                    expect(reloadedCell!.formatting!.borderRight).to.equal(originalCell.formatting.borderRight);
                  }
                }
              }
              
              // Property: All merged areas should be preserved
              expect(reloadedDoc.mergedAreas.length).to.equal(spreadsheetDoc.mergedAreas.length);
              
              for (const originalArea of spreadsheetDoc.mergedAreas) {
                const reloadedArea = reloadedDoc.mergedAreas.find(
                  a => a.startRow === originalArea.startRow && 
                       a.startCol === originalArea.startCol &&
                       a.endRow === originalArea.endRow &&
                       a.endCol === originalArea.endCol
                );
                
                expect(reloadedArea, `Merged area (${originalArea.startRow},${originalArea.startCol})-(${originalArea.endRow},${originalArea.endCol}) should exist after round trip`).to.not.be.undefined;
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

    it('should preserve structure through multiple modifications', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 3, max: 6 }), // rowCount
          fc.integer({ min: 3, max: 6 }), // colCount
          cellValueArb,
          cellValueArb,
          async (rowCount, colCount, value1, value2) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-spreadsheet-multi-mod-'));
            const spreadsheetFile = path.join(tempDir, 'Spreadsheet.xml');
            
            try {
              // Create initial spreadsheet
              const initialCells: SpreadsheetCell[] = [
                { row: 0, col: 0, value: value1 },
                { row: 1, col: 1, value: value2 },
              ];
              
              const spreadsheetXml = createSpreadsheetXML('TestSpreadsheet', initialCells, [], rowCount, colCount);
              fs.writeFileSync(spreadsheetFile, spreadsheetXml, 'utf8');
              
              // Parse spreadsheet
              const doc1 = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Modification 1: Update a cell
              const cell = doc1.cells.find(c => c.row === 0 && c.col === 0);
              if (cell) {
                cell.value = 'Modified';
              }
              
              // Save and reload
              await parser.saveSpreadsheetDocument(doc1);
              const doc2 = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Modification 2: Add formatting
              const cell2 = doc2.cells.find(c => c.row === 1 && c.col === 1);
              if (cell2) {
                cell2.formatting = { bold: true, italic: true };
              }
              
              // Save and reload
              await parser.saveSpreadsheetDocument(doc2);
              const doc3 = await parser.parseSpreadsheetDocument(spreadsheetFile);
              
              // Property: All modifications should be preserved
              const finalCell1 = doc3.cells.find(c => c.row === 0 && c.col === 0);
              expect(finalCell1).to.not.be.undefined;
              expect(finalCell1!.value).to.equal('Modified');
              
              const finalCell2 = doc3.cells.find(c => c.row === 1 && c.col === 1);
              expect(finalCell2).to.not.be.undefined;
              expect(finalCell2!.value).to.equal(value2);
              expect(finalCell2!.formatting?.bold).to.equal(true);
              expect(finalCell2!.formatting?.italic).to.equal(true);
              
              // Property: Structure should remain intact
              expect(doc3.rowCount).to.equal(rowCount);
              expect(doc3.colCount).to.equal(colCount);
              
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
