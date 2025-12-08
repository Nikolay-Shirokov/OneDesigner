import * as fs from 'fs';
import * as path from 'path';
import { XMLParser } from 'fast-xml-parser';
import * as iconv from 'iconv-lite';
import { Configuration, createEmptyMetadataCollection } from '../models/Configuration';
import { MetadataObject, createMetadataObject } from '../models/MetadataObject';
import { FormDefinition, createFormDefinition, createFormElement, FormElement, FormAttribute, FormCommand } from '../models/FormDefinition';
import { ModuleDefinition, createModuleDefinition } from '../models/ModuleDefinition';
import { MetadataType, ModuleType, FormElementType } from '../types';
import { performanceMonitor } from '../utils/performanceMonitor';

/**
 * Parsing context for error reporting
 */
export interface ParsingContext {
  filePath: string;
  line?: number;
  column?: number;
  objectType?: string;
}

/**
 * Parsing error with context
 */
export class ParsingError extends Error {
  constructor(
    message: string,
    public context: ParsingContext
  ) {
    super(message);
    this.name = 'ParsingError';
  }
}

/**
 * Configuration Parser Service
 * Parses 1C configuration XML files with caching
 */
export class ConfigurationParser {
  private xmlParser: XMLParser;
  
  // Cache for parsed files to avoid re-parsing
  private parseCache: Map<string, { data: unknown; timestamp: number }> = new Map();
  
  // Cache TTL in milliseconds (5 minutes)
  private readonly CACHE_TTL = 5 * 60 * 1000;
  
  // Maximum cache size
  private readonly MAX_CACHE_SIZE = 100;

  constructor() {
    // Configure XML parser
    this.xmlParser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
      textNodeName: '#text',
      parseAttributeValue: true,
      parseTagValue: false, // Don't auto-convert tag values to preserve string format
      trimValues: true,
    });
  }

  /**
   * Clear parse cache
   */
  clearCache(): void {
    this.parseCache.clear();
  }

  /**
   * Clear cache entry for specific file
   */
  clearCacheEntry(filePath: string): void {
    this.parseCache.delete(filePath);
  }

  /**
   * Get cached parse result if available and not expired
   */
  private getCachedParse(filePath: string): unknown | null {
    const cached = this.parseCache.get(filePath);
    
    if (!cached) {
      return null;
    }

    // Check if cache entry is expired
    const now = Date.now();
    if (now - cached.timestamp > this.CACHE_TTL) {
      this.parseCache.delete(filePath);
      return null;
    }

    return cached.data;
  }

  /**
   * Store parse result in cache
   */
  private setCachedParse(filePath: string, data: unknown): void {
    // Evict oldest entries if cache is full
    if (this.parseCache.size >= this.MAX_CACHE_SIZE) {
      const firstKey = this.parseCache.keys().next().value as string | undefined;
      if (firstKey) {
        this.parseCache.delete(firstKey);
      }
    }

    this.parseCache.set(filePath, {
      data,
      timestamp: Date.now(),
    });
  }

  /**
   * Parse entire configuration from root path
   */
  async parseConfiguration(rootPath: string): Promise<Configuration> {
    performanceMonitor.startTimer('parseConfiguration');
    
    const context: ParsingContext = {
      filePath: path.join(rootPath, 'Configuration.xml'),
    };

    try {
      // Read and parse main configuration file
      const configFilePath = path.join(rootPath, 'Configuration.xml');
      
      if (!fs.existsSync(configFilePath)) {
        throw new ParsingError(
          `Configuration.xml not found at ${configFilePath}`,
          context
        );
      }

      const configContent = await this.readFileWithEncoding(configFilePath);
      const configData = this.xmlParser.parse(configContent);

      // Extract configuration name and version
      const configName = this.extractConfigurationName(configData);
      const configVersion = this.extractConfigurationVersion(configData);

      // Create configuration object
      const configuration: Configuration = {
        name: configName,
        version: configVersion,
        rootPath,
        metadata: createEmptyMetadataCollection(),
      };

      // Parse metadata objects from subdirectories
      await this.parseMetadataObjects(rootPath, configuration);

      performanceMonitor.endTimer('parseConfiguration');
      return configuration;
    } catch (error) {
      performanceMonitor.endTimer('parseConfiguration');
      
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to parse configuration: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Parse a single metadata object
   */
  async parseMetadataObject(filePath: string): Promise<MetadataObject> {
    const context: ParsingContext = { filePath };

    try {
      if (!fs.existsSync(filePath)) {
        throw new ParsingError(`File not found: ${filePath}`, context);
      }

      // Check cache first
      let data = this.getCachedParse(filePath);
      
      if (!data) {
        const content = await this.readFileWithEncoding(filePath);
        data = this.xmlParser.parse(content);
        
        // Cache the parsed data
        this.setCachedParse(filePath, data);
      }

      // Cast to expected type
      const parsedData = data as Record<string, unknown>;

      // Determine metadata type from file path or content
      const metadataType = this.determineMetadataType(filePath, parsedData);
      context.objectType = metadataType;

      // Extract object name
      const objectName = this.extractObjectName(parsedData, filePath);

      // Create metadata object
      const id = this.generateObjectId(metadataType, objectName);
      const metadataObject = createMetadataObject(id, objectName, metadataType, filePath);

      // Parse properties
      this.parseObjectProperties(parsedData, metadataObject);

      // Find associated modules and forms
      await this.findAssociatedFiles(filePath, metadataObject);

      return metadataObject;
    } catch (error) {
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to parse metadata object: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Parse a form definition
   */
  async parseForm(filePath: string): Promise<FormDefinition> {
    const context: ParsingContext = { filePath };

    try {
      if (!fs.existsSync(filePath)) {
        throw new ParsingError(`Form file not found: ${filePath}`, context);
      }

      // Check cache first
      let data = this.getCachedParse(filePath);
      
      if (!data) {
        const content = await this.readFileWithEncoding(filePath);
        data = this.xmlParser.parse(content);
        
        // Cache the parsed data
        this.setCachedParse(filePath, data);
      }

      // Cast to expected type
      const parsedData = data as Record<string, unknown>;

      // Extract form name
      const formName = this.extractFormName(parsedData, filePath);
      const formId = this.generateFormId(formName);

      // Create form definition
      const formDefinition = createFormDefinition(formId, formName, filePath);

      // Parse form elements
      const formData = parsedData.Form as Record<string, unknown> | undefined;
      if (formData?.ChildItems) {
        formDefinition.elements = this.parseFormElements(formData.ChildItems);
      }

      // Parse form attributes
      if (formData?.Attributes) {
        formDefinition.attributes = this.parseFormAttributes(formData.Attributes);
      }

      // Parse form commands
      if (formData?.Commands) {
        formDefinition.commands = this.parseFormCommands(formData.Commands);
      }

      return formDefinition;
    } catch (error) {
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to parse form: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Parse a module file
   */
  async parseModule(filePath: string): Promise<ModuleDefinition> {
    const context: ParsingContext = { filePath };

    try {
      if (!fs.existsSync(filePath)) {
        throw new ParsingError(`Module file not found: ${filePath}`, context);
      }

      // Read module content preserving all formatting and comments
      const content = await this.readFileWithEncoding(filePath);

      // Determine module type from file path
      const moduleType = this.determineModuleType(filePath);

      // Generate module ID
      const moduleId = this.generateModuleId(filePath);

      return createModuleDefinition(moduleId, moduleType, content, filePath);
    } catch (error) {
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to parse module: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Read file with proper encoding detection (UTF-8, UTF-8 BOM)
   */
  private async readFileWithEncoding(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      fs.readFile(filePath, (err, buffer) => {
        if (err) {
          reject(err);
          return;
        }

        try {
          // Check for UTF-8 BOM
          if (buffer.length >= 3 && 
              buffer[0] === 0xEF && 
              buffer[1] === 0xBB && 
              buffer[2] === 0xBF) {
            // UTF-8 with BOM - strip BOM and decode
            const content = iconv.decode(buffer.slice(3), 'utf8');
            resolve(content);
          } else {
            // Try UTF-8 without BOM
            const content = iconv.decode(buffer, 'utf8');
            resolve(content);
          }
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  /**
   * Extract configuration name from parsed data
   */
  private extractConfigurationName(data: Record<string, unknown>): string {
    const mdObject = data.MetaDataObject as Record<string, unknown> | undefined;
    const config = mdObject?.Configuration as Record<string, unknown> | undefined;
    const props = config?.Properties as Record<string, unknown> | undefined;
    return (props?.Name as string) || 'Unknown';
  }

  /**
   * Extract configuration version from parsed data
   */
  private extractConfigurationVersion(data: Record<string, unknown>): string {
    const mdObject = data.MetaDataObject as Record<string, unknown> | undefined;
    const config = mdObject?.Configuration as Record<string, unknown> | undefined;
    const props = config?.Properties as Record<string, unknown> | undefined;
    return (props?.Version as string) || '1.0.0';
  }

  /**
   * Parse metadata objects from subdirectories
   */
  private async parseMetadataObjects(rootPath: string, configuration: Configuration): Promise<void> {
    // Define metadata type mappings
    const metadataTypeMappings: Array<{ dir: string; type: MetadataType; collection: keyof typeof configuration.metadata }> = [
      { dir: 'CommonModules', type: MetadataType.CommonModule, collection: 'commonModules' },
      { dir: 'Subsystems', type: MetadataType.Subsystem, collection: 'subsystems' },
      { dir: 'Roles', type: MetadataType.Role, collection: 'roles' },
      { dir: 'Catalogs', type: MetadataType.Catalog, collection: 'catalogs' },
      { dir: 'Documents', type: MetadataType.Document, collection: 'documents' },
      { dir: 'DocumentJournals', type: MetadataType.DocumentJournal, collection: 'documentJournals' },
      { dir: 'Enums', type: MetadataType.Enum, collection: 'enums' },
      { dir: 'Reports', type: MetadataType.Report, collection: 'reports' },
      { dir: 'DataProcessors', type: MetadataType.DataProcessor, collection: 'dataProcessors' },
      { dir: 'ChartsOfCharacteristicTypes', type: MetadataType.ChartOfCharacteristicTypes, collection: 'chartsOfCharacteristicTypes' },
      { dir: 'ChartsOfAccounts', type: MetadataType.ChartOfAccounts, collection: 'chartsOfAccounts' },
      { dir: 'ChartsOfCalculationTypes', type: MetadataType.ChartOfCalculationTypes, collection: 'chartsOfCalculationTypes' },
      { dir: 'InformationRegisters', type: MetadataType.InformationRegister, collection: 'informationRegisters' },
      { dir: 'AccumulationRegisters', type: MetadataType.AccumulationRegister, collection: 'accumulationRegisters' },
      { dir: 'AccountingRegisters', type: MetadataType.AccountingRegister, collection: 'accountingRegisters' },
      { dir: 'CalculationRegisters', type: MetadataType.CalculationRegister, collection: 'calculationRegisters' },
      { dir: 'BusinessProcesses', type: MetadataType.BusinessProcess, collection: 'businessProcesses' },
      { dir: 'Tasks', type: MetadataType.Task, collection: 'tasks' },
      { dir: 'ExternalDataSources', type: MetadataType.ExternalDataSource, collection: 'externalDataSources' },
    ];

    for (const mapping of metadataTypeMappings) {
      const dirPath = path.join(rootPath, mapping.dir);
      
      if (fs.existsSync(dirPath)) {
        try {
          const items = fs.readdirSync(dirPath);
          
          for (const item of items) {
            const itemPath = path.join(dirPath, item);
            const stat = fs.statSync(itemPath);
            
            if (stat.isDirectory()) {
              // Look for metadata XML file in subdirectory
              const xmlFile = path.join(itemPath, `${item}.xml`);
              
              if (fs.existsSync(xmlFile)) {
                try {
                  const metadataObject = await this.parseMetadataObject(xmlFile);
                  configuration.metadata[mapping.collection].push(metadataObject);
                } catch (error) {
                  // Log error but continue processing other files
                  console.error(`Error parsing ${xmlFile}:`, error);
                }
              }
            } else if (stat.isFile() && item.endsWith('.xml')) {
              // Handle XML files directly in the type directory
              try {
                const metadataObject = await this.parseMetadataObject(itemPath);
                configuration.metadata[mapping.collection].push(metadataObject);
              } catch (error) {
                // Log error but continue processing other files
                console.error(`Error parsing ${itemPath}:`, error);
              }
            }
          }
        } catch (error) {
          console.error(`Error reading directory ${dirPath}:`, error);
        }
      }
    }
  }

  /**
   * Determine metadata type from file path or content
   */
  private determineMetadataType(filePath: string, _data: Record<string, unknown>): MetadataType {
    // Try to determine from file path
    const pathParts = filePath.split(path.sep);
    
    for (let i = pathParts.length - 1; i >= 0; i--) {
      const part = pathParts[i];
      
      if (part === 'CommonModules') {return MetadataType.CommonModule;}
      if (part === 'Subsystems') {return MetadataType.Subsystem;}
      if (part === 'Roles') {return MetadataType.Role;}
      if (part === 'Catalogs') {return MetadataType.Catalog;}
      if (part === 'Documents') {return MetadataType.Document;}
      if (part === 'DocumentJournals') {return MetadataType.DocumentJournal;}
      if (part === 'Enums') {return MetadataType.Enum;}
      if (part === 'Reports') {return MetadataType.Report;}
      if (part === 'DataProcessors') {return MetadataType.DataProcessor;}
      if (part === 'ChartsOfCharacteristicTypes') {return MetadataType.ChartOfCharacteristicTypes;}
      if (part === 'ChartsOfAccounts') {return MetadataType.ChartOfAccounts;}
      if (part === 'ChartsOfCalculationTypes') {return MetadataType.ChartOfCalculationTypes;}
      if (part === 'InformationRegisters') {return MetadataType.InformationRegister;}
      if (part === 'AccumulationRegisters') {return MetadataType.AccumulationRegister;}
      if (part === 'AccountingRegisters') {return MetadataType.AccountingRegister;}
      if (part === 'CalculationRegisters') {return MetadataType.CalculationRegister;}
      if (part === 'BusinessProcesses') {return MetadataType.BusinessProcess;}
      if (part === 'Tasks') {return MetadataType.Task;}
      if (part === 'ExternalDataSources') {return MetadataType.ExternalDataSource;}
    }

    // Default fallback
    return MetadataType.CommonModule;
  }

  /**
   * Extract object name from parsed data
   */
  private extractObjectName(data: Record<string, unknown>, filePath: string): string {
    // Try various paths where name might be
    const mdObject = data.MetaDataObject as Record<string, unknown> | undefined;
    
    if (mdObject) {
      const keys = Object.keys(mdObject);
      
      if (keys.length > 0) {
        const firstKey = keys[0];
        const obj = mdObject[firstKey] as Record<string, unknown> | undefined;
        
        if (obj) {
          const props = obj.Properties as Record<string, unknown> | undefined;
          if (props?.Name) {
            return props.Name as string;
          }
          if (obj['@_name']) {
            return obj['@_name'] as string;
          }
        }
      }
    }

    // Fallback to filename
    return path.basename(filePath, '.xml');
  }

  /**
   * Generate object ID
   */
  private generateObjectId(type: MetadataType, name: string): string {
    return `${type}.${name}`;
  }

  /**
   * Parse object properties from XML data
   */
  private parseObjectProperties(data: Record<string, unknown>, metadataObject: MetadataObject): void {
    const mdObject = data.MetaDataObject as Record<string, unknown> | undefined;
    
    if (mdObject) {
      const keys = Object.keys(mdObject);
      
      if (keys.length > 0) {
        const firstKey = keys[0];
        const obj = mdObject[firstKey] as Record<string, unknown> | undefined;
        
        if (obj?.Properties) {
          const props = obj.Properties as Record<string, unknown>;
          
          for (const [key, value] of Object.entries(props)) {
            // Extract readable value from complex structures
            const extractedValue = this.extractPropertyValue(value);
            metadataObject.properties.set(key, extractedValue);
          }
        }
      }
    }
  }

  /**
   * Extract readable value from property
   * Handles complex structures like Synonym with v8:item/v8:content
   */
  private extractPropertyValue(value: unknown): unknown {
    // Handle null/undefined
    if (value === null || value === undefined) {
      return value;
    }

    // Handle primitive types
    if (typeof value !== 'object') {
      return value;
    }

    // Handle arrays
    if (Array.isArray(value)) {
      return value;
    }

    const obj = value as Record<string, unknown>;

    // Check for v8:item structure (multilingual properties like Synonym)
    if (obj['v8:item']) {
      const items = Array.isArray(obj['v8:item']) ? obj['v8:item'] : [obj['v8:item']];
      
      // Try to find Russian language content first
      for (const item of items) {
        const itemObj = item as Record<string, unknown>;
        if (itemObj['v8:lang'] === 'ru' && itemObj['v8:content']) {
          return itemObj['v8:content'];
        }
      }
      
      // If no Russian, return first available content
      if (items.length > 0) {
        const firstItem = items[0] as Record<string, unknown>;
        if (firstItem['v8:content']) {
          return firstItem['v8:content'];
        }
      }
    }

    // Check for xr:Field structure (array of field references like InputByString)
    if (obj['xr:Field']) {
      const fields = Array.isArray(obj['xr:Field']) ? obj['xr:Field'] : [obj['xr:Field']];
      // Return as comma-separated string for display
      return fields.join(', ');
    }

    // Check for #text node (simple text content)
    if (obj['#text']) {
      return obj['#text'];
    }

    // Check if object has only one key and it's a simple value
    const keys = Object.keys(obj);
    if (keys.length === 1 && typeof obj[keys[0]] === 'string') {
      return obj[keys[0]];
    }

    // Return as-is for other complex objects
    return value;
  }

  /**
   * Find associated module and form files
   */
  private async findAssociatedFiles(filePath: string, metadataObject: MetadataObject): Promise<void> {
    const dir = path.dirname(filePath);
    const fileName = path.basename(filePath, '.xml');
    
    // Determine the object directory
    // If XML is in a subdirectory with the same name, use that directory
    // Otherwise, look for a subdirectory with the object name
    let objectDir = dir;
    const potentialObjectDir = path.join(dir, fileName);
    if (fs.existsSync(potentialObjectDir) && fs.statSync(potentialObjectDir).isDirectory()) {
      objectDir = potentialObjectDir;
    }

    // Look for modules in both object directory and Ext subdirectory
    const moduleExtensions = ['.bsl', '.txt'];
    const moduleTypes = ['ObjectModule', 'ManagerModule', 'RecordSetModule', 'FormModule', 'CommandModule'];
    const moduleDirs = [objectDir, path.join(objectDir, 'Ext')];

    for (const moduleDir of moduleDirs) {
      if (!fs.existsSync(moduleDir)) {
        continue;
      }

      for (const moduleType of moduleTypes) {
        for (const ext of moduleExtensions) {
          const modulePath = path.join(moduleDir, `${moduleType}${ext}`);
          
          if (fs.existsSync(modulePath)) {
            // Check if this module is not already added
            const alreadyExists = metadataObject.modules.some(m => m.type === moduleType);
            if (!alreadyExists) {
              metadataObject.modules.push({
                type: moduleType,
                filePath: modulePath,
              });
            }
          }
        }
      }
    }

    // Look for forms
    const formsDir = path.join(objectDir, 'Forms');
    
    if (fs.existsSync(formsDir)) {
      try {
        const formItems = fs.readdirSync(formsDir);
        
        for (const formItem of formItems) {
          const formPath = path.join(formsDir, formItem);
          const stat = fs.statSync(formPath);
          
          if (stat.isDirectory()) {
            // Try Form.xml in Ext subdirectory first (standard 1C structure)
            let formXml = path.join(formPath, 'Ext', 'Form.xml');
            
            // Fallback to Form.xml directly in form directory
            if (!fs.existsSync(formXml)) {
              formXml = path.join(formPath, 'Form.xml');
            }
            
            if (fs.existsSync(formXml)) {
              metadataObject.forms.push({
                name: formItem,
                filePath: formXml,
              });
            }
          }
        }
      } catch (error) {
        console.error(`Error reading forms directory ${formsDir}:`, error);
      }
    }
  }

  /**
   * Extract form name from parsed data
   */
  private extractFormName(data: Record<string, unknown>, filePath: string): string {
    const form = data.Form as Record<string, unknown> | undefined;
    
    if (form?.['@_name']) {
      return form['@_name'] as string;
    }
    
    const props = form?.Properties as Record<string, unknown> | undefined;
    if (props?.Name) {
      return props.Name as string;
    }

    // Fallback to parent directory name
    return path.basename(path.dirname(filePath));
  }

  /**
   * Generate form ID
   */
  private generateFormId(name: string): string {
    return `Form.${name}`;
  }

  /**
   * Parse form elements from XML data
   */
  private parseFormElements(childItems: unknown, parent: FormElement | null = null): FormElement[] {
    const elements: FormElement[] = [];

    if (!childItems) {return elements;}

    // childItems can be an object with element type as keys, or an array
    // When it's an object, keys are element types (Group, Field, Button, etc.)
    if (typeof childItems === 'object' && !Array.isArray(childItems)) {
      const childObj = childItems as Record<string, unknown>;
      
      // Iterate through each element type
      for (const [tagName, tagValue] of Object.entries(childObj)) {
        if (!tagValue) {continue;}
        
        // tagValue can be an array of elements or a single element
        const items = Array.isArray(tagValue) ? tagValue : [tagValue];
        
        for (const item of items) {
          if (!item) {continue;}
          
          const itemObj = item as Record<string, unknown>;
          
          // Use tag name to determine element type
          const elementType = this.mapTagNameToElementType(tagName);
          const elementName = (itemObj['@_name'] || itemObj.name || 'Unnamed') as string;
          const elementId = `${elementName}_${Date.now()}_${Math.random()}`;

          const element = createFormElement(elementId, elementType, elementName, parent);

          // Parse properties from nested Properties node (if exists)
          const props = itemObj.Properties as Record<string, unknown> | undefined;
          if (props) {
            for (const [key, value] of Object.entries(props)) {
              element.properties.set(key, value);
            }
          }

          // Also parse properties directly from the element level
          // This allows custom properties to be stored at the element level
          for (const [key, value] of Object.entries(itemObj)) {
            // Skip special keys and already processed properties
            if (key !== '@_name' && key !== '@_id' && key !== 'name' && key !== 'id' && 
                key !== 'Properties' && key !== 'ChildItems' && key !== '#text') {
              element.properties.set(key, value);
            }
          }

          // Parse child elements recursively
          if (itemObj.ChildItems) {
            element.children = this.parseFormElements(itemObj.ChildItems, element);
          }

          elements.push(element);
        }
      }
    } else {
      // Handle array format (legacy or alternative format)
      const items = Array.isArray(childItems) ? childItems : [childItems];

      for (const item of items) {
        if (!item) {continue;}

        const itemObj = item as Record<string, unknown>;

        // Determine element type from @_type attribute
        const elementType = this.determineFormElementType(itemObj);
        const elementName = (itemObj['@_name'] || itemObj.name || 'Unnamed') as string;
        const elementId = `${elementName}_${Date.now()}_${Math.random()}`;

        const element = createFormElement(elementId, elementType, elementName, parent);

        // Parse properties from nested Properties node (if exists)
        const props = itemObj.Properties as Record<string, unknown> | undefined;
        if (props) {
          for (const [key, value] of Object.entries(props)) {
            element.properties.set(key, value);
          }
        }

        // Also parse properties directly from the element level
        // This allows custom properties to be stored at the element level
        for (const [key, value] of Object.entries(itemObj)) {
          // Skip special keys and already processed properties
          if (key !== '@_name' && key !== '@_id' && key !== 'name' && key !== 'id' && 
              key !== 'Properties' && key !== 'ChildItems' && key !== '#text' && key !== '@_type' && key !== 'type') {
            element.properties.set(key, value);
          }
        }

        // Parse child elements recursively
        if (itemObj.ChildItems) {
          element.children = this.parseFormElements(itemObj.ChildItems, element);
        }

        elements.push(element);
      }
    }

    return elements;
  }

  /**
   * Map XML tag name to FormElementType
   */
  private mapTagNameToElementType(tagName: string): FormElementType {
    // Map common 1C form element tag names to our enum
    switch (tagName) {
      case 'Group':
      case 'UsualGroup':
      case 'CommandBar':
        return FormElementType.Group;
      case 'Field':
      case 'InputField':
      case 'LabelField':
        return FormElementType.Field;
      case 'Button':
      case 'CommandBarButton':
        return FormElementType.Button;
      case 'Table':
      case 'SpreadSheetDocumentField':
        return FormElementType.Table;
      case 'Label':
      case 'LabelDecoration':
        return FormElementType.Label;
      case 'Picture':
      case 'PictureDecoration':
        return FormElementType.Picture;
      case 'Chart':
      case 'ChartField':
        return FormElementType.Chart;
      default:
        // Default to Group for unknown types
        return FormElementType.Group;
    }
  }

  /**
   * Determine form element type
   */
  private determineFormElementType(item: Record<string, unknown>): FormElementType {
    const type = (item['@_type'] || item.type) as string | undefined;

    switch (type) {
      case 'Group':
        return FormElementType.Group;
      case 'Field':
        return FormElementType.Field;
      case 'Button':
        return FormElementType.Button;
      case 'Table':
        return FormElementType.Table;
      case 'Label':
        return FormElementType.Label;
      case 'Picture':
        return FormElementType.Picture;
      case 'Chart':
        return FormElementType.Chart;
      default:
        return FormElementType.Group;
    }
  }

  /**
   * Parse form attributes
   */
  private parseFormAttributes(attributes: unknown): FormAttribute[] {
    const result: FormAttribute[] = [];

    if (!attributes) {return result;}

    const items = Array.isArray(attributes) ? attributes : [attributes];

    for (const attr of items) {
      if (!attr) {continue;}

      const attrObj = attr as Record<string, unknown>;

      const attribute: FormAttribute = {
        name: (attrObj['@_name'] || attrObj.name || 'Unnamed') as string,
        type: (attrObj['@_type'] || attrObj.type || 'String') as string,
        properties: new Map<string, unknown>(),
      };

      const props = attrObj.Properties as Record<string, unknown> | undefined;
      if (props) {
        for (const [key, value] of Object.entries(props)) {
          attribute.properties.set(key, value);
        }
      }

      result.push(attribute);
    }

    return result;
  }

  /**
   * Parse form commands
   */
  private parseFormCommands(commands: unknown): FormCommand[] {
    const result: FormCommand[] = [];

    if (!commands) {return result;}

    const items = Array.isArray(commands) ? commands : [commands];

    for (const cmd of items) {
      if (!cmd) {continue;}

      const cmdObj = cmd as Record<string, unknown>;

      const command: FormCommand = {
        name: (cmdObj['@_name'] || cmdObj.name || 'Unnamed') as string,
        action: (cmdObj['@_action'] || cmdObj.action || '') as string,
        properties: new Map<string, unknown>(),
      };

      const props = cmdObj.Properties as Record<string, unknown> | undefined;
      if (props) {
        for (const [key, value] of Object.entries(props)) {
          command.properties.set(key, value);
        }
      }

      result.push(command);
    }

    return result;
  }

  /**
   * Determine module type from file path
   */
  private determineModuleType(filePath: string): ModuleType {
    const fileName = path.basename(filePath, path.extname(filePath));

    if (fileName.includes('ObjectModule')) {return ModuleType.ObjectModule;}
    if (fileName.includes('ManagerModule')) {return ModuleType.ManagerModule;}
    if (fileName.includes('FormModule')) {return ModuleType.FormModule;}
    if (fileName.includes('CommandModule')) {return ModuleType.CommandModule;}
    if (fileName.includes('RecordSetModule')) {return ModuleType.RecordSetModule;}

    // Check if in CommonModules directory
    if (filePath.includes('CommonModules')) {return ModuleType.CommonModule;}

    return ModuleType.CommonModule;
  }

  /**
   * Generate module ID from file path
   */
  private generateModuleId(filePath: string): string {
    const fileName = path.basename(filePath, path.extname(filePath));
    return `Module.${fileName}`;
  }

  /**
   * Save metadata object changes to file
   */
  async saveMetadataObject(metadataObject: MetadataObject): Promise<void> {
    const context: ParsingContext = { filePath: metadataObject.filePath };

    try {
      if (!fs.existsSync(metadataObject.filePath)) {
        throw new ParsingError(`File not found: ${metadataObject.filePath}`, context);
      }

      // Read current file content
      const content = await this.readFileWithEncoding(metadataObject.filePath);
      const data = this.xmlParser.parse(content);

      // Update properties in parsed data
      const mdObject = data.MetaDataObject as Record<string, unknown> | undefined;
      
      if (mdObject) {
        const keys = Object.keys(mdObject);
        
        if (keys.length > 0) {
          const firstKey = keys[0];
          const obj = mdObject[firstKey] as Record<string, unknown> | undefined;
          
          if (obj) {
            if (!obj.Properties) {
              obj.Properties = {};
            }
            
            const props = obj.Properties as Record<string, unknown>;
            
            // Update properties from metadata object
            metadataObject.properties.forEach((value, key) => {
              props[key] = value;
            });
          }
        }
      }

      // Convert back to XML
      const { XMLBuilder } = await import('fast-xml-parser');
      const builder = new XMLBuilder({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        textNodeName: '#text',
        format: true,
        indentBy: '  ',
      });

      const xmlContent = builder.build(data);

      // Write to file
      await new Promise<void>((resolve, reject) => {
        fs.writeFile(metadataObject.filePath, xmlContent, 'utf8', (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });

      // Clear cache for this file so next parse will read the updated content
      this.parseCache.delete(metadataObject.filePath);
    } catch (error) {
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to save metadata object: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Save form definition changes to file
   */
  async saveForm(formDefinition: FormDefinition): Promise<void> {
    const context: ParsingContext = { filePath: formDefinition.filePath };

    try {
      if (!fs.existsSync(formDefinition.filePath)) {
        throw new ParsingError(`Form file not found: ${formDefinition.filePath}`, context);
      }

      // Read current file content
      const content = await this.readFileWithEncoding(formDefinition.filePath);
      const data = this.xmlParser.parse(content);

      // Update form data
      if (!data.Form) {
        data.Form = {};
      }

      const form = data.Form as Record<string, unknown>;

      // Update form name
      if (!form.Properties) {
        form.Properties = {};
      }
      const props = form.Properties as Record<string, unknown>;
      props.Name = formDefinition.name;

      // Update child items (elements)
      form.ChildItems = this.serializeFormElements(formDefinition.elements);

      // Update attributes
      form.Attributes = this.serializeFormAttributes(formDefinition.attributes);

      // Update commands
      form.Commands = this.serializeFormCommands(formDefinition.commands);

      // Convert back to XML
      const { XMLBuilder } = await import('fast-xml-parser');
      const builder = new XMLBuilder({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        textNodeName: '#text',
        format: true,
        indentBy: '  ',
      });

      const xmlContent = builder.build(data);

      // Write to file
      await new Promise<void>((resolve, reject) => {
        fs.writeFile(formDefinition.filePath, xmlContent, 'utf8', (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });

      // Clear cache for this file so next parse will read the updated content
      this.parseCache.delete(formDefinition.filePath);
    } catch (error) {
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to save form: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Serialize form elements to XML structure
   */
  private serializeFormElements(elements: FormElement[]): Record<string, unknown> {
    const result: Record<string, unknown[]> = {};

    for (const element of elements) {
      const elementType = element.type;
      
      if (!result[elementType]) {
        result[elementType] = [];
      }

      const serializedElement: Record<string, unknown> = {
        '@_name': element.name,
        '@_id': element.id,
      };

      // Add all properties at element level
      // This ensures custom properties round-trip correctly
      element.properties.forEach((value, key) => {
        serializedElement[key] = value;
      });

      // Add children recursively
      if (element.children.length > 0) {
        serializedElement.ChildItems = this.serializeFormElements(element.children);
      }

      result[elementType].push(serializedElement);
    }

    // Convert single-element arrays to objects for XML builder
    for (const key in result) {
      if (result[key].length === 1) {
        result[key] = result[key][0] as unknown as unknown[];
      }
    }

    return result;
  }

  /**
   * Serialize form attributes to XML structure
   */
  private serializeFormAttributes(attributes: FormAttribute[]): unknown {
    if (attributes.length === 0) {
      return {};
    }

    const result = attributes.map(attr => {
      const serialized: Record<string, unknown> = {
        '@_name': attr.name,
        '@_type': attr.type,
      };

      if (attr.properties.size > 0) {
        const props: Record<string, unknown> = {};
        attr.properties.forEach((value, key) => {
          props[key] = value;
        });
        serialized.Properties = props;
      }

      return serialized;
    });

    return result.length === 1 ? result[0] : result;
  }

  /**
   * Serialize form commands to XML structure
   */
  private serializeFormCommands(commands: FormCommand[]): unknown {
    if (commands.length === 0) {
      return {};
    }

    const result = commands.map(cmd => {
      const serialized: Record<string, unknown> = {
        '@_name': cmd.name,
        '@_action': cmd.action,
      };

      if (cmd.properties.size > 0) {
        const props: Record<string, unknown> = {};
        cmd.properties.forEach((value, key) => {
          props[key] = value;
        });
        serialized.Properties = props;
      }

      return serialized;
    });

    return result.length === 1 ? result[0] : result;
  }

  /**
   * Parse spreadsheet document from file
   */
  async parseSpreadsheetDocument(filePath: string): Promise<import('../providers/SpreadsheetEditorProvider').SpreadsheetDocument> {
    const context: ParsingContext = { filePath };

    try {
      if (!fs.existsSync(filePath)) {
        throw new ParsingError(`Spreadsheet file not found: ${filePath}`, context);
      }

      const content = await this.readFileWithEncoding(filePath);
      
      // Use a separate parser for spreadsheets with trimValues: false to preserve whitespace
      const { XMLParser } = await import('fast-xml-parser');
      const spreadsheetParser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        textNodeName: '#text',
        parseAttributeValue: true,
        parseTagValue: false,
        trimValues: false, // Don't trim whitespace in spreadsheet cells
      });
      
      const data = spreadsheetParser.parse(content);

      // Extract spreadsheet name
      const name = path.basename(filePath, path.extname(filePath));
      const id = `Spreadsheet.${name}`;

      // Parse cells
      const cells: import('../providers/SpreadsheetEditorProvider').SpreadsheetCell[] = [];
      let maxRow = 0;
      let maxCol = 0;

      // Parse spreadsheet structure
      // 1C spreadsheet documents typically have a structure like:
      // <SpreadsheetDocument><Rows><Row><Cells><Cell>...
      if (data.SpreadsheetDocument) {
        const doc = data.SpreadsheetDocument as Record<string, unknown>;
        
        if (doc.Rows) {
          const rowsData = doc.Rows as Record<string, unknown>;
          const rows = Array.isArray(rowsData.Row) ? rowsData.Row : (rowsData.Row ? [rowsData.Row] : []);
          
          rows.forEach((rowData: unknown, rowIndex: number) => {
            const row = rowData as Record<string, unknown>;
            
            if (row.Cells) {
              const cellsData = row.Cells as Record<string, unknown>;
              const cellsArray = Array.isArray(cellsData.Cell) ? cellsData.Cell : (cellsData.Cell ? [cellsData.Cell] : []);
              
              cellsArray.forEach((cellData: unknown, colIndex: number) => {
                const cell = cellData as Record<string, unknown>;
                
                const cellValue = this.extractCellValue(cell);
                const cellFormatting = this.extractCellFormatting(cell);
                
                // Add all cells from XML (including empty ones)
                // This ensures round-trip consistency
                cells.push({
                  row: rowIndex,
                  col: colIndex,
                  value: cellValue,
                  formatting: cellFormatting,
                });
                
                // Update max dimensions
                maxRow = Math.max(maxRow, rowIndex);
                maxCol = Math.max(maxCol, colIndex);
              });
            }
          });
        }
      }

      // Parse merged areas
      const mergedAreas: import('../providers/SpreadsheetEditorProvider').MergedArea[] = [];
      
      if (data.SpreadsheetDocument) {
        const doc = data.SpreadsheetDocument as Record<string, unknown>;
        
        if (doc.MergedAreas) {
          const mergedData = doc.MergedAreas as Record<string, unknown>;
          const areas = Array.isArray(mergedData.Area) ? mergedData.Area : (mergedData.Area ? [mergedData.Area] : []);
          
          areas.forEach((areaData: unknown) => {
            const area = areaData as Record<string, unknown>;
            
            mergedAreas.push({
              startRow: typeof area.StartRow === 'string' ? parseInt(area.StartRow, 10) : (area.StartRow as number) || 0,
              startCol: typeof area.StartCol === 'string' ? parseInt(area.StartCol, 10) : (area.StartCol as number) || 0,
              endRow: typeof area.EndRow === 'string' ? parseInt(area.EndRow, 10) : (area.EndRow as number) || 0,
              endCol: typeof area.EndCol === 'string' ? parseInt(area.EndCol, 10) : (area.EndCol as number) || 0,
            });
          });
        }
      }

      return {
        id,
        name,
        cells,
        mergedAreas,
        rowCount: cells.length > 0 ? maxRow + 1 : 0,
        colCount: cells.length > 0 ? maxCol + 1 : 0,
        filePath,
      };
    } catch (error) {
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to parse spreadsheet document: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Extract cell value from cell data
   */
  private extractCellValue(cell: Record<string, unknown>): string {
    // Try various paths where value might be
    if (cell.Value !== undefined) {
      const value = cell.Value;
      if (typeof value === 'string') {
        return value;
      }
      if (typeof value === 'object' && value !== null) {
        const valueObj = value as Record<string, unknown>;
        if (valueObj['#text'] !== undefined) {
          const textValue = valueObj['#text'];
          // Return as string, preserving original format
          return typeof textValue === 'string' ? textValue : String(textValue);
        }
      }
      // Value exists but is not a string or object with #text - convert to string
      return typeof value === 'string' ? value : String(value);
    }
    
    if (cell.Text !== undefined) {
      const textValue = cell.Text;
      return typeof textValue === 'string' ? textValue : String(textValue);
    }
    
    if (cell['#text'] !== undefined) {
      const textValue = cell['#text'];
      return typeof textValue === 'string' ? textValue : String(textValue);
    }
    
    return '';
  }

  /**
   * Extract cell formatting from cell data
   */
  private extractCellFormatting(cell: Record<string, unknown>): import('../providers/SpreadsheetEditorProvider').CellFormatting | undefined {
    const formatting: import('../providers/SpreadsheetEditorProvider').CellFormatting = {};
    
    if (cell.Format) {
      const format = cell.Format as Record<string, unknown>;
      
      if (format.Font) {
        const font = format.Font as Record<string, unknown>;
        
        if (font.Bold !== undefined) {
          // Handle both boolean and string values
          if (typeof font.Bold === 'boolean') {
            formatting.bold = font.Bold;
          } else {
            formatting.bold = font.Bold === 'true';
          }
        }
        if (font.Italic !== undefined) {
          // Handle both boolean and string values
          if (typeof font.Italic === 'boolean') {
            formatting.italic = font.Italic;
          } else {
            formatting.italic = font.Italic === 'true';
          }
        }
        if (font.Underline !== undefined) {
          // Handle both boolean and string values
          if (typeof font.Underline === 'boolean') {
            formatting.underline = font.Underline;
          } else {
            formatting.underline = font.Underline === 'true';
          }
        }
        if (font.Size) {
          formatting.fontSize = Number(font.Size);
        }
        if (font.Color) {
          formatting.fontColor = String(font.Color);
        }
      }
      
      if (format.BackgroundColor) {
        formatting.backgroundColor = String(format.BackgroundColor);
      }
      
      if (format.HorizontalAlign) {
        const align = String(format.HorizontalAlign).toLowerCase();
        if (align === 'left' || align === 'center' || align === 'right') {
          formatting.horizontalAlign = align as 'left' | 'center' | 'right';
        }
      }
      
      if (format.VerticalAlign) {
        const align = String(format.VerticalAlign).toLowerCase();
        if (align === 'top' || align === 'middle' || align === 'bottom') {
          formatting.verticalAlign = align as 'top' | 'middle' | 'bottom';
        }
      }
      
      if (format.Border) {
        const border = format.Border as Record<string, unknown>;
        if (border.Top !== undefined) {
          // Handle both boolean and string values
          if (typeof border.Top === 'boolean') {
            formatting.borderTop = border.Top;
          } else {
            formatting.borderTop = border.Top === 'true';
          }
        }
        if (border.Bottom !== undefined) {
          // Handle both boolean and string values
          if (typeof border.Bottom === 'boolean') {
            formatting.borderBottom = border.Bottom;
          } else {
            formatting.borderBottom = border.Bottom === 'true';
          }
        }
        if (border.Left !== undefined) {
          // Handle both boolean and string values
          if (typeof border.Left === 'boolean') {
            formatting.borderLeft = border.Left;
          } else {
            formatting.borderLeft = border.Left === 'true';
          }
        }
        if (border.Right !== undefined) {
          // Handle both boolean and string values
          if (typeof border.Right === 'boolean') {
            formatting.borderRight = border.Right;
          } else {
            formatting.borderRight = border.Right === 'true';
          }
        }
      }
    }
    
    return Object.keys(formatting).length > 0 ? formatting : undefined;
  }

  /**
   * Save spreadsheet document to file
   */
  async saveSpreadsheetDocument(spreadsheetDoc: import('../providers/SpreadsheetEditorProvider').SpreadsheetDocument): Promise<void> {
    const context: ParsingContext = { filePath: spreadsheetDoc.filePath };

    try {
      if (!fs.existsSync(spreadsheetDoc.filePath)) {
        throw new ParsingError(`Spreadsheet file not found: ${spreadsheetDoc.filePath}`, context);
      }

      // Read current file content
      const content = await this.readFileWithEncoding(spreadsheetDoc.filePath);
      
      // Use the same parser settings as parseSpreadsheetDocument
      const { XMLParser } = await import('fast-xml-parser');
      const spreadsheetParser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        textNodeName: '#text',
        parseAttributeValue: true,
        parseTagValue: false,
        trimValues: false, // Don't trim whitespace in spreadsheet cells
      });
      
      const data = spreadsheetParser.parse(content);

      // Update spreadsheet data
      if (!data.SpreadsheetDocument) {
        data.SpreadsheetDocument = {};
      }

      const doc = data.SpreadsheetDocument as Record<string, unknown>;

      // Build rows structure
      const rows: Record<string, unknown>[] = [];
      
      for (let row = 0; row < spreadsheetDoc.rowCount; row++) {
        const rowCells = spreadsheetDoc.cells.filter(c => c.row === row);
        
        const cellsArray: Record<string, unknown>[] = [];
        
        for (let col = 0; col < spreadsheetDoc.colCount; col++) {
          const cell = rowCells.find(c => c.col === col);
          
          if (cell) {
            const cellData: Record<string, unknown> = {
              Value: { '#text': cell.value },
            };
            
            if (cell.formatting) {
              cellData.Format = this.serializeCellFormatting(cell.formatting);
            }
            
            cellsArray.push(cellData);
          } else {
            // Empty cell
            cellsArray.push({ Value: { '#text': '' } });
          }
        }
        
        rows.push({
          Cells: {
            Cell: cellsArray,
          },
        });
      }

      doc.Rows = {
        Row: rows,
      };

      // Update merged areas
      if (spreadsheetDoc.mergedAreas.length > 0) {
        const areas = spreadsheetDoc.mergedAreas.map(area => ({
          StartRow: area.startRow,
          StartCol: area.startCol,
          EndRow: area.endRow,
          EndCol: area.endCol,
        }));
        
        doc.MergedAreas = {
          Area: areas.length === 1 ? areas[0] : areas,
        };
      } else {
        doc.MergedAreas = {};
      }

      // Convert back to XML
      const { XMLBuilder } = await import('fast-xml-parser');
      const builder = new XMLBuilder({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        textNodeName: '#text',
        format: true,
        indentBy: '  ',
        suppressEmptyNode: false,
      });

      const xmlContent = builder.build(data);

      // Write to file
      await new Promise<void>((resolve, reject) => {
        fs.writeFile(spreadsheetDoc.filePath, xmlContent, 'utf8', (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });

      // Clear cache for this file so next parse will read the updated content
      this.parseCache.delete(spreadsheetDoc.filePath);
    } catch (error) {
      if (error instanceof ParsingError) {
        throw error;
      }
      throw new ParsingError(
        `Failed to save spreadsheet document: ${error instanceof Error ? error.message : String(error)}`,
        context
      );
    }
  }

  /**
   * Serialize cell formatting to XML structure
   */
  private serializeCellFormatting(formatting: import('../providers/SpreadsheetEditorProvider').CellFormatting): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    
    const font: Record<string, unknown> = {};
    
    // Serialize boolean properties - both true and false values
    if (formatting.bold !== undefined) {
      font.Bold = formatting.bold;
    }
    if (formatting.italic !== undefined) {
      font.Italic = formatting.italic;
    }
    if (formatting.underline !== undefined) {
      font.Underline = formatting.underline;
    }
    if (formatting.fontSize !== undefined) {
      font.Size = formatting.fontSize;
    }
    if (formatting.fontColor !== undefined) {
      font.Color = formatting.fontColor;
    }
    
    if (Object.keys(font).length > 0) {
      result.Font = font;
    }
    
    if (formatting.backgroundColor !== undefined) {
      result.BackgroundColor = formatting.backgroundColor;
    }
    
    if (formatting.horizontalAlign !== undefined) {
      result.HorizontalAlign = formatting.horizontalAlign;
    }
    
    if (formatting.verticalAlign !== undefined) {
      result.VerticalAlign = formatting.verticalAlign;
    }
    
    // Serialize border properties - both true and false values
    const border: Record<string, unknown> = {};
    if (formatting.borderTop !== undefined) {
      border.Top = formatting.borderTop;
    }
    if (formatting.borderBottom !== undefined) {
      border.Bottom = formatting.borderBottom;
    }
    if (formatting.borderLeft !== undefined) {
      border.Left = formatting.borderLeft;
    }
    if (formatting.borderRight !== undefined) {
      border.Right = formatting.borderRight;
    }
    
    if (Object.keys(border).length > 0) {
      result.Border = border;
    }
    
    return result;
  }
}
