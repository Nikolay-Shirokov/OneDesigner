import { MetadataObject } from './MetadataObject';

/**
 * Represents a 1C configuration
 */
export interface Configuration {
  /** Configuration name */
  name: string;
  
  /** Configuration version */
  version: string;
  
  /** Root path to configuration files */
  rootPath: string;
  
  /** Collection of metadata objects */
  metadata: MetadataCollection;
}

/**
 * Collection of all metadata objects in configuration
 */
export interface MetadataCollection {
  /** Common modules */
  commonModules: MetadataObject[];
  
  /** Subsystems */
  subsystems: MetadataObject[];
  
  /** Roles */
  roles: MetadataObject[];
  
  /** Catalogs */
  catalogs: MetadataObject[];
  
  /** Documents */
  documents: MetadataObject[];
  
  /** Document journals */
  documentJournals: MetadataObject[];
  
  /** Enumerations */
  enums: MetadataObject[];
  
  /** Reports */
  reports: MetadataObject[];
  
  /** Data processors */
  dataProcessors: MetadataObject[];
  
  /** Charts of characteristic types */
  chartsOfCharacteristicTypes: MetadataObject[];
  
  /** Charts of accounts */
  chartsOfAccounts: MetadataObject[];
  
  /** Charts of calculation types */
  chartsOfCalculationTypes: MetadataObject[];
  
  /** Information registers */
  informationRegisters: MetadataObject[];
  
  /** Accumulation registers */
  accumulationRegisters: MetadataObject[];
  
  /** Accounting registers */
  accountingRegisters: MetadataObject[];
  
  /** Calculation registers */
  calculationRegisters: MetadataObject[];
  
  /** Business processes */
  businessProcesses: MetadataObject[];
  
  /** Tasks */
  tasks: MetadataObject[];
  
  /** External data sources */
  externalDataSources: MetadataObject[];
}

/**
 * Creates an empty metadata collection
 */
export function createEmptyMetadataCollection(): MetadataCollection {
  return {
    commonModules: [],
    subsystems: [],
    roles: [],
    catalogs: [],
    documents: [],
    documentJournals: [],
    enums: [],
    reports: [],
    dataProcessors: [],
    chartsOfCharacteristicTypes: [],
    chartsOfAccounts: [],
    chartsOfCalculationTypes: [],
    informationRegisters: [],
    accumulationRegisters: [],
    accountingRegisters: [],
    calculationRegisters: [],
    businessProcesses: [],
    tasks: [],
    externalDataSources: [],
  };
}
