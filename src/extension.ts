import * as vscode from 'vscode';

/**
 * Extension activation function
 * Called when the extension is activated
 */
export function activate(_context: vscode.ExtensionContext): void {
  console.log('1C Configuration Tools extension is now active');

  // TODO: Register TreeView providers
  // TODO: Register Custom Editor providers
  // TODO: Register commands
  // TODO: Initialize services
}

/**
 * Extension deactivation function
 * Called when the extension is deactivated
 */
export function deactivate(): void {
  console.log('1C Configuration Tools extension is now deactivated');
  
  // TODO: Cleanup resources
  // TODO: Dispose services
}
