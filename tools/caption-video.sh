#!/usr/bin/env bash
# Burn timed captions into the Playwright demo recording and export MP4.
# Usage: tools/caption-video.sh [raw_dir] [output_mp4]
# Defaults: assets/raw-recording, assets/tailcall-demo.mp4
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RAW="${1:-$ROOT/assets/raw-recording}"
OUT="${2:-$ROOT/assets/tailcall-demo.mp4}"
mkdir -p "$(dirname "$OUT")"

python3 - "$RAW/steps.json" "$RAW/captions.ass" <<'PY'
import json, sys
steps = json.load(open(sys.argv[1]))
def ts(s):
    h = int(s // 3600); m = int((s % 3600) // 60); sec = s % 60
    return f"{h}:{m:02d}:{sec:05.2f}"
lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1920",
    "PlayResY: 1080",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, BackColour, Bold, Alignment, MarginV, BorderStyle, Outline, Shadow",
    "Style: Caption,DejaVu Sans,44,&H00FFFFFF,&H99000000,-1,2,60,3,2,0",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Text",
]
for i, st in enumerate(steps):
    start = st["t"]
    end = steps[i + 1]["t"] if i + 1 < len(steps) else start + 5
    end = max(end, start + 2.5)
    text = st["caption"].replace("\n", "\\N")
    lines.append(f"Dialogue: 0,{ts(start)},{ts(end)},Caption,{text}")
open(sys.argv[2], "w").write("\n".join(lines) + "\n")
print(f"Wrote {len(steps)} captions")
PY

ffmpeg -y -i "$RAW/video.webm" -vf "subtitles=$RAW/captions.ass" -c:v libx264 -pix_fmt yuv420p -r 30 -c:a aac "$OUT" >/dev/null 2>&1 || \
ffmpeg -y -i "$RAW/video.webm" -vf "subtitles=$RAW/captions.ass" -c:v libx264 -pix_fmt yuv420p -r 30 -an "$OUT" >/dev/null 2>&1
echo "Wrote $OUT"
ffprobe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 "$OUT" || true
