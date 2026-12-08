#!/usr/bin/env python3
"""Build the final TailCall demo MP4: compress the deadline-wait segment,
burn timed captions (retimed to the edit), export H.264 MP4 <= 3:00."""
import json, subprocess, sys, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "assets", "raw-recording", "video.webm")
STEPS = json.load(open(os.path.join(ROOT, "assets", "raw-recording", "steps.json")))
OUT = os.path.join(ROOT, "assets", "tailcall-demo.mp4")
ASS = os.path.join(ROOT, "assets", "raw-recording", "captions-final.ass")

# Edit map: [0,80) 1x, [80,300) 16x, [300,end) 1x
A, B, SPEED = 80.0, 300.0, 16.0

def map_t(t):
    if t <= A:
        return t
    if t <= B:
        return A + (t - A) / SPEED
    return A + (B - A) / SPEED + (t - B)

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
    "Style: Caption,DejaVu Sans,46,&H00FFFFFF,&H99000000,-1,2,64,3,2,0",
    "Style: Title,DejaVu Sans,72,&H00FFFFFF,&H99000000,-1,8,80,3,2,0",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Text",
]
# Opening title card (first 4 seconds)
lines.append(f"Dialogue: 0,{ts(0.3)},{ts(4.2)},Title,TailCall — prediction markets for Solana's long tail")
mapped = [(map_t(s["t"]), s["caption"]) for s in STEPS]
for i, (t, cap) in enumerate(mapped):
    end = mapped[i + 1][0] if i + 1 < len(mapped) else t + 4
    end = max(end, t + 2.5)
    lines.append(f"Dialogue: 0,{ts(t)},{ts(end)},Caption,{cap}")
open(ASS, "w").write("\n".join(lines) + "\n")

fc = (
    f"[0:v]trim=0:{A},setpts=PTS-STARTPTS[v0];"
    f"[0:v]trim={A}:{B},setpts=(PTS-STARTPTS)/{SPEED}[v1];"
    f"[0:v]trim={B},setpts=PTS-STARTPTS[v2];"
    f"[v0][v1][v2]concat=n=3:v=1:a=0,subtitles={ASS}[vout]"
)
cmd = [
    "ffmpeg", "-y", "-i", RAW,
    "-filter_complex", fc,
    "-map", "[vout]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-crf", "20", "-preset", "medium",
    "-an", "-movflags", "+faststart", OUT,
]
print(" ".join(cmd))
r = subprocess.run(cmd, capture_output=True, text=True)
print(r.stderr[-2000:])
if r.returncode != 0:
    sys.exit(r.returncode)
probe = subprocess.run(
    ["ffprobe", "-v", "error", "-show_entries", "format=duration,size", "-of", "default=noprint_wrappers=1", OUT],
    capture_output=True, text=True,
)
print(probe.stdout)
