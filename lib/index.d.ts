export interface CompressStats {
  totalFiles: number;
  processedFiles: number;
  cacheHitsStat: number;
  cacheHitsContent: number;
  cacheMisses: number;
  removedUnusedFiles: number;
  removedOrphanCacheBlobs: number;
  bytesBefore: number;
  bytesAfter: number;
}

export class CompressImagesAll {
  sharp: unknown;
  svgoOptimize: unknown;
  constructor(options?: Record<string, unknown>);
  setSource(source: string): this;
  setDestination(destination: string): this;
  setCachedDirectory(cacheDir: string): this;
  setRemoveUnusedFiles(remove: boolean): this;
  setMoveMode(move: boolean): this;
  setGenerateWebp(generate: boolean): this;
  setGenerateAvif(generate: boolean): this;
  setConcurrency(concurrency: number): this;
  start(): Promise<CompressStats>;
}

export default CompressImagesAll;
