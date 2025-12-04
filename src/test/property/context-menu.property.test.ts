import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { MetadataService } from '../../services/MetadataService';

/**
 * **Feature: 1c-vscode-extension, Property 3: Контекстное меню для объектов с модулями**
 * 
 * Property-based tests for Context Menu
 * Validates: Requirements 2.2, 2.5
 */
describe('Context Menu Property-Based Tests', () => {

  // Generator for configuration name
  const configNameArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/);

  // Generator for configuration version
  const configVersionArb = fc.tuple(
    fc.nat(99),
    fc.nat(99),
    fc.nat(99),
    fc.nat(999)
  ).map(([major, minor, patch, build]) => `${major}.${minor}.${patch}.${build}`);

  // Generator for metadata object name
  const objectNameArb = fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/);

  // Generator for module types
  const moduleTypeArb = fc.constantFrom(
    'ObjectModule',
    'ManagerModule',
    'FormModule',
    'CommandModule'
  );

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

  // Generator for metadata object XML with modules
  const metadataObjectXmlArb = (objectName: string, metadataType: string, moduleTypes: string[]) => {
    const modulesXml = moduleTypes.map(moduleType => 
      `<${moduleType}>${objectName}.bsl</${moduleType}>`
    ).join('\n      ');

    return `<?xml version="1.0" encoding="UTF-8"?>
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
      ${modulesXml}
    </Properties>
  </${metadataType}>
</MetaDataObject>`;
  };

  /**
   * Helper to create a test configuration structure
   */
  async function createTestConfiguration(
    configName: string,
    configVersion: string,
    metadataObjects: Array<{ type: string; dir: string; name: string; modules: string[] }>
  ): Promise<string> {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-context-menu-'));

    // Create Configuration.xml
    const configXml = configurationXmlArb(configName, configVersion);
    fs.writeFileSync(path.join(tempDir, 'Configuration.xml'), configXml, 'utf8');

    // Create metadata objects
    for (const obj of metadataObjects) {
      const objDir = path.join(tempDir, obj.dir, obj.name);
      fs.mkdirSync(objDir, { recursive: true });

      const objXml = metadataObjectXmlArb(obj.name, obj.type, obj.modules);
      fs.writeFileSync(path.join(objDir, `${obj.name}.xml`), objXml, 'utf8');

      // Create module files with correct naming convention
      for (const moduleType of obj.modules) {
        const moduleFile = path.join(objDir, `${moduleType}.bsl`);
        fs.writeFileSync(moduleFile, `// ${moduleType} for ${obj.name}`, 'utf8');
      }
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

  describe('Property 3: Контекстное меню для объектов с модулями', () => {

    it('should set contextValue to "metadataObject" for objects with single module', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(
            fc.record({
              name: objectNameArb,
              moduleType: moduleTypeArb,
            }),
            { minLength: 1, maxLength: 5 }
          ).map(objects => {
            // Ensure unique names
            const uniqueNames = new Map<string, typeof objects[0]>();
            for (const obj of objects) {
              const lowerName = obj.name.toLowerCase();
              if (!uniqueNames.has(lowerName)) {
                uniqueNames.set(lowerName, obj);
              }
            }
            return Array.from(uniqueNames.values());
          }),
          async (configName, configVersion, objects) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with catalogs having single module
              const metadataObjects = objects.map(obj => ({
                type: 'Catalog',
                dir: 'Catalogs',
                name: obj.name,
                modules: [obj.moduleType],
              }));

              tempDir = await createTestConfiguration(configName, configVersion, metadataObjects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Find catalogs node
              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];
              const catalogsNode = (rootNode.children || []).find(node => node.label === 'Справочники');
              expect(catalogsNode).to.not.be.undefined;

              // Property: For any object with single module, contextValue should be "metadataObject"
              for (const child of catalogsNode?.children || []) {
                const metadataObject = service.getMetadataObject(child.id);
                
                if (metadataObject && metadataObject.modules.length === 1) {
                  expect(child.contextValue).to.equal('metadataObject');
                }
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should set contextValue to "metadataObjectMultiModule" for objects with multiple modules', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(
            fc.record({
              name: objectNameArb,
              moduleTypes: fc.array(moduleTypeArb, { minLength: 2, maxLength: 4 }).map(types => {
                // Ensure unique module types
                return Array.from(new Set(types));
              }),
            }),
            { minLength: 1, maxLength: 5 }
          ).map(objects => {
            // Ensure unique names and filter objects with at least 2 modules
            const uniqueNames = new Map<string, typeof objects[0]>();
            for (const obj of objects) {
              const lowerName = obj.name.toLowerCase();
              if (!uniqueNames.has(lowerName) && obj.moduleTypes.length >= 2) {
                uniqueNames.set(lowerName, obj);
              }
            }
            return Array.from(uniqueNames.values());
          }),
          async (configName, configVersion, objects) => {
            // Skip if no objects with multiple modules
            if (objects.length === 0) {
              return true;
            }

            let tempDir: string | null = null;

            try {
              // Create configuration with documents having multiple modules
              const metadataObjects = objects.map(obj => ({
                type: 'Document',
                dir: 'Documents',
                name: obj.name,
                modules: obj.moduleTypes,
              }));

              tempDir = await createTestConfiguration(configName, configVersion, metadataObjects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Find documents node
              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];
              const documentsNode = (rootNode.children || []).find(node => node.label === 'Документы');
              expect(documentsNode).to.not.be.undefined;

              // Property: For any object with multiple modules, contextValue should be "metadataObjectMultiModule"
              for (const child of documentsNode?.children || []) {
                const metadataObject = service.getMetadataObject(child.id);
                
                if (metadataObject && metadataObject.modules.length > 1) {
                  expect(child.contextValue).to.equal('metadataObjectMultiModule');
                }
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should set contextValue to "metadataObjectNoModule" for objects without modules', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 5 }).map(names => {
            // Ensure unique names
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
              // Create configuration with enums (typically no modules)
              const metadataObjects = objectNames.map(name => ({
                type: 'Enum',
                dir: 'Enums',
                name,
                modules: [],
              }));

              tempDir = await createTestConfiguration(configName, configVersion, metadataObjects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // Find enums node
              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];
              const enumsNode = (rootNode.children || []).find(node => node.label === 'Перечисления');
              expect(enumsNode).to.not.be.undefined;

              // Property: For any object without modules, contextValue should be "metadataObjectNoModule"
              for (const child of enumsNode?.children || []) {
                const metadataObject = service.getMetadataObject(child.id);
                
                if (metadataObject && metadataObject.modules.length === 0) {
                  expect(child.contextValue).to.equal('metadataObjectNoModule');
                }
              }

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should correctly identify module availability across different metadata types', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.record({
            singleModule: fc.record({
              name: objectNameArb,
              moduleType: moduleTypeArb,
            }),
            multiModule: fc.record({
              name: objectNameArb,
              moduleTypes: fc.array(moduleTypeArb, { minLength: 2, maxLength: 3 }).map(types => 
                Array.from(new Set(types))
              ),
            }),
            noModule: objectNameArb,
          }).map(obj => {
            // Ensure unique names across all objects
            const names = new Set<string>();
            const result = { ...obj };
            
            // Make names unique
            if (names.has(obj.singleModule.name.toLowerCase())) {
              result.singleModule.name = obj.singleModule.name + '_1';
            }
            names.add(result.singleModule.name.toLowerCase());
            
            if (names.has(obj.multiModule.name.toLowerCase())) {
              result.multiModule.name = obj.multiModule.name + '_2';
            }
            names.add(result.multiModule.name.toLowerCase());
            
            if (names.has(obj.noModule.toLowerCase())) {
              result.noModule = obj.noModule + '_3';
            }
            names.add(result.noModule.toLowerCase());
            
            // Ensure multiModule has at least 2 modules
            if (result.multiModule.moduleTypes.length < 2) {
              result.multiModule.moduleTypes = ['ObjectModule', 'ManagerModule'];
            }
            
            return result;
          }),
          async (configName, configVersion, objects) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with mixed objects
              const metadataObjects = [
                {
                  type: 'Catalog',
                  dir: 'Catalogs',
                  name: objects.singleModule.name,
                  modules: [objects.singleModule.moduleType],
                },
                {
                  type: 'Document',
                  dir: 'Documents',
                  name: objects.multiModule.name,
                  modules: objects.multiModule.moduleTypes,
                },
                {
                  type: 'Enum',
                  dir: 'Enums',
                  name: objects.noModule,
                  modules: [],
                },
              ];

              tempDir = await createTestConfiguration(configName, configVersion, metadataObjects);

              // Load configuration
              const service = new MetadataService();
              await service.loadConfiguration(tempDir);

              // Get metadata tree
              const tree = service.getMetadataTree();

              // getMetadataTree() returns [rootNode], search in rootNode.children
              const rootNode = tree[0];

              // Property: Single module object should have "metadataObject" context
              const catalogsNode = (rootNode.children || []).find(node => node.label === 'Справочники');
              const singleModuleNode = catalogsNode?.children?.find(
                child => child.label === objects.singleModule.name
              );
              expect(singleModuleNode?.contextValue).to.equal('metadataObject');

              // Property: Multi module object should have "metadataObjectMultiModule" context
              const documentsNode = (rootNode.children || []).find(node => node.label === 'Документы');
              const multiModuleNode = documentsNode?.children?.find(
                child => child.label === objects.multiModule.name
              );
              expect(multiModuleNode?.contextValue).to.equal('metadataObjectMultiModule');

              // Property: No module object should have "metadataObjectNoModule" context
              const enumsNode = (rootNode.children || []).find(node => node.label === 'Перечисления');
              const noModuleNode = enumsNode?.children?.find(
                child => child.label === objects.noModule
              );
              expect(noModuleNode?.contextValue).to.equal('metadataObjectNoModule');

            } finally {
              if (tempDir) {
                cleanupTestDirectory(tempDir);
              }
            }
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
