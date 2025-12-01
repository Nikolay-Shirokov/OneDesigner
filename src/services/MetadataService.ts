import { Configuration } from '../models/Configuration';
import { MetadataObject } from '../models/MetadataObject';
import { MetadataNode, createMetadataNode, TreeItemCollapsibleState } from '../models/MetadataNode';
import { MetadataType } from '../types';
import { ConfigurationParser } from './ConfigurationParser';

/**
 * Metadata Service
 * Manages metadata objects and provides tree structure
 */
export class MetadataService {
  private configuration: Configuration | null = null;
  private parser: ConfigurationParser;
  private metadataCache: Map<string, MetadataObject> = new Map();

  constructor() {
    this.parser = new ConfigurationParser();
  }

  /**
   * Load configuration from root path
   */
  async loadConfiguration(rootPath: string): Promise<void> {
    // Parse configuration
    this.configuration = await this.parser.parseConfiguration(rootPath);

    // Build cache
    this.buildMetadataCache();
  }

  /**
   * Get metadata tree structure
   */
  getMetadataTree(): MetadataNode[] {
    if (!this.configuration) {
      return [];
    }

    const rootNode = createMetadataNode(
      'root',
      this.configuration.name,
      MetadataType.Configuration,
      TreeItemCollapsibleState.Expanded
    );

    // Build tree structure
    const tree: MetadataNode[] = [];

    // Add root node
    tree.push(rootNode);

    // Add "Общие" (Common) group
    const commonNode = this.createCommonGroupNode();
    if (commonNode.children && commonNode.children.length > 0) {
      tree.push(commonNode);
    }

    // Add other metadata type groups
    tree.push(...this.createMetadataTypeNodes());

    return tree;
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
      TreeItemCollapsibleState.Collapsed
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
        this.configuration.metadata.subsystems
      );
      commonNode.children.push(subsystemsNode);
    }

    // Add common modules
    if (this.configuration.metadata.commonModules.length > 0) {
      const modulesNode = this.createTypeGroupNode(
        'commonModules',
        'Общие модули',
        this.configuration.metadata.commonModules
      );
      commonNode.children.push(modulesNode);
    }

    // Add roles
    if (this.configuration.metadata.roles.length > 0) {
      const rolesNode = this.createTypeGroupNode(
        'roles',
        'Роли',
        this.configuration.metadata.roles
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
        this.configuration.metadata.catalogs
      ));
    }

    // Documents
    if (this.configuration.metadata.documents.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'documents',
        'Документы',
        this.configuration.metadata.documents
      ));
    }

    // Document Journals
    if (this.configuration.metadata.documentJournals.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'documentJournals',
        'Журналы документов',
        this.configuration.metadata.documentJournals
      ));
    }

    // Enums
    if (this.configuration.metadata.enums.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'enums',
        'Перечисления',
        this.configuration.metadata.enums
      ));
    }

    // Reports
    if (this.configuration.metadata.reports.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'reports',
        'Отчеты',
        this.configuration.metadata.reports
      ));
    }

    // Data Processors
    if (this.configuration.metadata.dataProcessors.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'dataProcessors',
        'Обработки',
        this.configuration.metadata.dataProcessors
      ));
    }

    // Information Registers
    if (this.configuration.metadata.informationRegisters.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'informationRegisters',
        'Регистры сведений',
        this.configuration.metadata.informationRegisters
      ));
    }

    // Accumulation Registers
    if (this.configuration.metadata.accumulationRegisters.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'accumulationRegisters',
        'Регистры накопления',
        this.configuration.metadata.accumulationRegisters
      ));
    }

    // Business Processes
    if (this.configuration.metadata.businessProcesses.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'businessProcesses',
        'Бизнес-процессы',
        this.configuration.metadata.businessProcesses
      ));
    }

    // Tasks
    if (this.configuration.metadata.tasks.length > 0) {
      nodes.push(this.createTypeGroupNode(
        'tasks',
        'Задачи',
        this.configuration.metadata.tasks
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
    objects: MetadataObject[]
  ): MetadataNode {
    const groupNode = createMetadataNode(
      id,
      label,
      MetadataType.Configuration,
      TreeItemCollapsibleState.Collapsed
    );

    groupNode.children = objects.map(obj => 
      createMetadataNode(
        obj.id,
        obj.name,
        obj.type,
        TreeItemCollapsibleState.None
      )
    );

    return groupNode;
  }
}
