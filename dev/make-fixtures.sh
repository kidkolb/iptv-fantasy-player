#!/bin/sh
# Regenerates the synthetic test clips (colour bars and a tone). Needs ffmpeg.
set -eu
cd "$(dirname "$0")/fixtures"
rm -f ./*.ts ./*.mp4
SRC="-f lavfi -i testsrc2=size=480x270:rate=25:duration=12 -f lavfi -i sine=frequency=330:duration=12"
ENC="-c:v libx264 -preset veryslow -b:v 120k -pix_fmt yuv420p -profile:v main -g 50 -keyint_min 50 -sc_threshold 0 -c:a aac -b:a 32k -ac 1 -shortest"
ffmpeg -v error -y $SRC $ENC -movflags +faststart -map_metadata -1 clip.mp4
ffmpeg -v error -y -i clip.mp4 -c copy -f mpegts clip.ts
ffmpeg -v error -y -i clip.mp4 -c copy -f hls -hls_time 4 -hls_list_size 0 -hls_segment_filename 'seg%d.ts' tmp.m3u8
grep EXTINF tmp.m3u8; rm tmp.m3u8
# The movie also has a second language and subtitles.
printf '1\n00:00:00,500 --> 00:00:11,500\nThese are subtitles\n' > tmp.srt
ffmpeg -v error -y -i clip.mp4 -f lavfi -i sine=frequency=520:duration=12 -i tmp.srt -map 0:v -map 0:a -map 1:a -map 2:s -c:v copy -c:a:0 copy -c:a:1 aac -b:a:1 32k -c:s mov_text \
  -metadata:s:a:0 language=eng -metadata:s:a:1 language=spa -metadata:s:s:0 language=eng -movflags +faststart tmp.mp4
mv tmp.mp4 clip.mp4; rm tmp.srt
i=0
for c in "0x1b3a4b:0xd98e04" "0x3d1f3a:0xe4572e" "0x17403a:0xa8c686"; do
  ffmpeg -v error -y -f lavfi -i "gradients=s=240x360:c0=${c%%:*}:c1=${c##*:}:x0=0:y0=360:x1=240:y1=0:d=1" -frames:v 1 -q:v 6 "poster$i.jpg"
  i=$((i+1))
done
