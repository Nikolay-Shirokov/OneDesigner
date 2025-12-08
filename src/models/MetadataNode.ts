import * as vscode from 'vscode';
import { MetadataType } from '../types';

// Type-only imports to avoid runtime dependency on vscode
type ThemeIcon = { id: string };

/**
 * Collapsible state enum (mirrors vscode.TreeItemCollapsibleState)
 */
export enum TreeItemCollapsibleState {
  None = 0,
  Collapsed = 1,
  Expanded = 2,
}

/**
 * Node in the metadata tree view
 */
export interface MetadataNode {
  /** Unique identifier */
  id: string;
  
  /** Display label */
  label: string;
  
  /** Metadata type */
  type: MetadataType;
  
  /** Icon path */
  iconPath: ThemeIcon | string | vscode.Uri;
  
  /** Collapsible state */
  collapsibleState: TreeItemCollapsibleState;
  
  /** Child nodes */
  children?: MetadataNode[];
  
  /** Resource URI */
  resourceUri?: vscode.Uri;
  
  /** Context value for context menu */
  contextValue?: string;
}

/**
 * Creates a new metadata node
 */
export function createMetadataNode(
  id: string,
  label: string,
  type: MetadataType,
  collapsibleState: TreeItemCollapsibleState = TreeItemCollapsibleState.None,
  iconPath?: ThemeIcon | string | vscode.Uri
): MetadataNode {
  return {
    id,
    label,
    type,
    iconPath: iconPath || { id: 'file' },
    collapsibleState,
    children: [],
  };
}
