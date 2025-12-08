import * as path from 'path';
import Mocha from 'mocha';
import { glob } from 'glob';
import { initializeIconProvider } from '../../utils/iconProvider';

export async function run(): Promise<void> {
  // Initialize icon provider for tests
  // Use the extension root path (3 levels up from this file: test/suite/index.ts -> test -> src -> root)
  const extensionPath = path.resolve(__dirname, '../../..');
  initializeIconProvider(extensionPath);

  // Create the mocha test
  const mocha = new Mocha({
    ui: 'bdd',
    color: true,
    timeout: 10000
  });

  const testsRoot = path.resolve(__dirname, '..');

  return new Promise((resolve, reject) => {
    glob('**/**.test.js', { cwd: testsRoot })
      .then((files) => {
        // Add files to the test suite
        files.forEach(f => mocha.addFile(path.resolve(testsRoot, f)));

        try {
          // Run the mocha test
          mocha.run(failures => {
            if (failures > 0) {
              reject(new Error(`${failures} tests failed.`));
            } else {
              resolve();
            }
          });
        } catch (err) {
          console.error(err);
          reject(err);
        }
      })
      .catch((err) => {
        reject(err);
      });
  });
}
