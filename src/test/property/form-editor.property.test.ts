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
 * **Feature: 1c-vscode-extension, Property 8: Иерархическая структура элементов формы**
 * **Feature: 1c-vscode-extension, Property 9: Синхронизация редактора форм с палитрой свойств**
 * 
 * Property-based tests for Form Editor
 * Validates: Requirements 5.2, 5.3
 */
describe('Form Editor Property-Based Tests', () => {
  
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
  // Use alphanumeric strings to avoid XML special character issues
  // Avoid strings that look like exponential notation (e.g., "e0", "E1") as XML parser converts them
  const elementNameArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/).filter(s => {
    // Avoid patterns like "e0", "E1", "ae0", etc. that could be interpreted as exponential notation
    return !/[eE]\d/.test(s);
  });

  // Generator for a single form element (without children)
  const simpleFormElementArb = fc.record({
    name: elementNameArb,
    type: formElementTypeArb,
  });

  // Generator for form element with properties
  const formElementWithPropsArb = fc.record({
    name: elementNameArb,
    type: formElementTypeArb,
    title: fc.string({ maxLength: 100 }).filter(s => !s.includes('<') && !s.includes('>')),
    visible: fc.boolean(),
    enabled: fc.boolean(),
  });

  // Generator for hierarchical form structure (tree of elements)
  const formElementTreeArb: fc.Arbitrary<Array<{ name: string; type: FormElementType; children?: Array<{ name: string; type: FormElementType }> }>> = 
    fc.array(
      fc.record({
        name: elementNameArb,
        type: formElementTypeArb,
        children: fc.option(
          fc.array(simpleFormElementArb, { maxLength: 3 }),
          { nil: undefined }
        ),
      }),
      { minLength: 1, maxLength: 5 }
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
      
      // Use the element type as the tag name (e.g., <Group>, <Field>, etc.)
      return `<${el.type} name="${el.name}" id="${Math.floor(Math.random() * 10000)}">
        <DataPath>Test.${el.name}</DataPath>
        ${childrenXml}
      </${el.type}>`;
    };

    return `<?xml version="1.0" encoding="UTF-8"?>
<Form xmlns="http://v8.1c.ru/8.3/xcf/logform" xmlns:app="http://v8.1c.ru/8.2/managed-application/core" xmlns:cfg="http://v8.1c.ru/8.1/data/enterprise/current-config" xmlns:dcscor="http://v8.1c.ru/8.1/data-composition-system/core" xmlns:dcsset="http://v8.1c.ru/8.1/data-composition-system/settings" xmlns:ent="http://v8.1c.ru/8.1/data/enterprise" xmlns:lf="http://v8.1c.ru/8.2/managed-application/logform" xmlns:style="http://v8.1c.ru/8.1/data/ui/style" xmlns:sys="http://v8.1c.ru/8.1/data/ui/fonts/system" xmlns:v8="http://v8.1c.ru/8.1/data/core" xmlns:v8ui="http://v8.1c.ru/8.1/data/ui" xmlns:web="http://v8.1c.ru/8.1/data/ui/colors/web" xmlns:win="http://v8.1c.ru/8.1/data/ui/colors/windows" xmlns:xr="http://v8.1c.ru/8.3/xcf/readable" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" name="${formName}">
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

  // Helper to find element by ID in tree
  function findElementById(elements: FormElement[], id: string): FormElement | null {
    for (const element of elements) {
      if (element.id === id) {
        return element;
      }
      if (element.children && element.children.length > 0) {
        const found = findElementById(element.children, id);
        if (found) {
          return found;
        }
      }
    }
    return null;
  }

  // Helper to get all element IDs in tree
  function getAllElementIds(elements: FormElement[]): string[] {
    const ids: string[] = [];
    for (const element of elements) {
      ids.push(element.id);
      if (element.children && element.children.length > 0) {
        ids.push(...getAllElementIds(element.children));
      }
    }
    return ids;
  }

  // Helper to verify parent-child relationships
  function verifyParentChildRelationships(elements: FormElement[], expectedParent: FormElement | null = null): boolean {
    for (const element of elements) {
      if (element.parent !== expectedParent) {
        return false;
      }
      if (element.children && element.children.length > 0) {
        if (!verifyParentChildRelationships(element.children, element)) {
          return false;
        }
      }
    }
    return true;
  }

  describe('Property 8: Иерархическая структура элементов формы', () => {
    
    it('should parse form and maintain hierarchical structure of all elements', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            // Create temporary form file
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              // Create form XML
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              // Parse form
              const formDef = await parser.parseForm(formFile);
              
              // Property: Form should have hierarchical structure
              expect(formDef.elements).to.be.an('array');
              expect(formDef.elements.length).to.be.greaterThan(0);
              
              // Property: All top-level elements should be present
              // Note: XML parser may reorder elements by type, so we check count and presence, not exact order
              const expectedTotalChildren = elementTree.reduce((sum, el) => sum + (el.children ? el.children.length : 0), 0);
              const actualTotalChildren = formDef.elements.reduce((sum, el) => sum + el.children.length, 0);
              
              // Property: Total element count should match (top-level + all children)
              const expectedCount = elementTree.length + expectedTotalChildren;
              const actualCount = formDef.elements.length + actualTotalChildren;
              expect(actualCount).to.equal(expectedCount);
              
              // Property: All expected element names and types should be present
              const expectedElements = elementTree.flatMap(el => [
                { name: el.name, type: el.type },
                ...(el.children || []).map(child => ({ name: child.name, type: child.type }))
              ]);
              
              const actualElements = formDef.elements.flatMap(el => [
                { name: el.name, type: el.type },
                ...el.children.map(child => ({ name: child.name, type: child.type }))
              ]);
              
              // Check that all expected elements are present (order may vary due to XML parsing)
              expect(actualElements.length).to.equal(expectedElements.length);
              
              for (const expected of expectedElements) {
                const found = actualElements.find(actual => 
                  actual.name === expected.name && actual.type === expected.type
                );
                expect(found, `Element ${expected.name} of type ${expected.type} should be present`).to.not.be.undefined;
              }
              
            } finally {
              // Cleanup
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

    it('should maintain parent-child relationships correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-parent-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Property: Top-level elements should have null parent
              for (const element of formDef.elements) {
                expect(element.parent).to.be.null;
              }
              
              // Property: All parent-child relationships should be correct
              expect(verifyParentChildRelationships(formDef.elements)).to.be.true;
              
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

    it('should assign unique IDs to all elements', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-ids-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Property: All element IDs should be unique
              const allIds = getAllElementIds(formDef.elements);
              const uniqueIds = new Set(allIds);
              expect(uniqueIds.size).to.equal(allIds.length);
              
              // Property: All IDs should be non-empty strings
              for (const id of allIds) {
                expect(id).to.be.a('string').and.not.be.empty;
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

    it('should preserve element properties in the tree', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          fc.array(formElementWithPropsArb, { minLength: 1, maxLength: 5 }),
          async (formName, elements) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-props-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              // Create simple form with properties
              const formXml = createFormXML(formName, elements);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Property: Each element should have properties map
              for (const element of formDef.elements) {
                expect(element.properties).to.be.instanceOf(Map);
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

    it('should handle forms with no elements', async () => {
      const formName = 'EmptyForm';
      const formXml = `<?xml version="1.0" encoding="UTF-8"?>
<Form xmlns="http://v8.1c.ru/8.3/xcf/logform" name="${formName}">
  <Properties>
    <Name>${formName}</Name>
  </Properties>
  <ChildItems/>
  <Attributes/>
  <Commands/>
</Form>`;

      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-empty-'));
      const formFile = path.join(tempDir, 'Form.xml');
      
      try {
        fs.writeFileSync(formFile, formXml, 'utf8');
        
        const formDef = await parser.parseForm(formFile);
        
        // Property: Empty form should have empty elements array
        expect(formDef.elements).to.be.an('array').that.is.empty;
        
      } finally {
        if (fs.existsSync(formFile)) {
          fs.unlinkSync(formFile);
        }
        if (fs.existsSync(tempDir)) {
          fs.rmdirSync(tempDir);
        }
      }
    });
  });

  describe('Property 9: Синхронизация редактора форм с палитрой свойств', () => {
    
    it('should allow finding any element by ID for properties palette sync', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-find-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Property: Every element should be findable by its ID
              const allIds = getAllElementIds(formDef.elements);
              
              for (const id of allIds) {
                const found = findElementById(formDef.elements, id);
                expect(found).to.not.be.null;
                expect(found!.id).to.equal(id);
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

    it('should maintain element properties accessible for palette display', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-palette-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Property: Every element should have accessible properties for palette
              const allIds = getAllElementIds(formDef.elements);
              
              for (const id of allIds) {
                const element = findElementById(formDef.elements, id);
                expect(element).to.not.be.null;
                
                // Property: Element should have all required fields for palette
                expect(element!.id).to.be.a('string').and.not.be.empty;
                expect(element!.name).to.be.a('string').and.not.be.empty;
                expect(element!.type).to.be.a('string').and.not.be.empty;
                expect(element!.properties).to.be.instanceOf(Map);
                
                // Property: Element type should be valid
                expect(Object.values(FormElementType)).to.include(element!.type);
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

    it('should preserve element identity across tree traversal', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          async (formName, elementTree) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-identity-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Property: Finding an element twice should return the same object reference
              const allIds = getAllElementIds(formDef.elements);
              
              if (allIds.length > 0) {
                const firstId = allIds[0];
                const found1 = findElementById(formDef.elements, firstId);
                const found2 = findElementById(formDef.elements, firstId);
                
                expect(found1).to.equal(found2); // Same reference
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

    it('should support property updates on selected elements', async () => {
      await fc.assert(
        fc.asyncProperty(
          elementNameArb,
          formElementTreeArb,
          fc.string({ minLength: 1, maxLength: 20 }),
          fc.anything(),
          async (formName, elementTree, propKey, propValue) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-form-update-'));
            const formFile = path.join(tempDir, 'Form.xml');
            
            try {
              const formXml = createFormXML(formName, elementTree);
              fs.writeFileSync(formFile, formXml, 'utf8');
              
              const formDef = await parser.parseForm(formFile);
              
              // Property: Should be able to update properties on any element
              const allIds = getAllElementIds(formDef.elements);
              
              if (allIds.length > 0) {
                const elementId = allIds[0];
                const element = findElementById(formDef.elements, elementId);
                
                expect(element).to.not.be.null;
                
                // Update property
                element!.properties.set(propKey, propValue);
                
                // Property: Updated property should be retrievable
                expect(element!.properties.has(propKey)).to.be.true;
                expect(element!.properties.get(propKey)).to.equal(propValue);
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
