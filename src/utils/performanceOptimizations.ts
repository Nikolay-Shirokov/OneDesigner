/**
 * Performance optimization utilities
 * Provides debouncing, throttling, and caching mechanisms
 */

/**
 * Debounce function - delays execution until after wait milliseconds have elapsed
 * since the last time it was invoked
 */
export function debounce<T extends (...args: never[]) => unknown>(
  func: T,
  wait: number
): T {
  let timeout: NodeJS.Timeout | null = null;

  return function (this: unknown, ...args: Parameters<T>): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const context = this;

    if (timeout) {
      clearTimeout(timeout);
    }

    timeout = setTimeout(() => {
      func.apply(context, args);
      timeout = null;
    }, wait);
  } as T;
}

/**
 * Throttle function - ensures function is called at most once per specified time period
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;

  return function (this: unknown, ...args: Parameters<T>): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const context = this;

    if (!inThrottle) {
      func.apply(context, args);
      inThrottle = true;

      setTimeout(() => {
        inThrottle = false;
      }, limit);
    }
  };
}

/**
 * Simple LRU (Least Recently Used) Cache implementation
 */
export class LRUCache<K, V> {
  private cache: Map<K, V>;
  private readonly maxSize: number;

  constructor(maxSize: number = 100) {
    this.cache = new Map();
    this.maxSize = maxSize;
  }

  /**
   * Get value from cache
   */
  get(key: K): V | undefined {
    if (!this.cache.has(key)) {
      return undefined;
    }

    // Move to end (most recently used)
    const value = this.cache.get(key)!;
    this.cache.delete(key);
    this.cache.set(key, value);

    return value;
  }

  /**
   * Set value in cache
   */
  set(key: K, value: V): void {
    // If key exists, delete it first to update position
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }

    // Add to end
    this.cache.set(key, value);

    // Evict oldest if over capacity
    if (this.cache.size > this.maxSize) {
      const firstKey = this.cache.keys().next().value as K;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
  }

  /**
   * Check if key exists in cache
   */
  has(key: K): boolean {
    return this.cache.has(key);
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get current cache size
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Delete specific key from cache
   */
  delete(key: K): boolean {
    return this.cache.delete(key);
  }

  /**
   * Get all keys in cache
   */
  keys(): IterableIterator<K> {
    return this.cache.keys();
  }
}

/**
 * Batch processor - collects items and processes them in batches
 */
export class BatchProcessor<T> {
  private queue: T[] = [];
  private timeout: NodeJS.Timeout | null = null;
  private readonly batchSize: number;
  private readonly delay: number;
  private readonly processor: (items: T[]) => void | Promise<void>;

  constructor(
    processor: (items: T[]) => void | Promise<void>,
    options: { batchSize?: number; delay?: number } = {}
  ) {
    this.processor = processor;
    this.batchSize = options.batchSize || 10;
    this.delay = options.delay || 100;
  }

  /**
   * Add item to batch queue
   */
  add(item: T): void {
    this.queue.push(item);

    // Process immediately if batch size reached
    if (this.queue.length >= this.batchSize) {
      this.flush();
      return;
    }

    // Schedule delayed processing
    if (this.timeout) {
      clearTimeout(this.timeout);
    }

    this.timeout = setTimeout(() => {
      this.flush();
    }, this.delay);
  }

  /**
   * Process all queued items immediately
   */
  async flush(): Promise<void> {
    if (this.timeout) {
      clearTimeout(this.timeout);
      this.timeout = null;
    }

    if (this.queue.length === 0) {
      return;
    }

    const items = this.queue.splice(0, this.queue.length);
    await this.processor(items);
  }

  /**
   * Get current queue size
   */
  get queueSize(): number {
    return this.queue.length;
  }
}

/**
 * Memoization decorator for expensive computations
 */
export function memoize<T extends (...args: unknown[]) => unknown>(
  func: T,
  keyGenerator?: (...args: Parameters<T>) => string
): T {
  const cache = new Map<string, ReturnType<T>>();

  return function (this: unknown, ...args: Parameters<T>): ReturnType<T> {
    const key = keyGenerator ? keyGenerator(...args) : JSON.stringify(args);

    if (cache.has(key)) {
      return cache.get(key)!;
    }

    const result = func.apply(this, args) as ReturnType<T>;
    cache.set(key, result);

    return result;
  } as T;
}

/**
 * Request animation frame wrapper for UI updates
 */
export class AnimationFrameScheduler {
  private scheduled = false;
  private callback: (() => void) | null = null;

  /**
   * Schedule callback to run on next animation frame
   */
  schedule(callback: () => void): void {
    this.callback = callback;

    if (!this.scheduled) {
      this.scheduled = true;

      // Always use setTimeout in Node.js/VS Code extension environment
      setTimeout(() => this.execute(), 16); // ~60fps
    }
  }

  /**
   * Execute scheduled callback
   */
  private execute(): void {
    this.scheduled = false;

    if (this.callback) {
      const cb = this.callback;
      this.callback = null;
      cb();
    }
  }

  /**
   * Cancel scheduled callback
   */
  cancel(): void {
    this.scheduled = false;
    this.callback = null;
  }
}
