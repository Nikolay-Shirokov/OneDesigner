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

  // Load configuration if workspace is open
  if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
    const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    metadataService.loadConfiguration(rootPath).catch(error => {
      console.error('Failed to load configuration:', error);
      vscode.window.showErrorMessage(`Failed to load 1C configuration: ${error.message}`);
    });
  }

  // TODO: Register Custom Editor providers
  // TODO: Register additional commands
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
