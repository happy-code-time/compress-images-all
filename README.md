# 🖼️ `@hctlabs/compress-images-all` (v2.0.0)

[![License: MIT](https://img.shields.io/badge/License-MIT-00f5d4.svg)](https://opensource.org/licenses/MIT)
[![Engine: sharp & SVGO](https://img.shields.io/badge/Engine-sharp%20%2B%20SVGO-10b981.svg)](#)
[![Author: hctlabs](https://img.shields.io/badge/Author-hctlabs-38bdf8.svg)](https://github.com/happy-code-time)

Ultra-fast concurrent image optimizer (`JPEG`, `PNG`, `GIF`, `SVG`, `WebP`, `AVIF`) powered by `sharp` and `svgo`, featuring a **2-tier auto-detected cache (`mtime+size` -> `SHA-256`)**, reference-counted orphan cleanup, `viewBox`-safe SVG minification, and move/copy modes.

---

## ✨ Features

* **Concurrent Worker Pool**: Optimizes raster (`JPEG`, `PNG`, `GIF`) and vector (`SVG`) assets in parallel with optional `WebP` and `AVIF` sibling generation.
* **2-Tier Cache Engine**:
  * **Tier 1 (`O(1)` stat check)**: Instant warm-build skip when file `size` and `mtimeMs` match the manifest.
  * **Tier 2 (`SHA-256` content digest)**: Reuses cached compressed output across branches/CI even if timestamps change.
* **Orphan & Unused Asset Cleanup**: Automatically removes stale destination files and unreferenced cache blobs when `setRemoveUnusedFiles(true)` is enabled.

---

## 🚀 Usage

```js
import { CompressImagesAll } from "@hctlabs/compress-images-all";

const stats = await new CompressImagesAll()
  .setSource("assets/images")
  .setDestination("public/images")
  .setCachedDirectory("var/cache/images")
  .setRemoveUnusedFiles(true)
  .setGenerateWebp(true)
  .setGenerateAvif(true)
  .start();

console.log(stats);
```
