import * as vscode from 'vscode';
import { MetadataTreeProvider } from './providers/MetadataTreeProvider';
import { MetadataService } from './services/MetadataService';
import { MetadataNode } from './models/MetadataNode';

let metadataService: MetadataService | undefined;
let treeView: vscode.TreeView<MetadataNode> | undefined;

/**
 * Extension activation function
 * Called when the extension is activated
 */
export function activate(context: vscode.ExtensionContext): void {
  console.log('1C Configuration Tools extension is now active');

  // Initialize services
  metadataService = new MetadataService();

  // Create tree provider
  const treeProvider = new MetadataTreeProvider(metadataService);

  // Set refresh callback on metadata service
  metadataService.setRefreshCallback(() => {
    treeProvider.refresh();
  });

  // Register tree view
  treeView = vscode.window.createTreeView('1cMetadataExplorer', {
    treeDataProvider: treeProvider,
    showCollapseAll: true,
  });

  context.subscriptions.push(treeView);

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

  // Load configuration if workspace is open
  if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
    const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    metadataService.loadConfiguration(rootPath)
      .then(() => {
        // Refresh tree view after loading configuration
        treeProvider.refresh();
      })
      .catch(error => {
        console.error('Failed to load configuration:', error);
        vscode.window.showErrorMessage(`Failed to load 1C configuration: ${error.message}`);
      });
  }

  // TODO: Register Custom Editor providers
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

  // TODO: Implement properties palette
  // For now, show a placeholder message
  vscode.window.showInformationMessage(
    `Properties for ${metadataObject.name} (Type: ${metadataObject.type})\n` +
    `Properties palette will be implemented in a future task.`
  );
}

/**
 * Extension deactivation function
 * Called when the extension is deactivated
 */
export function deactivate(): void {
  console.log('1C Configuration Tools extension is now deactivated');
  
  // Cleanup resources
  if (metadataService) {
    metadataService.dispose();
    metadataService = undefined;
  }

  if (treeView) {
    treeView.dispose();
    treeView = undefined;
  }
}
