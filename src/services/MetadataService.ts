import * as vscode from 'vscode';
import { Configuration } from '../models/Configuration';
import { MetadataObject } from '../models/MetadataObject';
import { MetadataNode, createMetadataNode, TreeItemCollapsibleState } from '../models/MetadataNode';
import { MetadataType } from '../types';
import { ConfigurationParser } from './ConfigurationParser';
import { FileSystemWatcherService } from './FileSystemWatcherService';
import { getIconProvider } from '../utils/iconProvider';

/**
 * Metadata Service
 * Manages metadata objects and provides tree structure
 */
export class MetadataService {
  private configuration: Configuration | null = null;
  private parser: ConfigurationParser;
  private metadataCache: Map<string, MetadataObject> = new Map();
  private fileWatcher: FileSystemWatcherService | null = null;
  private rootPath: string | null = null;
  private refreshCallback: (() => void) | null = null;
  
  // Cache for node children to support lazy loading
  private nodeChildrenCache: Map<string, MetadataNode[]> = new Map();

  constructor() {
    this.parser = new ConfigurationParser();
  }

  /**
   * Get children for a specific node (supports lazy loading)
   */
  async getNodeChildren(node: MetadataNode): Promise<MetadataNode[]> {
    // Check cache first
    if (this.nodeChildrenCache.has(node.id)) {
      return this.nodeChildrenCache.get(node.id)!;
    }

    // If node already has children loaded, return them
    if (node.children && node.children.length > 0) {
      this.nodeChildrenCache.set(node.id, node.children);
      return node.children;
    }

    // For nodes that need dynamic loading, load them here
    // This is where we could implement on-demand loading of large subtrees
    const children = node.children || [];
    this.nodeChildrenCache.set(node.id, children);
    
    return children;
  }

  /**
   * Clear node children cache
   */
  clearNodeChildrenCache(): void {
    this.nodeChildrenCache.clear();
  }

  /**
   * Load configuration from root path
   */
  async loadConfiguration(rootPath: string): Promise<void> {
    this.rootPath = rootPath;

    // Parse configuration
    this.configuration = await this.parser.parseConfiguration(rootPath);

    // Build cache
    this.buildMetadataCache();

    // Setup file system watcher if not already set up
    if (!this.fileWatcher) {
      this.setupFileWatcher();
    }
  }

  /**
   * Set callback to be called when metadata needs to be refreshed
   */
  setRefreshCallback(callback: () => void): void {
    this.refreshCallback = callback;
  }

  /**
   * Get metadata tree structure
   */
  getMetadataTree(): MetadataNode[] {
    if (!this.configuration) {
      return [];
    }

    const iconProvider = getIconProvider();
    const rootNode = createMetadataNode(
      'root',
      this.configuration.name,
      MetadataType.Configuration,
      TreeItemCollapsibleState.Expanded,
      iconProvider.getMetadataIconUri(MetadataType.Configuration)
    );

    // Build tree structure - all nodes should be children of root
    rootNode.children = [];

    // Add "Общие" (Common) group
    const commonNode = this.createCommonGroupNode();
    if (commonNode.children && commonNode.children.length > 0) {
      rootNode.children.push(commonNode);
    }

    // Add other metadata type groups
    rootNode.children.push(...this.createMetadataTypeNodes());

    return [rootNode];
  }

  /**
   * Get metadata object by ID
   */
  getMetadataObject(id: string): MetadataObject | undefined {
    return this.metadataCache.get(id);
  }

  /**
   * Update metadata object
   */
  async updateMetadataObject(id: string, updates: Partial<MetadataObject>): Promise<void> {
    const object = this.metadataCache.get(id);
    
    if (!object) {
      throw new Error(`Metadata object not found: ${id}`);
    }

    // Apply updates
    if (updates.name !== undefined) {
      object.name = updates.name;
    }
    if (updates.properties !== undefined) {
      object.properties = updates.properties;
    }
    if (updates.modules !== undefined) {
      object.modules = updates.modules;
    }
    if (updates.forms !== undefined) {
      object.forms = updates.forms;
    }

    // Update cache
    this.metadataCache.set(id, object);

    // TODO: Persist changes to file system
  }

  /**
   * Build metadata cache from configuration
   */
  private buildMetadataCache(): void {
    if (!this.configuration) {
      return;
    }

    this.metadataCache.clear();
    this.nodeChildrenCache.clear();

    // Cache all metadata objects
    const collections = [
      this.configuration.metadata.commonModules,
      this.configuration.metadata.subsystems,
      this.configuration.metadata.roles,
      this.configuration.metadata.catalogs,
      this.configuration.metadata.documents,
      this.configuration.metadata.documentJournals,
      this.configuration.metadata.enums,
      this.configuration.metadata.reports,
      this.configuration.metadata.dataProcessors,
      this.configuration.metadata.chartsOfCharacteristicTypes,
      this.configuration.metadata.chartsOfAccounts,
      this.configuration.metadata.chartsOfCalculationTypes,
      this.configuration.metadata.informationRegisters,
      this.configuration.metadata.accumulationRegisters,
      this.configuration.metadata.accountingRegisters,
      this.configuration.metadata.calculationRegisters,
      this.configuration.metadata.businessProcesses,
      this.configuration.metadata.tasks,
      this.configuration.metadata.externalDataSources,
    ];

    for (const collection of collections) {
      for (const obj of collection) {
        this.metadataCache.set(obj.id, obj);
      }
    }
  }

  /**
   * Create "Общие" (Common) group node
   */
  private createCommonGroupNode(): MetadataNode {
    const commonNode = createMetadataNode(
      'common',
      'Общие',
      MetadataType.Configuration,
      TreeItemCollapsibleState.Collapsed,
      { id: 'folder' }
    );

    commonNode.children = [];

    if (!this.configuration) {
      return commonNode;
    }

    // Add subsystems
    if (this.configuration.metadata.subsystems.length > 0) {
      const subsystemsNode = this.createTypeGroupNode(
        'subsystems',
        'Подсистемы',
        this.configuration.metadata.subsystems,
        MetadataType.Subsystem
      );
      commonNode.children.push(subsystemsNode);
    }

    // Add common modules
    if (this.configuration.metadata.commonModules.length > 0) {
      const modulesNode = this.createTypeGroupNode(
        'commonModules',
        'Общие модули',
        this.configuration.metadata.commonModules,
        MetadataType.CommonModule
      );
      commonNode.children.push(modulesNode);
    }

    // Add roles
    if (this.configuration.metadata.roles.length > 0) {
      const rolesNode = this.createTypeGroupNode(
        'roles',
        'Роли',
        this.configuration.metadata.roles,
        MetadataType.Role
      );
      commonNode.children.push(rolesNode);
    }

    return commonNode;
  }

  /**
   * Create metadata type nodes
   */
  private createMetadataTypeNodes(): MetadataNode[] {
    if (!this.configuration) {
      return [];
    }

    const nodes: MetadataNode[] = [];

    // Catalogs
    if (this.configuration.metadata.catalogs.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'catalogs',
        'Справочники',
        this.configuration.metadata.catalogs,
        MetadataType.Catalog
      ));
    }

    // Documents
    if (this.configuration.metadata.documents.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'documents',
        'Документы',
        this.configuration.metadata.documents,
        MetadataType.Document
      ));
    }

    // Document Journals
    if (this.configuration.metadata.documentJournals.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'documentJournals',
        'Журналы документов',
        this.configuration.metadata.documentJournals,
        MetadataType.DocumentJournal
      ));
    }

    // Enums
    if (this.configuration.metadata.enums.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'enums',
        'Перечисления',
        this.configuration.metadata.enums,
        MetadataType.Enum
      ));
    }

    // Reports
    if (this.configuration.metadata.reports.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'reports',
        'Отчеты',
        this.configuration.metadata.reports,
        MetadataType.Report
      ));
    }

    // Data Processors
    if (this.configuration.metadata.dataProcessors.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'dataProcessors',
        'Обработки',
        this.configuration.metadata.dataProcessors,
        MetadataType.DataProcessor
      ));
    }

    // Charts of Characteristic Types
    if (this.configuration.metadata.chartsOfCharacteristicTypes.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'chartsOfCharacteristicTypes',
        'Планы видов характеристик',
        this.configuration.metadata.chartsOfCharacteristicTypes,
        MetadataType.ChartOfCharacteristicTypes
      ));
    }

    // Charts of Accounts
    if (this.configuration.metadata.chartsOfAccounts.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'chartsOfAccounts',
        'Планы счетов',
        this.configuration.metadata.chartsOfAccounts,
        MetadataType.ChartOfAccounts
      ));
    }

    // Charts of Calculation Types
    if (this.configuration.metadata.chartsOfCalculationTypes.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'chartsOfCalculationTypes',
        'Планы видов расчета',
        this.configuration.metadata.chartsOfCalculationTypes,
        MetadataType.ChartOfCalculationTypes
      ));
    }

    // Information Registers
    if (this.configuration.metadata.informationRegisters.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'informationRegisters',
        'Регистры сведений',
        this.configuration.metadata.informationRegisters,
        MetadataType.InformationRegister
      ));
    }

    // Accumulation Registers
    if (this.configuration.metadata.accumulationRegisters.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'accumulationRegisters',
        'Регистры накопления',
        this.configuration.metadata.accumulationRegisters,
        MetadataType.AccumulationRegister
      ));
    }

    // Accounting Registers
    if (this.configuration.metadata.accountingRegisters.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'accountingRegisters',
        'Регистры бухгалтерии',
        this.configuration.metadata.accountingRegisters,
        MetadataType.AccountingRegister
      ));
    }

    // Calculation Registers
    if (this.configuration.metadata.calculationRegisters.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'calculationRegisters',
        'Регистры расчета',
        this.configuration.metadata.calculationRegisters,
        MetadataType.CalculationRegister
      ));
    }

    // Business Processes
    if (this.configuration.metadata.businessProcesses.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'businessProcesses',
        'Бизнес-процессы',
        this.configuration.metadata.businessProcesses,
        MetadataType.BusinessProcess
      ));
    }

    // Tasks
    if (this.configuration.metadata.tasks.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'tasks',
        'Задачи',
        this.configuration.metadata.tasks,
        MetadataType.Task
      ));
    }

    // External Data Sources
    if (this.configuration.metadata.externalDataSources.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'externalDataSources',
        'Внешние источники данных',
        this.configuration.metadata.externalDataSources,
        MetadataType.ExternalDataSource
      ));
    }

    return nodes;
  }

  /**
   * Create a type group node with children
   */
  private createTypeGroupNode(
    id: string,
    label: string,
    objects: MetadataObject[],
    groupType: MetadataType
  ): MetadataNode {
    const iconProvider = getIconProvider();
    const groupNode = createMetadataNode(
      id,
      label,
      groupType,
      TreeItemCollapsibleState.Collapsed,
      iconProvider.getMetadataIconUri(groupType)
    );

    groupNode.children = objects.map(obj => {
      // Determine if object has children (forms, modules, etc.)
      const hasChildren = (obj.forms && obj.forms.length > 0) || 
                         (obj.modules && obj.modules.length > 0);
      
      const node = createMetadataNode(
        obj.id,
        obj.name,
        obj.type,
        hasChildren ? TreeItemCollapsibleState.Collapsed : TreeItemCollapsibleState.None,
        iconProvider.getMetadataIconUri(obj.type)
      );

      // Set context value based on module count
      const moduleCount = obj.modules ? obj.modules.length : 0;
      if (moduleCount === 1) {
        node.contextValue = 'metadataObject';
      } else if (moduleCount > 1) {
        node.contextValue = 'metadataObjectMultiModule';
      } else {
        node.contextValue = 'metadataObjectNoModule';
      }

      // Add child nodes for forms and modules if they exist
      if (hasChildren) {
        node.children = [];
        
        // Add modules group if there are modules
        if (obj.modules && obj.modules.length > 0) {
          const modulesGroupNode = createMetadataNode(
            `${obj.id}.modules`,
            'Модули',
            obj.type,
            TreeItemCollapsibleState.Collapsed,
            { id: 'folder' }
          );
          
          modulesGroupNode.children = obj.modules.map(module => 
            createMetadataNode(
              `${obj.id}.module.${module.type}`,
              this.getModuleLabel(module.type),
              obj.type,
              TreeItemCollapsibleState.None,
              { id: 'file-code' }
            )
          );
          
          node.children.push(modulesGroupNode);
        }
        
        // Add forms group if there are forms
        if (obj.forms && obj.forms.length > 0) {
          const formsGroupNode = createMetadataNode(
            `${obj.id}.forms`,
            'Формы',
            obj.type,
            TreeItemCollapsibleState.Collapsed,
            { id: 'folder' }
          );
          
          formsGroupNode.children = obj.forms.map(form => 
            createMetadataNode(
              `${obj.id}.form.${form.name}`,
              form.name,
              obj.type,
              TreeItemCollapsibleState.None,
              { id: 'window' }
            )
          );
          
          node.children.push(formsGroupNode);
        }
      }

      return node;
    });

    return groupNode;
  }

  /**
   * Get icon ID for metadata type
   */
  private getIconIdForType(type: MetadataType): string {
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

    return iconMap[type] || 'file';
  }

  /**
   * Get human-readable label for module type
   */
  private getModuleLabel(moduleType: string): string {
    const labelMap: Record<string, string> = {
      ObjectModule: 'Модуль объекта',
      ManagerModule: 'Модуль менеджера',
      FormModule: 'Модуль формы',
      CommonModule: 'Общий модуль',
      CommandModule: 'Модуль команды',
      RecordSetModule: 'Модуль набора записей',
    };

    return labelMap[moduleType] || moduleType;
  }

  /**
   * Setup file system watcher for configuration files
   */
  private setupFileWatcher(): void {
    if (!this.rootPath) {
      return;
    }

    this.fileWatcher = new FileSystemWatcherService();

    // Watch XML files in the configuration directory
    this.fileWatcher.watch(`${this.rootPath}/**/*.xml`);

    // Register handlers for file events
    this.fileWatcher.onFileChanged((uri) => {
      this.handleFileChanged(uri);
    });

    this.fileWatcher.onFileCreated((uri) => {
      this.handleFileCreated(uri);
    });

    this.fileWatcher.onFileDeleted((uri) => {
      this.handleFileDeleted(uri);
    });
  }

  /**
   * Handle file change event
   */
  private async handleFileChanged(_uri: vscode.Uri): Promise<void> {
    if (!this.rootPath) {
      return;
    }

    try {
      // Reload configuration to reflect changes
      await this.loadConfigurationSilently(this.rootPath);

      // Trigger refresh callback if set
      if (this.refreshCallback) {
        this.refreshCallback();
      }
    } catch (error) {
      console.error('Error handling file change:', error);
    }
  }

  /**
   * Handle file creation event
   */
  private async handleFileCreated(_uri: vscode.Uri): Promise<void> {
    if (!this.rootPath) {
      return;
    }

    try {
      // Reload configuration to include new file
      await this.loadConfigurationSilently(this.rootPath);

      // Trigger refresh callback if set
      if (this.refreshCallback) {
        this.refreshCallback();
      }
    } catch (error) {
      console.error('Error handling file creation:', error);
    }
  }

  /**
   * Handle file deletion event
   */
  private async handleFileDeleted(_uri: vscode.Uri): Promise<void> {
    if (!this.rootPath) {
      return;
    }

    try {
      // Reload configuration to remove deleted file
      await this.loadConfigurationSilently(this.rootPath);

      // Trigger refresh callback if set
      if (this.refreshCallback) {
        this.refreshCallback();
      }
    } catch (error) {
      console.error('Error handling file deletion:', error);
    }
  }

  /**
   * Load configuration without setting up watcher again
   */
  private async loadConfigurationSilently(rootPath: string): Promise<void> {
    // Parse configuration
    this.configuration = await this.parser.parseConfiguration(rootPath);

    // Build cache
    this.buildMetadataCache();
  }

  /**
   * Dispose resources
   */
  dispose(): void {
    if (this.fileWatcher) {
      this.fileWatcher.dispose();
      this.fileWatcher = null;
    }
  }
}
