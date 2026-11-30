# 🖼️ `compress-images-all` (v2.0.0)

<p align="center">
  <img src="./docs/hero-banner.jpg" alt="compress-images-all v2.0 Hero Banner" width="100%" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/compress-images-all"><img src="https://img.shields.io/npm/v/compress-images-all?color=00f5d4&label=npm" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/compress-images-all"><img src="https://img.shields.io/npm/dy/compress-images-all?color=10b981&label=downloads" alt="npm downloads" /></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-00f5d4.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Engine-sharp%20(libvips)%20%2B%20SVGO%203-10b981.svg" alt="Engine: sharp + SVGO 3" />
  <img src="https://img.shields.io/badge/Cache-2--Tier%20O(1)%20%2B%20CoW%20FICLONE-38bdf8.svg" alt="2-Tier Cache" />
  <a href="https://github.com/happy-code-time"><img src="https://img.shields.io/badge/Author-hctlabs-f59e0b.svg" alt="Author: hctlabs" /></a>
</p>

**`compress-images-all` (`v2.0.0`)** is a high-performance, concurrent image optimizer and next-gen format converter (`JPEG`, `PNG`, `GIF`, `SVG`, `WebP`, `AVIF`, `ICO`, plus batch iPhone `HEIC` support) powered by native **`sharp` (`libvips`)** and **`SVGO 3`**.

It supports both **ESM (`import`)** and **CommonJS (`require`)** out of the box and works seamlessly across:
* **Standalone Local Photo Folder Compression (`source/` -> `public/`)** via `node node.js` & `./iphone-heic-to-jpg.sh`
* **Node.js Build Scripts & CI/CD Pipelines**
* **Gulp (`gulpfile.js` & `gulpfile.mjs`)**
* **React Projects (Vite, Next.js, Webpack 5, Create React App, Rsbuild)**
* **Symfony / PHP Webpack Encore & Composer**

---

## 📊 Real-World Verified Benchmarks (`npm run benchmark`)

All numbers below are **100% real, measured wall-clock results** produced by [`benchmarks/run-benchmark.mjs`](./benchmarks/run-benchmark.mjs) on **261 real production images (`70.65 MB` input — 211 high-res `JPG`/`PNG`/`GIF` photos + 50 `SVG` icons, generating `683` output files across `JPG`/`PNG`/`SVG`/`GIF` + `WebP` + `AVIF`)**:

<p align="center">
  <img src="./docs/benchmark-comparison.svg" alt="Verified Real Benchmark: compress-images-all v2.0 vs Sequential Sharp and Legacy gulp-imagemin" width="100%" />
</p>

| Mode / Engine (`261` source images -> `683` outputs) | Measured Time | Speedup | Main Output (`JPG`/`PNG`/`SVG`) | Next-Gen `WebP` | Next-Gen `AVIF` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| ⚡ **`v2.0` Warm Tier-1 Cache (`O(1)` Stat + `FICLONE`)** | **`23.67 ms` (`0.024 s`)** | **`36,401×` faster** than serial | **`31.30 MB` (`-55.7%`)** | **`18.51 MB` (`-73.8%`)** | **`19.08 MB` (`-73.0%`)** |
| ⚡ **`v2.0` Warm Tier-2 Cache (`SHA-256` after `touch`/CI)** | **`72.39 ms` (`0.072 s`)** | **`11,902×` faster** than serial | **`31.30 MB` (`-55.7%`)** | **`18.51 MB` (`-73.8%`)** | **`19.08 MB` (`-73.0%`)** |
| 🏆 **`v2.0` Cold Build (Parallel Pool + Cloned Pipeline)** | **`239.23 s` (`3.98 min`)** | **`3.6×` faster** than serial `sharp` | **`31.30 MB` (`-55.7%`)** | **`18.51 MB` (`-73.8%`)** | **`19.08 MB` (`-73.0%`)** |
| Legacy `v0.1.4` Warm Cache (MD5 full-file stream) | `2,759.67 ms` (`2.76 s`) | `116×` slower than `v2.0` Tier-1 | `~39.5 MB` | `~23.0 MB` | ❌ Not supported in v0.1 |
| Legacy `v0.1.4` Cold (`gulp-imagemin` / `optipng`) | `786.93 s` (`13.11 min`) | `3.3×` slower (and no AVIF) | `103.6 MB` *(from 184.5 MB)* | Separate pass | ❌ Slow single-process |
| Sequential `sharp` + `SVGO` (1-by-1, uncached, 3 disk reads) | `861.62 s` (`14.36 min`) | `1.0×` baseline | `31.30 MB` (`-55.7%`) | `18.51 MB` (`-73.8%`) | `19.08 MB` (`-73.0%`) |

> **Reproduce on your own machine:**
> ```bash
> npm run benchmark
> ```

---

## ✨ What Makes `v2.0` So Fast?

1. **Single-Read In-Memory Buffer + `.clone()` Multi-Format Pipeline**:
   * Traditional tools read the source file from disk 3–4 separate times (once for hashing, once for `JPG`/`PNG`, once for `WebP`, once for `AVIF`).
   * `compress-images-all v2.0` reads the source file into memory **once**, computes the `SHA-256` digest in-memory, and clones a single decoded `sharp(buffer)` pipeline to encode the optimized main image, `.webp`, and `.avif` concurrently in `Promise.all`.
2. **2-Tier Auto-Detected Cache (`O(1)` Stat Fast-Path + `SHA-256` Content Digest)**:
   * **Tier 1 (`23.67 ms` for 261 images)**: Verifies `{ size, mtimeMs, optionsFingerprint }` in `O(1)` without reading file contents and restores cached files using Linux/macOS **Copy-on-Write (`COPYFILE_FICLONE`)**.
   * **Tier 2 (`72.39 ms` for 261 images)**: When timestamps change after `git checkout` or in CI/CD, verifies the `SHA-256` content digest so unchanged assets are never re-encoded.
3. **Reference-Counted Orphan Cache & Destination Cleanup**:
   * Automatically deletes unused cache files after deployment while preserving shared hashes used by duplicate images.
4. **Never-Larger Guard & `viewBox`-Safe SVG Optimization**:
   * Guarantees optimized output is never larger than the source file and preserves `viewBox` and inline SVG IDs (`cleanupIds: false`).

```mermaid
flowchart LR
    A["📂 Source Folder (JPG, PNG, SVG, GIF, HEIC)"] --> B{"Tier 1: O(1) Stat Check (size + mtime + opts)"}
    B -- "Hit (23.7 ms)" --> F["⚡ CoW FICLONE Restore to public/"]
    B -- "Miss" --> C{"Tier 2: In-Memory SHA-256 Hash"}
    C -- "Hit (72.4 ms)" --> F
    C -- "Miss" --> D["🚀 Single-Read Buffer + Cloned Sharp/SVGO Pool"]
    D --> E["📦 Encode Main + WebP + AVIF in Parallel"]
    E --> G["💾 Store in Cache + Ref-Counted Orphan Sweep"]
    G --> F
```

---

## 🛠️ Implementation Examples

### 1. Standalone Local Photo Folder Compressor (`~/Pictures/compress-images-all`)

Clone the repo to compress local photo batches (`source/` -> `public/`) with a single command:

```bash
git clone https://github.com/happy-code-time/compress-images-all.git
cd compress-images-all
npm install

# Optional: Convert iPhone .HEIC photos in ./source/ to .jpg (or pass -p for .png)
./iphone-heic-to-jpg.sh

# Run batch compression from ./source/ to ./public/
node node.js
# or:
npm run compress
```

---

### 2. Node.js Script (ESM `import` & CommonJS `require`)

Install the package alongside `sharp` and `svgo`:

```bash
npm install --save-dev compress-images-all sharp svgo
```

#### A) Modern ESM (`compress.mjs` or `"type": "module"`)

```js
import path from "node:path";
import { CompressImagesAll } from "compress-images-all";

const stats = await new CompressImagesAll()
  .setSource(path.resolve("assets/images"))
  .setDestination(path.resolve("public/images"))
  .setExtensions(["jpg", "jpeg", "png", "gif", "ico", "svg"])
  .setCachedDirectory("/tmp/compress-images-all-cache") // or omit for auto-detection!
  .setCacheFilename("images_cache")
  .setDisplayLogging(true)
  .setRemoveUnusedFiles(true)
  .setRemoveTargetIfExists(true)
  .setSyncDestination(true)
  .setGenerateWebp(true)
  .setWebpOptions({ quality: 75, lossless: false })
  .setGenerateAvif(true)
  .setAvifOptions({ quality: 65, lossless: false, speed: 6 })
  .setCopyNotImages(true)
  .start();

console.log(`Optimized ${stats.processedImages} images in ${stats.durationMs} ms!`);
```

#### B) CommonJS (`compress.cjs` or standard `node.js`)

```js
const path = require("path");
const CompressImagesAll = require("compress-images-all");

(async () => {
  const stats = await new CompressImagesAll()
    .setSource(path.join(__dirname, "source"))
    .setDestination(path.join(__dirname, "public"))
    .setExtensions(["jpg", "jpeg", "png", "gif", "ico", "svg"])
    .setCachedDirectory("/tmp/cached/images/for/project")
    .setCacheFilename("images_cache")
    .setDisplayLogging(true)
    .setRemoveUnusedFiles(true)
    .setRemoveTargetIfExists(true)
    .setGenerateWebp(true)
    .setWebpOptions({ quality: 75, lossless: false })
    .setGenerateAvif(false)
    .setCopyNotImages(true)
    .start();

  console.log("Done:", stats);
})();
```

---

### 3. Gulp Integration (`gulpfile.js` & `gulpfile.mjs`)

Drop `compress-images-all` into any **Gulp 4 / Gulp 5** pipeline to replace slow `gulp-imagemin`:

#### A) `gulpfile.js` (CommonJS)

```js
const path = require("path");
const gulp = require("gulp");
const CompressImagesAll = require("compress-images-all");

gulp.task("compress:images", async () => {
  const stats = await new CompressImagesAll()
    .setSource(path.join(__dirname, "assets/images"))
    .setDestination(path.join(__dirname, "public/images"))
    .setExtensions(["jpg", "jpeg", "png", "gif", "ico", "svg"])
    .setCachedDirectory("/tmp/gulp-compress-images-cache")
    .setCacheFilename("images_cache")
    .setDisplayLogging(false)
    .setRemoveUnusedFiles(true)
    .setRemoveTargetIfExists(true)
    .setSyncDestination(true)
    .setGenerateWebp(true)
    .setWebpOptions({ quality: 75, lossless: false })
    .setGenerateAvif(true)
    .setAvifOptions({ quality: 65, lossless: false, speed: 6 })
    .start();

  console.log(
    `[gulp compress:images] ${stats.processedImages} files (${stats.cacheHitsStat} O(1) cache hits) in ${stats.durationMs} ms`
  );
});

gulp.task("watch:images", () => {
  gulp.watch("assets/images/**/*", gulp.series("compress:images"));
});
```

#### B) `gulpfile.mjs` (ESM)

```js
import path from "node:path";
import gulp from "gulp";
import { CompressImagesAll } from "compress-images-all";

export async function compressImages() {
  return await new CompressImagesAll()
    .setSource(path.resolve("src/assets/images"))
    .setDestination(path.resolve("dist/assets/images"))
    .setGenerateWebp(true)
    .setGenerateAvif(true)
    .setRemoveUnusedFiles(true)
    .start();
}

export const build = gulp.series(compressImages);
export default build;
```

---

### 4. React Projects (Vite, Next.js, Webpack 5 / Create React App / Rsbuild)

#### A) React + Vite (`vite.config.ts`)

Add a tiny custom Vite plugin that runs `CompressImagesAll` automatically on `buildStart` or `closeBundle` (thanks to the 2-tier `O(1)` cache, warm runs take only `~23 ms`!):

```ts
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { CompressImagesAll } from "compress-images-all";

function viteCompressImagesPlugin(): Plugin {
  return {
    name: "vite-plugin-compress-images-all",
    async closeBundle() {
      const stats = await new CompressImagesAll()
        .setSource(path.resolve(__dirname, "src/assets/images"))
        .setDestination(path.resolve(__dirname, "dist/assets/images"))
        .setGenerateWebp(true)
        .setGenerateAvif(true)
        .setRemoveUnusedFiles(true)
        .start();

      console.log(
        `[compress-images-all] Optimized ${stats.processedImages} images (${stats.cacheHitsStat} cached) in ${stats.durationMs}ms`
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), viteCompressImagesPlugin()],
});
```

#### B) React + Next.js (`scripts/optimize-images.mjs` + `package.json`)

Optimize all static media in `raw-assets/` -> `public/images/` (with automatic `.webp` and `.avif` derivatives for `<picture>` tags) before `next dev` or `next build`:

```js
// scripts/optimize-images.mjs
import path from "node:path";
import { CompressImagesAll } from "compress-images-all";

await new CompressImagesAll()
  .setSource(path.resolve("raw-assets/images"))
  .setDestination(path.resolve("public/images"))
  .setGenerateWebp(true)
  .setGenerateAvif(true)
  .setSyncDestination(true)
  .setRemoveUnusedFiles(true)
  .setDisplayLogging(true)
  .start();
```

In your React / Next.js `package.json`:

```json
{
  "scripts": {
    "images": "node scripts/optimize-images.mjs",
    "predev": "npm run images",
    "prebuild": "npm run images",
    "dev": "next dev",
    "build": "next build"
  }
}
```

#### C) React + Webpack 5 / Symfony Encore / Rsbuild (`webpack.config.js`)

Hook `CompressImagesAll` directly into Webpack's `afterEmit` lifecycle hook:

```js
const path = require("path");
const CompressImagesAll = require("compress-images-all");

class WebpackCompressImagesPlugin {
  apply(compiler) {
    compiler.hooks.afterEmit.tapPromise("WebpackCompressImagesPlugin", async () => {
      await new CompressImagesAll()
        .setSource(path.resolve(__dirname, "src/images"))
        .setDestination(path.resolve(__dirname, "build/images"))
        .setGenerateWebp(true)
        .setGenerateAvif(true)
        .setRemoveUnusedFiles(true)
        .start();
    });
  }
}

module.exports = {
  // ... your React / Encore webpack config
  plugins: [new WebpackCompressImagesPlugin()],
};
```

---

## ⚙️ Full Configuration API Reference

| Method | Default | Description |
| :--- | :---: | :--- |
| `setSource(path)` | `""` | Source directory containing input images and assets. |
| `setDestination(path)` | `""` | Output directory where optimized images and `.webp`/`.avif` derivatives are written. |
| `setCachedDirectory(path)` | Auto-detected | Explicit cache directory path. When omitted, auto-detects Symfony `var/cache`, Node `node_modules/.cache`, or OS temp dir. |
| `setAutoDetectCache(bool)` | `true` | Enables automatic cache directory discovery when `setCachedDirectory()` is not set. |
| `setCacheFilename(name)` | `"cachedFiles"` | Base filename for the JSON cache manifest (`<name>.json`). |
| `setExtensions(string[])` | `["jpg","jpeg","png","gif","ico","svg","webp","avif"]` | List of image extensions to optimize (or `["all"]`). |
| `setRemoveUnusedFiles(bool)` | `true` | Reference-counted cleanup of unused cache blobs + disk sweep for orphaned files. |
| `setSyncDestination(bool)` | `false` | Removes deleted source images (and their `.webp`/`.avif` siblings) from `destination`. |
| `setMoveSourceFiles(bool)` | `false` | Moves source files instead of keeping them in `source/` after compression. |
| `setCopyNotImages(bool)` | `false` | Copies non-image files (`.mp4`, `.pdf`, `.mov`, etc.) from `source` to `destination`. |
| `setRemoveTargetIfExists(bool)` | `false` | Unlinks existing destination file before restoring/copying. |
| `setGenerateWebp(bool)` | `false` | Generates `.webp` sibling files from `.jpg`, `.jpeg`, and `.png` images. |
| `setWebpOptions(object)` | `{ quality: 75 }` | Sharp WebP encoder options (`quality`, `lossless`, `effort`). |
| `setGenerateAvif(bool)` | `false` | Generates `.avif` sibling files from `.jpg`, `.jpeg`, and `.png` images. |
| `setAvifOptions(object)` | `{ quality: 65, speed: 6 }` | Sharp AVIF encoder options (`quality`, `lossless`, `speed`). |
| `setConcurrency(number)` | `2 × CPU cores` | Maximum number of parallel image optimization workers. |
| `setDisplayLogging(bool)` | `false` | Prints progress and cache hit logs to console or custom callback. |
| `setLoggingCallback(fn)` | `undefined` | Custom logger callback `(message: string) => void`. |

---

## 🧪 Running Unit Tests & Live Benchmark

```bash
# Run unit & 2-tier cache verification tests
npm test

# Run live benchmark on 261 images
npm run benchmark
```

## 📄 License

MIT © [hctlabs](https://github.com/happy-code-time)
