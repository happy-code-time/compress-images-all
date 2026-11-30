import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { CompressImagesAll } from "../lib/index.mjs";

test("CompressImagesAll v2: auto-detects cache, minifies SVG, generates WebP/AVIF, uses 2-tier cache, and auto-deletes unused cache files", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "compress-images-v2-"));
    const sourceDir = path.join(tmpRoot, "source");
    const publicDir = path.join(tmpRoot, "public");

    // Simulate a Symfony project root (`composer.json` + `var/`) so auto-detect cache finds `<tmpRoot>/var/cache/compress-images-all`
    fs.writeFileSync(path.join(tmpRoot, "composer.json"), "{}");
    fs.mkdirSync(path.join(tmpRoot, "var"), { recursive: true });
    fs.mkdirSync(sourceDir, { recursive: true });

    // Create sample SVG, PNG, and non-image PDF file
    fs.writeFileSync(
        path.join(sourceDir, "icon.svg"),
        `<svg><!-- comment to strip --><metadata>editor</metadata>   <g>   <path d="M0 0"/>   </g></svg>`
    );
    fs.writeFileSync(path.join(sourceDir, "photo.png"), Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"));
    fs.writeFileSync(path.join(sourceDir, "brochure.pdf"), "PDF-1.7 sample content");

    // Create an orphan file inside the cache folder to verify auto-delete sweeps it
    const expectedAutoCacheDir = path.join(tmpRoot, "var", "cache", "compress-images-all");
    fs.mkdirSync(expectedAutoCacheDir, { recursive: true });
    fs.writeFileSync(path.join(expectedAutoCacheDir, "orphan_old_file.png"), "stale data");

    // --- RUN 1: Initial Compression + Cache Populate + Orphan Cleanup ---
    const compressor1 = new CompressImagesAll()
        .setSource(sourceDir)
        .setDestination(publicDir)
        .setAutoDetectCache(true)
        .setRemoveUnusedFiles(true)
        .setCopyNotImages(true)
        .setGenerateWebp(true)
        .setGenerateAvif(true);

    const stats1 = await compressor1.start();

    assert.equal(compressor1.getCachedDirectory(), expectedAutoCacheDir, "Should auto-detect Symfony var/cache directory");
    assert.equal(stats1.processedImages, 2);
    assert.equal(stats1.copiedNonImages, 1, "Should copy non-image brochure.pdf when copyNotImages is true");
    assert.equal(stats1.cacheMisses, 2);
    assert.equal(stats1.removedCacheFiles, 1, "Should auto-delete orphan_old_file.png from cache directory");

    // Verify SVG was actually minified
    const minifiedSvg = fs.readFileSync(path.join(publicDir, "icon.svg"), "utf8");
    assert.ok(!minifiedSvg.includes("<!-- comment"), "SVG comments must be stripped");
    assert.ok(!minifiedSvg.includes("<metadata>"), "SVG metadata must be stripped");

    // Verify WebP and AVIF were generated alongside photo.png
    assert.ok(fs.existsSync(path.join(publicDir, "photo.webp")));
    assert.ok(fs.existsSync(path.join(publicDir, "photo.avif")));
    assert.ok(fs.existsSync(path.join(publicDir, "brochure.pdf")));

    // --- RUN 2: Tier-1 Stat Cache Hit (0ms hashing) ---
    const compressor2 = new CompressImagesAll()
        .setSource(sourceDir)
        .setDestination(publicDir)
        .setAutoDetectCache(true)
        .setCopyNotImages(true)
        .setGenerateWebp(true)
        .setGenerateAvif(true);

    const stats2 = await compressor2.start();
    assert.equal(stats2.cacheHitsStat, 2, "Second run with unchanged files must hit Tier-1 Stat cache");
    assert.equal(stats2.cacheMisses, 0);

    // --- RUN 3: Delete photo.png from source -> Verify auto-delete from cache & destination ---
    fs.unlinkSync(path.join(sourceDir, "photo.png"));

    const compressor3 = new CompressImagesAll()
        .setSource(sourceDir)
        .setDestination(publicDir)
        .setAutoDetectCache(true)
        .setRemoveUnusedFiles(true)
        .setSyncDestination(true)
        .setCopyNotImages(true)
        .setGenerateWebp(true)
        .setGenerateAvif(true);

    const stats3 = await compressor3.start();
    assert.equal(stats3.removedCacheFiles, 3, "Should auto-delete cached photo.png, photo.webp, and photo.avif");
    assert.ok(!fs.existsSync(path.join(publicDir, "photo.png")), "Should sync destination and remove deleted photo.png");

    // --- RUN 4: Move mode (`setMoveSourceFiles(true)`) ---
    const compressor4 = new CompressImagesAll()
        .setSource(sourceDir)
        .setDestination(publicDir)
        .setAutoDetectCache(true)
        .setMoveSourceFiles(true)
        .setCopyNotImages(true);

    const stats4 = await compressor4.start();
    assert.equal(stats4.movedFiles, 2, "Should move icon.svg and brochure.pdf out of sourceDir");
    assert.ok(!fs.existsSync(path.join(sourceDir, "icon.svg")), "icon.svg should be moved from sourceDir");
    assert.ok(fs.existsSync(path.join(publicDir, "icon.svg")), "icon.svg should exist in publicDir");

    fs.rmSync(tmpRoot, { recursive: true, force: true });
});
