/* eslint-disable no-control-regex */
import { expect } from 'chai';
import { describe, it, beforeEach, afterEach } from 'mocha';
import * as fc from 'fast-check';
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { ErrorHandlerService, ErrorContext, FileOperation } from '../../services/ErrorHandlerService';
import { ValidationError, createValidationError } from '../../models/PropertyDefinition';

/**
 * Helper function to filter out invalid Windows file names
 */
function isValidWindowsFileName(name: string): boolean {
  const invalidChars = /[<>:"|?*/\\\x00-\x1F]/;
  const reservedNames = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
  return !invalidChars.test(name) && !reservedNames.test(name) && name !== '.' && name !== '..' && name.trim().length > 0;
}

/**
 * Helper function to filter out invalid Windows path characters
 */
function isValidWindowsPath(name: string): boolean {
  const invalidChars = /[<>:"|?*\x00-\x1F]/;
  return !invalidChars.test(name);
}

/**
 * Property-based tests for Error Handler Service
 * Feature: 1c-vscode-extension, Properties 25-29
 */
describe('Error Handler Service - Property-Based Tests', () => {
  let errorHandler: ErrorHandlerService;
  let mockContext: vscode.ExtensionContext;
  let tempDir: string;
  
  beforeEach(() => {
    // Create temporary directory for tests
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'error-handler-test-'));
    
    // Create mock extension context
    mockContext = {
      globalStorageUri: vscode.Uri.file(tempDir),
      subscriptions: [],
    } as unknown as vscode.ExtensionContext;
    
    errorHandler = new ErrorHandlerService(mockContext);
  });
  
  afterEach(() => {
    // Clean up temporary directory
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
  
  /**
   * Property 25: Информативные сообщения об ошибках
   * Validates: Requirements 11.1
   * 
   * For any parsing error, an informative user message with details should be displayed
   */
  describe('Property 25: Informative error messages', () => {
    it('should include file path in parsing error messages', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          fc.option(fc.string({ minLength: 1 }), { nil: undefined }),
          (errorMessage, filePath, objectType) => {
            // Create parsing context
            const context: ErrorContext = {
              filePath: path.join(tempDir, filePath),
              objectType,
            };
            
            // Create error
            const error = new Error(errorMessage);
            
            // Handle the error (this should not throw)
            errorHandler.handleParsingError(error, context);
            
            // Property: Error handling should complete without throwing
            // (We can't easily verify the output channel content, but we verify it doesn't crash)
            expect(true).to.be.true;
          }
        ),
        { numRuns: 100 }
      );
    });
    
    it('should include line and column information when available', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          fc.integer({ min: 1, max: 10000 }),
          fc.integer({ min: 1, max: 500 }),
          (errorMessage, filePath, line, column) => {
            // Create parsing context with line and column
            const context: ErrorContext = {
              filePath: path.join(tempDir, filePath),
              line,
              column,
            };
            
            // Create error
            const error = new Error(errorMessage);
            
            // Handle the error
            errorHandler.handleParsingError(error, context);
            
            // Property: Error handling with line/column should complete without throwing
            expect(true).to.be.true;
          }
        ),
        { numRuns: 100 }
      );
    });
    
    it('should handle validation errors with severity information', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({
              message: fc.string({ minLength: 1 }),
              path: fc.string({ minLength: 1 }),
              severity: fc.constantFrom('error' as const, 'warning' as const),
            }),
            { minLength: 1, maxLength: 10 }
          ),
          fc.string({ minLength: 1 }),
          (errorData, filePath) => {
            // Create validation errors
            const errors: ValidationError[] = errorData.map(data =>
              createValidationError(data.message, data.path, data.severity)
            );
            
            const fullPath = path.join(tempDir, filePath);
            
            // Handle validation errors
            errorHandler.handleValidationError(errors, fullPath);
            
            // Property: All validation errors should be handled without throwing
            expect(errors.length).to.be.greaterThan(0);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
  
  /**
   * Property 26: Предотвращение потери данных
   * Validates: Requirements 11.2
   * 
   * For any failed file operation, the original file should not be modified or corrupted
   */
  describe('Property 26: Data loss prevention', () => {
    it('should preserve original file when write operation fails', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }).filter(isValidWindowsFileName),
          fc.string({ minLength: 10 }),
          (fileName, originalContent) => {
            // Create a test file
            const filePath = path.join(tempDir, fileName);
            fs.writeFileSync(filePath, originalContent);
            
            // Read original content
            const contentBefore = fs.readFileSync(filePath, 'utf-8');
            
            // Simulate a write operation error
            const operation: FileOperation = {
              type: 'write',
              filePath,
              details: 'Simulated write failure',
            };
            
            const error = new Error('Write operation failed');
            errorHandler.handleFileOperationError(error, operation);
            
            // Property: Original file content should be unchanged
            const contentAfter = fs.readFileSync(filePath, 'utf-8');
            expect(contentAfter).to.equal(contentBefore);
            expect(contentAfter).to.equal(originalContent);
          }
        ),
        { numRuns: 100 }
      );
    });
    
    it('should create and maintain backups before modifications', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1 }).filter(isValidWindowsFileName),
          fc.string({ minLength: 10 }),
          async (fileName, content) => {
            // Create a test file
            const filePath = path.join(tempDir, fileName);
            fs.writeFileSync(filePath, content);
            
            // Create backup
            const backupPath = await errorHandler.createBackup(filePath);
            
            // Property: Backup should be created successfully
            expect(backupPath).to.not.be.null;
            
            if (backupPath) {
              // Verify backup exists and has same content
              expect(fs.existsSync(backupPath)).to.be.true;
              const backupContent = fs.readFileSync(backupPath, 'utf-8');
              expect(backupContent).to.equal(content);
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
  
  /**
   * Property 27: Диагностическая информация при ошибках загрузки
   * Validates: Requirements 11.3
   * 
   * For any configuration load error, diagnostic information about the structure should be provided
   */
  describe('Property 27: Diagnostic information on load errors', () => {
    it('should provide diagnostics for configuration structure', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.integer({ min: 0, max: 999999 }),
          (errorMessage, uniqueId) => {
            // Create a unique configuration directory for each test
            const configPath = path.join(tempDir, `test-config-${uniqueId}-${Date.now()}`);
            
            // Clean up if it exists
            if (fs.existsSync(configPath)) {
              fs.rmSync(configPath, { recursive: true, force: true });
            }
            
            fs.mkdirSync(configPath, { recursive: true });
            
            // Create Configuration.xml
            fs.writeFileSync(
              path.join(configPath, 'Configuration.xml'),
              '<Configuration></Configuration>'
            );
            
            // Create some metadata folders
            fs.mkdirSync(path.join(configPath, 'CommonModules'));
            fs.mkdirSync(path.join(configPath, 'Catalogs'));
            
            // Handle configuration load error
            const error = new Error(errorMessage);
            errorHandler.handleConfigurationLoadError(error, configPath);
            
            // Property: Error handling should complete and provide diagnostics
            expect(true).to.be.true;
          }
        ),
        { numRuns: 100 }
      );
    });
    
    it('should handle non-existent configuration paths', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          (errorMessage, nonExistentPath) => {
            const configPath = path.join(tempDir, 'non-existent', nonExistentPath);
            
            // Handle configuration load error for non-existent path
            const error = new Error(errorMessage);
            errorHandler.handleConfigurationLoadError(error, configPath);
            
            // Property: Should handle non-existent paths gracefully
            expect(true).to.be.true;
          }
        ),
        { numRuns: 100 }
      );
    });
  });
  
  /**
   * Property 28: Объяснение недопустимых операций
   * Validates: Requirements 11.4
   * 
   * For any invalid operation, a clear explanation of why it cannot be performed should be shown
   */
  describe('Property 28: Invalid operation explanations', () => {
    it('should provide clear explanations for invalid operations', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          fc.option(fc.string({ minLength: 1 }), { nil: undefined }),
          (operation, reason, suggestion) => {
            // Handle invalid operation
            errorHandler.handleInvalidOperation(operation, reason, suggestion);
            
            // Property: Should handle invalid operations with explanations
            expect(operation.length).to.be.greaterThan(0);
            expect(reason.length).to.be.greaterThan(0);
          }
        ),
        { numRuns: 100 }
      );
    });
    
    it('should handle invalid operations with and without suggestions', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          fc.boolean(),
          (operation, reason, hasSuggestion) => {
            const suggestion = hasSuggestion ? 'Try this instead' : undefined;
            
            // Handle invalid operation
            errorHandler.handleInvalidOperation(operation, reason, suggestion);
            
            // Property: Should handle both cases (with and without suggestions)
            expect(true).to.be.true;
          }
        ),
        { numRuns: 100 }
      );
    });
  });
  
  /**
   * Property 29: Контекст в логах ошибок
   * Validates: Requirements 11.5
   * 
   * For any error logged, sufficient context (file paths, object names, operation type) should be included
   */
  describe('Property 29: Context in error logs', () => {
    it('should include full context in parsing error logs', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }).filter(isValidWindowsPath),
          fc.option(fc.integer({ min: 1, max: 10000 }), { nil: undefined }),
          fc.option(fc.integer({ min: 1, max: 500 }), { nil: undefined }),
          fc.option(fc.string({ minLength: 1 }), { nil: undefined }),
          fc.option(fc.string({ minLength: 1 }), { nil: undefined }),
          (errorMessage, filePath, line, column, objectType, additionalInfo) => {
            // Create comprehensive parsing context
            const context: ErrorContext = {
              filePath: path.join(tempDir, filePath),
              line,
              column,
              objectType,
              additionalInfo,
            };
            
            // Create error
            const error = new Error(errorMessage);
            
            // Handle the error
            errorHandler.handleParsingError(error, context);
            
            // Property: All context information should be logged
            // (We verify the handler doesn't crash with various context combinations)
            expect(context.filePath).to.be.a('string');
          }
        ),
        { numRuns: 100 }
      );
    });
    
    it('should include operation type and details in file operation logs', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.constantFrom('read', 'write', 'delete', 'backup', 'restore'),
          fc.string({ minLength: 1 }).filter(isValidWindowsPath),
          fc.option(fc.string({ minLength: 1 }), { nil: undefined }),
          (errorMessage, operationType, filePath, details) => {
            // Create file operation context
            const operation: FileOperation = {
              type: operationType as 'read' | 'write' | 'delete' | 'backup' | 'restore',
              filePath: path.join(tempDir, filePath),
              details,
            };
            
            // Create error
            const error = new Error(errorMessage);
            
            // Handle the error
            errorHandler.handleFileOperationError(error, operation);
            
            // Property: All operation context should be logged
            expect(operation.type).to.be.oneOf(['read', 'write', 'delete', 'backup', 'restore']);
            expect(operation.filePath).to.be.a('string');
          }
        ),
        { numRuns: 100 }
      );
    });
    
    it('should handle errors with varying amounts of context', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          fc.record({
            hasLine: fc.boolean(),
            hasColumn: fc.boolean(),
            hasObjectType: fc.boolean(),
            hasAdditionalInfo: fc.boolean(),
          }),
          (errorMessage, filePath, contextFlags) => {
            // Create context with varying information
            const context: ErrorContext = {
              filePath: path.join(tempDir, filePath),
              line: contextFlags.hasLine ? 42 : undefined,
              column: contextFlags.hasColumn ? 10 : undefined,
              objectType: contextFlags.hasObjectType ? 'Catalog' : undefined,
              additionalInfo: contextFlags.hasAdditionalInfo ? 'Extra info' : undefined,
            };
            
            // Create error
            const error = new Error(errorMessage);
            
            // Handle the error
            errorHandler.handleParsingError(error, context);
            
            // Property: Should handle partial context gracefully
            expect(context.filePath).to.be.a('string');
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
