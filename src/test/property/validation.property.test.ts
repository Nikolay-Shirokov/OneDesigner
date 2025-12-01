import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import { ValidationService } from '../../services/ValidationService';
import { PropertyType } from '../../types';
import { createPropertyDefinition } from '../../models/PropertyDefinition';

/**
 * **Feature: 1c-vscode-extension, Property 7: Валидация изменений свойств**
 * 
 * Property-based tests for Validation Service
 * Validates: Requirements 3.5
 */
describe('Validation Service Property-Based Tests', () => {
  
  const validationService = new ValidationService();

  // Generator for valid 1C identifiers
  const validIdentifierArb = fc.string({ minLength: 1, maxLength: 80 })
    .filter(s => /^[a-zA-Zа-яА-ЯёЁ_][a-zA-Zа-яА-ЯёЁ0-9_]*$/.test(s));

  describe('Property 7: Валидация изменений свойств', () => {
    
    it('should validate string properties correctly for all string values', () => {
      fc.assert(
        fc.property(
          fc.string(),
          validIdentifierArb,
          (value, propName) => {
            // Create a string property
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.String,
              'General',
              false
            );
            
            // Property: Valid string values should pass validation
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should reject non-string values for string properties', () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.integer(), fc.boolean(), fc.object(), fc.array(fc.anything())),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              'initial',
              PropertyType.String,
              'General',
              false
            );
            
            // Property: Non-string values should fail validation for string properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.length.greaterThan(0);
            expect(result.errors[0].message).to.include('must be a string');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should validate number properties correctly for all finite numbers', () => {
      fc.assert(
        fc.property(
          fc.double({ noNaN: true, min: -1e10, max: 1e10 }),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Number,
              'General',
              false
            );
            
            // Property: Valid finite numbers should pass validation
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should reject non-number values for number properties', () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.string(), fc.boolean(), fc.object()),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              0,
              PropertyType.Number,
              'General',
              false
            );
            
            // Property: Non-number values should fail validation for number properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.length.greaterThan(0);
            expect(result.errors[0].message).to.include('must be a');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should reject NaN and Infinity for number properties', () => {
      fc.assert(
        fc.property(
          fc.constantFrom(NaN, Infinity, -Infinity),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              0,
              PropertyType.Number,
              'General',
              false
            );
            
            // Property: NaN and Infinity should fail validation
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.length.greaterThan(0);
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should validate boolean properties correctly for all boolean values', () => {
      fc.assert(
        fc.property(
          fc.boolean(),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Boolean,
              'General',
              false
            );
            
            // Property: Boolean values should pass validation for boolean properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should reject non-boolean values for boolean properties', () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.string(), fc.integer(), fc.object()),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              true,
              PropertyType.Boolean,
              'General',
              false
            );
            
            // Property: Non-boolean values should fail validation for boolean properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.length.greaterThan(0);
            expect(result.errors[0].message).to.include('must be a boolean');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should validate array properties correctly for all arrays', () => {
      fc.assert(
        fc.property(
          fc.array(fc.anything()),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Array,
              'General',
              false
            );
            
            // Property: Array values should pass validation for array properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should reject non-array values for array properties', () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.string(), fc.integer(), fc.boolean()),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              [],
              PropertyType.Array,
              'General',
              false
            );
            
            // Property: Non-array values should fail validation for array properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.length.greaterThan(0);
            expect(result.errors[0].message).to.include('must be an array');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should prevent modification of readonly properties', () => {
      fc.assert(
        fc.property(
          fc.anything(),
          validIdentifierArb,
          fc.constantFrom(PropertyType.String, PropertyType.Number, PropertyType.Boolean),
          (value, propName, propType) => {
            const property = createPropertyDefinition(
              propName,
              'initial',
              propType,
              'General',
              true // readonly
            );
            
            // Property: Readonly properties should always fail validation when modified
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.length.greaterThan(0);
            expect(result.errors[0].message).to.include('read-only');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should accept null and undefined for all property types', () => {
      fc.assert(
        fc.property(
          fc.constantFrom(null, undefined),
          validIdentifierArb,
          fc.constantFrom(
            PropertyType.String,
            PropertyType.Number,
            PropertyType.Boolean,
            PropertyType.Date,
            PropertyType.Array,
            PropertyType.Object
          ),
          (value, propName, propType) => {
            const property = createPropertyDefinition(
              propName,
              value,
              propType,
              'General',
              false
            );
            
            // Property: Null and undefined should be accepted for all types (nullable)
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should use custom validator when provided', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 100 }),
          validIdentifierArb,
          (value, propName) => {
            // Custom validator that only accepts values > 50
            const customValidator = (val: unknown) => {
              if (typeof val === 'number' && val > 50) {
                return { valid: true, errors: [] };
              }
              return {
                valid: false,
                errors: [{
                  message: 'Value must be greater than 50',
                  severity: 'error' as const,
                  path: propName
                }]
              };
            };
            
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Number,
              'General',
              false,
              customValidator
            );
            
            // Property: Custom validator should be used when provided
            const result = validationService.validateProperty(property, value);
            
            if (value > 50) {
              expect(result.valid).to.be.true;
            } else {
              expect(result.valid).to.be.false;
              expect(result.errors[0].message).to.include('greater than 50');
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should validate date properties correctly for all valid dates', () => {
      fc.assert(
        fc.property(
          fc.date(),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Date,
              'General',
              false
            );
            
            // Property: Valid Date objects should pass validation
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should reject non-date values for date properties', () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.string(), fc.integer(), fc.boolean()),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              new Date(),
              PropertyType.Date,
              'General',
              false
            );
            
            // Property: Non-Date values should fail validation for date properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.length.greaterThan(0);
            expect(result.errors[0].message).to.include('must be a Date');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should validate enum properties for string and number values', () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.string(), fc.integer()),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Enum,
              'General',
              false
            );
            
            // Property: String and number values should pass validation for enum properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should validate reference properties for string values', () => {
      fc.assert(
        fc.property(
          fc.string(),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Reference,
              'General',
              false
            );
            
            // Property: String values should pass validation for reference properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should validate object properties for all object values', () => {
      fc.assert(
        fc.property(
          fc.object(),
          validIdentifierArb,
          (value, propName) => {
            const property = createPropertyDefinition(
              propName,
              value,
              PropertyType.Object,
              'General',
              false
            );
            
            // Property: Object values should pass validation for object properties
            const result = validationService.validateProperty(property, value);
            expect(result.valid).to.be.true;
            expect(result.errors).to.have.lengthOf(0);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
