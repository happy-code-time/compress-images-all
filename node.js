#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CompressImagesAll } from "./lib/index.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const formatMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

(async () => {
    const loggingCallback = (message) => {
        console.log(message);
    };

    const compressor = new CompressImagesAll()
        .setSource(path.join(__dirname, "source"))
        .setDestination(path.join(__dirname, "public"))
        .setExtensions(["jpg", "jpeg", "png", "gif", "ico", "svg", "webp", "avif"])
        .setCachedDirectory("/tmp/cached/images/for/project")
        .setCacheFilename("images_cache")
        .setDisplayLogging(true)
        .setRemoveUnusedFiles(true)
        .setRemoveTargetIfExists(true)
        .setGenerateWebp(false)
        .setWebpOptions({
            quality: 50,
            lossless: false,
        })
        .setGenerateAvif(false)
        .setAvifOptions({
            quality: 50,
            lossless: false,
            speed: 8,
        })
        .setLoggingCallback(loggingCallback)
        .setCopyNotImages(true);

    try {
        const stats = await compressor.start();
        const savedPct =
            stats.bytesBefore > 0
                ? (((stats.bytesBefore - stats.bytesAfter) / stats.bytesBefore) * 100).toFixed(1)
                : "0.0";

        console.log("\n========================================================");
        console.log("  @hctlabs/compress-images-all v2.0.0 — Run Summary");
        console.log("========================================================");
        console.log(`  Total files scanned : ${stats.totalFiles}`);
        console.log(`  Images optimized    : ${stats.processedImages}`);
        console.log(`  Cache hits (O(1))   : ${stats.cacheHitsStat} stat / ${stats.cacheHitsHash} sha256`);
        console.log(`  Cache misses        : ${stats.cacheMisses}`);
        console.log(`  Size before -> after: ${formatMB(stats.bytesBefore)} -> ${formatMB(stats.bytesAfter)} (-${savedPct}%)`);
        console.log(`  Elapsed time        : ${stats.durationMs} ms (${(stats.durationMs / 1000).toFixed(3)} s)`);
        console.log("========================================================\n");
    } catch (err) {
        console.error("[-] Compression failed:", err);
        process.exitCode = 1;
    }
})();
