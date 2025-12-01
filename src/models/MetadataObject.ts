import { MetadataType } from '../types';

/**
 * Reference to a module file
 */
export interface ModuleReference {
  /** Module type */
  type: string;
  
  /** Path to module file */
  filePath: string;
}

/**
 * Reference to a form file
 */
export interface FormReference {
  /** Form name */
  name: string;
  
  /** Path to form file */
  filePath: string;
}

/**
 * Represents a metadata object in 1C configuration
 */
export interface MetadataObject {
  /** Unique identifier */
  id: string;
  
  /** Object name */
  name: string;
  
  /** Object type */
  type: MetadataType;
  
  /** Object properties */
  properties: Map<string, unknown>;
  
  /** Associated modules */
  modules: ModuleReference[];
  
  /** Associated forms */
  forms: FormReference[];
  
  /** Path to object definition file */
  filePath: string;
}

/**
 * Creates a new metadata object
 */
export function createMetadataObject(
  id: string,
  name: string,
  type: MetadataType,
  filePath: string
): MetadataObject {
  return {
    id,
    name,
    type,
    properties: new Map<string, unknown>(),
    modules: [],
    forms: [],
    filePath,
  };
}
