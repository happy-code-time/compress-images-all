export interface CompressStats {
  totalFiles: number;
  processedImages: number;
  copiedNonImages: number;
  movedFiles: number;
  cacheHitsStat: number;
  cacheHitsHash: number;
  cacheMisses: number;
  removedCacheFiles: number;
  removedDestinationFiles: number;
  bytesBefore: number;
  bytesAfter: number;
  durationMs: number;
}

export class CompressImagesAll {
  sharp: unknown;
  svgoOptimize: unknown;
  constructor(options?: Record<string, unknown>);
  setSource(source: string): this;
  getSource(): string;
  setDestination(destination: string): this;
  getDestination(): string;
  setCachedDirectory(cacheDir: string): this;
  getCachedDirectory(): string;
  setAutoDetectCache(autoDetect: boolean): this;
  getAutoDetectCache(): boolean;
  setCacheFilename(cachedFilename: string): this;
  getCacheFilename(): string;
  setExtensions(extensions: string[]): this;
  getExtensions(): string[];
  setRemoveUnusedFiles(remove: boolean): this;
  getRemoveUnusedFiles(): boolean;
  setRemoveTargetIfExists(remove: boolean): this;
  getRemoveTargetIfExists(): boolean;
  setSyncDestination(sync: boolean): this;
  getSyncDestination(): boolean;
  setMoveSourceFiles(move: boolean): this;
  getMoveSourceFiles(): boolean;
  setCopyNotImages(copy: boolean): this;
  getCopyNotImages(): boolean;
  setDisplayLogging(display: boolean): this;
  getDisplayLogging(): boolean;
  setLoggingCallback(cb: (msg: string) => void): this;
  getLoggingCallback(): ((msg: string) => void) | undefined;
  setGenerateWebp(generate: boolean): this;
  getGenerateWebp(): boolean;
  setWebpOptions(options: Record<string, unknown>): this;
  getWebpOptions(): Record<string, unknown>;
  setGenerateAvif(generate: boolean): this;
  getGenerateAvif(): boolean;
  setAvifOptions(options: Record<string, unknown>): this;
  getAvifOptions(): Record<string, unknown>;
  setConcurrency(concurrency: number): this;
  getStats(): CompressStats;
  start(): Promise<CompressStats>;
}

export default CompressImagesAll;
