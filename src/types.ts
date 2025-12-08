/**
 * Common types and interfaces for the extension
 */

/**
 * Metadata object types in 1C configuration
 */
export enum MetadataType {
  Configuration = 'Configuration',
  CommonModule = 'CommonModule',
  Subsystem = 'Subsystem',
  Role = 'Role',
  Catalog = 'Catalog',
  Document = 'Document',
  DocumentJournal = 'DocumentJournal',
  Enum = 'Enum',
  Report = 'Report',
  DataProcessor = 'DataProcessor',
  ChartOfCharacteristicTypes = 'ChartOfCharacteristicTypes',
  ChartOfAccounts = 'ChartOfAccounts',
  ChartOfCalculationTypes = 'ChartOfCalculationTypes',
  InformationRegister = 'InformationRegister',
  AccumulationRegister = 'AccumulationRegister',
  AccountingRegister = 'AccountingRegister',
  CalculationRegister = 'CalculationRegister',
  BusinessProcess = 'BusinessProcess',
  Task = 'Task',
  ExternalDataSource = 'ExternalDataSource',
}

/**
 * Form element types
 */
export enum FormElementType {
  Form = 'Form',
  Group = 'Group',
  Field = 'Field',
  Button = 'Button',
  Table = 'Table',
  Label = 'Label',
  Picture = 'Picture',
  Chart = 'Chart',
}

/**
 * Module types in 1C
 */
export enum ModuleType {
  ObjectModule = 'ObjectModule',
  ManagerModule = 'ManagerModule',
  FormModule = 'FormModule',
  CommonModule = 'CommonModule',
  CommandModule = 'CommandModule',
  RecordSetModule = 'RecordSetModule',
}

/**
 * Property types for validation
 */
export enum PropertyType {
  String = 'String',
  Number = 'Number',
  Boolean = 'Boolean',
  Date = 'Date',
  Enum = 'Enum',
  Reference = 'Reference',
  Array = 'Array',
  Object = 'Object',
}

/**
 * Validation error severity
 */
export enum ValidationSeverity {
  Error = 'error',
  Warning = 'warning',
  Info = 'info',
}
