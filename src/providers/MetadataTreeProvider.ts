import * as vscode from 'vscode';
import { MetadataNode, TreeItemCollapsibleState } from '../models';
import { MetadataType } from '../types';
import { getIconProvider } from '../utils/iconProvider';

/**
 * Maps metadata types to custom SVG icons
 */
export function getIconForMetadataType(type: MetadataType): vscode.Uri {
  try {
    const iconProvider = getIconProvider();
    return iconProvider.getMetadataIconUri(type);
  } catch (error) {
    // Fallback to theme icon if icon provider not initialized
    console.warn('Icon provider not initialized, using theme icons', error);
    const iconMap: Record<MetadataType, string> = {
      [MetadataType.Configuration]: 'package',
      [MetadataType.CommonModule]: 'file-code',
      [MetadataType.Subsystem]: 'folder',
      [MetadataType.Role]: 'shield',
      [MetadataType.Catalog]: 'book',
      [MetadataType.Document]: 'file-text',
      [MetadataType.DocumentJournal]: 'notebook',
      [MetadataType.Enum]: 'list-ordered',
      [MetadataType.Report]: 'graph',
      [MetadataType.DataProcessor]: 'gear',
      [MetadataType.ChartOfCharacteristicTypes]: 'type-hierarchy',
      [MetadataType.ChartOfAccounts]: 'credit-card',
      [MetadataType.ChartOfCalculationTypes]: 'calculator',
      [MetadataType.InformationRegister]: 'database',
      [MetadataType.AccumulationRegister]: 'archive',
      [MetadataType.AccountingRegister]: 'table',
      [MetadataType.CalculationRegister]: 'symbol-numeric',
      [MetadataType.BusinessProcess]: 'workflow',
      [MetadataType.Task]: 'checklist',
      [MetadataType.ExternalDataSource]: 'plug',
    };
    const iconId = iconMap[type] || 'file';
    return vscode.Uri.parse(`vscode-icon:${iconId}`);
  }
}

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
export function toVSCodeIcon(iconPath: { id: string } | string | vscode.Uri): vscode.ThemeIcon | vscode.Uri | string {
  if (iconPath instanceof vscode.Uri) {
    return iconPath;
  }
  if (typeof iconPath === 'string') {
    return iconPath;
  }
  return new vscode.ThemeIcon(iconPath.id);
}

/**
 * Converts MetadataNode to vscode.TreeItem
 */
export function metadataNodeToTreeItem(node: MetadataNode): vscode.TreeItem {
  // Ensure correct collapsible state based on children
  let collapsibleState = toVSCodeCollapsibleState(node.collapsibleState);
  if (node.children && node.children.length > 0) {
    // Force collapsible state for nodes with children
    if (node.collapsibleState === TreeItemCollapsibleState.Expanded) {
      collapsibleState = vscode.TreeItemCollapsibleState.Expanded;
    } else {
      collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;
    }
  }
  
  const treeItem = new vscode.TreeItem(node.label, collapsibleState);
  treeItem.id = node.id;
  treeItem.iconPath = toVSCodeIcon(node.iconPath);
  treeItem.tooltip = node.label;
  
  if (node.resourceUri) {
    treeItem.resourceUri = vscode.Uri.file(node.resourceUri.fsPath);
  }
  
  // Set context value for context menu
  if (node.contextValue) {
    treeItem.contextValue = node.contextValue;
  }
  
  return treeItem;
}

/**
 * Metadata Tree Data Provider for VS Code
 * Provides tree view for 1C configuration metadata
 */
export class MetadataTreeProvider implements vscode.TreeDataProvider<MetadataNode> {
  private _onDidChangeTreeData: vscode.EventEmitter<MetadataNode | undefined | null | void> = 
    new vscode.EventEmitter<MetadataNode | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<MetadataNode | undefined | null | void> = 
    this._onDidChangeTreeData.event;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private metadataService: any; // Will be injected

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(metadataService?: any) {
    this.metadataService = metadataService;
  }

  /**
   * Set the metadata service
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setMetadataService(metadataService: any): void {
    this.metadataService = metadataService;
  }

  /**
   * Refresh the tree view
   */
  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  /**
   * Get tree item representation for a node
   */
  getTreeItem(element: MetadataNode): vscode.TreeItem {
    return metadataNodeToTreeItem(element);
  }

  /**
   * Get children for a node
   * If element is undefined, returns root nodes
   */
  async getChildren(element?: MetadataNode): Promise<MetadataNode[]> {
    // If no metadata service, return empty
    if (!this.metadataService) {
      return [];
    }

    // If no element, return root level nodes
    if (!element) {
      return this.metadataService.getMetadataTree();
    }

    // Return children of the element
    return element.children || [];
  }

  /**
   * Get parent of a node (optional but helps VS Code understand hierarchy)
   */
  getParent(_element: MetadataNode): MetadataNode | undefined {
    // This is optional but can help VS Code better understand the tree structure
    // For now, we don't track parents, but this could be added if needed
    return undefined;
  }
}
