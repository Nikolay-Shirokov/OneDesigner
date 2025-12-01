# Test Structure

This directory contains all tests for the 1C Configuration Tools extension.

## Test Types

### Unit Tests (`unit/`)
Unit tests verify specific functionality of individual components using Mocha and Chai.

- Located in `src/test/unit/`
- Use `.test.ts` suffix
- Focus on testing isolated functions and classes
- Example: `example.test.ts`

### Property-Based Tests (`property/`)
Property-based tests verify universal properties across many generated inputs using fast-check.

- Located in `src/test/property/`
- Use `.property.test.ts` suffix
- Test properties that should hold for all valid inputs
- Run 100+ iterations per property
- Example: `example.property.test.ts`

### Integration Tests (`suite/`)
Integration tests verify the extension works correctly within VS Code using @vscode/test-electron.

- Located in `src/test/suite/`
- Test extension activation and VS Code API integration
- Run in actual VS Code environment

## Running Tests

```bash
# Run all tests
npm test

# Compile tests
npm run compile-tests

# Watch mode for tests
npm run watch-tests
```

## Writing Tests

### Unit Test Example
```typescript
import { expect } from 'chai';
import { describe, it } from 'mocha';

describe('MyComponent', () => {
  it('should do something', () => {
    const result = myFunction();
    expect(result).to.equal(expectedValue);
  });
});
```

### Property-Based Test Example
```typescript
import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';

describe('MyComponent Properties', () => {
  it('should verify some property', () => {
    fc.assert(
      fc.property(
        fc.string(),
        (input) => {
          const result = myFunction(input);
          expect(result).to.satisfy(someCondition);
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

## Test Guidelines

1. Write both unit tests and property-based tests for comprehensive coverage
2. Unit tests verify specific examples and edge cases
3. Property tests verify universal properties across all inputs
4. Each property-based test should run at least 100 iterations
5. Tag property tests with comments referencing design document properties
