/**
 * Performance monitoring utilities
 * Tracks performance metrics for optimization analysis
 */

export interface PerformanceMetric {
  name: string;
  duration: number;
  timestamp: number;
}

export class PerformanceMonitor {
  private metrics: PerformanceMetric[] = [];
  private timers: Map<string, number> = new Map();
  private readonly maxMetrics = 1000; // Keep last 1000 metrics

  /**
   * Start timing an operation
   */
  startTimer(name: string): void {
    this.timers.set(name, Date.now());
  }

  /**
   * End timing an operation and record metric
   */
  endTimer(name: string): number {
    const startTime = this.timers.get(name);
    
    if (!startTime) {
      console.warn(`Timer "${name}" was not started`);
      return 0;
    }

    const duration = Date.now() - startTime;
    this.timers.delete(name);

    // Record metric
    this.recordMetric(name, duration);

    return duration;
  }

  /**
   * Record a performance metric
   */
  private recordMetric(name: string, duration: number): void {
    this.metrics.push({
      name,
      duration,
      timestamp: Date.now(),
    });

    // Keep only recent metrics
    if (this.metrics.length > this.maxMetrics) {
      this.metrics.shift();
    }
  }

  /**
   * Get average duration for a specific operation
   */
  getAverageDuration(name: string): number {
    const relevantMetrics = this.metrics.filter(m => m.name === name);
    
    if (relevantMetrics.length === 0) {
      return 0;
    }

    const total = relevantMetrics.reduce((sum, m) => sum + m.duration, 0);
    return total / relevantMetrics.length;
  }

  /**
   * Get all metrics for a specific operation
   */
  getMetrics(name: string): PerformanceMetric[] {
    return this.metrics.filter(m => m.name === name);
  }

  /**
   * Get summary of all operations
   */
  getSummary(): Record<string, { count: number; avgDuration: number; totalDuration: number }> {
    const summary: Record<string, { count: number; avgDuration: number; totalDuration: number }> = {};

    for (const metric of this.metrics) {
      if (!summary[metric.name]) {
        summary[metric.name] = {
          count: 0,
          avgDuration: 0,
          totalDuration: 0,
        };
      }

      summary[metric.name].count++;
      summary[metric.name].totalDuration += metric.duration;
    }

    // Calculate averages
    for (const name in summary) {
      summary[name].avgDuration = summary[name].totalDuration / summary[name].count;
    }

    return summary;
  }

  /**
   * Clear all metrics
   */
  clear(): void {
    this.metrics = [];
    this.timers.clear();
  }

  /**
   * Log performance summary to console
   */
  logSummary(): void {
    const summary = this.getSummary();
    
    console.log('=== Performance Summary ===');
    
    for (const [name, stats] of Object.entries(summary)) {
      console.log(
        `${name}: ${stats.count} calls, avg ${stats.avgDuration.toFixed(2)}ms, total ${stats.totalDuration.toFixed(2)}ms`
      );
    }
  }
}

// Global performance monitor instance
export const performanceMonitor = new PerformanceMonitor();

/**
 * Decorator to measure function execution time
 */
export function measurePerformance(operationName?: string) {
  return function (
    _target: unknown,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ): PropertyDescriptor {
    const originalMethod = descriptor.value;
    const name = operationName || propertyKey;

    descriptor.value = async function (this: unknown, ...args: unknown[]) {
      performanceMonitor.startTimer(name);
      
      try {
        const result = await originalMethod.apply(this, args);
        return result;
      } finally {
        const duration = performanceMonitor.endTimer(name);
        
        // Log slow operations (> 1 second)
        if (duration > 1000) {
          console.warn(`Slow operation detected: ${name} took ${duration}ms`);
        }
      }
    };

    return descriptor;
  };
}
