import { PropertyType } from '../types';
import { PropertyDefinition, ValidationResult, ValidationError, createValidationSuccess, createValidationFailure, createValidationError } from '../models/PropertyDefinition';
import { MetadataObject } from '../models/MetadataObject';
import { FormDefinition, FormElement } from '../models/FormDefinition';

/**
 * Validation Service for 1C metadata objects and properties
 * Implements validation rules according to 1C specification
 */
export class ValidationService {
  
  /**
   * Validates a property value according to its type and constraints
   * @param property Property definition to validate
   * @param value Value to validate
   * @returns Validation result
   */
  validateProperty(property: PropertyDefinition, value: unknown): ValidationResult {
    const errors: ValidationError[] = [];
    
    // Check if property is readonly
    if (property.readonly) {
      errors.push(createValidationError(
        `Property "${property.name}" is read-only and cannot be modified`,
        property.name,
        'error'
      ));
      return createValidationFailure(errors);
    }
    
    // Use custom validator if provided
    if (property.validator) {
      return property.validator(value);
    }
    
    // Type-based validation
    switch (property.type) {
      case PropertyType.String:
        return this.validateString(property.name, value);
      
      case PropertyType.Number:
        return this.validateNumber(property.name, value);
      
      case PropertyType.Boolean:
        return this.validateBoolean(property.name, value);
      
      case PropertyType.Date:
        return this.validateDate(property.name, value);
      
      case PropertyType.Enum:
        return this.validateEnum(property.name, value);
      
      case PropertyType.Reference:
        return this.validateReference(property.name, value);
      
      case PropertyType.Array:
        return this.validateArray(property.name, value);
      
      case PropertyType.Object:
        return this.validateObject(property.name, value);
      
      default:
        return createValidationSuccess();
    }
  }
  
  /**
   * Validates a metadata object
   * @param object Metadata object to validate
   * @returns Validation result
   */
  validateMetadataObject(object: MetadataObject): ValidationResult {
    const errors: ValidationError[] = [];
    
    // Validate object name
    if (!object.name || object.name.trim().length === 0) {
      errors.push(createValidationError(
        'Metadata object name cannot be empty',
        'name',
        'error'
      ));
    }
    
    // Validate name format (1C naming rules)
    if (object.name && !this.isValidIdentifier(object.name)) {
      errors.push(createValidationError(
        `Invalid object name "${object.name}". Name must start with a letter and contain only letters, digits, and underscores`,
        'name',
        'error'
      ));
    }
    
    // Validate name length (1C limit is 80 characters)
    if (object.name && object.name.length > 80) {
      errors.push(createValidationError(
        `Object name "${object.name}" exceeds maximum length of 80 characters`,
        'name',
        'error'
      ));
    }
    
    // Validate object ID
    if (!object.id || object.id.trim().length === 0) {
      errors.push(createValidationError(
        'Metadata object ID cannot be empty',
        'id',
        'error'
      ));
    }
    
    // Validate file path
    if (!object.filePath || object.filePath.trim().length === 0) {
      errors.push(createValidationError(
        'Metadata object file path cannot be empty',
        'filePath',
        'error'
      ));
    }
    
    // Validate properties
    if (!object.properties) {
      errors.push(createValidationError(
        'Metadata object properties cannot be null',
        'properties',
        'error'
      ));
    }
    
    return errors.length > 0 ? createValidationFailure(errors) : createValidationSuccess();
  }
  
  /**
   * Validates a form definition
   * @param form Form definition to validate
   * @returns Validation result
   */
  validateForm(form: FormDefinition): ValidationResult {
    const errors: ValidationError[] = [];
    
    // Validate form name
    if (!form.name || form.name.trim().length === 0) {
      errors.push(createValidationError(
        'Form name cannot be empty',
        'name',
        'error'
      ));
    }
    
    // Validate form name format
    if (form.name && !this.isValidIdentifier(form.name)) {
      errors.push(createValidationError(
        `Invalid form name "${form.name}". Name must start with a letter and contain only letters, digits, and underscores`,
        'name',
        'error'
      ));
    }
    
    // Validate form ID
    if (!form.id || form.id.trim().length === 0) {
      errors.push(createValidationError(
        'Form ID cannot be empty',
        'id',
        'error'
      ));
    }
    
    // Validate form elements
    if (!form.elements) {
      errors.push(createValidationError(
        'Form elements cannot be null',
        'elements',
        'error'
      ));
    } else {
      // Validate each element
      const elementErrors = this.validateFormElements(form.elements);
      errors.push(...elementErrors);
    }
    
    // Validate form attributes
    if (!form.attributes) {
      errors.push(createValidationError(
        'Form attributes cannot be null',
        'attributes',
        'error'
      ));
    }
    
    // Validate form commands
    if (!form.commands) {
      errors.push(createValidationError(
        'Form commands cannot be null',
        'commands',
        'error'
      ));
    }
    
    // Validate file path
    if (!form.filePath || form.filePath.trim().length === 0) {
      errors.push(createValidationError(
        'Form file path cannot be empty',
        'filePath',
        'error'
      ));
    }
    
    return errors.length > 0 ? createValidationFailure(errors) : createValidationSuccess();
  }
  
  /**
   * Validates form elements recursively
   * @param elements Form elements to validate
   * @param parentPath Parent path for error reporting
   * @returns Array of validation errors
   */
  private validateFormElements(elements: FormElement[], parentPath: string = 'elements'): ValidationError[] {
    const errors: ValidationError[] = [];
    
    for (let i = 0; i < elements.length; i++) {
      const element = elements[i];
      const elementPath = `${parentPath}[${i}]`;
      
      // Validate element name
      if (!element.name || element.name.trim().length === 0) {
        errors.push(createValidationError(
          'Form element name cannot be empty',
          `${elementPath}.name`,
          'error'
        ));
      }
      
      // Validate element name format
      if (element.name && !this.isValidIdentifier(element.name)) {
        errors.push(createValidationError(
          `Invalid element name "${element.name}". Name must start with a letter and contain only letters, digits, and underscores`,
          `${elementPath}.name`,
          'error'
        ));
      }
      
      // Validate element ID
      if (!element.id || element.id.trim().length === 0) {
        errors.push(createValidationError(
          'Form element ID cannot be empty',
          `${elementPath}.id`,
          'error'
        ));
      }
      
      // Validate child elements recursively
      if (element.children && element.children.length > 0) {
        const childErrors = this.validateFormElements(element.children, `${elementPath}.children`);
        errors.push(...childErrors);
      }
    }
    
    return errors;
  }
  
  /**
   * Validates a string value
   */
  private validateString(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (typeof value !== 'string') {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a string, got ${typeof value}`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Validates a number value
   */
  private validateNumber(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (typeof value !== 'number' || isNaN(value)) {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a valid number`,
          propertyName,
          'error'
        )
      ]);
    }
    
    if (!isFinite(value)) {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a finite number`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Validates a boolean value
   */
  private validateBoolean(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (typeof value !== 'boolean') {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a boolean, got ${typeof value}`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Validates a date value
   */
  private validateDate(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (!(value instanceof Date)) {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a Date object`,
          propertyName,
          'error'
        )
      ]);
    }
    
    if (isNaN(value.getTime())) {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a valid date`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Validates an enum value
   */
  private validateEnum(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (typeof value !== 'string' && typeof value !== 'number') {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a string or number for enum type`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Validates a reference value
   */
  private validateReference(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (typeof value !== 'string') {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be a string reference`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Validates an array value
   */
  private validateArray(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (!Array.isArray(value)) {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be an array`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Validates an object value
   */
  private validateObject(propertyName: string, value: unknown): ValidationResult {
    if (value === null || value === undefined) {
      return createValidationSuccess();
    }
    
    if (typeof value !== 'object') {
      return createValidationFailure([
        createValidationError(
          `Property "${propertyName}" must be an object`,
          propertyName,
          'error'
        )
      ]);
    }
    
    return createValidationSuccess();
  }
  
  /**
   * Checks if a string is a valid 1C identifier
   * Must start with a letter or underscore, followed by letters, digits, or underscores
   */
  private isValidIdentifier(name: string): boolean {
    // 1C identifiers: start with letter or underscore, followed by letters, digits, underscores
    const identifierRegex = /^[a-zA-Zа-яА-ЯёЁ_][a-zA-Zа-яА-ЯёЁ0-9_]*$/;
    return identifierRegex.test(name);
  }
}
