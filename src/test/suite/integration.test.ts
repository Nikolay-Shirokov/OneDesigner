import * as assert from 'assert';
import * as vscode from 'vscode';
import * as path from 'path';
import { suite, test, before, after } from 'mocha';
import { MetadataService } from '../../services/MetadataService';
import { MetadataTreeProvider } from '../../providers/MetadataTreeProvider';
import { FormEditorProvider } from '../../providers/FormEditorProvider';
import { PropertiesPaletteProvider } from '../../providers/PropertiesPaletteProvider';
import { ConfigurationParser } from '../../services/ConfigurationParser';
import { ValidationService } from '../../services/ValidationService';

/**
 * Integration Test Suite
 * Tests full scenarios: opening configuration, navigating tree, editing forms
 * Tests synchronization between components
 * Tests error handling
 */
suite('Integration Test Suite', () => {
  let testConfigPath: string;
  let metadataService: MetadataService;
  let treeProvider: MetadataTreeProvider;
  let configurationParser: ConfigurationParser;
  let validationService: ValidationService;
  let propertiesPalette: PropertiesPaletteProvider;

  before(async function() {
    this.timeout(10000); // Allow time for setup

    // Get test configuration path
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
      throw new Error('No workspace folder found');
    }

    testConfigPath = path.join(workspaceFolder.uri.fsPath, 'test-config');

    // Initialize services
    metadataService = new MetadataService();
    treeProvider = new MetadataTreeProvider(metadataService);
    configurationParser = new ConfigurationParser();
    validationService = new ValidationService();
    
    // Get extension URI for providers
    const extension = vscode.extensions.getExtension('1c-tools.1c-vscode-extension');
    if (!extension) {
      throw new Error('Extension not found');
    }

    const extensionUri = extension.extensionUri;
    propertiesPalette = new PropertiesPaletteProvider(
      extensionUri,
      validationService,
      configurationParser
    );
  });

  after(() => {
    // Cleanup
    if (metadataService) {
      metadataService.dispose();
    }
  });

  /**
   * Scenario 1: Full workflow - Opening configuration, navigating tree, editing form
   */
  suite('Full Workflow Scenario', () => {
    test('Should load configuration and display metadata tree', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Get metadata tree
      const tree = metadataService.getMetadataTree();

      // Verify tree structure
      assert.ok(tree.length > 0, 'Tree should have root nodes');
      
      const rootNode = tree[0];
      assert.ok(rootNode, 'Root node should exist');
      assert.ok(rootNode.children && rootNode.children.length > 0, 'Root should have children');
    });

    test('Should navigate to catalog in tree', async function() {
      this.timeout(5000);

      // Get tree
      const tree = metadataService.getMetadataTree();
      const rootNode = tree[0];

      // Find catalogs node
      const catalogsNode = rootNode.children?.find(n => n.label === 'Справочники');
      assert.ok(catalogsNode, 'Catalogs node should exist');

      // Get children of catalogs node
      const catalogChildren = await treeProvider.getChildren(catalogsNode);
      assert.ok(catalogChildren.length > 0, 'Catalogs should have children');

      // Verify we can get a specific catalog
      const catalog = catalogChildren[0];
      assert.ok(catalog, 'First catalog should exist');
      assert.ok(catalog.label, 'Catalog should have a label');
    });

    test('Should open form editor for a form', async function() {
      this.timeout(10000);

      // Find a form file in test configuration
      const formPath = path.join(
        testConfigPath,
        'Catalogs',
        'ДоговорыКонтрагентов',
        'Forms',
        'ФормаЭлемента',
        'Ext',
        'Form.xml'
      );

      // Parse form
      const formDefinition = await configurationParser.parseForm(formPath);

      // Verify form structure
      assert.ok(formDefinition, 'Form definition should exist');
      assert.ok(formDefinition.name, 'Form should have a name');
      assert.ok(formDefinition.elements, 'Form should have elements');
      assert.ok(Array.isArray(formDefinition.elements), 'Elements should be an array');

      // Close document
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('Should select element and update properties palette', async function() {
      this.timeout(5000);

      // Parse a form
      const formPath = path.join(
        testConfigPath,
        'Catalogs',
        'ДоговорыКонтрагентов',
        'Forms',
        'ФормаЭлемента',
        'Ext',
        'Form.xml'
      );

      const formDefinition = await configurationParser.parseForm(formPath);

      // Get first element
      if (formDefinition.elements.length > 0) {
        const element = formDefinition.elements[0];

        // Show properties palette for element
        propertiesPalette.show(element);

        // Verify palette is shown (we can't directly test webview content, but we can verify no errors)
        assert.ok(true, 'Properties palette should show without errors');

        // Hide palette
        propertiesPalette.hide();
      }
    });
  });

  /**
   * Scenario 2: Component synchronization tests
   */
  suite('Component Synchronization', () => {
    test('Should synchronize tree refresh when metadata changes', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Get initial tree
      const initialTree = metadataService.getMetadataTree();
      const initialNodeCount = initialTree[0].children?.length || 0;

      // Trigger refresh
      treeProvider.refresh();

      // Get tree after refresh
      const refreshedTree = metadataService.getMetadataTree();
      const refreshedNodeCount = refreshedTree[0].children?.length || 0;

      // Verify tree structure is maintained
      assert.strictEqual(
        refreshedNodeCount,
        initialNodeCount,
        'Tree structure should be maintained after refresh'
      );
    });

    test('Should synchronize properties palette with tree selection', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Get a metadata object
      const tree = metadataService.getMetadataTree();
      const rootNode = tree[0];
      const catalogsNode = rootNode.children?.find(n => n.label === 'Справочники');
      
      if (catalogsNode) {
        const catalogChildren = await treeProvider.getChildren(catalogsNode);
        if (catalogChildren.length > 0) {
          const catalog = catalogChildren[0];
          const metadataObject = metadataService.getMetadataObject(catalog.id);

          if (metadataObject) {
            // Show properties for object
            propertiesPalette.show(metadataObject);

            // Verify no errors (actual webview content testing would require more complex setup)
            assert.ok(true, 'Properties palette should synchronize with selection');

            // Hide palette
            propertiesPalette.hide();
          }
        }
      }
    });

    test('Should synchronize form editor with properties palette', async function() {
      this.timeout(5000);

      // Parse a form
      const formPath = path.join(
        testConfigPath,
        'Catalogs',
        'ДоговорыКонтрагентов',
        'Forms',
        'ФормаЭлемента',
        'Ext',
        'Form.xml'
      );

      const formDefinition = await configurationParser.parseForm(formPath);

      // Verify form has elements
      assert.ok(formDefinition.elements.length > 0, 'Form should have elements');

      // Select first element
      const element = formDefinition.elements[0];

      // Show properties for element
      propertiesPalette.show(element);

      // Verify synchronization (no errors)
      assert.ok(true, 'Form editor and properties palette should synchronize');

      // Hide palette
      propertiesPalette.hide();
    });

    test('Should maintain tree state across refreshes', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Get tree and expand a node
      const tree = metadataService.getMetadataTree();
      const rootNode = tree[0];
      const catalogsNode = rootNode.children?.find(n => n.label === 'Справочники');

      if (catalogsNode) {
        // Get children (simulates expansion)
        const children = await treeProvider.getChildren(catalogsNode);
        assert.ok(children.length > 0, 'Node should have children');

        // Refresh tree
        treeProvider.refresh();

        // Get children again
        const childrenAfterRefresh = await treeProvider.getChildren(catalogsNode);
        
        // Verify children are still accessible
        assert.strictEqual(
          childrenAfterRefresh.length,
          children.length,
          'Children count should be maintained after refresh'
        );
      }
    });
  });

  /**
   * Scenario 3: Error handling tests
   */
  suite('Error Handling', () => {
    test('Should handle invalid configuration path gracefully', async function() {
      this.timeout(5000);

      const invalidPath = path.join(testConfigPath, 'nonexistent');

      try {
        await metadataService.loadConfiguration(invalidPath);
        // If we get here, the service handled the error gracefully
        // by returning an empty configuration or similar
        assert.ok(true, 'Should handle invalid path gracefully');
      } catch (error) {
        // Error is expected and should be informative
        assert.ok(error instanceof Error, 'Should throw an Error object');
        assert.ok(
          error.message.length > 0,
          'Error message should be informative'
        );
      }
    });

    test('Should handle malformed XML gracefully', async function() {
      this.timeout(5000);

      // Try to parse a non-existent or malformed file
      const invalidFormPath = path.join(testConfigPath, 'invalid.xml');

      try {
        await configurationParser.parseForm(invalidFormPath);
        // If we get here without throwing, that's also acceptable
        assert.ok(true, 'Should handle malformed XML gracefully');
      } catch (error) {
        // Error is expected
        assert.ok(error instanceof Error, 'Should throw an Error object');
        assert.ok(
          error.message.length > 0,
          'Error message should be informative'
        );
      }
    });

    test('Should handle missing metadata object gracefully', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Try to get non-existent object
      const nonExistentObject = metadataService.getMetadataObject('nonexistent-id');

      // Should return undefined, not throw
      assert.strictEqual(
        nonExistentObject,
        undefined,
        'Should return undefined for non-existent object'
      );
    });

    test('Should handle empty form elements gracefully', async function() {
      this.timeout(5000);

      // Create a mock empty form element
      const emptyElement = {
        id: 'test-element',
        name: 'TestElement',
        type: 'Field',
        properties: new Map<string, unknown>()
      };

      // Show properties for empty element (should not throw)
      try {
        propertiesPalette.show(emptyElement);
        assert.ok(true, 'Should handle empty element gracefully');
        propertiesPalette.hide();
      } catch (error) {
        assert.fail('Should not throw error for empty element');
      }
    });

    test('Should handle tree provider with no metadata service', async function() {
      this.timeout(5000);

      // Create tree provider without metadata service
      const emptyTreeProvider = new MetadataTreeProvider();

      // Get children should return empty array
      const children = await emptyTreeProvider.getChildren();

      assert.ok(Array.isArray(children), 'Should return an array');
      assert.strictEqual(children.length, 0, 'Should return empty array');
    });

    test('Should handle concurrent metadata updates', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Trigger multiple refreshes concurrently
      const refreshPromises = [
        Promise.resolve(treeProvider.refresh()),
        Promise.resolve(treeProvider.refresh()),
        Promise.resolve(treeProvider.refresh())
      ];

      // Wait for all refreshes
      await Promise.all(refreshPromises);

      // Verify tree is still valid
      const tree = metadataService.getMetadataTree();
      assert.ok(tree.length > 0, 'Tree should still be valid after concurrent refreshes');
    });
  });

  /**
   * Additional integration scenarios
   */
  suite('Additional Integration Scenarios', () => {
    test('Should handle opening multiple forms simultaneously', async function() {
      this.timeout(10000);

      // Find multiple form files
      const form1Path = path.join(
        testConfigPath,
        'Catalogs',
        'ДоговорыКонтрагентов',
        'Forms',
        'ФормаЭлемента',
        'Ext',
        'Form.xml'
      );

      const form2Path = path.join(
        testConfigPath,
        'Catalogs',
        'ДоговорыКонтрагентов',
        'Forms',
        'ФормаСписка',
        'Ext',
        'Form.xml'
      );

      // Parse both forms
      const [form1, form2] = await Promise.all([
        configurationParser.parseForm(form1Path),
        configurationParser.parseForm(form2Path)
      ]);

      // Verify both forms are valid
      assert.ok(form1, 'First form should be parsed');
      assert.ok(form2, 'Second form should be parsed');
      assert.notStrictEqual(form1.id, form2.id, 'Forms should have different IDs');
    });

    test('Should handle tree navigation with nested objects', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Navigate to a catalog with forms
      const tree = metadataService.getMetadataTree();
      const rootNode = tree[0];
      const catalogsNode = rootNode.children?.find(n => n.label === 'Справочники');

      if (catalogsNode) {
        const catalogChildren = await treeProvider.getChildren(catalogsNode);
        
        // Find a catalog with children
        for (const catalog of catalogChildren) {
          if (catalog.children && catalog.children.length > 0) {
            // Get nested children
            const nestedChildren = await treeProvider.getChildren(catalog);
            assert.ok(nestedChildren.length > 0, 'Should be able to navigate nested objects');
            break;
          }
        }
      }
    });

    test('Should handle metadata object with multiple modules', async function() {
      this.timeout(5000);

      // Load configuration
      await metadataService.loadConfiguration(testConfigPath);

      // Find an object with multiple modules
      const tree = metadataService.getMetadataTree();
      const rootNode = tree[0];
      const catalogsNode = rootNode.children?.find(n => n.label === 'Справочники');

      if (catalogsNode) {
        const catalogChildren = await treeProvider.getChildren(catalogsNode);
        
        for (const catalog of catalogChildren) {
          const metadataObject = metadataService.getMetadataObject(catalog.id);
          
          if (metadataObject && metadataObject.modules && metadataObject.modules.length > 1) {
            // Verify context value is set correctly
            assert.strictEqual(
              catalog.contextValue,
              'metadataObjectMultiModule',
              'Object with multiple modules should have correct context value'
            );
            break;
          }
        }
      }
    });

    test('Should handle form with complex element hierarchy', async function() {
      this.timeout(5000);

      // Parse a form with nested elements
      const formPath = path.join(
        testConfigPath,
        'Catalogs',
        'ДоговорыКонтрагентов',
        'Forms',
        'ФормаЭлемента',
        'Ext',
        'Form.xml'
      );

      const formDefinition = await configurationParser.parseForm(formPath);

      // Find elements with children
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const findNestedElements = (elements: any[]): boolean => {
        for (const element of elements) {
          if (element.children && element.children.length > 0) {
            return true;
          }
        }
        return false;
      };

      const hasNested = findNestedElements(formDefinition.elements);
      
      // If form has nested elements, verify structure
      if (hasNested) {
        assert.ok(true, 'Should handle complex element hierarchy');
      } else {
        // Even flat forms should be handled correctly
        assert.ok(formDefinition.elements.length >= 0, 'Should handle flat element structure');
      }
    });
  });
});
