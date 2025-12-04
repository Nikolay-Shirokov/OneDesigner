import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { MetadataService } from '../../services/MetadataService';
import { MetadataType } from '../../types';

/**
 * **Feature: 1c-vscode-extension, Property 1: Иерархическая структура дерева метаданных**
 * **Feature: 1c-vscode-extension, Property 2: Полнота отображения объектов метаданных**
 * 
 * Property-based tests for Metadata Service
 * Validates: Requirements 1.2, 1.3
 */
describe('Metadata Service Property-Based Tests', () => {

  // Generator for configuration name
  // Use alphanumeric strings to avoid XML issues and type confusion
  const configNameArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/);

  // Generator for configuration version
  const configVersionArb = fc.tuple(
    fc.nat(99),
    fc.nat(99),
    fc.nat(99),
    fc.nat(999)
  ).map(([major, minor, patch, build]) => `${major}.${minor}.${patch}.${build}`);

  // Generator for metadata object name (valid for file system)
  // Use alphanumeric strings to avoid file system issues and type confusion
  const objectNameArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/);

  // Generator for metadata object XML
  const metadataObjectXmlArb = (objectName: string, metadataType: string) => `<?xml version="1.0" encoding="UTF-8"?>
<MetaDataObject xmlns="http://v8.1c.ru/8.3/MDClasses" version="2.15">
  <${metadataType} uuid="12345678-1234-1234-1234-123456789012">
    <Properties>
      <Name>${objectName}</Name>
      <Synonym>
        <v8:item xmlns:v8="http://v8.1c.ru/8.1/data/core">
          <v8:lang>ru</v8:lang>
          <v8:content>${objectName}</v8:content>
        </v8:item>
      </Synonym>
    </Properties>
  </${metadataType}>
</MetaDataObject>`;

  // Generator for configuration XML
  const configurationXmlArb = (name: string, version: string) => `<?xml version="1.0" encoding="UTF-8"?>
<MetaDataObject xmlns="http://v8.1c.ru/8.3/MDClasses" version="2.15">
  <Configuration uuid="12345678-1234-1234-1234-123456789012">
    <Properties>
      <Name>${name}</Name>
      <Version>${version}</Version>
    </Properties>
  </Configuration>
</MetaDataObject>`;

  /**
   * Helper to create a test configuration structure
   */
  async function createTestConfiguration(
    configName: string,
    configVersion: string,
    metadataObjects: Array<{ type: string; dir: string; name: string }>
  ): Promise<string> {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-metadata-'));

    // Create Configuration.xml
    const configXml = configurationXmlArb(configName, configVersion);
    fs.writeFileSync(path.join(tempDir, 'Configuration.xml'), configXml, 'utf8');

    // Create metadata objects
    for (const obj of metadataObjects) {
      const objDir = path.join(tempDir, obj.dir, obj.name);
      fs.mkdirSync(objDir, { recursive: true });

      const objXml = metadataObjectXmlArb(obj.name, obj.type);
      fs.writeFileSync(path.join(objDir, `${obj.name}.xml`), objXml, 'utf8');
    }

    return tempDir;
  }

  /**
   * Helper to cleanup test directory
   */
  function cleanupTestDirectory(dir: string): void {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir, { withFileTypes: true });
      for (const file of files) {
        const filePath = path.join(dir, file.name);
        if (file.isDirectory()) {
          cleanupTestDirectory(filePath);
        } else {
          fs.unlinkSync(filePath);
        }
      }
      fs.rmdirSync(dir);
    }
  }

  describe('Property 1: Иерархическая структура дерева метаданных', () => {

    it('should create hierarchical tree with root node showing configuration name', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          async (configName, configVersion) => {
            let tempDir: string | null = null;

            try {
              // Create test configuration
              tempDir = await createTestConfiguration(configName, configVersion, []);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Property: Tree should have at least root node
              expect(tree).to.be.an('array');
              expect(tree.length).to.be.greaterThan(0);

              // Property: First node should be root with configuration name
              const rootNode = tree[0];
              expect(rootNode.label).to.equal(configName);
              expect(rootNode.type).to.equal(MetadataType.Configuration);

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should include "Общие" group node when common objects exist', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 5 }),
          async (configName, configVersion, moduleNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with common modules
              const objects = moduleNames.map(name => ({
                type: 'CommonModule',
                dir: 'CommonModules',
                name,
              }));

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Property: Tree should have root node
              expect(tree).to.be.an('array').with.lengthOf(1);
              const rootNode = tree[0];
              expect(rootNode).to.not.be.undefined;

              // Property: Root node should contain "Общие" group node
              const commonNode = rootNode.children?.find(node => node.label === 'Общие');
              expect(commonNode).to.not.be.undefined;

              // Property: "Общие" node should have children
              expect(commonNode?.children).to.be.an('array');
              expect(commonNode?.children?.length).to.be.greaterThan(0);

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should organize metadata types in separate group nodes', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
          fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
          async (configName, configVersion, catalogNames, documentNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with catalogs and documents
              const objects = [
                ...catalogNames.map(name => ({
                  type: 'Catalog',
                  dir: 'Catalogs',
                  name,
                })),
                ...documentNames.map(name => ({
                  type: 'Document',
                  dir: 'Documents',
                  name,
                })),
              ];

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Property: Tree should have separate nodes for Catalogs and Documents
              // getMetadataTree() returns [rootNode], so we need to search in rootNode.children
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const findNodeByLabel = (nodes: any[], label: string): any => {
                for (const node of nodes) {
                  if (node.label === label) {
                    return node;
                  }
                  if (node.children) {
                    const found = findNodeByLabel(node.children, label);
                    if (found) {
                      return found;
                    }
                  }
                }
                return undefined;
              };

              // Start search from root node's children
              const rootNode = tree[0];
              const catalogsNode = findNodeByLabel(rootNode.children || [], 'Справочники');
              const documentsNode = findNodeByLabel(rootNode.children || [], 'Документы');

              expect(catalogsNode).to.not.be.undefined;
              expect(documentsNode).to.not.be.undefined;

              // Property: Each type node should have correct number of children
              // Account for unique names (duplicates are filtered)
              const uniqueCatalogNames = new Set(catalogNames);
              const uniqueDocumentNames = new Set(documentNames);
              
              if (catalogsNode && catalogsNode.children) {
                expect(catalogsNode.children.length).to.equal(uniqueCatalogNames.size);
              }
              if (documentsNode && documentsNode.children) {
                expect(documentsNode.children.length).to.equal(uniqueDocumentNames.size);
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should maintain hierarchical structure with proper parent-child relationships', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 5 }),
          async (configName, configVersion, objectNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with reports
              const objects = objectNames.map(name => ({
                type: 'Report',
                dir: 'Reports',
                name,
              }));

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Property: Reports group node should exist
              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];
              const reportsNode = (rootNode.children || []).find(node => node.label === 'Отчеты');
              expect(reportsNode).to.not.be.undefined;

              // Property: All report objects should be children of reports node
              expect(reportsNode?.children).to.be.an('array');
              expect(reportsNode?.children?.length).to.equal(objectNames.length);

              // Property: Each child should have correct metadata type
              for (const child of reportsNode?.children || []) {
                expect(child.type).to.equal(MetadataType.Report);
                expect(objectNames).to.include(String(child.label));
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  describe('Property 2: Полнота отображения объектов метаданных', () => {

    it('should display all metadata objects of a given type when expanded', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 10 }).map(names => {
            // Ensure unique names (case-insensitive for Windows file system)
            const uniqueNames = new Map<string, string>();
            for (const name of names) {
              const lowerName = name.toLowerCase();
              if (!uniqueNames.has(lowerName)) {
                uniqueNames.set(lowerName, name);
              }
            }
            return Array.from(uniqueNames.values());
          }),
          async (configName, configVersion, catalogNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with catalogs
              const objects = catalogNames.map(name => ({
                type: 'Catalog',
                dir: 'Catalogs',
                name,
              }));

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Property: All catalog objects should be displayed
              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];
              const catalogsNode = (rootNode.children || []).find(node => node.label === 'Справочники');
              expect(catalogsNode).to.not.be.undefined;

              // Property: Number of children should match number of created objects
              expect(catalogsNode?.children?.length).to.equal(catalogNames.length);

              // Property: Each created object should appear in tree
              const childNames = catalogsNode?.children?.map(child => String(child.label)) || [];
              for (const name of catalogNames) {
                expect(childNames).to.include(name);
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should display all objects across multiple metadata types', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.record({
            catalogs: fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
            documents: fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
            reports: fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
          }).map(obj => {
            // Ensure unique names within each type (case-insensitive for Windows)
            const makeUnique = (names: string[]) => {
              const uniqueNames = new Map<string, string>();
              for (const name of names) {
                const lowerName = name.toLowerCase();
                if (!uniqueNames.has(lowerName)) {
                  uniqueNames.set(lowerName, name);
                }
              }
              return Array.from(uniqueNames.values());
            };
            
            return {
              catalogs: makeUnique(obj.catalogs),
              documents: makeUnique(obj.documents),
              reports: makeUnique(obj.reports),
            };
          }),
          async (configName, configVersion, objectsByType) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with multiple types
              const objects = [
                ...objectsByType.catalogs.map(name => ({
                  type: 'Catalog',
                  dir: 'Catalogs',
                  name,
                })),
                ...objectsByType.documents.map(name => ({
                  type: 'Document',
                  dir: 'Documents',
                  name,
                })),
                ...objectsByType.reports.map(name => ({
                  type: 'Report',
                  dir: 'Reports',
                  name,
                })),
              ];

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Property: All types should be represented
              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];
              const catalogsNode = (rootNode.children || []).find(node => node.label === 'Справочники');
              const documentsNode = (rootNode.children || []).find(node => node.label === 'Документы');
              const reportsNode = (rootNode.children || []).find(node => node.label === 'Отчеты');

              expect(catalogsNode?.children?.length).to.equal(objectsByType.catalogs.length);
              expect(documentsNode?.children?.length).to.equal(objectsByType.documents.length);
              expect(reportsNode?.children?.length).to.equal(objectsByType.reports.length);

              // Property: Total number of objects should match
              const totalObjects = objectsByType.catalogs.length + 
                                   objectsByType.documents.length + 
                                   objectsByType.reports.length;
              
              const displayedObjects = (catalogsNode?.children?.length || 0) +
                                       (documentsNode?.children?.length || 0) +
                                       (reportsNode?.children?.length || 0);

              expect(displayedObjects).to.equal(totalObjects);

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should retrieve metadata objects by ID from cache', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 5 }).map(names => {
            // Ensure unique names (case-insensitive for Windows file system)
            const uniqueNames = new Map<string, string>();
            for (const name of names) {
              const lowerName = name.toLowerCase();
              if (!uniqueNames.has(lowerName)) {
                uniqueNames.set(lowerName, name);
              }
            }
            return Array.from(uniqueNames.values());
          }),
          async (configName, configVersion, objectNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with data processors
              const objects = objectNames.map(name => ({
                type: 'DataProcessor',
                dir: 'DataProcessors',
                name,
              }));

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Property: All created objects should be retrievable by ID
              for (const name of objectNames) {
                const objectId = `${MetadataType.DataProcessor}.${name}`;
                const retrievedObject = service.getMetadataObject(objectId);

                expect(retrievedObject).to.not.be.undefined;
                expect(String(retrievedObject?.name)).to.equal(name);
                expect(retrievedObject?.type).to.equal(MetadataType.DataProcessor);
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should display objects found in file system', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 5 }).map(names => {
            // Ensure unique names (case-insensitive for Windows file system)
            const uniqueNames = new Map<string, string>();
            for (const name of names) {
              const lowerName = name.toLowerCase();
              if (!uniqueNames.has(lowerName)) {
                uniqueNames.set(lowerName, name);
              }
            }
            return Array.from(uniqueNames.values());
          }),
          async (configName, configVersion, enumNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with enums
              const objects = enumNames.map(name => ({
                type: 'Enum',
                dir: 'Enums',
                name,
              }));

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Property: All enums found in file system should be displayed
              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];
              const enumsNode = (rootNode.children || []).find(node => node.label === 'Перечисления');
              expect(enumsNode).to.not.be.undefined;

              // Property: Each enum file should result in a tree node
              expect(enumsNode?.children?.length).to.equal(enumNames.length);

              // Property: Each node should correspond to a file in the file system
              for (const child of enumsNode?.children || []) {
                const childLabel = String(child.label);
                const enumDir = path.join(tempDir, 'Enums', childLabel);
                const enumFile = path.join(enumDir, `${childLabel}.xml`);
                expect(fs.existsSync(enumFile)).to.be.true;
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
