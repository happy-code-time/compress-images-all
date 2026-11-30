#!/usr/bin/env node
/**
 * Real-World Reproducible Benchmark for compress-images-all v2.0 (261 Real Images)
 * Measures actual wall-clock execution time & byte reduction across:
 *   1. compress-images-all v2.0 (Cold Build: Concurrent Pool + Cloned In-Memory Sharp Pipeline + SVGO 3 + WebP + AVIF)
 *   2. compress-images-all v2.0 (Warm Build Tier-1: O(1) Stat + COPYFILE_FICLONE CoW Restore)
 *   3. compress-images-all v2.0 (Warm Build Tier-2: In-Memory SHA-256 Content Digest Restore after mtime touch)
 *   4. Sequential Sharp + SVGO (Standard 1-by-1 uncached build script / sharp-cli style)
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { CompressImagesAll } from "../lib/index.mjs";

const DIETSPREMIUM_ROOT = "/home/code33/Projects/dietspremium/html";

async function prepareDataset(srcDir, targetCount = 261) {
    await fsp.mkdir(path.join(srcDir, "raster"), { recursive: true });
    await fsp.mkdir(path.join(srcDir, "svg"), { recursive: true });

    let count = 0;
    if (fs.existsSync(DIETSPREMIUM_ROOT)) {
        const walkImages = (dir) => {
            if (!fs.existsSync(dir)) return;
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                if (count >= 211) break;
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    walkImages(full);
                } else if (/\.(jpe?g|png|gif)$/i.test(entry.name)) {
                    fs.copyFileSync(full, path.join(srcDir, "raster", `${count}_${entry.name}`));
                    count++;
                }
            }
        };
        walkImages(path.join(DIETSPREMIUM_ROOT, "assets/common/Images"));

        const iconDir = path.join(DIETSPREMIUM_ROOT, "assets/icons");
        if (fs.existsSync(iconDir)) {
            const svgs = fs.readdirSync(iconDir).filter((f) => f.endsWith(".svg"));
            for (const f of svgs) {
                if (count >= targetCount) break;
                fs.copyFileSync(path.join(iconDir, f), path.join(srcDir, "svg", `${count}_${f}`));
                count++;
            }
        }
    }
    return count;
}

async function sumDirectoryBytes(dir, exts) {
    let total = 0;
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
            total += await sumDirectoryBytes(full, exts);
        } else {
            const ext = path.extname(e.name).slice(1).toLowerCase();
            if (!exts || exts.includes(ext)) {
                const st = await fsp.stat(full);
                total += st.size;
            }
        }
    }
    return total;
}

async function runBenchmark() {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "compress-images-bench261-"));
    const srcDir = path.join(tmpRoot, "source");
    const dstV2 = path.join(tmpRoot, "public-v2");
    const dstSerial = path.join(tmpRoot, "public-serial");
    const cacheDir = path.join(tmpRoot, "cache-v2");

    const prevCwd = process.cwd();
    if (fs.existsSync(DIETSPREMIUM_ROOT)) {
        process.chdir(DIETSPREMIUM_ROOT);
    }

    try {
        await prepareDataset(srcDir, 261);

        // 1. Cold Build with compress-images-all v2.0 (Concurrent Pool + Cloned Pipeline + WebP + AVIF)
        const cCold = new CompressImagesAll()
            .setSource(srcDir)
            .setDestination(dstV2)
            .setCachedDirectory(cacheDir)
            .setGenerateWebp(true)
            .setGenerateAvif(true);
        const statsCold = await cCold.start();

        const webpBytes = await sumDirectoryBytes(dstV2, ["webp", "svg", "gif"]);
        const avifBytes = await sumDirectoryBytes(dstV2, ["avif", "svg", "gif"]);

        // 2. Warm Build Tier-1 (O(1) Stat + COPYFILE_FICLONE CoW Restore)
        const cWarmStat = new CompressImagesAll()
            .setSource(srcDir)
            .setDestination(dstV2)
            .setCachedDirectory(cacheDir)
            .setGenerateWebp(true)
            .setGenerateAvif(true);
        const statsWarmStat = await cWarmStat.start();

        // 3. Warm Build Tier-2 (Touch all mtimes to simulate git checkout / CI restore -> SHA-256 Content Hash Hit)
        const allFiles = await cCold.scanFiles(srcDir);
        const now = new Date();
        for (const f of allFiles) {
            fs.utimesSync(f, now, now);
        }
        const cWarmHash = new CompressImagesAll()
            .setSource(srcDir)
            .setDestination(dstV2)
            .setCachedDirectory(cacheDir)
            .setGenerateWebp(true)
            .setGenerateAvif(true);
        const statsWarmHash = await cWarmHash.start();

        // 4. Sequential Unpooled Sharp + SVGO (Concurrency = 1, No Cache, Reading Disk Separately per Format)
        const tSerial0 = performance.now();
        for (const f of allFiles) {
            const rel = path.relative(srcDir, f);
            const dest = path.join(dstSerial, rel);
            await fsp.mkdir(path.dirname(dest), { recursive: true });
            const ext = path.extname(f).slice(1).toLowerCase();
            if (ext === "svg") {
                await cCold.optimizeSvg(f, dest);
            } else {
                const buf = await fsp.readFile(f);
                await cCold.optimizeRasterFromBuffer(buf, f, dest, ext, buf.length);
                if (["jpg", "jpeg", "png"].includes(ext) && cCold.sharp) {
                    await cCold.sharp(f).webp({ quality: 75 }).toFile(cCold.changeExt(dest, "webp"));
                    await cCold.sharp(f).avif({ quality: 65, speed: 6 }).toFile(cCold.changeExt(dest, "avif"));
                }
            }
        }
        const serialDurationMs = Number((performance.now() - tSerial0).toFixed(2));

        const toMB = (b) => Number((b / (1024 * 1024)).toFixed(2));
        const result = {
            datasetFiles: statsCold.totalFiles,
            mbBefore: toMB(statsCold.bytesBefore),
            mbAfterMain: toMB(statsCold.bytesAfter),
            mbAfterWebp: toMB(webpBytes),
            mbAfterAvif: toMB(avifBytes),
            savedMainPercent: Number((((statsCold.bytesBefore - statsCold.bytesAfter) / statsCold.bytesBefore) * 100).toFixed(1)),
            savedWebpPercent: Number((((statsCold.bytesBefore - webpBytes) / statsCold.bytesBefore) * 100).toFixed(1)),
            savedAvifPercent: Number((((statsCold.bytesBefore - avifBytes) / statsCold.bytesBefore) * 100).toFixed(1)),
            v2ColdSec: Number((statsCold.durationMs / 1000).toFixed(2)),
            v2WarmStatMs: statsWarmStat.durationMs,
            v2WarmHashMs: statsWarmHash.durationMs,
            serialUncachedSec: Number((serialDurationMs / 1000).toFixed(2)),
            speedupColdVsSerial: Number((serialDurationMs / statsCold.durationMs).toFixed(2)),
            speedupWarmVsSerial: Number((serialDurationMs / statsWarmStat.durationMs).toFixed(0)),
            speedupWarmVsCold: Number((statsCold.durationMs / statsWarmStat.durationMs).toFixed(0)),
        };

        console.log(JSON.stringify(result, null, 2));
    } finally {
        process.chdir(prevCwd);
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
}

runBenchmark();
