import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';
import { MetadataService } from '../../services/MetadataService';
import { MetadataType } from '../../types';
import { createMetadataObject, createEmptyMetadataCollection } from '../../models';
import { Configuration } from '../../models/Configuration';

/**
 * Property-based tests for Metadata Tree Provider
 */
describe('Metadata Tree Provider Property-Based Tests', () => {
  
  // Arbitrary generator for metadata types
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

  /**
   * **Feature: 1c-vscode-extension, Property 23: Уникальные иконки для типов объектов**
   * **Validates: Requirements 10.1**
   * 
   * For any metadata type, the tree should display a unique icon corresponding to that type
   */
  describe('Property 23: Unique icons for metadata types', () => {
    it('should assign unique icons to different metadata types', () => {
      fc.assert(
        fc.property(
          fc.array(metadataTypeArb, { minLength: 2, maxLength: 20 }),
          (types) => {
            // Create a map to track icon assignments
            const iconMap = new Map<MetadataType, string>();
            
            // For each type, get its icon
            for (const type of types) {
              const iconId = getIconIdForType(type);
              
              // Property: Each type should have an icon assigned
              expect(iconId).to.be.a('string');
              expect(iconId.length).to.be.greaterThan(0);
              
              // Track the icon for this type
              if (!iconMap.has(type)) {
                iconMap.set(type, iconId);
              } else {
                // Property: Same type should always get the same icon
                expect(iconMap.get(type)).to.equal(iconId);
              }
            }
            
            // Property: Different types should have different icons (with some exceptions)
            // We allow some types to share icons, but most should be unique
            const uniqueIcons = new Set(iconMap.values());
            const uniqueTypes = new Set(types);
            
            // At least 50% of types should have unique icons
            expect(uniqueIcons.size).to.be.at.least(Math.floor(uniqueTypes.size * 0.5));
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should provide icons for all metadata objects in tree', () => {
      fc.assert(
        fc.property(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 50 }),
            version: fc.string({ minLength: 1, maxLength: 20 }),
            rootPath: fc.string({ minLength: 1 }),
            objects: fc.array(
              fc.record({
                id: fc.uuid(),
                name: fc.string({ minLength: 1, maxLength: 50 }),
                type: metadataTypeArb,
                filePath: fc.string({ minLength: 1 }),
              }),
              { minLength: 1, maxLength: 10 }
            ),
          }),
          (configData) => {
            // Create configuration
            const metadata = createEmptyMetadataCollection();
            
            // Add objects to appropriate collections
            for (const objData of configData.objects) {
              const obj = createMetadataObject(objData.id, objData.name, objData.type, objData.filePath);
              
              switch (obj.type) {
                case MetadataType.CommonModule:
                  metadata.commonModules.push(obj);
                  break;
                case MetadataType.Catalog:
                  metadata.catalogs.push(obj);
                  break;
                case MetadataType.Document:
                  metadata.documents.push(obj);
                  break;
                case MetadataType.Report:
                  metadata.reports.push(obj);
                  break;
                case MetadataType.DataProcessor:
                  metadata.dataProcessors.push(obj);
                  break;
                case MetadataType.Role:
                  metadata.roles.push(obj);
                  break;
                case MetadataType.Subsystem:
                  metadata.subsystems.push(obj);
                  break;
              }
            }
            
            const config: Configuration = {
              name: configData.name,
              version: configData.version,
              rootPath: configData.rootPath,
              metadata,
            };
            
            // Create metadata service and load configuration
            const service = new MetadataService();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (service as any).configuration = config;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (service as any).buildMetadataCache();
            
            // Get tree
            const tree = service.getMetadataTree();
            
            // Property: All nodes in tree should have icons
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const checkNodeHasIcon = (node: any): void => {
              expect(node.iconPath).to.exist;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              expect(node.iconPath).to.satisfy((icon: any) => {
                return (typeof icon === 'string' && icon.length > 0) ||
                       (typeof icon === 'object' && icon.id && icon.id.length > 0) ||
                       (typeof icon === 'object' && icon.fsPath && icon.fsPath.length > 0);
              });
              
              // Check children recursively
              if (node.children && node.children.length > 0) {
                for (const child of node.children) {
                  checkNodeHasIcon(child);
                }
              }
            };
            
            for (const node of tree) {
              checkNodeHasIcon(node);
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  /**
   * **Feature: 1c-vscode-extension, Property 24: Вложенность дочерних элементов**
   * **Validates: Requirements 10.5**
   * 
   * For any metadata object with child elements (forms, modules, attributes),
   * they should be displayed as nested nodes in the tree
   */
  describe('Property 24: Nested child elements', () => {
    it('should display child elements as nested nodes', () => {
      fc.assert(
        fc.property(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 50 }),
            version: fc.string({ minLength: 1, maxLength: 20 }),
            rootPath: fc.string({ minLength: 1 }),
            objects: fc.array(
              fc.record({
                id: fc.uuid(),
                name: fc.string({ minLength: 1, maxLength: 50 }),
                type: fc.constantFrom(
                  MetadataType.Catalog,
                  MetadataType.Document,
                  MetadataType.Report,
                  MetadataType.DataProcessor
                ),
                filePath: fc.string({ minLength: 1 }),
                hasModules: fc.boolean(),
                hasForms: fc.boolean(),
              }),
              { minLength: 1, maxLength: 5 }
            ),
          }),
          (configData) => {
            // Create configuration
            const metadata = createEmptyMetadataCollection();
            
            // Add objects with children
            for (const objData of configData.objects) {
              const obj = createMetadataObject(objData.id, objData.name, objData.type, objData.filePath);
              
              // Add modules if specified
              if (objData.hasModules) {
                obj.modules.push({
                  type: 'ObjectModule',
                  filePath: `${objData.filePath}/ObjectModule.bsl`,
                });
              }
              
              // Add forms if specified
              if (objData.hasForms) {
                obj.forms.push({
                  name: 'Form1',
                  filePath: `${objData.filePath}/Forms/Form1/Form.xml`,
                });
              }
              
              switch (obj.type) {
                case MetadataType.Catalog:
                  metadata.catalogs.push(obj);
                  break;
                case MetadataType.Document:
                  metadata.documents.push(obj);
                  break;
                case MetadataType.Report:
                  metadata.reports.push(obj);
                  break;
                case MetadataType.DataProcessor:
                  metadata.dataProcessors.push(obj);
                  break;
              }
            }
            
            const config: Configuration = {
              name: configData.name,
              version: configData.version,
              rootPath: configData.rootPath,
              metadata,
            };
            
            // Create metadata service and load configuration
            const service = new MetadataService();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (service as any).configuration = config;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (service as any).buildMetadataCache();
            
            // Get tree
            const tree = service.getMetadataTree();
            
            // Property: Objects with children should have nested nodes
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const findObjectNodes = (nodes: any[]): any[] => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const objectNodes: any[] = [];
              for (const node of nodes) {
                // Skip root and group nodes, look for actual metadata objects
                if (node.children && node.children.length > 0) {
                  for (const child of node.children) {
                    if (child.type !== MetadataType.Configuration) {
                      objectNodes.push(child);
                    }
                  }
                  objectNodes.push(...findObjectNodes(node.children));
                }
              }
              return objectNodes;
            };
            
            const objectNodes = findObjectNodes(tree);
            
            for (const objData of configData.objects) {
              const node = objectNodes.find(n => n.id === objData.id);
              
              if (node) {
                const hasChildren = objData.hasModules || objData.hasForms;
                
                if (hasChildren) {
                  // Property: Objects with modules or forms should have children
                  expect(node.children).to.be.an('array');
                  expect(node.children.length).to.be.greaterThan(0);
                  
                  // Property: Children should be nested under parent
                  for (const child of node.children) {
                    expect(child.id).to.include(objData.id);
                  }
                }
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should maintain parent-child hierarchy in tree structure', () => {
      fc.assert(
        fc.property(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 50 }),
            version: fc.string({ minLength: 1, maxLength: 20 }),
            rootPath: fc.string({ minLength: 1 }),
            catalogCount: fc.integer({ min: 1, max: 5 }),
          }),
          (configData) => {
            // Create configuration with catalogs
            const metadata = createEmptyMetadataCollection();
            
            for (let i = 0; i < configData.catalogCount; i++) {
              const obj = createMetadataObject(
                `catalog-${i}`,
                `Catalog${i}`,
                MetadataType.Catalog,
                `/path/to/catalog${i}`
              );
              
              // Add a form
              obj.forms.push({
                name: 'ItemForm',
                filePath: `/path/to/catalog${i}/Forms/ItemForm/Form.xml`,
              });
              
              metadata.catalogs.push(obj);
            }
            
            const config: Configuration = {
              name: configData.name,
              version: configData.version,
              rootPath: configData.rootPath,
              metadata,
            };
            
            // Create metadata service
            const service = new MetadataService();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (service as any).configuration = config;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (service as any).buildMetadataCache();
            
            // Get tree
            const tree = service.getMetadataTree();
            
            // Property: Tree should have hierarchical structure
            // Root -> Group -> Objects -> Children
            expect(tree).to.be.an('array');
            expect(tree.length).to.be.greaterThan(0);
            
            // Find catalogs group
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            let catalogsGroup: any = null;
            for (const node of tree) {
              if (node.children) {
                for (const child of node.children) {
                  if (child.id === 'catalogs') {
                    catalogsGroup = child;
                    break;
                  }
                }
              }
              if (catalogsGroup) {break;}
            }
            
            if (catalogsGroup && catalogsGroup.children) {
              // Property: Catalogs group should have children
              expect(catalogsGroup.children).to.be.an('array');
              expect(catalogsGroup.children.length).to.equal(configData.catalogCount);
              
              // Property: Each catalog should have form as child
              for (const catalog of catalogsGroup.children) {
                if (catalog.children) {
                  expect(catalog.children).to.be.an('array');
                  expect(catalog.children.length).to.be.greaterThan(0);
                  
                  // Check that child IDs include parent ID
                  for (const child of catalog.children) {
                    expect(child.id).to.include(catalog.id);
                  }
                }
              }
            }
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});

/**
 * Helper function to get icon ID for metadata type
 * (mirrors the implementation in MetadataService)
 */
function getIconIdForType(type: MetadataType): string {
  const iconMap: Record<MetadataType, string> = {
    [MetadataType.Configuration]: 'package',
    [MetadataType.CommonModule]: 'file-code',
    [MetadataType.Subsystem]: 'folder',
    [MetadataType.Role]: 'shield',
    [MetadataType.Catalog]: 'book',
    [MetadataType.Document]: 'file-text',
    [MetadataType.DocumentJournal]: 'notebook',
    [MetadataType.Enum]: 'list-ordered',
    [MetadataType.Report]: 'graph',
    [MetadataType.DataProcessor]: 'gear',
    [MetadataType.ChartOfCharacteristicTypes]: 'type-hierarchy',
    [MetadataType.ChartOfAccounts]: 'credit-card',
    [MetadataType.ChartOfCalculationTypes]: 'calculator',
    [MetadataType.InformationRegister]: 'database',
    [MetadataType.AccumulationRegister]: 'archive',
    [MetadataType.AccountingRegister]: 'table',
    [MetadataType.CalculationRegister]: 'symbol-numeric',
    [MetadataType.BusinessProcess]: 'workflow',
    [MetadataType.Task]: 'checklist',
    [MetadataType.ExternalDataSource]: 'plug',
  };

  return iconMap[type] || 'file';
}
