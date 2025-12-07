import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { QueryBuilderProvider } from '../../providers/QueryBuilderProvider';
import { MetadataService } from '../../services/MetadataService';
import { MetadataType } from '../../types';
import * as vscode from 'vscode';

/**
 * **Feature: 1c-vscode-extension, Property 16: Доступность метаданных в конструкторе запросов**
 * **Feature: 1c-vscode-extension, Property 17: Генерация текста запроса**
 * 
 * Property-based tests for Query Builder
 * Validates: Requirements 7.2, 7.3
 */
describe('Query Builder Property-Based Tests', () => {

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
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-query-builder-'));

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

  describe('Property 16: Доступность метаданных в конструкторе запросов', () => {

    it('should make all queryable metadata types available in query builder', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.record({
            catalogs: fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
            documents: fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
            informationRegisters: fc.array(objectNameArb, { minLength: 1, maxLength: 3 }),
          }).map(obj => {
            // Ensure unique names within each type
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
              informationRegisters: makeUnique(obj.informationRegisters),
            };
          }),
          async (configName, configVersion, objectsByType) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with queryable metadata types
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
                ...objectsByType.informationRegisters.map(name => ({
                  type: 'InformationRegister',
                  dir: 'InformationRegisters',
                  name,
                })),
              ];

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Extract metadata using private method (access via type assertion)
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const metadata = (queryBuilder as any).extractMetadata();

              // Property: All queryable metadata objects should be available
              const totalExpectedTables = objectsByType.catalogs.length + 
                                          objectsByType.documents.length + 
                                          objectsByType.informationRegisters.length;

              expect(metadata.tables).to.be.an('array');
              expect(metadata.tables.length).to.equal(totalExpectedTables);

              // Property: Each created object should appear in metadata
              const tableNames = metadata.tables.map((t: { name: string }) => t.name);
              
              for (const name of objectsByType.catalogs) {
                expect(tableNames).to.include(name);
              }
              for (const name of objectsByType.documents) {
                expect(tableNames).to.include(name);
              }
              for (const name of objectsByType.informationRegisters) {
                expect(tableNames).to.include(name);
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

    it('should include fields for each available table', async () => {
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
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Extract metadata
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const metadata = (queryBuilder as any).extractMetadata();

              // Property: Each table should have at least one field (Ref)
              for (const table of metadata.tables) {
                expect(table.fields).to.be.an('array');
                expect(table.fields.length).to.be.greaterThan(0);
                
                // Property: Standard Ref field should always be present
                const refField = table.fields.find((f: { name: string }) => f.name === 'Ref');
                expect(refField).to.not.be.undefined;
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

    it('should only include queryable metadata types', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.record({
            catalogs: fc.array(objectNameArb, { minLength: 1, maxLength: 2 }),
            commonModules: fc.array(objectNameArb, { minLength: 1, maxLength: 2 }),
            reports: fc.array(objectNameArb, { minLength: 1, maxLength: 2 }),
          }).map(obj => {
            // Ensure unique names within each type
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
              commonModules: makeUnique(obj.commonModules),
              reports: makeUnique(obj.reports),
            };
          }),
          async (configName, configVersion, objectsByType) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with both queryable and non-queryable types
              const objects = [
                ...objectsByType.catalogs.map(name => ({
                  type: 'Catalog',
                  dir: 'Catalogs',
                  name,
                })),
                ...objectsByType.commonModules.map(name => ({
                  type: 'CommonModule',
                  dir: 'CommonModules',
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
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Extract metadata
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const metadata = (queryBuilder as any).extractMetadata();

              // Property: Only catalogs should be in metadata (queryable type)
              // Common modules and reports are not queryable
              expect(metadata.tables.length).to.equal(objectsByType.catalogs.length);

              // Property: No common modules or reports should appear
              const tableNames = metadata.tables.map((t: { name: string }) => t.name);
              
              for (const name of objectsByType.commonModules) {
                expect(tableNames).to.not.include(name);
              }
              for (const name of objectsByType.reports) {
                expect(tableNames).to.not.include(name);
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
  });

  describe('Property 17: Генерация текста запроса', () => {

    it('should generate valid 1C query text with SELECT and FROM clauses', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.array(objectNameArb, { minLength: 1, maxLength: 3 }).map(names => {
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
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Create a query with a table
              const catalogName = catalogNames[0];
              const query = {
                tables: [{
                  name: catalogName,
                  alias: catalogName,
                  metadataType: MetadataType.Catalog,
                }],
                fields: [{
                  tableName: catalogName,
                  fieldName: 'Ref',
                }],
                joins: [],
                conditions: [],
                groupBy: [],
                orderBy: [],
              };

              // Generate query text
              const queryText = queryBuilder.generateQueryText(query);

              // Property: Query text should contain SELECT clause
              expect(queryText).to.include('ВЫБРАТЬ');

              // Property: Query text should contain FROM clause
              expect(queryText).to.include('ИЗ');

              // Property: Query text should contain table name
              expect(queryText).to.include(catalogName);

              // Property: Query text should contain field reference
              expect(queryText).to.include(`${catalogName}.Ref`);

              // Property: Query text should use correct table type (Справочник)
              expect(queryText).to.include('Справочник');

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

    it('should generate query text with all selected fields', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          objectNameArb,
          fc.array(fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/), { minLength: 1, maxLength: 5 }),
          async (configName, configVersion, catalogName, fieldNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with a catalog
              const objects = [{
                type: 'Catalog',
                dir: 'Catalogs',
                name: catalogName,
              }];

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Create a query with multiple fields
              const query = {
                tables: [{
                  name: catalogName,
                  alias: catalogName,
                  metadataType: MetadataType.Catalog,
                }],
                fields: fieldNames.map(fieldName => ({
                  tableName: catalogName,
                  fieldName,
                })),
                joins: [],
                conditions: [],
                groupBy: [],
                orderBy: [],
              };

              // Generate query text
              const queryText = queryBuilder.generateQueryText(query);

              // Property: Query text should contain all field references
              for (const fieldName of fieldNames) {
                expect(queryText).to.include(`${catalogName}.${fieldName}`);
              }

              // Property: Fields should be comma-separated (except last one)
              const selectSection = queryText.split('ИЗ')[0];
              const commaCount = (selectSection.match(/,/g) || []).length;
              expect(commaCount).to.equal(fieldNames.length - 1);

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

    it('should generate query text with correct metadata type names', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          fc.record({
            catalog: objectNameArb,
            document: objectNameArb,
            informationRegister: objectNameArb,
          }).map(obj => {
            // Ensure unique names
            const names = [obj.catalog, obj.document, obj.informationRegister];
            const uniqueNames = new Map<string, string>();
            for (const name of names) {
              const lowerName = name.toLowerCase();
              if (!uniqueNames.has(lowerName)) {
                uniqueNames.set(lowerName, name);
              }
            }
            const uniqueArray = Array.from(uniqueNames.values());
            return {
              catalog: uniqueArray[0] || obj.catalog,
              document: uniqueArray[1] || obj.document + '1',
              informationRegister: uniqueArray[2] || obj.informationRegister + '2',
            };
          }),
          async (configName, configVersion, objectNames) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with different metadata types
              const objects = [
                {
                  type: 'Catalog',
                  dir: 'Catalogs',
                  name: objectNames.catalog,
                },
                {
                  type: 'Document',
                  dir: 'Documents',
                  name: objectNames.document,
                },
                {
                  type: 'InformationRegister',
                  dir: 'InformationRegisters',
                  name: objectNames.informationRegister,
                },
              ];

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Test catalog query
              const catalogQuery = {
                tables: [{
                  name: objectNames.catalog,
                  alias: objectNames.catalog,
                  metadataType: MetadataType.Catalog,
                }],
                fields: [],
                joins: [],
                conditions: [],
                groupBy: [],
                orderBy: [],
              };

              const catalogQueryText = queryBuilder.generateQueryText(catalogQuery);
              // Property: Catalog should use "Справочник" type name
              expect(catalogQueryText).to.include('Справочник');

              // Test document query
              const documentQuery = {
                tables: [{
                  name: objectNames.document,
                  alias: objectNames.document,
                  metadataType: MetadataType.Document,
                }],
                fields: [],
                joins: [],
                conditions: [],
                groupBy: [],
                orderBy: [],
              };

              const documentQueryText = queryBuilder.generateQueryText(documentQuery);
              // Property: Document should use "Документ" type name
              expect(documentQueryText).to.include('Документ');

              // Test information register query
              const registerQuery = {
                tables: [{
                  name: objectNames.informationRegister,
                  alias: objectNames.informationRegister,
                  metadataType: MetadataType.InformationRegister,
                }],
                fields: [],
                joins: [],
                conditions: [],
                groupBy: [],
                orderBy: [],
              };

              const registerQueryText = queryBuilder.generateQueryText(registerQuery);
              // Property: Information register should use "РегистрСведений" type name
              expect(registerQueryText).to.include('РегистрСведений');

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

    it('should generate query text with WHERE clause when conditions exist', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          objectNameArb,
          fc.array(
            fc.record({
              field: fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/),
              operator: fc.constantFrom('=', '>', '<', '>=', '<=', '<>'),
              value: fc.oneof(
                fc.integer().map(n => String(n)),
                fc.stringMatching(/^[a-zA-Z0-9_]{1,20}$/).map(s => `"${s}"`)
              ),
            }),
            { minLength: 1, maxLength: 3 }
          ),
          async (configName, configVersion, catalogName, conditions) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with a catalog
              const objects = [{
                type: 'Catalog',
                dir: 'Catalogs',
                name: catalogName,
              }];

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Create a query with conditions
              const query = {
                tables: [{
                  name: catalogName,
                  alias: catalogName,
                  metadataType: MetadataType.Catalog,
                }],
                fields: [],
                joins: [],
                conditions: conditions.map(c => ({
                  field: c.field,
                  operator: c.operator,
                  value: c.value,
                })),
                groupBy: [],
                orderBy: [],
              };

              // Generate query text
              const queryText = queryBuilder.generateQueryText(query);

              // Property: Query text should contain WHERE clause
              expect(queryText).to.include('ГДЕ');

              // Property: Query text should contain all conditions
              for (const condition of conditions) {
                expect(queryText).to.include(condition.field);
                expect(queryText).to.include(condition.operator);
                expect(queryText).to.include(condition.value);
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

    it('should generate query text with ORDER BY clause when specified', async () => {
      await fc.assert(
        fc.asyncProperty(
          configNameArb,
          configVersionArb,
          objectNameArb,
          fc.array(
            fc.record({
              field: fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9_]{0,29}$/),
              direction: fc.constantFrom('ASC', 'DESC') as fc.Arbitrary<'ASC' | 'DESC'>,
            }),
            { minLength: 1, maxLength: 3 }
          ),
          async (configName, configVersion, catalogName, orderBy) => {
            let tempDir: string | null = null;

            try {
              // Create configuration with a catalog
              const objects = [{
                type: 'Catalog',
                dir: 'Catalogs',
                name: catalogName,
              }];

              tempDir = await createTestConfiguration(configName, configVersion, objects);

              // Load configuration
              const metadataService = new MetadataService();
              await metadataService.loadConfiguration(tempDir);

              // Create query builder provider
              const extensionUri = vscode.Uri.file(tempDir);
              const queryBuilder = new QueryBuilderProvider(extensionUri, metadataService);

              // Create a query with ORDER BY
              const query = {
                tables: [{
                  name: catalogName,
                  alias: catalogName,
                  metadataType: MetadataType.Catalog,
                }],
                fields: [],
                joins: [],
                conditions: [],
                groupBy: [],
                orderBy,
              };

              // Generate query text
              const queryText = queryBuilder.generateQueryText(query);

              // Property: Query text should contain ORDER BY clause
              expect(queryText).to.include('УПОРЯДОЧИТЬ ПО');

              // Property: Query text should contain all order by fields
              for (const order of orderBy) {
                expect(queryText).to.include(order.field);
                // Check for Russian direction keywords
                if (order.direction === 'ASC') {
                  expect(queryText).to.include('ВОЗР');
                } else {
                  expect(queryText).to.include('УБЫВ');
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
  });
});
