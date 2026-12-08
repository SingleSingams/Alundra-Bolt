#!/bin/bash
# two-pass EBU R128 loudness normalisation to -16 LUFS / -1.5 dBTP, mono 64 kbit/s
in="$1"; out="$2"
j=$(ffmpeg -hide_banner -nostats -i "$in" -af loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
mi=$(echo "$j" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['input_i'])")
mtp=$(echo "$j" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['input_tp'])")
mlra=$(echo "$j" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['input_lra'])")
mth=$(echo "$j" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['input_thresh'])")
off=$(echo "$j" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['target_offset'])")
ffmpeg -hide_banner -loglevel error -y -i "$in" -af "loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=$mi:measured_TP=$mtp:measured_LRA=$mlra:measured_thresh=$mth:offset=$off:linear=true,aresample=44100" -ac 1 -c:a libmp3lame -b:a 64k "$out"
