/**
 * Extension constants
 */

/**
 * Extension identifier
 */
export const EXTENSION_ID = '1c-tools.1c-vscode-extension';

/**
 * Extension display name
 */
export const EXTENSION_NAME = '1C Configuration Tools';

/**
 * Configuration file patterns
 */
export const CONFIG_FILE_PATTERNS = {
  CONFIGURATION: '**/Configuration.xml',
  METADATA_OBJECT: '**/*.xml',
  MODULE: '**/*.bsl',
  FORM: '**/Form.xml',
  SPREADSHEET: '**/*.mxl',
};

/**
 * View IDs
 */
export const VIEW_IDS = {
  METADATA_TREE: '1c.metadataTree',
  PROPERTIES_PALETTE: '1c.propertiesPalette',
};

/**
 * Command IDs
 */
export const COMMAND_IDS = {
  OPEN_MODULE: '1c.openModule',
  OPEN_PROPERTIES: '1c.openProperties',
  REFRESH_TREE: '1c.refreshTree',
};

/**
 * File system watcher debounce delay (ms)
 */
export const FS_WATCHER_DELAY = 500;

/**
 * Property-based test iterations
 */
export const PBT_ITERATIONS = 100;
