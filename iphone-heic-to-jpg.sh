#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# @hctlabs/compress-images-all — Batch iPhone HEIC -> JPG/PNG Converter
# Converts all *.heic / *.HEIC photos inside ./source/ using libheif-examples
# Usage:
#   ./iphone-heic-to-jpg.sh        # converts to .jpg (default)
#   ./iphone-heic-to-jpg.sh -p     # converts to .png
# ==============================================================================

if ! command -v heif-convert &>/dev/null; then
    echo "heif-convert command could not be found."
    echo "Please install 'libheif-examples' first:"
    echo "  sudo apt install libheif-examples"
    exit 1
fi

fileExtension="jpg"
while getopts ":p" flag; do
    case "${flag}" in
        p) fileExtension="png" ;;
        *) ;;
    esac
done

SOURCE_DIR="${1:-./source}"
if [ ! -d "$SOURCE_DIR" ]; then
    echo "Source directory '$SOURCE_DIR' does not exist."
    exit 1
fi

start_time=$(date +%s.%3N)
count=0

while IFS= read -r -d '' file; do
    outputFileName="${file%.*}.${fileExtension}"
    echo "Converting file: $file -> $outputFileName"
    heif-convert "$file" "$outputFileName"
    count=$((count + 1))
done < <(find "$SOURCE_DIR" -type f -iname "*.heic" -print0)

end_time=$(date +%s.%3N)
elapsed=$(awk "BEGIN {printf \"%.3f\", $end_time - $start_time}")
echo -e "\nConverted $count HEIC file(s) in \e[32m${elapsed}s\e[39m."
