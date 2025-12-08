import * as vscode from 'vscode';
import { MetadataTreeProvider } from './providers/MetadataTreeProvider';
import { PropertiesPaletteProvider } from './providers/PropertiesPaletteProvider';
import { FormEditorProvider } from './providers/FormEditorProvider';
import { SpreadsheetEditorProvider } from './providers/SpreadsheetEditorProvider';
import { QueryBuilderProvider } from './providers/QueryBuilderProvider';
import { MetadataService } from './services/MetadataService';
import { ValidationService } from './services/ValidationService';
import { ConfigurationParser } from './services/ConfigurationParser';
import { FileSystemWatcherService } from './services/FileSystemWatcherService';
import { ErrorHandlerService } from './services/ErrorHandlerService';
import { MetadataNode } from './models/MetadataNode';
import { MetadataObject } from './models/MetadataObject';
import { initializeIconProvider } from './utils/iconProvider';
import { performanceMonitor } from './utils/performanceMonitor';

let metadataService: MetadataService | undefined;
let treeView: vscode.TreeView<MetadataNode> | undefined;
let propertiesPalette: PropertiesPaletteProvider | undefined;
let formEditorProvider: FormEditorProvider | undefined;
let spreadsheetEditorProvider: SpreadsheetEditorProvider | undefined;
let queryBuilderProvider: QueryBuilderProvider | undefined;
let fileSystemWatcher: FileSystemWatcherService | undefined;
let errorHandler: ErrorHandlerService | undefined;

/**
 * Extension activation function
 * Called when the extension is activated
 * Requirement 9.1: Register all views and commands in VS Code
 */
export function activate(context: vscode.ExtensionContext): void {
  console.log('1C Configuration Tools extension is now active');

  // Initialize icon provider
  // Requirement 10.1, 10.4: Initialize custom SVG icons for metadata types
  initializeIconProvider(context.extensionPath);

  // Initialize core services
  metadataService = new MetadataService();
  const validationService = new ValidationService();
  const configurationParser = new ConfigurationParser();
  errorHandler = new ErrorHandlerService(context);
  
  // Initialize File System Watcher Service
  // Requirement 9.3: Integrate with VS Code file system watcher mechanism
  fileSystemWatcher = new FileSystemWatcherService();
  
  // Initialize properties palette provider
  propertiesPalette = new PropertiesPaletteProvider(
    context.extensionUri,
    validationService,
    configurationParser
  );

  // Initialize form editor provider
  // Requirement 9.4: Follow VS Code editor lifecycle and state management
  formEditorProvider = new FormEditorProvider(
    context.extensionUri,
    configurationParser,
    propertiesPalette
  );

  // Register form editor provider as custom text editor
  // Requirement 9.4: Custom editors follow VS Code lifecycle
  const formEditorRegistration = vscode.window.registerCustomEditorProvider(
    '1c-vscode-extension.formEditor',
    formEditorProvider,
    {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
      supportsMultipleEditorsPerDocument: false,
    }
  );

  context.subscriptions.push(formEditorRegistration);

  // Initialize spreadsheet editor provider
  // Requirement 9.4: Follow VS Code editor lifecycle and state management
  spreadsheetEditorProvider = new SpreadsheetEditorProvider(
    context.extensionUri,
    configurationParser
  );

  // Register spreadsheet editor provider as custom text editor
  // Requirement 9.4: Custom editors follow VS Code lifecycle
  const spreadsheetEditorRegistration = vscode.window.registerCustomEditorProvider(
    '1c-vscode-extension.spreadsheetEditor',
    spreadsheetEditorProvider,
    {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
      supportsMultipleEditorsPerDocument: false,
    }
  );

  context.subscriptions.push(spreadsheetEditorRegistration);

  // Initialize query builder provider
  queryBuilderProvider = new QueryBuilderProvider(
    context.extensionUri,
    metadataService
  );

  // Register command to open query builder
  // Requirement 9.1: Register commands in VS Code
  const openQueryBuilderCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.openQueryBuilder',
    () => {
      if (queryBuilderProvider) {
        queryBuilderProvider.show();
      } else {
        // Requirement 9.5: Use standard VS Code notification API
        vscode.window.showErrorMessage('Query builder not initialized');
      }
    }
  );

  context.subscriptions.push(openQueryBuilderCommand);

  // Create tree provider
  const treeProvider = new MetadataTreeProvider(metadataService);

  // Set refresh callback on metadata service
  metadataService.setRefreshCallback(() => {
    treeProvider.refresh();
  });

  // Register tree view
  // Requirement 9.1: Register TreeView in VS Code
  treeView = vscode.window.createTreeView('1cMetadataExplorer', {
    treeDataProvider: treeProvider,
    showCollapseAll: true,
    canSelectMany: false,
  });

  context.subscriptions.push(treeView);

  // Register double-click handler (onDidChangeSelection)
  const selectionHandler = treeView.onDidChangeSelection(async (event) => {
    // Only handle single selection with double-click behavior
    // VS Code doesn't have explicit double-click event, but selection change
    // can be used to implement default action on selection
    if (event.selection.length === 1) {
      const node = event.selection[0];
      if (metadataService) {
        await handleDefaultAction(node, metadataService);
      }
    }
  });

  context.subscriptions.push(selectionHandler);

  // Register refresh command
  const refreshCommand = vscode.commands.registerCommand('1c-vscode-extension.refreshMetadata', () => {
    treeProvider.refresh();
  });

  context.subscriptions.push(refreshCommand);

  // Register open module command (single module)
  const openModuleCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.openModule',
    async (node: MetadataNode) => {
      if (!metadataService) {
        vscode.window.showErrorMessage('Metadata service not initialized');
        return;
      }
      await handleOpenModule(node, metadataService);
    }
  );

  context.subscriptions.push(openModuleCommand);

  // Register open object module command
  const openObjectModuleCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.openObjectModule',
    async (node: MetadataNode) => {
      if (!metadataService) {
        vscode.window.showErrorMessage('Metadata service not initialized');
        return;
      }
      await handleOpenSpecificModule(node, metadataService, 'ObjectModule');
    }
  );

  context.subscriptions.push(openObjectModuleCommand);

  // Register open manager module command
  const openManagerModuleCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.openManagerModule',
    async (node: MetadataNode) => {
      if (!metadataService) {
        vscode.window.showErrorMessage('Metadata service not initialized');
        return;
      }
      await handleOpenSpecificModule(node, metadataService, 'ManagerModule');
    }
  );

  context.subscriptions.push(openManagerModuleCommand);

  // Register open form module command
  const openFormModuleCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.openFormModule',
    async (node: MetadataNode) => {
      if (!metadataService) {
        vscode.window.showErrorMessage('Metadata service not initialized');
        return;
      }
      await handleOpenSpecificModule(node, metadataService, 'FormModule');
    }
  );

  context.subscriptions.push(openFormModuleCommand);

  // Register show properties command
  const showPropertiesCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.showProperties',
    async (node: MetadataNode) => {
      if (!metadataService) {
        vscode.window.showErrorMessage('Metadata service not initialized');
        return;
      }
      await handleShowProperties(node, metadataService);
    }
  );

  context.subscriptions.push(showPropertiesCommand);

  // Register performance metrics command
  const showPerformanceMetricsCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.showPerformanceMetrics',
    () => {
      const summary = performanceMonitor.getSummary();
      
      // Format summary as readable text
      let message = '=== Performance Metrics ===\n\n';
      
      for (const [name, stats] of Object.entries(summary)) {
        message += `${name}:\n`;
        message += `  Calls: ${stats.count}\n`;
        message += `  Avg Duration: ${stats.avgDuration.toFixed(2)}ms\n`;
        message += `  Total Duration: ${stats.totalDuration.toFixed(2)}ms\n\n`;
      }
      
      // Show in output channel
      const outputChannel = vscode.window.createOutputChannel('1C Performance Metrics');
      outputChannel.clear();
      outputChannel.appendLine(message);
      outputChannel.show();
    }
  );

  context.subscriptions.push(showPerformanceMetricsCommand);

  // Register clear performance metrics command
  const clearPerformanceMetricsCommand = vscode.commands.registerCommand(
    '1c-vscode-extension.clearPerformanceMetrics',
    () => {
      performanceMonitor.clear();
      vscode.window.showInformationMessage('Performance metrics cleared');
    }
  );

  context.subscriptions.push(clearPerformanceMetricsCommand);

  // Load configuration if workspace is open
  if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
    const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    
    // Load configuration
    metadataService.loadConfiguration(rootPath)
      .then(() => {
        // Refresh tree view after loading configuration
        treeProvider.refresh();
        
        // Setup file system watchers after configuration is loaded
        // Requirement 9.3: Integrate File System Watcher with VS Code mechanism
        if (metadataService) {
          setupFileSystemWatchers(rootPath, metadataService, treeProvider);
        }
      })
      .catch(error => {
        console.error('Failed to load configuration:', error);
        // Requirement 9.5: Use standard VS Code notification API
        vscode.window.showErrorMessage(`Failed to load 1C configuration: ${error.message}`);
      });
  }

  // Log successful activation
  // Requirement 9.1: Extension is registered and activated
  console.log('1C Configuration Tools: All providers and commands registered successfully');
}

/**
 * Setup file system watchers for configuration files
 * Requirement 9.3: Integrate with VS Code file system watcher mechanism
 * Requirement 1.4: Update metadata tree when files change (within 500ms)
 */
function setupFileSystemWatchers(
  rootPath: string,
  metadataService: MetadataService,
  treeProvider: MetadataTreeProvider
): void {
  if (!fileSystemWatcher) {
    return;
  }

  // Watch all XML files in the configuration
  fileSystemWatcher.watch('**/*.xml');
  
  // Watch BSL module files
  fileSystemWatcher.watch('**/*.bsl');

  // Handle file changes
  // Note: Disposables are managed by FileSystemWatcherService
  fileSystemWatcher.onFileChanged(async (uri) => {
    try {
      console.log(`File changed: ${uri.fsPath}`);
      
      // Reload configuration to reflect changes
      await metadataService.loadConfiguration(rootPath);
      
      // Refresh tree view
      // Requirement 1.4: Update within 500ms
      treeProvider.refresh();
      
    } catch (error) {
      console.error('Error handling file change:', error);
      // Requirement 9.5: Use standard VS Code notification API
      if (errorHandler) {
        errorHandler.handleFileOperationError(
          error instanceof Error ? error : new Error(String(error)),
          { type: 'write', filePath: uri.fsPath, details: 'File change detection' }
        );
      }
    }
  });

  // Handle file creation
  // Note: Disposables are managed by FileSystemWatcherService
  fileSystemWatcher.onFileCreated(async (uri) => {
    try {
      console.log(`File created: ${uri.fsPath}`);
      
      // Reload configuration to include new file
      await metadataService.loadConfiguration(rootPath);
      
      // Refresh tree view
      treeProvider.refresh();
      
    } catch (error) {
      console.error('Error handling file creation:', error);
      // Requirement 9.5: Use standard VS Code notification API
      if (errorHandler) {
        errorHandler.handleFileOperationError(
          error instanceof Error ? error : new Error(String(error)),
          { type: 'write', filePath: uri.fsPath, details: 'File creation detection' }
        );
      }
    }
  });

  // Handle file deletion
  // Note: Disposables are managed by FileSystemWatcherService
  fileSystemWatcher.onFileDeleted(async (uri) => {
    try {
      console.log(`File deleted: ${uri.fsPath}`);
      
      // Reload configuration to remove deleted file
      await metadataService.loadConfiguration(rootPath);
      
      // Refresh tree view
      treeProvider.refresh();
      
    } catch (error) {
      console.error('Error handling file deletion:', error);
      // Requirement 9.5: Use standard VS Code notification API
      if (errorHandler) {
        errorHandler.handleFileOperationError(
          error instanceof Error ? error : new Error(String(error)),
          { type: 'delete', filePath: uri.fsPath, details: 'File deletion detection' }
        );
      }
    }
  });

  // Note: Disposables are automatically managed by FileSystemWatcherService
  // They will be disposed when the service is disposed
}

/**
 * Handle opening a module (single module case)
 */
async function handleOpenModule(node: MetadataNode, metadataService: MetadataService): Promise<void> {
  const metadataObject = metadataService.getMetadataObject(node.id);
  
  if (!metadataObject) {
    vscode.window.showErrorMessage(`Metadata object not found: ${node.id}`);
    return;
  }

  if (!metadataObject.modules || metadataObject.modules.length === 0) {
    vscode.window.showInformationMessage(`No modules found for ${metadataObject.name}`);
    return;
  }

  // Open the first (and only) module
  const module = metadataObject.modules[0];
  await openModuleFile(module.filePath);
}

/**
 * Handle opening a specific module type
 */
async function handleOpenSpecificModule(
  node: MetadataNode,
  metadataService: MetadataService,
  moduleType: string
): Promise<void> {
  const metadataObject = metadataService.getMetadataObject(node.id);
  
  if (!metadataObject) {
    vscode.window.showErrorMessage(`Metadata object not found: ${node.id}`);
    return;
  }

  if (!metadataObject.modules || metadataObject.modules.length === 0) {
    vscode.window.showInformationMessage(`No modules found for ${metadataObject.name}`);
    return;
  }

  // Find the specific module type
  const module = metadataObject.modules.find(m => m.type === moduleType);
  
  if (!module) {
    vscode.window.showInformationMessage(`${moduleType} not found for ${metadataObject.name}`);
    return;
  }

  await openModuleFile(module.filePath);
}

/**
 * Open a module file in the editor
 */
async function openModuleFile(filePath: string): Promise<void> {
  try {
    const uri = vscode.Uri.file(filePath);
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, {
      viewColumn: vscode.ViewColumn.One,
      preview: false,
      preserveFocus: false,
    });
  } catch (error) {
    vscode.window.showErrorMessage(`Failed to open module: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Handle showing properties palette
 */
async function handleShowProperties(node: MetadataNode, metadataService: MetadataService): Promise<void> {
  const metadataObject = metadataService.getMetadataObject(node.id);
  
  if (!metadataObject) {
    vscode.window.showErrorMessage(`Metadata object not found: ${node.id}`);
    return;
  }

  // Show properties palette
  if (propertiesPalette) {
    propertiesPalette.show(metadataObject);
  } else {
    vscode.window.showErrorMessage('Properties palette not initialized');
  }
}

/**
 * Handle default action on node selection (double-click behavior)
 * Implements requirements 4.1, 4.2, 4.3, 4.4, 4.5
 */
async function handleDefaultAction(node: MetadataNode, metadataService: MetadataService): Promise<void> {
  // Check if this is a form node (child node with .form. in ID)
  if (node.id.includes('.form.')) {
    // Requirement 4.3: Open form editor for forms
    await handleDefaultActionForForm(node, metadataService);
    return;
  }

  // Check if this is a module node (child node with .module. in ID)
  if (node.id.includes('.module.')) {
    // Open the module file directly
    await handleDefaultActionForModuleNode(node, metadataService);
    return;
  }

  const metadataObject = metadataService.getMetadataObject(node.id);
  
  // If no metadata object found, this might be a category node - do nothing
  if (!metadataObject) {
    return;
  }

  // Determine the default action based on object type
  const types = await import('./types');
  const METADATA_TYPE = types.MetadataType;
  
  switch (metadataObject.type) {
    case METADATA_TYPE.CommonModule:
      // Requirement 4.1: Open module file for common modules
      await handleDefaultActionForCommonModule(metadataObject);
      break;
    
    case METADATA_TYPE.Configuration:
    case METADATA_TYPE.Subsystem:
    case METADATA_TYPE.Role:
      // These are structural/configuration objects - show properties
      await handleShowProperties(node, metadataService);
      break;
    
    case METADATA_TYPE.Catalog:
    case METADATA_TYPE.Document:
    case METADATA_TYPE.Report:
    case METADATA_TYPE.DataProcessor:
    case METADATA_TYPE.ChartOfCharacteristicTypes:
    case METADATA_TYPE.ChartOfAccounts:
    case METADATA_TYPE.ChartOfCalculationTypes:
    case METADATA_TYPE.InformationRegister:
    case METADATA_TYPE.AccumulationRegister:
    case METADATA_TYPE.AccountingRegister:
    case METADATA_TYPE.CalculationRegister:
    case METADATA_TYPE.BusinessProcess:
    case METADATA_TYPE.Task:
    case METADATA_TYPE.DocumentJournal:
    case METADATA_TYPE.Enum:
    case METADATA_TYPE.ExternalDataSource:
      // Requirement 4.2: Open properties palette for application objects
      await handleShowProperties(node, metadataService);
      break;
    
    default:
      // Requirement 4.5: Show dialog for undefined types
      await handleUndefinedDefaultAction(node, metadataObject, metadataService);
      break;
  }
}

/**
 * Handle default action for common modules
 * Requirement 4.1: Open the module file
 */
async function handleDefaultActionForCommonModule(metadataObject: MetadataObject): Promise<void> {
  if (!metadataObject.modules || metadataObject.modules.length === 0) {
    vscode.window.showInformationMessage(`No module file found for ${metadataObject.name}`);
    return;
  }

  // Open the module file
  const module = metadataObject.modules[0];
  await openModuleFile(module.filePath);
}

/**
 * Handle default action for form nodes
 * Requirement 4.3: Open form editor
 */
async function handleDefaultActionForForm(node: MetadataNode, metadataService: MetadataService): Promise<void> {
  // Extract parent object ID and form name from node ID
  // Format: ${obj.id}.form.${form.name}
  const parts = node.id.split('.form.');
  if (parts.length !== 2) {
    vscode.window.showErrorMessage('Invalid form node ID');
    return;
  }

  const parentObjectId = parts[0];
  const formName = parts[1];

  const parentObject = metadataService.getMetadataObject(parentObjectId);
  if (!parentObject) {
    vscode.window.showErrorMessage(`Parent object not found: ${parentObjectId}`);
    return;
  }

  // Find the form
  const form = parentObject.forms.find(f => f.name === formName);
  if (!form) {
    vscode.window.showErrorMessage(`Form not found: ${formName}`);
    return;
  }

  // Open form in form editor in the main editor column
  try {
    const uri = vscode.Uri.file(form.filePath);
    await vscode.commands.executeCommand('vscode.openWith', uri, '1c-vscode-extension.formEditor', vscode.ViewColumn.One);
  } catch (error) {
    vscode.window.showErrorMessage(
      `Failed to open form editor: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * Handle default action for module nodes
 * Opens the module file directly
 */
async function handleDefaultActionForModuleNode(node: MetadataNode, metadataService: MetadataService): Promise<void> {
  // Extract parent object ID and module type from node ID
  // Format: ${obj.id}.module.${module.type}
  const parts = node.id.split('.module.');
  if (parts.length !== 2) {
    vscode.window.showErrorMessage('Invalid module node ID');
    return;
  }

  const parentObjectId = parts[0];
  const moduleType = parts[1];

  const parentObject = metadataService.getMetadataObject(parentObjectId);
  if (!parentObject) {
    vscode.window.showErrorMessage(`Parent object not found: ${parentObjectId}`);
    return;
  }

  // Find the module
  const module = parentObject.modules.find(m => m.type === moduleType);
  if (!module) {
    vscode.window.showErrorMessage(`Module not found: ${moduleType}`);
    return;
  }

  // Open the module file
  await openModuleFile(module.filePath);
}



/**
 * Handle default action when type is undefined or unclear
 * Requirement 4.5: Show dialog with available options
 */
async function handleUndefinedDefaultAction(
  node: MetadataNode,
  metadataObject: MetadataObject,
  metadataService: MetadataService
): Promise<void> {
  const options: string[] = [];
  
  // Build list of available actions
  if (metadataObject.modules && metadataObject.modules.length > 0) {
    if (metadataObject.modules.length === 1) {
      options.push('Open Module');
    } else {
      options.push('Open Object Module', 'Open Manager Module', 'Open Form Module');
    }
  }
  
  if (metadataObject.forms && metadataObject.forms.length > 0) {
    options.push('Open Form');
  }
  
  options.push('Show Properties');
  
  // Show quick pick dialog
  const selected = await vscode.window.showQuickPick(options, {
    placeHolder: `Select action for ${metadataObject.name}`,
  });
  
  if (!selected) {
    return;
  }
  
  // Execute selected action
  switch (selected) {
    case 'Open Module':
      await handleOpenModule(node, metadataService);
      break;
    case 'Open Object Module':
      await handleOpenSpecificModule(node, metadataService, 'ObjectModule');
      break;
    case 'Open Manager Module':
      await handleOpenSpecificModule(node, metadataService, 'ManagerModule');
      break;
    case 'Open Form Module':
      await handleOpenSpecificModule(node, metadataService, 'FormModule');
      break;
    case 'Open Form':
      // For forms in the quick pick, we need to construct a form node
      if (metadataObject.forms && metadataObject.forms.length > 0) {
        const form = metadataObject.forms[0];
        const formNode: MetadataNode = {
          id: `${metadataObject.id}.form.${form.name}`,
          label: form.name,
          type: metadataObject.type,
          iconPath: { id: 'window' },
          collapsibleState: 0,
        };
        await handleDefaultActionForForm(formNode, metadataService);
      }
      break;
    case 'Show Properties':
      await handleShowProperties(node, metadataService);
      break;
  }
}

/**
 * Extension deactivation function
 * Called when the extension is deactivated
 * Requirement 9.4: Proper lifecycle management and cleanup
 */
export function deactivate(): void {
  console.log('1C Configuration Tools extension is now deactivated');
  
  // Cleanup file system watcher
  // Requirement 9.3: Proper disposal of file system watchers
  if (fileSystemWatcher) {
    fileSystemWatcher.dispose();
    fileSystemWatcher = undefined;
  }

  // Cleanup metadata service
  if (metadataService) {
    metadataService.dispose();
    metadataService = undefined;
  }

  // Cleanup tree view
  // Requirement 9.4: Dispose VS Code UI components
  if (treeView) {
    treeView.dispose();
    treeView = undefined;
  }

  // Cleanup properties palette
  if (propertiesPalette) {
    propertiesPalette.hide();
    propertiesPalette = undefined;
  }

  // Cleanup custom editors
  // Requirement 9.4: Custom editors are disposed by VS Code when extension deactivates
  // No explicit disposal needed as they are registered with context.subscriptions
  if (formEditorProvider) {
    formEditorProvider = undefined;
  }

  if (spreadsheetEditorProvider) {
    spreadsheetEditorProvider = undefined;
  }

  // Cleanup query builder
  if (queryBuilderProvider) {
    queryBuilderProvider.hide();
    queryBuilderProvider = undefined;
  }

  // Cleanup error handler
  if (errorHandler) {
    errorHandler = undefined;
  }

  console.log('1C Configuration Tools: All resources cleaned up successfully');
}
