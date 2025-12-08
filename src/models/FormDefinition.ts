import { FormElementType } from '../types';

/**
 * Form attribute definition
 */
export interface FormAttribute {
  /** Attribute name */
  name: string;
  
  /** Attribute type */
  type: string;
  
  /** Attribute properties */
  properties: Map<string, unknown>;
}

/**
 * Form command definition
 */
export interface FormCommand {
  /** Command name */
  name: string;
  
  /** Command action */
  action: string;
  
  /** Command properties */
  properties: Map<string, unknown>;
}

/**
 * Form element definition
 */
export interface FormElement {
  /** Unique identifier */
  id: string;
  
  /** Element type */
  type: FormElementType;
  
  /** Element name */
  name: string;
  
  /** Element properties */
  properties: Map<string, unknown>;
  
  /** Child elements */
  children: FormElement[];
  
  /** Parent element (null for root) */
  parent: FormElement | null;
}

/**
 * Complete form definition
 */
export interface FormDefinition {
  /** Form identifier */
  id: string;
  
  /** Form name */
  name: string;
  
  /** Form elements */
  elements: FormElement[];
  
  /** Form attributes */
  attributes: FormAttribute[];
  
  /** Form commands */
  commands: FormCommand[];
  
  /** Path to form file */
  filePath: string;
}

/**
 * Creates a new form element
 */
export function createFormElement(
  id: string,
  type: FormElementType,
  name: string,
  parent: FormElement | null = null
): FormElement {
  return {
    id,
    type,
    name,
    properties: new Map<string, unknown>(),
    children: [],
    parent,
  };
}

/**
 * Creates a new form definition
 */
export function createFormDefinition(
  id: string,
  name: string,
  filePath: string
): FormDefinition {
  return {
    id,
    name,
    elements: [],
    attributes: [],
    commands: [],
    filePath,
  };
}
