import * as vscode from 'vscode';
import { MetadataNode, TreeItemCollapsibleState } from '../models';

/**
 * Converts our TreeItemCollapsibleState to vscode.TreeItemCollapsibleState
 */
export function toVSCodeCollapsibleState(state: TreeItemCollapsibleState): vscode.TreeItemCollapsibleState {
  switch (state) {
    case TreeItemCollapsibleState.None:
      return vscode.TreeItemCollapsibleState.None;
    case TreeItemCollapsibleState.Collapsed:
      return vscode.TreeItemCollapsibleState.Collapsed;
    case TreeItemCollapsibleState.Expanded:
      return vscode.TreeItemCollapsibleState.Expanded;
    default:
      return vscode.TreeItemCollapsibleState.None;
  }
}

/**
 * Converts our icon path to vscode icon
 */
export function toVSCodeIcon(iconPath: { id: string } | string): vscode.ThemeIcon | string {
  if (typeof iconPath === 'string') {
    return iconPath;
  }
  return new vscode.ThemeIcon(iconPath.id);
}

/**
 * Converts MetadataNode to vscode.TreeItem
 */
export function metadataNodeToTreeItem(node: MetadataNode): vscode.TreeItem {
  const treeItem = new vscode.TreeItem(node.label, toVSCodeCollapsibleState(node.collapsibleState));
  treeItem.id = node.id;
  treeItem.iconPath = toVSCodeIcon(node.iconPath);
  if (node.resourceUri) {
    treeItem.resourceUri = vscode.Uri.file(node.resourceUri.fsPath);
  }
  return treeItem;
}

/**
 * Metadata Tree Data Provider for VS Code
 * This will be implemented in task 7
 */
export class MetadataTreeProvider implements vscode.TreeDataProvider<MetadataNode> {
  private _onDidChangeTreeData: vscode.EventEmitter<MetadataNode | undefined | null | void> = 
    new vscode.EventEmitter<MetadataNode | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<MetadataNode | undefined | null | void> = 
    this._onDidChangeTreeData.event;

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: MetadataNode): vscode.TreeItem {
    return metadataNodeToTreeItem(element);
  }

  async getChildren(element?: MetadataNode): Promise<MetadataNode[]> {
    // TODO: Implement in task 7
    if (!element) {
      return [];
    }
    return element.children || [];
  }
}
