import { ModuleType } from '../types';

/**
 * Module definition
 */
export interface ModuleDefinition {
  /** Module identifier */
  id: string;
  
  /** Module type */
  type: ModuleType;
  
  /** Module content (source code) */
  content: string;
  
  /** Path to module file */
  filePath: string;
}

/**
 * Creates a new module definition
 */
export function createModuleDefinition(
  id: string,
  type: ModuleType,
  content: string,
  filePath: string
): ModuleDefinition {
  return {
    id,
    type,
    content,
    filePath,
  };
}
