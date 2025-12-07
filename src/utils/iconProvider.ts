import * as path from 'path';
import * as vscode from 'vscode';
import { MetadataType, FormElementType, ValidationSeverity } from '../types';

/**
 * Provides icon paths for various metadata types and UI elements
 */
export class IconProvider {
  private readonly extensionPath: string;
  private readonly iconsPath: string;

  constructor(extensionPath: string) {
    this.extensionPath = extensionPath;
    this.iconsPath = path.join(extensionPath, 'resources', 'icons');
  }

  /**
   * Get icon path for a metadata type
   */
  getMetadataIcon(type: MetadataType): string {
    const iconMap: Record<MetadataType, string> = {
      [MetadataType.Configuration]: 'configuration.svg',
      [MetadataType.CommonModule]: 'common-module.svg',
      [MetadataType.Subsystem]: 'subsystem.svg',
      [MetadataType.Role]: 'role.svg',
      [MetadataType.Catalog]: 'catalog.svg',
      [MetadataType.Document]: 'document.svg',
      [MetadataType.DocumentJournal]: 'document-journal.svg',
      [MetadataType.Enum]: 'enum.svg',
      [MetadataType.Report]: 'report.svg',
      [MetadataType.DataProcessor]: 'data-processor.svg',
      [MetadataType.ChartOfCharacteristicTypes]: 'chart-of-characteristic-types.svg',
      [MetadataType.ChartOfAccounts]: 'chart-of-accounts.svg',
      [MetadataType.ChartOfCalculationTypes]: 'chart-of-calculation-types.svg',
      [MetadataType.InformationRegister]: 'information-register.svg',
      [MetadataType.AccumulationRegister]: 'accumulation-register.svg',
      [MetadataType.AccountingRegister]: 'accounting-register.svg',
      [MetadataType.CalculationRegister]: 'calculation-register.svg',
      [MetadataType.BusinessProcess]: 'business-process.svg',
      [MetadataType.Task]: 'task.svg',
      [MetadataType.ExternalDataSource]: 'external-data-source.svg',
    };

    const iconFile = iconMap[type] || 'configuration.svg';
    return path.join(this.iconsPath, 'metadata', iconFile);
  }

  /**
   * Get icon path for a form element type
   */
  getFormElementIcon(type: FormElementType): string {
    const iconMap: Record<FormElementType, string> = {
      [FormElementType.Form]: 'form.svg',
      [FormElementType.Group]: 'group.svg',
      [FormElementType.Field]: 'field.svg',
      [FormElementType.Button]: 'button.svg',
      [FormElementType.Table]: 'table.svg',
      [FormElementType.Label]: 'label.svg',
      [FormElementType.Picture]: 'picture.svg',
      [FormElementType.Chart]: 'chart.svg',
    };

    const iconFile = iconMap[type] || 'form.svg';
    return path.join(this.iconsPath, 'form-elements', iconFile);
  }

  /**
   * Get icon path for a status/severity
   */
  getStatusIcon(severity: ValidationSeverity | 'success'): string {
    const iconMap: Record<ValidationSeverity | 'success', string> = {
      [ValidationSeverity.Error]: 'error.svg',
      [ValidationSeverity.Warning]: 'warning.svg',
      [ValidationSeverity.Info]: 'info.svg',
      'success': 'success.svg',
    };

    const iconFile = iconMap[severity] || 'info.svg';
    return path.join(this.iconsPath, 'status', iconFile);
  }

  /**
   * Get VS Code URI for an icon path
   */
  getIconUri(iconPath: string): vscode.Uri {
    return vscode.Uri.file(iconPath);
  }

  /**
   * Get icon for metadata type as VS Code URI
   */
  getMetadataIconUri(type: MetadataType): vscode.Uri {
    return this.getIconUri(this.getMetadataIcon(type));
  }

  /**
   * Get icon for form element type as VS Code URI
   */
  getFormElementIconUri(type: FormElementType): vscode.Uri {
    return this.getIconUri(this.getFormElementIcon(type));
  }

  /**
   * Get icon for status as VS Code URI
   */
  getStatusIconUri(severity: ValidationSeverity | 'success'): vscode.Uri {
    return this.getIconUri(this.getStatusIcon(severity));
  }
}

/**
 * Global icon provider instance
 */
let iconProviderInstance: IconProvider | undefined;

/**
 * Initialize the icon provider
 */
export function initializeIconProvider(extensionPath: string): void {
  iconProviderInstance = new IconProvider(extensionPath);
}

/**
 * Get the icon provider instance
 */
export function getIconProvider(): IconProvider {
  if (!iconProviderInstance) {
    throw new Error('Icon provider not initialized. Call initializeIconProvider first.');
  }
  return iconProviderInstance;
}
