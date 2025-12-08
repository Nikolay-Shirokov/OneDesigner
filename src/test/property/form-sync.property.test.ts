import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ConfigurationParser } from '../../services/ConfigurationParser';
import { FormElement } from '../../models/FormDefinition';
import { FormElementType } from '../../types';

/**
 * **Feature: 1c-vscode-extension, Property 10: Синхронизация изменений формы**
 * **Feature: 1c-vscode-extension, Property 11: Синхронизация структуры формы**
 * 
 * Property-based tests for Form Synchronization
 * Validates: Requirements 5.4, 5.5
 */
describe('Form Synchronization Property-Based Tests', () => {
  
  const parser = new ConfigurationParser();

  // Generator for form element types
  const formElementTypeArb = fc.constantFrom(
    FormElementType.Group,
    FormElementType.Field,
    FormElementType.Button,
    FormElementType.Table,
    FormElementType.Label,
    FormElementType.Picture,
    FormElementType.Chart
  );

  // Generator for element name
  // Avoid strings that look like exponential notation (e.g., "e0", "E1") as XML parser converts them
  // Also avoid strings starting with 'e' or 'E' followed by digits
  const elementNameArb = fc.stringMatching(/^[a-df-zA-DF-Z][a-zA-Z0-9_]{0,49}$/).filter(s => {
    // Avoid patterns like "e0", "E1", "ae0", etc. that could be interpreted as exponential notation
    return !/[eE]\d/.test(s);
  });

  // Generator for property key
  const propertyKeyArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/);

  // Generator for property value (simple types only for XML compatibility)
  // Filter out whitespace-only strings and strings with leading/trailing whitespace as XML parser trims them
  // Note: XML converts all values to strings, so we only use string and number types
  const propertyValueArb = fc.oneof(
    fc.string({ maxLength: 100 }).filter(s => {
      if (s.length === 0) {return false;}
      if (s.includes('<') || s.includes('>')) {return false;}
      // Ensure no leading/trailing whitespace and not whitespace-only
      // Also avoid "true" and "false" strings as they might be confused with booleans
      const trimmed = s.trim();
      return s === trimmed && trimmed.length > 0 && trimmed !== 'true' && trimmed !== 'false';
    }),
    fc.integer({ min: 1, max: 1000 }) // Avoid 0 as it might be confused with "0" string
  );

  // Generator for a simple form element
  const simpleFormElementArb = fc.record({
    name: elementNameArb,
    type: formElementTypeArb,
  });

  // Generator for form element tree
  const formElementTreeArb = fc.array(
    fc.record({
      name: elementNameArb,
      type: formElementTypeArb,
      children: fc.option(
        fc.array(simpleFormElementArb, { maxLength: 2 }),
        { nil: undefined }
      ),
    }),
    { minLength: 1, maxLength: 4 }
  );

  // Helper to create form XML
  function createFormXML(
    formName: string,
    elements: Array<{ name: string; type: FormElementType; children?: Array<{ name: string; type: FormElementType }> }>
  ): string {
    const renderElement = (el: { name: string; type: FormElementType; children?: Array<{ name: string; type: FormElementType }> }): string => {
      const childrenXml = el.children && el.children.length > 0
        ? `<ChildItems>${el.children.map(renderElement).join('')}</ChildItems>`
        : '';
      
      return `<${el.type} name="${el.name}" id="${Math.floor(Math.random() * 10000)}">
        <DataPath>Test.${el.name}</DataPath>
        ${childrenXml}
      </${el.type}>`;
    };

    return `<?xml version="1.0" encoding="UTF-8"?>
<Form xmlns="http://v8.1c.ru/8.3/xcf/logform" name="${formName}">
  <Properties>
    <Name>${formName}</Name>
  </Properties>
  <ChildItems>
    ${elements.map(renderElement).join('')}
  </ChildItems>
  <Attributes/>
  <Commands/>
</Form>`;
  }

  // Helper to count total elements
  function countElements(elements: FormElement[]): number {
    let count = elements.length;
    for (const element of elements) {
      if (element.children && element.children.length > 0) {
        count += countElements(element.children);
      }
    }
    return count;
  }

  describe('Property 10: Синхронизация изменений формы', () => {
    
    it('should preserve property changes after save and reload', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          propertyKeyArb,
          propertyValueArb,
          async (formName, elementTree, propKey, propValue) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-sync-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              // Create and parse initial form
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Get first element
              if (formDef.elements.length === 0) {
                return true; // Skip empty forms
              }
              
              const firstElement = formDef.elements[0];
              
              // Modify property
              firstElement.properties.set(propKey, propValue);
              
              // Save form
              await parser.saveForm(formDef);
              
              // Reload form
              const reloadedForm = await parser.parseForm(formFile);
              
              // Property: Changes should be preserved after save/reload
              expect(reloadedForm.elements.length).to.be.greaterThan(0);
              
              // Find the element (ID might change, so find by name and type)
              const reloadedElement = reloadedForm.elements.find(
                el => el.name === firstElement.name && el.type === firstElement.type
              );
              
              expect(reloadedElement).to.not.be.undefined;
              
              // Property: Modified property should be preserved
              if (reloadedElement) {
                const actualValue = reloadedElement.properties.get(propKey);
                // XML parser may convert types (e.g., "0" -> 0), so use loose equality
                // eslint-disable-next-line eqeqeq
                expect(actualValue == propValue, `Property ${propKey} should equal ${propValue}, but got ${actualValue}`).to.be.true;
              }
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should update visual representation when properties change', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          propertyKeyArb,
          propertyValueArb,
          async (formName, elementTree, propKey, propValue) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-visual-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              if (formDef.elements.length === 0) {
                return true;
              }
              
              const element = formDef.elements[0];
              
              // Property: Element should have properties map before change
              expect(element.properties).to.be.instanceOf(Map);
              
              // Change property
              element.properties.set(propKey, propValue);
              
              // Property: Element should still have properties map after change
              expect(element.properties).to.be.instanceOf(Map);
              expect(element.properties.get(propKey)).to.equal(propValue);
              
              // Save and reload
              await parser.saveForm(formDef);
              const reloadedForm = await parser.parseForm(formFile);
              
              // Property: Visual representation (form structure) should be consistent
              expect(reloadedForm.elements.length).to.equal(formDef.elements.length);
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should synchronize changes between tree and XML', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-tree-xml-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              const originalCount = countElements(formDef.elements);
              
              // Save form (no changes)
              await parser.saveForm(formDef);
              
              // Reload and verify structure is preserved
              const reloadedForm = await parser.parseForm(formFile);
              const reloadedCount = countElements(reloadedForm.elements);
              
              // Property: Element count should be preserved
              expect(reloadedCount).to.equal(originalCount);
              
              // Property: Form name should be preserved
              expect(reloadedForm.name).to.equal(formDef.name);
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should handle multiple property changes correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          fc.uniqueArray(
            fc.record({
              key: propertyKeyArb,
              value: propertyValueArb,
            }),
            { minLength: 1, maxLength: 5, selector: (item) => item.key }
          ),
          async (formName, elementTree, properties) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-multi-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              if (formDef.elements.length === 0) {
                return true;
              }
              
              const element = formDef.elements[0];
              
              // Apply multiple property changes
              for (const prop of properties) {
                element.properties.set(prop.key, prop.value);
              }
              
              // Save
              await parser.saveForm(formDef);
              
              // Reload
              const reloadedForm = await parser.parseForm(formFile);
              const reloadedElement = reloadedForm.elements.find(
                el => el.name === element.name && el.type === element.type
              );
              
              // Property: All property changes should be preserved
              if (reloadedElement) {
                for (const prop of properties) {
                  const actualValue = reloadedElement.properties.get(prop.key);
                  // XML parser may convert types (e.g., "0" -> 0), so use loose equality
                  // eslint-disable-next-line eqeqeq
                  expect(actualValue == prop.value, `Property ${prop.key} should equal ${prop.value}, but got ${actualValue}`).to.be.true;
                }
              }
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  describe('Property 11: Синхронизация структуры формы', () => {
    
    it('should preserve structure when adding elements', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          simpleFormElementArb,
          async (formName, elementTree, newElement) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-add-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              const originalCount = countElements(formDef.elements);
              
              // Add new element
              const addedElement: FormElement = {
                id: `new_${Date.now()}`,
                name: newElement.name,
                type: newElement.type,
                properties: new Map(),
                children: [],
                parent: null,
              };
              
              formDef.elements.push(addedElement);
              
              // Save
              await parser.saveForm(formDef);
              
              // Reload
              const reloadedForm = await parser.parseForm(formFile);
              const reloadedCount = countElements(reloadedForm.elements);
              
              // Property: Element count should increase by 1
              expect(reloadedCount).to.equal(originalCount + 1);
              
              // Property: New element should be present
              const foundElement = reloadedForm.elements.find(
                el => el.name === newElement.name && el.type === newElement.type
              );
              expect(foundElement).to.not.be.undefined;
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should preserve structure when removing elements', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            // Need at least 2 elements to test removal
            if (elementTree.length < 2) {
              return true;
            }
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-remove-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              const originalCount = countElements(formDef.elements);
              
              if (formDef.elements.length < 2) {
                return true;
              }
              
              // Remove first element
              const removedElement = formDef.elements[0];
              formDef.elements.splice(0, 1);
              
              // Save
              await parser.saveForm(formDef);
              
              // Reload
              const reloadedForm = await parser.parseForm(formFile);
              const reloadedCount = countElements(reloadedForm.elements);
              
              // Property: Element count should decrease
              expect(reloadedCount).to.be.lessThan(originalCount);
              
              // Property: Removed element should not be present
              const foundElement = reloadedForm.elements.find(
                el => el.name === removedElement.name && el.type === removedElement.type
              );
              expect(foundElement).to.be.undefined;
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should synchronize tree, visual, and XML representations', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-sync-all-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              // Parse (tree representation)
              const formDef = await parser.parseForm(formFile);
              
              // Save (XML representation)
              await parser.saveForm(formDef);
              
              // Reload (verify synchronization)
              const reloadedForm = await parser.parseForm(formFile);
              
              // Property: All representations should be synchronized
              // Tree structure should match
              expect(reloadedForm.elements.length).to.equal(formDef.elements.length);
              
              // Element names and types should match
              for (let i = 0; i < formDef.elements.length; i++) {
                const original = formDef.elements[i];
                const reloaded = reloadedForm.elements.find(
                  el => el.name === original.name && el.type === original.type
                );
                
                expect(reloaded).to.not.be.undefined;
                
                if (reloaded) {
                  // Children count should match
                  expect(reloaded.children.length).to.equal(original.children.length);
                }
              }
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should maintain parent-child relationships after modifications', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-parent-child-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Save without changes
              await parser.saveForm(formDef);
              
              // Reload
              const reloadedForm = await parser.parseForm(formFile);
              
              // Property: Parent-child relationships should be preserved
              // Top-level elements should have null parent
              for (const element of reloadedForm.elements) {
                expect(element.parent).to.be.null;
                
                // Children should have correct parent reference
                for (const child of element.children) {
                  expect(child.parent).to.equal(element);
                }
              }
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should handle complex structural changes', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          simpleFormElementArb,
          async (formName, elementTree, newElement) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-complex-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Perform multiple structural changes
              // 1. Add element
              const addedElement: FormElement = {
                id: `new_${Date.now()}`,
                name: newElement.name,
                type: newElement.type,
                properties: new Map(),
                children: [],
                parent: null,
              };
              formDef.elements.push(addedElement);
              
              // 2. Modify property on first element
              if (formDef.elements.length > 1) {
                formDef.elements[0].properties.set('TestProp', 'TestValue');
              }
              
              // Save
              await parser.saveForm(formDef);
              
              // Reload
              const reloadedForm = await parser.parseForm(formFile);
              
              // Property: All changes should be preserved
              // Added element should be present (search in all elements including children)
              const allReloadedElements = reloadedForm.elements.flatMap(el => [el, ...el.children]);
              const foundNew = allReloadedElements.find(
                el => el.name === newElement.name && el.type === newElement.type
              );
              expect(foundNew, `Element ${newElement.name} of type ${newElement.type} should be present after reload`).to.not.be.undefined;
              
              // Modified property should be preserved
              if (formDef.elements.length > 1) {
                const firstElement = reloadedForm.elements.find(
                  el => el.name === formDef.elements[0].name && el.type === formDef.elements[0].type
                );
                if (firstElement) {
                  expect(firstElement.properties.has('TestProp')).to.be.true;
                }
              }
              
            } finally {
              if (fs.existsSync(formFile)) {
                fs.unlinkSync(formFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
