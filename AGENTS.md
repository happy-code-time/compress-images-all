# 🤖 AGENTS.md — `@hctlabs/compress-images-all`

## 1. Overview & Locations
- **Package**: `@hctlabs/compress-images-all` (`v2.0.0`)
- **Author**: `hctlabs`
- **GitHub Repository**: `git@github.com:happy-code-time/compress-images-all.git` (branch `master`)
- **Primary Workspace Path**: `/home/code33/Projects/hctlabs/compress-images-all`
- **Local Photo Compression Clone**: `/home/code33/Pictures/compress-images-all` (used by the user for local batch photo compression in `source/` -> `public/` via `node node.js` and `./iphone-heic-to-jpg.sh`)

## 2. Architecture & Key Files
- `lib/index.mjs` & `lib/index.d.ts`: Core ESM + TypeScript definitions for `CompressImagesAll` v2.0 (`sharp` + `svgo` worker pool, 2-tier `O(1)` stat + `SHA-256` cache, `COPYFILE_FICLONE`, reference-counted orphan cleanup).
- `node.js`: Standalone CLI runner that compresses `./source` into `./public` and prints a formatted summary table.
- `iphone-heic-to-jpg.sh`: Batch converter for iPhone `.heic` / `.HEIC` photos in `./source` using `heif-convert`.
- `docs/hero-banner.jpg` & `docs/benchmark-comparison.svg`: Visual README assets and benchmark charts.
- `tests/compress-images-all.test.mjs`: Node.js test suite (`npm test`).

## 3. Operational Rules
1. **Never Commit Personal Photos**: Always keep `source/*` (except `source/.gitkeep`) and `public/*` (except `public/.gitkeep`) in `.gitignore`.
2. **Keep `~/Pictures/compress-images-all` Synced**: When updating code or scripts in `/home/code33/Projects/hctlabs/compress-images-all`, sync code changes to `/home/code33/Pictures/compress-images-all` without deleting any user files inside `source/` or `public/`.
3. **SSH Key for GitHub Push**:
   ```bash
   git config core.sshCommand "ssh -i /home/code33/.ssh/id_ed25519_dietspremium -o IdentitiesOnly=yes"
   ```
