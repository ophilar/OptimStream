export function pruneOptimStreamScratch(root?: string, now?: number, purpose?: 'measurement' | 'output'): Promise<number>
export type OptimStreamScratchOptions = { mode?: 'auto' | 'system'; candidateRoots?: readonly string[]; minimumFreeBytes?: number }
export function selectOptimStreamScratchRoot(options?: OptimStreamScratchOptions): Promise<string>
export function createOptimStreamScratch(options?: OptimStreamScratchOptions): Promise<string>
export function createOptimStreamOutputStage(outputDirectory: string): Promise<{ directory: string;
  candidatePath(extension: string): string;
  deliver(extension: string, output: string, signal?: AbortSignal): Promise<void>;
  run<T>(work: () => Promise<T>, isTerminationUnconfirmed: (error: unknown) => boolean): Promise<T>;
  cleanup(): Promise<boolean> }>
export function cleanOptimStreamScratch(directory: string): Promise<void>
