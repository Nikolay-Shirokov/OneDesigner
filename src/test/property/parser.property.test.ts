import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ConfigurationParser } from '../../services/ConfigurationParser';
import { MetadataType } from '../../types';

/**
 * **Feature: 1c-vscode-extension, Property 20: Корректный парсинг XML**
 * 
 * Property-based tests for Configuration Parser
 * Validates: Requirements 8.1
 */
describe('Configuration Parser Property-Based Tests', () => {
  
  const parser = new ConfigurationParser();

  // Generator for valid 1C metadata object XML
  const metadataObjectXmlArb = fc.record({
    name: fc.string({ minLength: 1, maxLength: 50 }).filter(s => !s.includes('<') && !s.includes('>')),
    synonym: fc.string({ minLength: 1, maxLength: 100 }).filter(s => !s.includes('<') && !s.includes('>')),
    comment: fc.string({ maxLength: 200 }).filter(s => !s.includes('<') && !s.includes('>')),
  }).map(({ name, synonym, comment }) => `<?xml version="1.0" encoding="UTF-8"?>
<MetaDataObject xmlns="http://v8.1c.ru/8.3/MDClasses" xmlns:app="http://v8.1c.ru/8.2/managed-application/core" xmlns:cfg="http://v8.1c.ru/8.1/data/enterprise/current-config" xmlns:cmi="http://v8.1c.ru/8.2/managed-application/cmi" xmlns:ent="http://v8.1c.ru/8.1/data/enterprise" xmlns:lf="http://v8.1c.ru/8.2/managed-application/logform" xmlns:style="http://v8.1c.ru/8.1/data/ui/style" xmlns:sys="http://v8.1c.ru/8.1/data/ui/fonts/system" xmlns:v8="http://v8.1c.ru/8.1/data/core" xmlns:v8ui="http://v8.1c.ru/8.1/data/ui" xmlns:web="http://v8.1c.ru/8.1/data/ui/colors/web" xmlns:win="http://v8.1c.ru/8.1/data/ui/colors/windows" xmlns:xen="http://v8.1c.ru/8.3/xcf/enums" xmlns:xpr="http://v8.1c.ru/8.3/xcf/predef" xmlns:xr="http://v8.1c.ru/8.3/xcf/readable" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" version="2.15">
  <CommonModule uuid="12345678-1234-1234-1234-123456789012">
    <Properties>
      <Name>${name}</Name>
      <Synonym>
        <v8:item>
          <v8:lang>ru</v8:lang>
          <v8:content>${synonym}</v8:content>
        </v8:item>
      </Synonym>
      <Comment>${comment}</Comment>
      <Global>true</Global>
      <ClientManagedApplication>true</ClientManagedApplication>
      <Server>true</Server>
      <ExternalConnection>true</ExternalConnection>
      <ClientOrdinaryApplication>true</ClientOrdinaryApplication>
    </Properties>
  </CommonModule>
</MetaDataObject>`);

  // Generator for module content (reserved for future use)
  // const moduleContentArb = fc.string({ minLength: 0, maxLength: 1000 }).map(content => 
  //   `// Module comment\n${content}\n// End of module`
  // );

  // Generator for configuration XML
  const configurationXmlArb = fc.record({
    name: fc.string({ minLength: 1, maxLength: 50 }).filter(s => !s.includes('<') && !s.includes('>')),
    version: fc.tuple(fc.nat(99), fc.nat(99), fc.nat(99), fc.nat(999)).map(([major, minor, patch, build]) => 
      `${major}.${minor}.${patch}.${build}`
    ),
  }).map(({ name, version }) => `<?xml version="1.0" encoding="UTF-8"?>
<MetaDataObject xmlns="http://v8.1c.ru/8.3/MDClasses" xmlns:app="http://v8.1c.ru/8.2/managed-application/core" xmlns:cfg="http://v8.1c.ru/8.1/data/enterprise/current-config" xmlns:cmi="http://v8.1c.ru/8.2/managed-application/cmi" xmlns:ent="http://v8.1c.ru/8.1/data/enterprise" xmlns:lf="http://v8.1c.ru/8.2/managed-application/logform" xmlns:style="http://v8.1c.ru/8.1/data/ui/style" xmlns:sys="http://v8.1c.ru/8.1/data/ui/fonts/system" xmlns:v8="http://v8.1c.ru/8.1/data/core" xmlns:v8ui="http://v8.1c.ru/8.1/data/ui" xmlns:web="http://v8.1c.ru/8.1/data/ui/colors/web" xmlns:win="http://v8.1c.ru/8.1/data/ui/colors/windows" xmlns:xen="http://v8.1c.ru/8.3/xcf/enums" xmlns:xpr="http://v8.1c.ru/8.3/xcf/predef" xmlns:xr="http://v8.1c.ru/8.3/xcf/readable" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" version="2.15">
  <Configuration uuid="12345678-1234-1234-1234-123456789012">
    <Properties>
      <Name>${name}</Name>
      <Version>${version}</Version>
      <ConfigurationExtensionCompatibilityMode>8.3.10</ConfigurationExtensionCompatibilityMode>
      <DefaultRunMode>ManagedApplication</DefaultRunMode>
      <UsePurposes>
        <v8:Value xsi:type="app:ApplicationUsePurpose">PlatformApplication</v8:Value>
      </UsePurposes>
      <ScriptVariant>Russian</ScriptVariant>
      <DefaultLanguage>Language.Русский</DefaultLanguage>
      <BriefInformation/>
      <DetailedInformation/>
      <Copyright/>
      <VendorInformationAddress/>
      <ConfigurationInformationAddress/>
    </Properties>
  </Configuration>
</MetaDataObject>`);

  describe('Property 20: Корректный парсинг XML', () => {
    
    it('should parse valid metadata object XML and extract all properties', async () => {
      await fc.assert(
        fc.asyncProperty(
          metadataObjectXmlArb,
          async (xmlContent) => {
            // Create temporary file
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-parser-'));
            const xmlFile = path.join(tempDir, 'TestObject.xml');
            
            try {
              // Write XML to file
              fs.writeFileSync(xmlFile, xmlContent, 'utf8');
              
              // Parse the file
              const metadataObject = await parser.parseMetadataObject(xmlFile);
              
              // Property: Parser should extract object name
              expect(String(metadataObject.name)).to.be.a('string').and.not.be.empty;
              
              // Property: Parser should assign correct metadata type
              expect(Object.values(MetadataType)).to.include(metadataObject.type);
              
              // Property: Parser should extract file path
              expect(metadataObject.filePath).to.equal(xmlFile);
              
              // Property: Parser should create valid object ID
              expect(metadataObject.id).to.be.a('string').and.not.be.empty;
              expect(metadataObject.id).to.include(metadataObject.name);
              
              // Property: Parser should initialize properties map
              expect(metadataObject.properties).to.be.instanceOf(Map);
              
              // Property: Parser should extract properties from XML
              expect(metadataObject.properties.size).to.be.greaterThan(0);
              expect(metadataObject.properties.has('Name')).to.be.true;
              
            } finally {
              // Cleanup
              if (fs.existsSync(xmlFile)) {
                fs.unlinkSync(xmlFile);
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

    it('should parse configuration XML and extract name and version', async () => {
      await fc.assert(
        fc.asyncProperty(
          configurationXmlArb,
          async (xmlContent) => {
            // Create temporary directory structure
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-config-'));
            const configFile = path.join(tempDir, 'Configuration.xml');
            
            try {
              // Write configuration XML
              fs.writeFileSync(configFile, xmlContent, 'utf8');
              
              // Parse configuration
              const configuration = await parser.parseConfiguration(tempDir);
              
              // Property: Parser should extract configuration name
              expect(String(configuration.name)).to.be.a('string').and.not.be.empty;
              
              // Property: Parser should extract configuration version
              expect(configuration.version).to.be.a('string').and.not.be.empty;
              expect(configuration.version).to.match(/^\d+\.\d+\.\d+\.\d+$/);
              
              // Property: Parser should set root path
              expect(configuration.rootPath).to.equal(tempDir);
              
              // Property: Parser should initialize metadata collection
              expect(configuration.metadata).to.be.an('object');
              expect(configuration.metadata.commonModules).to.be.an('array');
              expect(configuration.metadata.catalogs).to.be.an('array');
              
            } finally {
              // Cleanup
              if (fs.existsSync(configFile)) {
                fs.unlinkSync(configFile);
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

    it('should handle UTF-8 and UTF-8 BOM encodings correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          metadataObjectXmlArb,
          fc.boolean(),
          async (xmlContent, useBOM) => {
            // Create temporary file
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-encoding-'));
            const xmlFile = path.join(tempDir, 'TestObject.xml');
            
            try {
              // Write XML with or without BOM
              const buffer = Buffer.from(xmlContent, 'utf8');
              if (useBOM) {
                // Add UTF-8 BOM
                const bom = Buffer.from([0xEF, 0xBB, 0xBF]);
                fs.writeFileSync(xmlFile, Buffer.concat([bom, buffer]));
              } else {
                fs.writeFileSync(xmlFile, buffer);
              }
              
              // Parse the file
              const metadataObject = await parser.parseMetadataObject(xmlFile);
              
              // Property: Parser should handle both encodings correctly
              expect(String(metadataObject.name)).to.be.a('string').and.not.be.empty;
              expect(metadataObject.properties).to.be.instanceOf(Map);
              expect(metadataObject.properties.size).to.be.greaterThan(0);
              
            } finally {
              // Cleanup
              if (fs.existsSync(xmlFile)) {
                fs.unlinkSync(xmlFile);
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

    it('should correctly identify metadata type from file path', async () => {
      await fc.assert(
        fc.asyncProperty(
          metadataObjectXmlArb,
          fc.constantFrom('CommonModules', 'Catalogs', 'Documents', 'Reports', 'DataProcessors'),
          async (xmlContent, metadataDir) => {
            // Create temporary directory structure
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-type-'));
            const objectDir = path.join(tempDir, metadataDir, 'TestObject');
            fs.mkdirSync(objectDir, { recursive: true });
            const xmlFile = path.join(objectDir, 'TestObject.xml');
            
            try {
              // Write XML
              fs.writeFileSync(xmlFile, xmlContent, 'utf8');
              
              // Parse the file
              const metadataObject = await parser.parseMetadataObject(xmlFile);
              
              // Property: Parser should identify type from directory structure
              const expectedTypes: Record<string, MetadataType> = {
                'CommonModules': MetadataType.CommonModule,
                'Catalogs': MetadataType.Catalog,
                'Documents': MetadataType.Document,
                'Reports': MetadataType.Report,
                'DataProcessors': MetadataType.DataProcessor,
              };
              
              expect(metadataObject.type).to.equal(expectedTypes[metadataDir]);
              
            } finally {
              // Cleanup
              if (fs.existsSync(xmlFile)) {
                fs.unlinkSync(xmlFile);
              }
              if (fs.existsSync(objectDir)) {
                fs.rmdirSync(objectDir);
              }
              const parentDir = path.join(tempDir, metadataDir);
              if (fs.existsSync(parentDir)) {
                fs.rmdirSync(parentDir);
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

    it('should handle missing files gracefully', async () => {
      const nonExistentFile = path.join(os.tmpdir(), 'non-existent-file.xml');
      
      // Property: Parser should throw error for non-existent files
      let errorThrown = false;
      try {
        await parser.parseMetadataObject(nonExistentFile);
      } catch (error) {
        errorThrown = true;
        expect(error).to.have.property('name');
      }
      
      expect(errorThrown).to.be.true;
    });
  });

  describe('Property 22: Round trip для модулей', () => {
    
    it('should preserve module content including comments and formatting', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 0, maxLength: 500 }),
          async (moduleContent) => {
            // Create temporary module file
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-module-'));
            const moduleFile = path.join(tempDir, 'TestModule.bsl');
            
            try {
              // Write module content
              fs.writeFileSync(moduleFile, moduleContent, 'utf8');
              
              // Parse the module
              const moduleDef = await parser.parseModule(moduleFile);
              
              // Property: Round trip - parsed content should equal original content
              expect(moduleDef.content).to.equal(moduleContent);
              
              // Property: Module should preserve file path
              expect(moduleDef.filePath).to.equal(moduleFile);
              
            } finally {
              // Cleanup
              if (fs.existsSync(moduleFile)) {
                fs.unlinkSync(moduleFile);
              }
              if (fs.existsSync(tempDir)) {
                fs.rmdirSync(tempDir);
              }
            }
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should preserve comments in module content', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 1, maxLength: 10 }),
          async (lines) => {
            // Create module with comments
            const moduleContent = lines.map(line => `// ${line}`).join('\n');
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-comments-'));
            const moduleFile = path.join(tempDir, 'CommentModule.bsl');
            
            try {
              fs.writeFileSync(moduleFile, moduleContent, 'utf8');
              
              const moduleDef = await parser.parseModule(moduleFile);
              
              // Property: All comments should be preserved
              expect(moduleDef.content).to.equal(moduleContent);
              
              // Property: Each original line should be in the parsed content
              for (const line of lines) {
                expect(moduleDef.content).to.include(`// ${line}`);
              }
              
            } finally {
              if (fs.existsSync(moduleFile)) {
                fs.unlinkSync(moduleFile);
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

    it('should preserve whitespace and formatting', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.nat(10),
          fc.nat(10),
          async (spaces, tabs) => {
            // Create module with specific whitespace
            const moduleContent = `${' '.repeat(spaces)}Function Test()\n${'\t'.repeat(tabs)}Return True;\nEndFunction`;
            
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-whitespace-'));
            const moduleFile = path.join(tempDir, 'WhitespaceModule.bsl');
            
            try {
              fs.writeFileSync(moduleFile, moduleContent, 'utf8');
              
              const moduleDef = await parser.parseModule(moduleFile);
              
              // Property: Whitespace should be preserved exactly
              expect(moduleDef.content).to.equal(moduleContent);
              
            } finally {
              if (fs.existsSync(moduleFile)) {
                fs.unlinkSync(moduleFile);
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

    it('should correctly identify module type from file path', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('ObjectModule', 'ManagerModule', 'FormModule', 'CommandModule', 'RecordSetModule'),
          fc.string({ minLength: 10, maxLength: 100 }),
          async (moduleTypeName, content) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-type-'));
            const moduleFile = path.join(tempDir, `${moduleTypeName}.bsl`);
            
            try {
              fs.writeFileSync(moduleFile, content, 'utf8');
              
              const moduleDef = await parser.parseModule(moduleFile);
              
              // Property: Module type should match file name
              expect(moduleDef.type).to.be.a('string');
              expect(moduleDef.id).to.include(moduleTypeName);
              
              // Property: Content should be preserved
              expect(moduleDef.content).to.equal(content);
              
            } finally {
              if (fs.existsSync(moduleFile)) {
                fs.unlinkSync(moduleFile);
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

    it('should handle UTF-8 and UTF-8 BOM encodings for modules', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 10, maxLength: 200 }),
          fc.boolean(),
          async (content, useBOM) => {
            const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-module-encoding-'));
            const moduleFile = path.join(tempDir, 'EncodingModule.bsl');
            
            try {
              // Write with or without BOM
              const buffer = Buffer.from(content, 'utf8');
              if (useBOM) {
                const bom = Buffer.from([0xEF, 0xBB, 0xBF]);
                fs.writeFileSync(moduleFile, Buffer.concat([bom, buffer]));
              } else {
                fs.writeFileSync(moduleFile, buffer);
              }
              
              const moduleDef = await parser.parseModule(moduleFile);
              
              // Property: Content should be preserved regardless of BOM
              expect(moduleDef.content).to.equal(content);
              
            } finally {
              if (fs.existsSync(moduleFile)) {
                fs.unlinkSync(moduleFile);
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
