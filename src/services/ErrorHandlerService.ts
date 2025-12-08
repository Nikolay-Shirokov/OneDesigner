import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { ValidationError } from '../models/PropertyDefinition';

/**
 * Context for error reporting
 */
export interface ErrorContext {
  /** Path to the file being parsed */
  filePath: string;
  
  /** Line number where error occurred (optional) */
  line?: number;
  
  /** Column number where error occurred (optional) */
  column?: number;
  
  /** Type of object being parsed (optional) */
  objectType?: string;
  
  /** Additional context information */
  additionalInfo?: string;
}

/**
 * Context for file operations
 */
export interface FileOperation {
  /** Type of operation */
  type: 'read' | 'write' | 'delete' | 'backup' | 'restore';
  
  /** Path to the file */
  filePath: string;
  
  /** Additional operation details */
  details?: string;
}

/**
 * Error Handler Service for managing errors throughout the extension
 * Implements comprehensive error handling with logging, user notifications, and data protection
 */
export class ErrorHandlerService {
  private outputChannel: vscode.OutputChannel;
  private diagnosticCollection: vscode.DiagnosticCollection;
  private backupDirectory: string;
  
  constructor(context: vscode.ExtensionContext) {
    // Create output channel for logging
    this.outputChannel = vscode.window.createOutputChannel('1C Configuration Tools');
    
    // Create diagnostic collection for Problems panel
    this.diagnosticCollection = vscode.languages.createDiagnosticCollection('1c-config');
    
    // Set up backup directory
    this.backupDirectory = path.join(context.globalStorageUri.fsPath, 'backups');
    this.ensureBackupDirectory();
    
    // Register for disposal
    context.subscriptions.push(this.outputChannel);
    context.subscriptions.push(this.diagnosticCollection);
  }
  
  /**
   * Handles parsing errors with full context logging
   * @param error The error that occurred
   * @param context Context information about the parsing operation
   */
  handleParsingError(error: Error, context: ErrorContext): void {
    // Build detailed error message
    const errorMessage = this.buildParsingErrorMessage(error, context);
    
    // Log to output channel with full context
    this.logError('Parsing Error', errorMessage, context);
    
    // Add diagnostic to Problems panel
    this.addDiagnostic(context.filePath, errorMessage, context.line, context.column);
    
    // Show user notification
    this.showErrorNotification(
      `Failed to parse ${context.objectType || 'file'}: ${path.basename(context.filePath)}`,
      'View Details',
      () => this.outputChannel.show()
    );
  }
  
  /**
   * Handles validation errors
   * @param errors Array of validation errors
   * @param filePath Path to the file with validation errors
   */
  handleValidationError(errors: ValidationError[], filePath: string): void {
    if (errors.length === 0) {
      return;
    }
    
    // Log each validation error
    const errorSummary = `Validation failed with ${errors.length} error(s)`;
    this.logError('Validation Error', errorSummary, { filePath });
    
    errors.forEach((error, index) => {
      const message = `  ${index + 1}. [${error.severity.toUpperCase()}] ${error.path}: ${error.message}`;
      this.outputChannel.appendLine(message);
      
      // Add diagnostic for each error
      this.addDiagnostic(
        filePath,
        error.message,
        undefined,
        undefined,
        error.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning
      );
    });
    
    // Show user notification
    const errorCount = errors.filter(e => e.severity === 'error').length;
    const warningCount = errors.filter(e => e.severity === 'warning').length;
    
    let message = 'Validation failed: ';
    if (errorCount > 0) {
      message += `${errorCount} error(s)`;
    }
    if (warningCount > 0) {
      message += errorCount > 0 ? `, ${warningCount} warning(s)` : `${warningCount} warning(s)`;
    }
    
    this.showErrorNotification(message, 'View Problems', () => {
      vscode.commands.executeCommand('workbench.action.problems.focus');
    });
  }
  
  /**
   * Handles file operation errors with data protection
   * @param error The error that occurred
   * @param operation Details about the file operation
   */
  handleFileOperationError(error: Error, operation: FileOperation): void {
    // Build detailed error message
    const errorMessage = this.buildFileOperationErrorMessage(error, operation);
    
    // Log to output channel
    this.logError('File Operation Error', errorMessage, operation);
    
    // For write operations, ensure no data loss
    if (operation.type === 'write') {
      this.outputChannel.appendLine('  ⚠️  Write operation failed - original file preserved');
      
      // Check if backup exists and offer restore
      const backupPath = this.getBackupPath(operation.filePath);
      if (fs.existsSync(backupPath)) {
        this.showErrorNotification(
          `Failed to save ${path.basename(operation.filePath)}. Original file preserved.`,
          'Restore Backup',
          () => this.restoreBackup(operation.filePath)
        );
      } else {
        this.showErrorNotification(
          `Failed to save ${path.basename(operation.filePath)}. Original file preserved.`,
          'View Details',
          () => this.outputChannel.show()
        );
      }
    } else {
      // For other operations, just show notification
      this.showErrorNotification(
        `File operation failed: ${operation.type} on ${path.basename(operation.filePath)}`,
        'View Details',
        () => this.outputChannel.show()
      );
    }
  }
  
  /**
   * Handles configuration loading errors with diagnostic information
   * @param error The error that occurred
   * @param configPath Path to the configuration directory
   */
  handleConfigurationLoadError(error: Error, configPath: string): void {
    // Build diagnostic information
    const diagnosticInfo = this.buildConfigurationDiagnostics(configPath);
    
    // Log error with diagnostics
    this.logError('Configuration Load Error', error.message, { filePath: configPath });
    this.outputChannel.appendLine('\n📊 Configuration Diagnostics:');
    this.outputChannel.appendLine(diagnosticInfo);
    
    // Show user notification
    this.showErrorNotification(
      'Failed to load 1C configuration',
      'View Diagnostics',
      () => this.outputChannel.show()
    );
  }
  
  /**
   * Handles invalid operation attempts with clear explanations
   * @param operation Description of the operation
   * @param reason Why the operation is not allowed
   * @param suggestion Optional suggestion for the user
   */
  handleInvalidOperation(operation: string, reason: string, suggestion?: string): void {
    // Log the invalid operation
    this.outputChannel.appendLine(`\n⚠️  Invalid Operation Attempt`);
    this.outputChannel.appendLine(`   Time: ${new Date().toISOString()}`);
    this.outputChannel.appendLine(`   Operation: ${operation}`);
    this.outputChannel.appendLine(`   Reason: ${reason}`);
    if (suggestion) {
      this.outputChannel.appendLine(`   Suggestion: ${suggestion}`);
    }
    
    // Show user notification with explanation
    void vscode.window.showWarningMessage(
      `Cannot ${operation}: ${reason}`,
      'View Details'
    ).then(selection => {
      if (selection === 'View Details') {
        this.outputChannel.show();
      }
    });
  }
  
  /**
   * Creates a backup of a file before modification
   * @param filePath Path to the file to backup
   * @returns Path to the backup file, or null if backup failed
   */
  async createBackup(filePath: string): Promise<string | null> {
    try {
      // Ensure file exists
      if (!fs.existsSync(filePath)) {
        this.outputChannel.appendLine(`⚠️  Cannot backup non-existent file: ${filePath}`);
        return null;
      }
      
      // Create backup path
      const backupPath = this.getBackupPath(filePath);
      const backupDir = path.dirname(backupPath);
      
      // Ensure backup directory exists
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      
      // Copy file to backup location
      fs.copyFileSync(filePath, backupPath);
      
      // Log backup creation
      this.outputChannel.appendLine(`✓ Backup created: ${backupPath}`);
      
      return backupPath;
    } catch (error) {
      this.handleFileOperationError(
        error as Error,
        { type: 'backup', filePath, details: 'Failed to create backup' }
      );
      return null;
    }
  }
  
  /**
   * Restores a file from backup
   * @param filePath Path to the file to restore
   * @returns True if restore was successful
   */
  async restoreBackup(filePath: string): Promise<boolean> {
    try {
      const backupPath = this.getBackupPath(filePath);
      
      if (!fs.existsSync(backupPath)) {
        vscode.window.showErrorMessage(`No backup found for ${path.basename(filePath)}`);
        return false;
      }
      
      // Restore from backup
      fs.copyFileSync(backupPath, filePath);
      
      // Log restore
      this.outputChannel.appendLine(`✓ File restored from backup: ${filePath}`);
      
      vscode.window.showInformationMessage(`File restored from backup: ${path.basename(filePath)}`);
      return true;
    } catch (error) {
      this.handleFileOperationError(
        error as Error,
        { type: 'restore', filePath, details: 'Failed to restore from backup' }
      );
      return false;
    }
  }
  
  /**
   * Clears all diagnostics
   */
  clearDiagnostics(): void {
    this.diagnosticCollection.clear();
  }
  
  /**
   * Clears diagnostics for a specific file
   * @param filePath Path to the file
   */
  clearFileDiagnostics(filePath: string): void {
    const uri = vscode.Uri.file(filePath);
    this.diagnosticCollection.delete(uri);
  }
  
  /**
   * Shows the output channel
   */
  showOutput(): void {
    this.outputChannel.show();
  }
  
  /**
   * Builds a detailed parsing error message
   */
  private buildParsingErrorMessage(error: Error, context: ErrorContext): string {
    let message = error.message;
    
    if (context.line !== undefined) {
      message += ` at line ${context.line}`;
      if (context.column !== undefined) {
        message += `, column ${context.column}`;
      }
    }
    
    if (context.additionalInfo) {
      message += `\n   Additional info: ${context.additionalInfo}`;
    }
    
    return message;
  }
  
  /**
   * Builds a detailed file operation error message
   */
  private buildFileOperationErrorMessage(error: Error, operation: FileOperation): string {
    let message = `${operation.type.toUpperCase()} operation failed: ${error.message}`;
    
    if (operation.details) {
      message += `\n   Details: ${operation.details}`;
    }
    
    return message;
  }
  
  /**
   * Builds diagnostic information about configuration structure
   */
  private buildConfigurationDiagnostics(configPath: string): string {
    const diagnostics: string[] = [];
    
    // Check if path exists
    if (!fs.existsSync(configPath)) {
      diagnostics.push(`  ❌ Configuration path does not exist: ${configPath}`);
      return diagnostics.join('\n');
    }
    
    // Check if it's a directory
    const stats = fs.statSync(configPath);
    if (!stats.isDirectory()) {
      diagnostics.push(`  ❌ Configuration path is not a directory: ${configPath}`);
      return diagnostics.join('\n');
    }
    
    diagnostics.push(`  ✓ Configuration directory exists: ${configPath}`);
    
    // Check for Configuration.xml
    const configXmlPath = path.join(configPath, 'Configuration.xml');
    if (fs.existsSync(configXmlPath)) {
      diagnostics.push(`  ✓ Configuration.xml found`);
    } else {
      diagnostics.push(`  ❌ Configuration.xml not found`);
    }
    
    // Check for common metadata folders
    const metadataFolders = [
      'CommonModules',
      'Catalogs',
      'Documents',
      'Reports',
      'DataProcessors',
    ];
    
    const foundFolders: string[] = [];
    const missingFolders: string[] = [];
    
    for (const folder of metadataFolders) {
      const folderPath = path.join(configPath, folder);
      if (fs.existsSync(folderPath)) {
        foundFolders.push(folder);
      } else {
        missingFolders.push(folder);
      }
    }
    
    if (foundFolders.length > 0) {
      diagnostics.push(`  ✓ Found metadata folders: ${foundFolders.join(', ')}`);
    }
    
    if (missingFolders.length > 0) {
      diagnostics.push(`  ℹ️  Missing metadata folders: ${missingFolders.join(', ')}`);
    }
    
    return diagnostics.join('\n');
  }
  
  /**
   * Logs an error to the output channel with full context
   */
  private logError(errorType: string, message: string, context: ErrorContext | FileOperation | { filePath: string }): void {
    this.outputChannel.appendLine(`\n❌ ${errorType}`);
    this.outputChannel.appendLine(`   Time: ${new Date().toISOString()}`);
    this.outputChannel.appendLine(`   Message: ${message}`);
    
    // Log context details
    if ('filePath' in context && context.filePath) {
      this.outputChannel.appendLine(`   File: ${context.filePath}`);
    }
    if ('line' in context && context.line !== undefined) {
      this.outputChannel.appendLine(`   Line: ${context.line}`);
    }
    if ('column' in context && context.column !== undefined) {
      this.outputChannel.appendLine(`   Column: ${context.column}`);
    }
    if ('objectType' in context && context.objectType) {
      this.outputChannel.appendLine(`   Object Type: ${context.objectType}`);
    }
    if ('type' in context && context.type) {
      this.outputChannel.appendLine(`   Operation Type: ${context.type}`);
    }
    if ('details' in context && context.details) {
      this.outputChannel.appendLine(`   Details: ${context.details}`);
    }
    
    // Log stack trace if available
    if (message.includes('\n')) {
      this.outputChannel.appendLine(`   Stack Trace:`);
      message.split('\n').forEach(line => {
        this.outputChannel.appendLine(`     ${line}`);
      });
    }
  }
  
  /**
   * Adds a diagnostic to the Problems panel
   */
  private addDiagnostic(
    filePath: string,
    message: string,
    line?: number,
    column?: number,
    severity: vscode.DiagnosticSeverity = vscode.DiagnosticSeverity.Error
  ): void {
    const uri = vscode.Uri.file(filePath);
    
    // Create range for the diagnostic
    const range = new vscode.Range(
      line !== undefined ? line - 1 : 0,
      column !== undefined ? column - 1 : 0,
      line !== undefined ? line - 1 : 0,
      column !== undefined ? column : Number.MAX_VALUE
    );
    
    // Create diagnostic
    const diagnostic = new vscode.Diagnostic(range, message, severity);
    diagnostic.source = '1C Configuration Tools';
    
    // Get existing diagnostics for this file
    const existingDiagnostics = this.diagnosticCollection.get(uri) || [];
    
    // Add new diagnostic
    this.diagnosticCollection.set(uri, [...existingDiagnostics, diagnostic]);
  }
  
  /**
   * Shows an error notification with an action button
   */
  private showErrorNotification(
    message: string,
    actionLabel: string,
    action: () => void
  ): void {
    void vscode.window.showErrorMessage(message, actionLabel).then(selection => {
      if (selection === actionLabel) {
        action();
      }
    });
  }
  
  /**
   * Ensures the backup directory exists
   */
  private ensureBackupDirectory(): void {
    if (!fs.existsSync(this.backupDirectory)) {
      fs.mkdirSync(this.backupDirectory, { recursive: true });
    }
  }
  
  /**
   * Gets the backup path for a file
   */
  private getBackupPath(filePath: string): string {
    const fileName = path.basename(filePath);
    const timestamp = new Date().getTime();
    return path.join(this.backupDirectory, `${fileName}.${timestamp}.backup`);
  }
}
