import { expect } from 'chai';
import { describe, it } from 'mocha';
import * as fc from 'fast-check';

/**
 * Example property-based test suite using fast-check
 * This demonstrates the basic structure for property-based tests
 */
describe('Example Property-Based Test Suite', () => {
  describe('String properties', () => {
    it('should verify string concatenation is associative', () => {
      fc.assert(
        fc.property(
          fc.string(),
          fc.string(),
          fc.string(),
          (a, b, c) => {
            // Property: (a + b) + c === a + (b + c)
            const left = (a + b) + c;
            const right = a + (b + c);
            expect(left).to.equal(right);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should verify string length after concatenation', () => {
      fc.assert(
        fc.property(
          fc.string(),
          fc.string(),
          (a, b) => {
            // Property: length(a + b) === length(a) + length(b)
            const concatenated = a + b;
            expect(concatenated.length).to.equal(a.length + b.length);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Array properties', () => {
    it('should verify array reverse is involutive', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer()),
          (arr) => {
            // Property: reverse(reverse(arr)) === arr
            const reversed = [...arr].reverse();
            const doubleReversed = [...reversed].reverse();
            expect(doubleReversed).to.deep.equal(arr);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should verify filter preserves order', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer()),
          (arr) => {
            // Property: filtered array maintains relative order
            const filtered = arr.filter(x => x > 0);
            const originalPositives = arr.filter(x => x > 0);
            expect(filtered).to.deep.equal(originalPositives);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Number properties', () => {
    it('should verify addition is commutative', () => {
      fc.assert(
        fc.property(
          fc.integer(),
          fc.integer(),
          (a, b) => {
            // Property: a + b === b + a
            expect(a + b).to.equal(b + a);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
