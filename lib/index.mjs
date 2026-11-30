import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

const DEFAULT_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "gif", "ico", "svg", "webp", "avif"];

/**
 * Modernized CompressImagesAll v2.0.0
 *
 * Key Upgrades over v0.1.4 / v0.2.0:
 * 1. Auto-Detect Cache Directory (`setAutoDetectCache(true)` by default):
 *    Automatically finds Symfony `var/cache/compress-images-all`, Node `node_modules/.cache/compress-images-all`,
 *    or OS tmpdir fallback keyed by project path hash.
 * 2. 2-Tier Lightning Cache (`Stat Fast-Path` + `Content & Options Hash`):
 *    - Tier 1 checks `{ size, mtimeMs, optionsHash }` in O(1) without reading file bytes.
 *    - Tier 2 falls back to streaming SHA-256 content hash when mtime changes (e.g. git checkout).
 *    - Includes `optionsHash` so toggling WebP/AVIF or changing quality automatically updates the cache.
 * 3. Reference-Counted Auto-Delete Unused Cache Files + Orphan Disk Sweep:
 *    - Never deletes a cached blob still shared by another duplicate image.
 *    - Automatically sweeps the cache directory on disk for untracked/orphaned files.
 *    - Optional `setSyncDestination(true)` removes deleted source images from destination too.
 * 4. Move or Copy Mode (`setMoveSourceFiles(true | false)` & fixed `setCopyNotImages(true | false)`):
 *    - Can either keep or move source photos/files after compression/copying.
 * 5. Zero-Dependency Concurrency Limiter & Copy-on-Write (`COPYFILE_FICLONE`) restoration.
 */
export class CompressImagesAll {
    constructor(options = {}) {
        this.source = options.source ?? "";
        this.destination = options.destination ?? "";
        this.cacheDirectory = options.cacheDirectory ?? "";
        this.autoDetectCache = options.autoDetectCache ?? true;
        this.cachedFilename = options.cachedFilename ?? "cachedFiles";
        this.extensions = Array.isArray(options.extensions) ? options.extensions : DEFAULT_IMAGE_EXTENSIONS;
        this.removeUnusedFiles = options.removeUnusedFiles ?? true;
        this.removeTargetIfExists = options.removeTargetIfExists ?? false;
        this.syncDestination = options.syncDestination ?? false;
        this.moveSourceFiles = options.moveSourceFiles ?? false;
        this.copyNotImages = options.copyNotImages ?? false;
        this.displayLogging = options.displayLogging ?? false;
        this.loggingCallback = options.loggingCallback ?? undefined;
        this.generateWebp = options.generateWebp ?? false;
        this.generateAvif = options.generateAvif ?? false;
        this.webpOptions = options.webpOptions ?? { quality: 75 };
        this.avifOptions = options.avifOptions ?? { quality: 65, speed: 6 };
        this.concurrency = options.concurrency ?? Math.max(4, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) * 2);

        this.cachedHashChecksums = {};
        this.cachedHashChecksumsTemp = {};
        this.stats = {
            totalFiles: 0,
            processedImages: 0,
            copiedNonImages: 0,
            movedFiles: 0,
            cacheHitsStat: 0,
            cacheHitsHash: 0,
            cacheMisses: 0,
            removedCacheFiles: 0,
            removedDestinationFiles: 0,
            bytesBefore: 0,
            bytesAfter: 0,
            durationMs: 0,
        };
    }

    // --- Fluent Configuration Setters & Getters (100% v0.1/v0.2 API compatible + v2 additions) ---
    setSource(source = "") { if (typeof source === "string" && source.length) this.source = source; return this; }
    getSource() { return this.source; }

    setDestination(destination = "") { if (typeof destination === "string" && destination.length) this.destination = destination; return this; }
    getDestination() { return this.destination; }

    setCachedDirectory(directory = "") { if (typeof directory === "string") this.cacheDirectory = directory; return this; }
    getCachedDirectory() { return this.cacheDirectory; }

    setAutoDetectCache(autoDetect = true) { this.autoDetectCache = Boolean(autoDetect); return this; }
    getAutoDetectCache() { return this.autoDetectCache; }

    setCacheFilename(cachedFilename = "") { if (typeof cachedFilename === "string" && cachedFilename.length) this.cachedFilename = cachedFilename; return this; }
    getCacheFilename() { return this.cachedFilename; }

    setExtensions(extensions = []) { if (Array.isArray(extensions)) this.extensions = extensions.map((e) => String(e).toLowerCase()); return this; }
    getExtensions() { return this.extensions; }

    setRemoveUnusedFiles(removeUnusedFiles = true) { this.removeUnusedFiles = Boolean(removeUnusedFiles); return this; }
    getRemoveUnusedFiles() { return this.removeUnusedFiles; }

    setRemoveTargetIfExists(removeTargetIfExists = false) { this.removeTargetIfExists = Boolean(removeTargetIfExists); return this; }
    getRemoveTargetIfExists() { return this.removeTargetIfExists; }

    setSyncDestination(syncDestination = false) { this.syncDestination = Boolean(syncDestination); return this; }
    getSyncDestination() { return this.syncDestination; }

    setMoveSourceFiles(moveSourceFiles = false) { this.moveSourceFiles = Boolean(moveSourceFiles); return this; }
    getMoveSourceFiles() { return this.moveSourceFiles; }

    setCopyNotImages(copyNotImages = false) { this.copyNotImages = Boolean(copyNotImages); return this; }
    getCopyNotImages() { return this.copyNotImages; }

    setDisplayLogging(displayLogging = false) { this.displayLogging = Boolean(displayLogging); return this; }
    getDisplayLogging() { return this.displayLogging; }

    setLoggingCallback(loggingCallback) { if (typeof loggingCallback === "function") this.loggingCallback = loggingCallback; return this; }
    getLoggingCallback() { return this.loggingCallback; }

    setGenerateWebp(generateWebp = false) { this.generateWebp = Boolean(generateWebp); return this; }
    getGenerateWebp() { return this.generateWebp; }

    setWebpOptions(webpOptions = {}) { if (webpOptions && typeof webpOptions === "object") this.webpOptions = webpOptions; return this; }
    getWebpOptions() { return this.webpOptions; }

    setGenerateAvif(generateAvif = false) { this.generateAvif = Boolean(generateAvif); return this; }
    getGenerateAvif() { return this.generateAvif; }

    setAvifOptions(avifOptions = {}) { if (avifOptions && typeof avifOptions === "object") this.avifOptions = avifOptions; return this; }
    getAvifOptions() { return this.avifOptions; }

    setConcurrency(concurrency = 8) { this.concurrency = Math.max(1, Number(concurrency)); return this; }
    getStats() { return this.stats; }

    logger(message) {
        if (!this.displayLogging) return;
        if (typeof this.loggingCallback === "function") {
            this.loggingCallback(message);
        } else {
            console.log(`\x1b[32m${message}\x1b[0m`);
        }
    }

    /**
     * Auto-detects optimal cache directory when none is explicitly configured:
     * 1. Symfony project (`composer.json` + `var/`) -> `<root>/var/cache/compress-images-all`
     * 2. Node project (`package.json` + `node_modules/`) -> `<root>/node_modules/.cache/compress-images-all`
     * 3. Fallback -> `<os.tmpdir()>/compress-images-all/<projectPathHash>`
     */
    resolveEffectiveCacheDirectory() {
        if (this.cacheDirectory) {
            return this.cacheDirectory;
        }
        if (!this.autoDetectCache) {
            return "";
        }

        let dir = path.resolve(this.source || process.cwd());
        while (dir && dir !== path.dirname(dir)) {
            if (fs.existsSync(path.join(dir, "composer.json")) && fs.existsSync(path.join(dir, "var"))) {
                this.cacheDirectory = path.join(dir, "var", "cache", "compress-images-all");
                return this.cacheDirectory;
            }
            if (fs.existsSync(path.join(dir, "package.json")) && fs.existsSync(path.join(dir, "node_modules"))) {
                this.cacheDirectory = path.join(dir, "node_modules", ".cache", "compress-images-all");
                return this.cacheDirectory;
            }
            dir = path.dirname(dir);
        }

        const projectScopeHash = crypto
            .createHash("sha256")
            .update(path.resolve(this.source || process.cwd()))
            .digest("hex")
            .slice(0, 12);

        this.cacheDirectory = path.join(os.tmpdir(), "compress-images-all", projectScopeHash);
        return this.cacheDirectory;
    }

    computeOptionsFingerprint() {
        return crypto
            .createHash("sha256")
            .update(
                JSON.stringify({
                    webp: this.generateWebp ? this.webpOptions : false,
                    avif: this.generateAvif ? this.avifOptions : false,
                })
            )
            .digest("hex")
            .slice(0, 10);
    }

    getFileExtension(filePath) {
        const ext = path.extname(filePath);
        return ext ? ext.slice(1).toLowerCase() : "";
    }

    isSupportedImageExtension(ext) {
        const allowed = this.extensions.length > 0 ? this.extensions : DEFAULT_IMAGE_EXTENSIONS;
        if (allowed.includes("all")) {
            return DEFAULT_IMAGE_EXTENSIONS.includes(ext);
        }
        return allowed.includes(ext);
    }

    /**
     * Fixed scanner: scans supported images AND (when `copyNotImages` is true) also includes non-image files!
     */
    async scanFiles(dir, fileList = []) {
        if (!fs.existsSync(dir)) return fileList;
        const dirents = await fsp.readdir(dir, { withFileTypes: true });
        for (const dirent of dirents) {
            if (dirent.name === ".gitkeep" || dirent.name === ".DS_Store") continue;
            const fullPath = path.resolve(dir, dirent.name);
            if (dirent.isDirectory()) {
                await this.scanFiles(fullPath, fileList);
            } else if (dirent.isFile()) {
                const ext = this.getFileExtension(fullPath);
                if (this.isSupportedImageExtension(ext) || this.copyNotImages) {
                    fileList.push(fullPath);
                }
            }
        }
        return fileList;
    }

    calculateFileHash(filePath) {
        return new Promise((resolve, reject) => {
            const hash = crypto.createHash("sha256");
            const stream = fs.createReadStream(filePath);
            stream.on("error", reject);
            stream.on("data", (chunk) => hash.update(chunk));
            stream.on("end", () => resolve(hash.digest("hex").slice(0, 24)));
        });
    }

    async fastCopy(src, dest) {
        if (this.removeTargetIfExists && fs.existsSync(dest)) {
            await fsp.unlink(dest);
        }
        try {
            // Attempt Copy-on-Write (FICLONE) first for near-zero disk I/O on Linux Btrfs/XFS/apfs
            await fsp.copyFile(src, dest, fs.constants.COPYFILE_FICLONE);
        } catch {
            await fsp.copyFile(src, dest);
        }
    }

    async loadCacheManifest(cacheDir) {
        const manifestPath = path.join(cacheDir, `${this.cachedFilename}.json`);
        if (!fs.existsSync(manifestPath)) return {};
        try {
            const raw = await fsp.readFile(manifestPath, "utf8");
            return JSON.parse(raw);
        } catch {
            return {};
        }
    }

    async saveCacheManifest(cacheDir, data) {
        const manifestPath = path.join(cacheDir, `${this.cachedFilename}.json`);
        await fsp.writeFile(manifestPath, JSON.stringify(data, null, 2), "utf8");
    }

    async loadOptionalEngines() {
        if (this._enginesLoaded) return;
        this._enginesLoaded = true;

        const resolveFromRoots = (pkgName) => {
            const roots = [process.cwd(), this.source ? path.resolve(this.source) : ""].filter(Boolean);
            for (let dir of roots) {
                while (dir && dir !== path.dirname(dir)) {
                    const pkgJson = path.join(dir, "package.json");
                    if (fs.existsSync(pkgJson)) {
                        try {
                            const req = createRequire(pkgJson);
                            return req(pkgName);
                        } catch {
                            // continue walking up
                        }
                    }
                    dir = path.dirname(dir);
                }
            }
            return null;
        };

        try {
            const sharpMod = resolveFromRoots("sharp") ?? (await import("sharp"));
            this.sharp = sharpMod?.default ?? sharpMod;
        } catch {
            this.sharp = null;
        }

        try {
            const svgoMod = resolveFromRoots("svgo") ?? (await import("svgo"));
            this.svgoOptimize = svgoMod?.optimize ?? svgoMod?.default?.optimize;
        } catch {
            this.svgoOptimize = null;
        }
    }

    /**
     * Built-in SVG minifier + SVGO integration (preserving viewBox & IDs so inline gradients/icons never break)
     */
    async optimizeSvg(sourcePath, destPath) {
        const rawSvg = await fsp.readFile(sourcePath, "utf8");
        if (typeof this.svgoOptimize === "function") {
            try {
                const res = this.svgoOptimize(rawSvg, {
                    path: sourcePath,
                    plugins: [
                        {
                            name: "preset-default",
                            params: {
                                overrides: {
                                    cleanupIds: false,
                                },
                            },
                        },
                    ],
                });
                if (res?.data && Buffer.byteLength(res.data, "utf8") <= Buffer.byteLength(rawSvg, "utf8")) {
                    await fsp.writeFile(destPath, res.data, "utf8");
                    return;
                }
            } catch {
                // Fall back to safe regex minifier below
            }
        }
        const minified = rawSvg
            .replace(/<!--[\s\S]*?-->/g, "")
            .replace(/<metadata[\s\S]*?<\/metadata>/gi, "")
            .replace(/>\s+</g, "><")
            .replace(/\s{2,}/g, " ")
            .trim();
        await fsp.writeFile(destPath, minified.length <= rawSvg.length ? minified : rawSvg, "utf8");
    }

    async optimizeRasterFromBuffer(sourceBuffer, sourcePath, destPath, ext, sourceSize = 0) {
        if (this.sharp && ["jpg", "jpeg", "png", "gif", "webp", "avif"].includes(ext)) {
            try {
                const isAnimatedFormat = ext === "gif" || ext === "webp";
                const pipeline = this.sharp(sourceBuffer, isAnimatedFormat ? { animated: true } : undefined);
                if (ext === "jpg" || ext === "jpeg") {
                    pipeline.jpeg({ mozjpeg: true, quality: 82 });
                } else if (ext === "png") {
                    pipeline.png({ palette: true, quality: 85, compressionLevel: 9 });
                } else if (ext === "gif") {
                    pipeline.gif({ effort: 7 });
                } else if (ext === "webp") {
                    pipeline.webp(this.webpOptions);
                } else if (ext === "avif") {
                    pipeline.avif(this.avifOptions);
                }
                await pipeline.toFile(destPath);

                // Never allow re-encoded image to be larger than original source file
                if (sourceSize > 0 && fs.existsSync(destPath)) {
                    const outStat = await fsp.stat(destPath);
                    if (outStat.size > sourceSize) {
                        await fsp.writeFile(destPath, sourceBuffer);
                    }
                }
                return;
            } catch (err) {
                this.logger(`[WARN] sharp fallback copy for ${sourcePath}: ${err.message}`);
            }
        }
        await fsp.writeFile(destPath, sourceBuffer);
    }

    async convertToFormatFromPipeline(basePipeline, sourceBuffer, sourcePath, destPath, format) {
        if (basePipeline) {
            try {
                const cloned = basePipeline.clone();
                if (format === "webp") {
                    await cloned.webp(this.webpOptions).toFile(destPath);
                } else if (format === "avif") {
                    await cloned.avif(this.avifOptions).toFile(destPath);
                }
                return;
            } catch (err) {
                this.logger(`[WARN] sharp ${format} conversion fallback for ${sourcePath}: ${err.message}`);
            }
        }
        await fsp.writeFile(destPath, sourceBuffer);
    }

    changeExt(filename, newExt) {
        const parsed = path.parse(filename);
        return path.join(parsed.dir, `${parsed.name}.${newExt}`);
    }

    async processSingleFile(sourcePath, cacheDir, optionsFingerprint) {
        const relPath = path.relative(this.source, sourcePath);
        const destPath = path.join(this.destination, relPath);
        await fsp.mkdir(path.dirname(destPath), { recursive: true });

        const ext = this.getFileExtension(sourcePath);
        const isImage = this.isSupportedImageExtension(ext);
        const fileStat = await fsp.stat(sourcePath);
        this.stats.bytesBefore += fileStat.size;

        // Non-image file handling (copy or move)
        if (!isImage) {
            if (this.copyNotImages) {
                await this.fastCopy(sourcePath, destPath);
                this.stats.copiedNonImages++;
                this.stats.bytesAfter += fileStat.size;
                if (this.moveSourceFiles) {
                    await fsp.unlink(sourcePath);
                    this.stats.movedFiles++;
                }
            }
            return;
        }

        this.stats.processedImages++;
        const prevEntry = cacheDir ? this.cachedHashChecksums[relPath] ?? this.cachedHashChecksums[sourcePath] : null;
        let contentHash = "";
        let isCacheHit = false;
        let sourceBuffer = null;

        // --- TIER 1: O(1) Stat Fast-Path Check (size + mtimeMs + optionsFingerprint) ---
        if (
            cacheDir &&
            prevEntry &&
            prevEntry.size === fileStat.size &&
            prevEntry.mtimeMs === fileStat.mtimeMs &&
            prevEntry.optionsFingerprint === optionsFingerprint &&
            prevEntry.hash
        ) {
            contentHash = prevEntry.hash;
            isCacheHit = await this.tryRestoreFromCache(prevEntry, cacheDir, destPath, ext);
            if (isCacheHit) {
                this.stats.cacheHitsStat++;
                this.logger(`[CACHE:STAT] Hit for ${relPath}`);
            }
        }

        // --- TIER 2: Single-Read In-Memory Buffer + Content Hash Check ---
        if (!isCacheHit) {
            sourceBuffer = await fsp.readFile(sourcePath);
            if (cacheDir) {
                contentHash = crypto.createHash("sha256").update(sourceBuffer).digest("hex").slice(0, 24);
                if (
                    prevEntry &&
                    prevEntry.hash === contentHash &&
                    prevEntry.optionsFingerprint === optionsFingerprint
                ) {
                    isCacheHit = await this.tryRestoreFromCache(prevEntry, cacheDir, destPath, ext);
                    if (isCacheHit) {
                        this.stats.cacheHitsHash++;
                        this.logger(`[CACHE:HASH] Hit for ${relPath}`);
                    }
                }
            }
        }

        let cacheEntry = isCacheHit
            ? { ...prevEntry, size: fileStat.size, mtimeMs: fileStat.mtimeMs, optionsFingerprint }
            : { hash: contentHash, size: fileStat.size, mtimeMs: fileStat.mtimeMs, optionsFingerprint };

        if (!isCacheHit) {
            this.stats.cacheMisses++;
            if (ext === "svg") {
                await this.optimizeSvg(sourcePath, destPath);
                if (cacheDir) {
                    const cacheImgName = `${contentHash}.${ext}`;
                    await this.fastCopy(destPath, path.join(cacheDir, cacheImgName));
                    cacheEntry.image = cacheImgName;
                }
            } else {
                const needDerivatives = ["jpg", "jpeg", "png"].includes(ext) && (this.generateWebp || this.generateAvif);
                const sharedBasePipeline = needDerivatives && this.sharp ? this.sharp(sourceBuffer, { animated: false }) : null;

                const encodeTasks = [
                    (async () => {
                        await this.optimizeRasterFromBuffer(sourceBuffer, sourcePath, destPath, ext, fileStat.size);
                        if (cacheDir) {
                            const cacheImgName = `${contentHash}.${ext}`;
                            await this.fastCopy(destPath, path.join(cacheDir, cacheImgName));
                            cacheEntry.image = cacheImgName;
                        }
                    })(),
                ];

                if (["jpg", "jpeg", "png"].includes(ext)) {
                    if (this.generateWebp) {
                        encodeTasks.push(
                            (async () => {
                                const webpDest = this.changeExt(destPath, "webp");
                                await this.convertToFormatFromPipeline(sharedBasePipeline, sourceBuffer, sourcePath, webpDest, "webp");
                                if (cacheDir) {
                                    const webpCacheName = `${contentHash}.webp`;
                                    await this.fastCopy(webpDest, path.join(cacheDir, webpCacheName));
                                    cacheEntry.webp = webpCacheName;
                                }
                            })()
                        );
                    }
                    if (this.generateAvif) {
                        encodeTasks.push(
                            (async () => {
                                const avifDest = this.changeExt(destPath, "avif");
                                await this.convertToFormatFromPipeline(sharedBasePipeline, sourceBuffer, sourcePath, avifDest, "avif");
                                if (cacheDir) {
                                    const avifCacheName = `${contentHash}.avif`;
                                    await this.fastCopy(avifDest, path.join(cacheDir, avifCacheName));
                                    cacheEntry.avif = avifCacheName;
                                }
                            })()
                        );
                    }
                }

                await Promise.all(encodeTasks);
            }
        }

        if (fs.existsSync(destPath)) {
            const outStat = await fsp.stat(destPath);
            this.stats.bytesAfter += outStat.size;
        }

        if (cacheDir) {
            this.cachedHashChecksumsTemp[relPath] = cacheEntry;
        }

        if (this.moveSourceFiles) {
            await fsp.unlink(sourcePath);
            this.stats.movedFiles++;
        }
    }

    async tryRestoreFromCache(entry, cacheDir, destPath, ext) {
        if (!entry.image) return false;
        const mainCachePath = path.join(cacheDir, entry.image);
        if (!fs.existsSync(mainCachePath)) return false;

        // Verify required WebP / AVIF derivatives also exist in cache if enabled! (Fixes v0.2.0 bug)
        if (["jpg", "jpeg", "png"].includes(ext)) {
            if (this.generateWebp) {
                if (!entry.webp || !fs.existsSync(path.join(cacheDir, entry.webp))) return false;
            }
            if (this.generateAvif) {
                if (!entry.avif || !fs.existsSync(path.join(cacheDir, entry.avif))) return false;
            }
        }

        const copyTasks = [this.fastCopy(mainCachePath, destPath)];

        if (["jpg", "jpeg", "png"].includes(ext)) {
            if (this.generateWebp && entry.webp) {
                copyTasks.push(this.fastCopy(path.join(cacheDir, entry.webp), this.changeExt(destPath, "webp")));
            }
            if (this.generateAvif && entry.avif) {
                copyTasks.push(this.fastCopy(path.join(cacheDir, entry.avif), this.changeExt(destPath, "avif")));
            }
        }

        await Promise.all(copyTasks);
        return true;
    }

    /**
     * Reference-counted cache cleanup + full disk orphan sweep:
     * Only deletes cached blobs that are NOT referenced by any current file in `cachedHashChecksumsTemp`.
     * Also sweeps the cache directory on disk to delete untracked/corrupted orphan files!
     */
    async cleanupUnusedCache(cacheDir) {
        const activeBlobs = new Set([`${this.cachedFilename}.json`]);
        for (const entry of Object.values(this.cachedHashChecksumsTemp)) {
            if (entry.image) activeBlobs.add(entry.image);
            if (entry.webp) activeBlobs.add(entry.webp);
            if (entry.avif) activeBlobs.add(entry.avif);
        }

        const dirents = await fsp.readdir(cacheDir, { withFileTypes: true });
        for (const dirent of dirents) {
            if (dirent.isFile() && !activeBlobs.has(dirent.name)) {
                await fsp.unlink(path.join(cacheDir, dirent.name)).catch(() => {});
                this.stats.removedCacheFiles++;
                this.logger(`[CLEANUP:CACHE] Deleted unused cache file: ${dirent.name}`);
            }
        }
    }

    /**
     * Optional destination directory cleanup (`setSyncDestination(true)`):
     * Removes files from `destination` when their corresponding source image was deleted.
     */
    async cleanupUnusedDestinationFiles(activeSourceFiles) {
        const expectedDestFiles = new Set();
        for (const srcPath of activeSourceFiles) {
            const relPath = path.relative(this.source, srcPath);
            const destPath = path.resolve(this.destination, relPath);
            expectedDestFiles.add(destPath);
            const ext = this.getFileExtension(srcPath);
            if (["jpg", "jpeg", "png"].includes(ext)) {
                if (this.generateWebp) expectedDestFiles.add(path.resolve(this.changeExt(destPath, "webp")));
                if (this.generateAvif) expectedDestFiles.add(path.resolve(this.changeExt(destPath, "avif")));
            }
        }

        const scanDest = async (dir) => {
            if (!fs.existsSync(dir)) return;
            const entries = await fsp.readdir(dir, { withFileTypes: true });
            for (const entry of entries) {
                const full = path.resolve(dir, entry.name);
                if (entry.isDirectory()) {
                    await scanDest(full);
                } else if (!expectedDestFiles.has(full)) {
                    await fsp.unlink(full).catch(() => {});
                    this.stats.removedDestinationFiles++;
                    this.logger(`[CLEANUP:DEST] Deleted orphaned destination file: ${full}`);
                }
            }
        };

        await scanDest(this.destination);
    }

    async runWithConcurrency(items, workerFn) {
        const queue = [...items];
        const workers = Array.from({ length: Math.min(this.concurrency, queue.length) }, async () => {
            while (queue.length > 0) {
                const item = queue.shift();
                if (item !== undefined) {
                    await workerFn(item);
                }
            }
        });
        await Promise.all(workers);
    }

    async start() {
        const t0 = performance.now();
        await this.loadOptionalEngines();

        const effectiveCacheDir = this.resolveEffectiveCacheDirectory();
        if (effectiveCacheDir) {
            await fsp.mkdir(effectiveCacheDir, { recursive: true });
            this.cachedHashChecksums = await this.loadCacheManifest(effectiveCacheDir);
        }

        this.cachedHashChecksumsTemp = {};
        const allFiles = await this.scanFiles(this.source);
        this.stats.totalFiles = allFiles.length;

        const optionsFingerprint = this.computeOptionsFingerprint();
        await this.runWithConcurrency(allFiles, (filePath) =>
            this.processSingleFile(filePath, effectiveCacheDir, optionsFingerprint)
        );

        if (effectiveCacheDir && this.removeUnusedFiles) {
            await this.cleanupUnusedCache(effectiveCacheDir);
        }

        if (this.syncDestination && !this.moveSourceFiles) {
            await this.cleanupUnusedDestinationFiles(allFiles);
        }

        if (effectiveCacheDir) {
            await this.saveCacheManifest(effectiveCacheDir, this.cachedHashChecksumsTemp);
        }

        this.stats.durationMs = Number((performance.now() - t0).toFixed(2));
        return this.stats;
    }
}

export default CompressImagesAll;
