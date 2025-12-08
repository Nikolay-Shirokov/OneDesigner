/**
 * Utility functions and helpers
 */

export { IconProvider, initializeIconProvider, getIconProvider } from './iconProvider';
export { 
  debounce, 
  throttle, 
  LRUCache, 
  BatchProcessor, 
  memoize, 
  AnimationFrameScheduler 
} from './performanceOptimizations';
export { 
  PerformanceMonitor, 
  performanceMonitor, 
  measurePerformance 
} from './performanceMonitor';
