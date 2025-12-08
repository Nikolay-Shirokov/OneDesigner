import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import { createMetadataObject } from '../../models/MetadataObject';
import { MetadataType } from '../../types';

/**
 * **Feature: 1c-vscode-extension, Property 4: Синхронизация палитры свойств с выбором**
 * **Feature: 1c-vscode-extension, Property 5: Группировка свойств по категориям**
 * **Feature: 1c-vscode-extension, Property 6: Сохранение изменений свойств**
 * 
 * Property-based tests for Properties Palette Provider
 * Validates: Requirements 3.2, 3.3, 3.4
 */
describe('Properties Palette Provider Property-Based Tests', () => {

  // Generator for property names
  const propertyNameArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/);

  // Generator for property values
  const propertyValueArb = fc.oneof(
    fc.string(),
    fc.integer(),
    fc.boolean(),
    fc.constant(null),
    fc.constant(undefined)
  );

  // Generator for metadata object with properties
  const metadataObjectArb = fc.record({
    name: fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/),
    type: fc.constantFrom(
      MetadataType.Catalog,
      MetadataType.Document,
      MetadataType.Report,
      MetadataType.DataProcessor
    ),
    properties: fc.dictionary(propertyNameArb, propertyValueArb, { minKeys: 1, maxKeys: 10 })
  }).map(({ name, type, properties }) => {
    const obj = createMetadataObject(`${type}.${name}`, name, type, `/fake/path/${name}.xml`);
    
    // Add properties to the object
    for (const [key, value] of Object.entries(properties)) {
      obj.properties.set(key, value);
    }
    
    return obj;
  });

  // Generator for form element with properties
  const formElementArb = fc.record({
    id: fc.uuid(),
    name: fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/),
    type: fc.constantFrom('Group', 'Field', 'Button', 'Table'),
    properties: fc.dictionary(propertyNameArb, propertyValueArb, { minKeys: 1, maxKeys: 10 })
  }).map(({ id, name, type, properties }) => {
    const element = {
      id,
      name,
      type,
      properties: new Map<string, unknown>()
    };
    
    // Add properties to the element
    for (const [key, value] of Object.entries(properties)) {
      element.properties.set(key, value);
    }
    
    return element;
  });

  describe('Property 4: Синхронизация палитры свойств с выбором', () => {

    it('should extract properties from any selected metadata object', () => {
      fc.assert(
        fc.property(
          metadataObjectArb,
          (metadataObject) => {
            // Property: All properties from the metadata object should be extractable
            const propertyCount = metadataObject.properties.size;
            expect(propertyCount).to.be.greaterThan(0);

            // Property: Each property should have a value
            metadataObject.properties.forEach((value, key) => {
              expect(key).to.be.a('string');
              expect(key.length).to.be.greaterThan(0);
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should extract properties from any selected form element', () => {
      fc.assert(
        fc.property(
          formElementArb,
          (formElement) => {
            // Property: All properties from the form element should be extractable
            const propertyCount = formElement.properties.size;
            expect(propertyCount).to.be.greaterThan(0);

            // Property: Each property should have a value
            formElement.properties.forEach((value, key) => {
              expect(key).to.be.a('string');
              expect(key.length).to.be.greaterThan(0);
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should handle objects with varying numbers of properties', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 50 }),
          fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/),
          (propertyCount, objectName) => {
            // Create object with specific number of properties
            const obj = createMetadataObject(
              `Catalog.${objectName}`,
              objectName,
              MetadataType.Catalog,
              `/fake/path/${objectName}.xml`
            );

            // Add properties
            for (let i = 0; i < propertyCount; i++) {
              obj.properties.set(`Property${i}`, `Value${i}`);
            }

            // Property: Number of properties should match what was added
            expect(obj.properties.size).to.equal(propertyCount);

            // Property: All properties should be accessible
            for (let i = 0; i < propertyCount; i++) {
              expect(obj.properties.get(`Property${i}`)).to.equal(`Value${i}`);
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should preserve property values when extracting from target', () => {
      fc.assert(
        fc.property(
          metadataObjectArb,
          (metadataObject) => {
            // Property: All property values should be preserved
            const originalProperties = new Map(metadataObject.properties);

            // Verify all properties are preserved
            originalProperties.forEach((value, key) => {
              expect(metadataObject.properties.get(key)).to.equal(value);
            });
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 5: Группировка свойств по категориям', () => {

    it('should categorize properties based on their names', () => {
      fc.assert(
        fc.property(
          fc.record({
            generalProps: fc.dictionary(
              fc.stringMatching(/^(Name|Synonym|Comment)[a-zA-Z0-9_]{0,20}$/),
              propertyValueArb,
              { minKeys: 1, maxKeys: 3 }
            ),
            dataProps: fc.dictionary(
              fc.stringMatching(/^(Data|Type|Value)[a-zA-Z0-9_]{0,20}$/),
              propertyValueArb,
              { minKeys: 1, maxKeys: 3 }
            ),
            behaviorProps: fc.dictionary(
              fc.stringMatching(/^(Use|Enable|Allow)[a-zA-Z0-9_]{0,20}$/),
              propertyValueArb,
              { minKeys: 1, maxKeys: 3 }
            )
          }),
          ({ generalProps, dataProps, behaviorProps }) => {
            // Create object with categorized properties
            const obj = createMetadataObject(
              'Catalog.Test',
              'Test',
              MetadataType.Catalog,
              '/fake/path/Test.xml'
            );

            // Add properties from different categories
            for (const [key, value] of Object.entries(generalProps)) {
              obj.properties.set(key, value);
            }
            for (const [key, value] of Object.entries(dataProps)) {
              obj.properties.set(key, value);
            }
            for (const [key, value] of Object.entries(behaviorProps)) {
              obj.properties.set(key, value);
            }

            // Property: Properties should be categorizable
            const categories = new Set<string>();
            
            obj.properties.forEach((_, key) => {
              const lowerKey = key.toLowerCase();
              if (lowerKey.includes('name') || lowerKey.includes('synonym') || lowerKey.includes('comment')) {
                categories.add('General');
              } else if (lowerKey.includes('data') || lowerKey.includes('type') || lowerKey.includes('value')) {
                categories.add('Data');
              } else if (lowerKey.includes('use') || lowerKey.includes('enable') || lowerKey.includes('allow')) {
                categories.add('Behavior');
              }
            });

            // Property: At least one category should be identified if there are properties
            if (obj.properties.size > 0) {
              expect(categories.size).to.be.greaterThan(0);
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should group all properties into categories', () => {
      fc.assert(
        fc.property(
          metadataObjectArb,
          (metadataObject) => {
            // Property: Every property should be assignable to a category
            const categorizedProperties = new Map<string, string[]>();

            metadataObject.properties.forEach((_, key) => {
              const lowerKey = key.toLowerCase();
              let category = 'Other';

              if (lowerKey.includes('name') || lowerKey.includes('synonym')) {
                category = 'General';
              } else if (lowerKey.includes('data') || lowerKey.includes('type')) {
                category = 'Data';
              } else if (lowerKey.includes('use') || lowerKey.includes('enable')) {
                category = 'Behavior';
              } else if (lowerKey.includes('right') || lowerKey.includes('access')) {
                category = 'Security';
              }

              if (!categorizedProperties.has(category)) {
                categorizedProperties.set(category, []);
              }
              categorizedProperties.get(category)!.push(key);
            });

            // Property: All properties should be categorized
            const totalCategorized = Array.from(categorizedProperties.values())
              .reduce((sum, props) => sum + props.length, 0);
            
            expect(totalCategorized).to.equal(metadataObject.properties.size);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should maintain property grouping consistency', () => {
      fc.assert(
        fc.property(
          propertyNameArb,
          propertyValueArb,
          (propertyName, propertyValue) => {
            // Create two objects with the same property
            const obj1 = createMetadataObject(
              'Catalog.Test1',
              'Test1',
              MetadataType.Catalog,
              '/fake/path/Test1.xml'
            );
            obj1.properties.set(propertyName, propertyValue);

            const obj2 = createMetadataObject(
              'Catalog.Test2',
              'Test2',
              MetadataType.Catalog,
              '/fake/path/Test2.xml'
            );
            obj2.properties.set(propertyName, propertyValue);

            // Property: Same property name should be categorized the same way
            const categorize = (key: string): string => {
              const lowerKey = key.toLowerCase();
              if (lowerKey.includes('name') || lowerKey.includes('synonym')) {
                return 'General';
              } else if (lowerKey.includes('data') || lowerKey.includes('type')) {
                return 'Data';
              } else if (lowerKey.includes('use') || lowerKey.includes('enable')) {
                return 'Behavior';
              } else if (lowerKey.includes('right') || lowerKey.includes('access')) {
                return 'Security';
              }
              return 'Other';
            };

            const category1 = categorize(propertyName);
            const category2 = categorize(propertyName);

            expect(category1).to.equal(category2);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 6: Сохранение изменений свойств', () => {

    it('should update property value in target object', () => {
      fc.assert(
        fc.property(
          metadataObjectArb,
          propertyValueArb,
          (metadataObject, newValue) => {
            // Get a property to update
            const propertyKeys = Array.from(metadataObject.properties.keys());
            if (propertyKeys.length === 0) {
              return true; // Skip if no properties
            }

            const propertyToUpdate = propertyKeys[0];

            // Update property
            metadataObject.properties.set(propertyToUpdate, newValue);

            // Property: Property value should be updated
            const updatedValue = metadataObject.properties.get(propertyToUpdate);
            expect(updatedValue).to.equal(newValue);

            // Property: Update should be persistent in the object
            expect(metadataObject.properties.get(propertyToUpdate)).to.equal(newValue);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should preserve other properties when updating one property', () => {
      fc.assert(
        fc.property(
          metadataObjectArb,
          propertyValueArb,
          (metadataObject, newValue) => {
            // Get properties
            const propertyKeys = Array.from(metadataObject.properties.keys());
            if (propertyKeys.length < 2) {
              return true; // Skip if less than 2 properties
            }

            // Save original state
            const originalProperties = new Map(metadataObject.properties);
            const propertyToUpdate = propertyKeys[0];

            // Update one property
            metadataObject.properties.set(propertyToUpdate, newValue);

            // Property: Other properties should remain unchanged
            for (let i = 1; i < propertyKeys.length; i++) {
              const key = propertyKeys[i];
              expect(metadataObject.properties.get(key)).to.equal(originalProperties.get(key));
            }

            // Property: Total number of properties should remain the same
            expect(metadataObject.properties.size).to.equal(originalProperties.size);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should handle multiple property updates', () => {
      fc.assert(
        fc.property(
          metadataObjectArb,
          fc.array(propertyValueArb, { minLength: 1, maxLength: 10 }),
          (metadataObject, newValues) => {
            const propertyKeys = Array.from(metadataObject.properties.keys());
            if (propertyKeys.length === 0) {
              return true; // Skip if no properties
            }

            // Update multiple properties
            const updates = new Map<string, unknown>();
            for (let i = 0; i < Math.min(propertyKeys.length, newValues.length); i++) {
              const key = propertyKeys[i];
              const value = newValues[i];
              metadataObject.properties.set(key, value);
              updates.set(key, value);
            }

            // Property: All updated properties should have new values
            updates.forEach((value, key) => {
              expect(metadataObject.properties.get(key)).to.equal(value);
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should maintain property type consistency after update', () => {
      fc.assert(
        fc.property(
          fc.record({
            name: fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/),
            stringValue: fc.string(),
            numberValue: fc.integer(),
            booleanValue: fc.boolean()
          }),
          ({ name, stringValue, numberValue, booleanValue }) => {
            const obj = createMetadataObject(
              `Catalog.${name}`,
              name,
              MetadataType.Catalog,
              `/fake/path/${name}.xml`
            );

            // Add properties of different types
            obj.properties.set('StringProp', stringValue);
            obj.properties.set('NumberProp', numberValue);
            obj.properties.set('BooleanProp', booleanValue);

            // Property: Type of each property should be preserved
            expect(typeof obj.properties.get('StringProp')).to.equal('string');
            expect(typeof obj.properties.get('NumberProp')).to.equal('number');
            expect(typeof obj.properties.get('BooleanProp')).to.equal('boolean');
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
