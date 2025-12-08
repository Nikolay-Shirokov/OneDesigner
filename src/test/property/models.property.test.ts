import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import {
  Configuration,
  createEmptyMetadataCollection,
  createMetadataObject,
  createFormElement,
  createModuleDefinition,
  createPropertyDefinition,
  createValidationSuccess,
  createValidationFailure,
  createValidationError,
} from '../../models';
import { MetadataType, FormElementType, ModuleType, PropertyType } from '../../types';

/**
 * **Feature: 1c-vscode-extension, Property 21: Идентификация всех типов объектов**
 * 
 * Property-based tests for data models
 * Validates: Requirements 8.3
 */
describe('Data Models Property-Based Tests', () => {
  
  // Arbitrary generators for metadata types
  const metadataTypeArb = fc.constantFrom(
    MetadataType.Configuration,
    MetadataType.CommonModule,
    MetadataType.Subsystem,
    MetadataType.Role,
    MetadataType.Catalog,
    MetadataType.Document,
    MetadataType.DocumentJournal,
    MetadataType.Enum,
    MetadataType.Report,
    MetadataType.DataProcessor,
    MetadataType.ChartOfCharacteristicTypes,
    MetadataType.ChartOfAccounts,
    MetadataType.ChartOfCalculationTypes,
    MetadataType.InformationRegister,
    MetadataType.AccumulationRegister,
    MetadataType.AccountingRegister,
    MetadataType.CalculationRegister,
    MetadataType.BusinessProcess,
    MetadataType.Task,
    MetadataType.ExternalDataSource
  );

  const formElementTypeArb = fc.constantFrom(
    FormElementType.Form,
    FormElementType.Group,
    FormElementType.Field,
    FormElementType.Button,
    FormElementType.Table,
    FormElementType.Label,
    FormElementType.Picture,
    FormElementType.Chart
  );

  const moduleTypeArb = fc.constantFrom(
    ModuleType.ObjectModule,
    ModuleType.ManagerModule,
    ModuleType.FormModule,
    ModuleType.CommonModule,
    ModuleType.CommandModule,
    ModuleType.RecordSetModule
  );

  const propertyTypeArb = fc.constantFrom(
    PropertyType.String,
    PropertyType.Number,
    PropertyType.Boolean,
    PropertyType.Date,
    PropertyType.Enum,
    PropertyType.Reference,
    PropertyType.Array,
    PropertyType.Object
  );

  // Generator for MetadataObject
  const metadataObjectArb = fc.record({
    id: fc.uuid(),
    name: fc.string({ minLength: 1, maxLength: 50 }),
    type: metadataTypeArb,
    filePath: fc.string({ minLength: 1 }),
  }).map(({ id, name, type, filePath }) => createMetadataObject(id, name, type, filePath));

  describe('MetadataObject creation and type identification', () => {
    it('should correctly identify all metadata types', () => {
      fc.assert(
        fc.property(
          fc.uuid(),
          fc.string({ minLength: 1 }),
          metadataTypeArb,
          fc.string({ minLength: 1 }),
          (id, name, type, filePath) => {
            // Create metadata object
            const obj = createMetadataObject(id, name, type, filePath);
            
            // Property: The created object should have the correct type
            expect(obj.type).to.equal(type);
            expect(obj.id).to.equal(id);
            expect(obj.name).to.equal(name);
            expect(obj.filePath).to.equal(filePath);
            
            // Property: All metadata types should be valid enum values
            expect(Object.values(MetadataType)).to.include(type);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should initialize metadata objects with empty collections', () => {
      fc.assert(
        fc.property(
          metadataObjectArb,
          (obj) => {
            // Property: New metadata objects should have empty modules and forms arrays
            expect(obj.modules).to.be.an('array').that.is.empty;
            expect(obj.forms).to.be.an('array').that.is.empty;
            expect(obj.properties).to.be.instanceOf(Map);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('MetadataCollection completeness', () => {
    it('should create empty collections with all metadata type arrays', () => {
      const collection = createEmptyMetadataCollection();
      
      // Property: Empty collection should have arrays for all metadata types
      expect(collection.commonModules).to.be.an('array').that.is.empty;
      expect(collection.subsystems).to.be.an('array').that.is.empty;
      expect(collection.roles).to.be.an('array').that.is.empty;
      expect(collection.catalogs).to.be.an('array').that.is.empty;
      expect(collection.documents).to.be.an('array').that.is.empty;
      expect(collection.documentJournals).to.be.an('array').that.is.empty;
      expect(collection.enums).to.be.an('array').that.is.empty;
      expect(collection.reports).to.be.an('array').that.is.empty;
      expect(collection.dataProcessors).to.be.an('array').that.is.empty;
      expect(collection.chartsOfCharacteristicTypes).to.be.an('array').that.is.empty;
      expect(collection.chartsOfAccounts).to.be.an('array').that.is.empty;
      expect(collection.chartsOfCalculationTypes).to.be.an('array').that.is.empty;
      expect(collection.informationRegisters).to.be.an('array').that.is.empty;
      expect(collection.accumulationRegisters).to.be.an('array').that.is.empty;
      expect(collection.accountingRegisters).to.be.an('array').that.is.empty;
      expect(collection.calculationRegisters).to.be.an('array').that.is.empty;
      expect(collection.businessProcesses).to.be.an('array').that.is.empty;
      expect(collection.tasks).to.be.an('array').that.is.empty;
      expect(collection.externalDataSources).to.be.an('array').that.is.empty;
    });

    it('should maintain type consistency when adding objects to collection', () => {
      fc.assert(
        fc.property(
          fc.array(metadataObjectArb, { minLength: 1, maxLength: 20 }),
          (objects) => {
            const collection = createEmptyMetadataCollection();
            
            // Add objects to appropriate arrays based on type
            for (const obj of objects) {
              switch (obj.type) {
                case MetadataType.CommonModule:
                  collection.commonModules.push(obj);
                  break;
                case MetadataType.Catalog:
                  collection.catalogs.push(obj);
                  break;
                case MetadataType.Document:
                  collection.documents.push(obj);
                  break;
                // Add more cases as needed
              }
            }
            
            // Property: All objects in a collection array should have the correct type
            collection.commonModules.forEach(obj => {
              expect(obj.type).to.equal(MetadataType.CommonModule);
            });
            collection.catalogs.forEach(obj => {
              expect(obj.type).to.equal(MetadataType.Catalog);
            });
            collection.documents.forEach(obj => {
              expect(obj.type).to.equal(MetadataType.Document);
            });
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('FormDefinition structure', () => {
    it('should correctly create form elements with all types', () => {
      fc.assert(
        fc.property(
          fc.uuid(),
          formElementTypeArb,
          fc.string({ minLength: 1 }),
          (id, type, name) => {
            const element = createFormElement(id, type, name);
            
            // Property: Form element should have correct type and structure
            expect(element.type).to.equal(type);
            expect(element.id).to.equal(id);
            expect(element.name).to.equal(name);
            expect(element.children).to.be.an('array').that.is.empty;
            expect(element.parent).to.be.null;
            expect(Object.values(FormElementType)).to.include(type);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should maintain parent-child relationships in form elements', () => {
      fc.assert(
        fc.property(
          fc.uuid(),
          fc.uuid(),
          formElementTypeArb,
          formElementTypeArb,
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          (parentId, childId, parentType, childType, parentName, childName) => {
            const parent = createFormElement(parentId, parentType, parentName);
            const child = createFormElement(childId, childType, childName, parent);
            
            // Property: Child should reference parent correctly
            expect(child.parent).to.equal(parent);
            
            // Add child to parent's children
            parent.children.push(child);
            
            // Property: Parent should contain child in children array
            expect(parent.children).to.include(child);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('ModuleDefinition type identification', () => {
    it('should correctly identify all module types', () => {
      fc.assert(
        fc.property(
          fc.uuid(),
          moduleTypeArb,
          fc.string(),
          fc.string({ minLength: 1 }),
          (id, type, content, filePath) => {
            const module = createModuleDefinition(id, type, content, filePath);
            
            // Property: Module should have correct type
            expect(module.type).to.equal(type);
            expect(module.id).to.equal(id);
            expect(module.content).to.equal(content);
            expect(module.filePath).to.equal(filePath);
            expect(Object.values(ModuleType)).to.include(type);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('PropertyDefinition validation', () => {
    it('should correctly create properties with all types', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.anything(),
          propertyTypeArb,
          fc.string(),
          fc.boolean(),
          (name, value, type, category, readonly) => {
            const prop = createPropertyDefinition(name, value, type, category, readonly);
            
            // Property: Property should have correct type and attributes
            expect(prop.name).to.equal(name);
            expect(prop.value).to.equal(value);
            expect(prop.type).to.equal(type);
            expect(prop.category).to.equal(category);
            expect(prop.readonly).to.equal(readonly);
            expect(Object.values(PropertyType)).to.include(type);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Validation results', () => {
    it('should create valid validation success results', () => {
      const result = createValidationSuccess();
      
      // Property: Success result should be valid with no errors
      expect(result.valid).to.be.true;
      expect(result.errors).to.be.an('array').that.is.empty;
    });

    it('should create validation failure results with errors', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({
              message: fc.string({ minLength: 1 }),
              path: fc.string({ minLength: 1 }),
              severity: fc.constantFrom('error' as const, 'warning' as const),
            }),
            { minLength: 1, maxLength: 10 }
          ),
          (errorData) => {
            const errors = errorData.map(e => createValidationError(e.message, e.path, e.severity));
            const result = createValidationFailure(errors);
            
            // Property: Failure result should be invalid with errors
            expect(result.valid).to.be.false;
            expect(result.errors).to.have.lengthOf(errors.length);
            expect(result.errors).to.deep.equal(errors);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Configuration structure', () => {
    it('should maintain configuration with complete metadata collection', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          fc.string({ minLength: 1 }),
          (name, version, rootPath) => {
            const config: Configuration = {
              name,
              version,
              rootPath,
              metadata: createEmptyMetadataCollection(),
            };
            
            // Property: Configuration should have all required fields
            expect(config.name).to.equal(name);
            expect(config.version).to.equal(version);
            expect(config.rootPath).to.equal(rootPath);
            expect(config.metadata).to.have.all.keys(
              'commonModules',
              'subsystems',
              'roles',
              'catalogs',
              'documents',
              'documentJournals',
              'enums',
              'reports',
              'dataProcessors',
              'chartsOfCharacteristicTypes',
              'chartsOfAccounts',
              'chartsOfCalculationTypes',
              'informationRegisters',
              'accumulationRegisters',
              'accountingRegisters',
              'calculationRegisters',
              'businessProcesses',
              'tasks',
              'externalDataSources'
            );
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
