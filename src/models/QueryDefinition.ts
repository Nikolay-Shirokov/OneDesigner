/**
 * Query Definition Model
 * Represents a 1C query structure
 */

/**
 * Query table reference
 */
export interface QueryTable {
  name: string;
  alias: string;
  metadataType: string;
}

/**
 * Query field reference
 */
export interface QueryField {
  tableName: string;
  fieldName: string;
  alias?: string;
}

/**
 * Query join definition
 */
export interface QueryJoin {
  type: 'INNER' | 'LEFT' | 'RIGHT' | 'FULL';
  table: QueryTable;
  condition: string;
}

/**
 * Query condition
 */
export interface QueryCondition {
  field: string;
  operator: string;
  value: string;
}

/**
 * Query definition
 */
export interface QueryDefinition {
  tables: QueryTable[];
  fields: QueryField[];
  joins: QueryJoin[];
  conditions: QueryCondition[];
  groupBy: string[];
  orderBy: { field: string; direction: 'ASC' | 'DESC' }[];
}

/**
 * Available metadata for query building
 */
export interface QueryMetadata {
  tables: QueryTableMetadata[];
}

/**
 * Table metadata for query builder
 */
export interface QueryTableMetadata {
  name: string;
  displayName: string;
  type: string;
  fields: QueryFieldMetadata[];
}

/**
 * Field metadata for query builder
 */
export interface QueryFieldMetadata {
  name: string;
  displayName: string;
  type: string;
}
