#!/usr/bin/env bash
# Build a silent, captioned TailCall demo video from screenshots.
# Usage:
#   tools/make-demo-video.sh [screenshots_dir] [captions_file] [output_mp4]
# Defaults: web/screenshots, docs/demo-captions.txt, assets/tailcall-demo.mp4
# Captions file: one caption per screenshot, in filename order. Missing captions are blank.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SHOTS_DIR="${1:-$ROOT/web/screenshots}"
CAPTIONS="${2:-$ROOT/docs/demo-captions.txt}"
OUT="${3:-$ROOT/assets/tailcall-demo.mp4}"
FONT="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
SEG_SECONDS="${SEG_SECONDS:-7}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [[ ! -d "$SHOTS_DIR" ]]; then
  echo "Screenshots directory not found: $SHOTS_DIR" >&2
  exit 1
fi

mapfile -t SHOTS < <(find "$SHOTS_DIR" -maxdepth 1 -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' \) | sort)
if [[ ${#SHOTS[@]} -eq 0 ]]; then
  echo "No screenshots found in $SHOTS_DIR" >&2
  exit 1
fi

mkdir -p "$(dirname "$OUT")"

# Title card (4s)
ffmpeg -y -f lavfi -i "color=c=0x0b1020:s=1920x1080:r=30:d=4" \
  -vf "drawtext=fontfile=$FONT:text='TailCall':fontcolor=white:fontsize=120:x=(w-text_w)/2:y=(h-text_h)/2-90,drawtext=fontfile=$FONT:text='Prediction markets for Solana long-tail outcomes':fontcolor=0x9be7c4:fontsize=44:x=(w-text_w)/2:y=(h-text_h)/2+40,drawtext=fontfile=$FONT:text='Devnet demo - settled by Pyth prices':fontcolor=0xb8c0d8:fontsize=36:x=(w-text_w)/2:y=(h-text_h)/2+110" \
  -c:v libx264 -pix_fmt yuv420p -r 30 "$TMP/seg-title.mp4" >/dev/null 2>&1
echo "file '$TMP/seg-title.mp4'" > "$TMP/concat.txt"

# Screenshot segments
idx=0
for shot in "${SHOTS[@]}"; do
  caption=""
  if [[ -f "$CAPTIONS" ]]; then
    caption="$(sed -n "$((idx+1))p" "$CAPTIONS" || true)"
  fi
  capfile="$TMP/caption-$idx.txt"
  printf '%s' "$caption" > "$capfile"
  seg="$TMP/seg-$idx.mp4"
  if [[ -n "$caption" ]]; then
    ffmpeg -y -loop 1 -t "$SEG_SECONDS" -i "$shot" \
      -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0b1020,drawtext=fontfile=$FONT:textfile=$capfile:fontcolor=white:fontsize=40:box=1:boxcolor=black@0.55:boxborderw=18:x=(w-text_w)/2:y=h-text_h-48" \
      -c:v libx264 -pix_fmt yuv420p -r 30 "$seg" >/dev/null 2>&1
  else
    ffmpeg -y -loop 1 -t "$SEG_SECONDS" -i "$shot" \
      -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0b1020" \
      -c:v libx264 -pix_fmt yuv420p -r 30 "$seg" >/dev/null 2>&1
  fi
  echo "file '$seg'" >> "$TMP/concat.txt"
  idx=$((idx+1))
done

# End card (4s)
ffmpeg -y -f lavfi -i "color=c=0x0b1020:s=1920x1080:r=30:d=4" \
  -vf "drawtext=fontfile=$FONT:text='Built on Solana devnet':fontcolor=white:fontsize=64:x=(w-text_w)/2:y=(h-text_h)/2-40,drawtext=fontfile=$FONT:text='github.com/mikeykun477/tailcall':fontcolor=0x9be7c4:fontsize=40:x=(w-text_w)/2:y=(h-text_h)/2+50" \
  -c:v libx264 -pix_fmt yuv420p -r 30 "$TMP/seg-end.mp4" >/dev/null 2>&1
echo "file '$TMP/seg-end.mp4'" >> "$TMP/concat.txt"

ffmpeg -y -f concat -safe 0 -i "$TMP/concat.txt" -c copy "$OUT" >/dev/null 2>&1
echo "Wrote $OUT"
ffprobe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 "$OUT" || true
