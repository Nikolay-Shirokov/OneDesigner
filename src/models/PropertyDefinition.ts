import { PropertyType } from '../types';

/**
 * Validation result for a property or object
 */
export interface ValidationResult {
  /** Whether validation passed */
  valid: boolean;
  
  /** Validation errors */
  errors: ValidationError[];
}

/**
 * Validation error details
 */
export interface ValidationError {
  /** Error message */
  message: string;
  
  /** Error severity */
  severity: 'error' | 'warning';
  
  /** Path to the property with error */
  path: string;
}

/**
 * Property definition for metadata objects and form elements
 */
export interface PropertyDefinition {
  /** Property name */
  name: string;
  
  /** Property value */
  value: unknown;
  
  /** Property type */
  type: PropertyType;
  
  /** Property category for grouping */
  category: string;
  
  /** Whether property is read-only */
  readonly: boolean;
  
  /** Optional validator function */
  validator?: (value: unknown) => ValidationResult;
}

/**
 * Creates a new property definition
 */
export function createPropertyDefinition(
  name: string,
  value: unknown,
  type: PropertyType,
  category: string = 'General',
  readonly: boolean = false,
  validator?: (value: unknown) => ValidationResult
): PropertyDefinition {
  return {
    name,
    value,
    type,
    category,
    readonly,
    validator,
  };
}

/**
 * Creates a successful validation result
 */
export function createValidationSuccess(): ValidationResult {
  return {
    valid: true,
    errors: [],
  };
}

/**
 * Creates a failed validation result
 */
export function createValidationFailure(errors: ValidationError[]): ValidationResult {
  return {
    valid: false,
    errors,
  };
}

/**
 * Creates a validation error
 */
export function createValidationError(
  message: string,
  path: string,
  severity: 'error' | 'warning' = 'error'
): ValidationError {
  return {
    message,
    severity,
    path,
  };
}
