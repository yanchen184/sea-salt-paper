// 把 record.mjs 的雙視角素材合成驗收片：左房主、右客人，下方字幕條，快轉區段加速。
// 用法：node vdd/compose.mjs <素材資料夾> [目標秒數=110]
// 產出：<素材資料夾>/acceptance.mp4、acceptance.sheet.png
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2]
const target = Number(process.argv[3] ?? 110)
if (!dir) throw new Error('用法：node vdd/compose.mjs <素材資料夾> [目標秒數]')
const { guestOffset, captions, speedups } = JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8'))

const end = Math.max(...captions.map((c) => c.end ?? c.start)) / 1000
// 第一局：每段字幕原速播 HOLD 秒，之後到下一段字幕前以 ROUND1_SPEED 快轉
const HOLD = 7
const ROUND1_SPEED = 8
const playFrom = captions.findIndex((c) => c.text.startsWith('開局'))
const scoring = captions.findIndex((c) => c.text.startsWith('第一局結算'))
const round1 = []
for (let i = playFrom; i >= 0 && i < scoring; i++) {
  const from = captions[i].start / 1000 + HOLD
  const to = captions[i + 1].start / 1000
  if (to - from > 2) round1.push({ start: from, end: to, speed: ROUND1_SPEED })
}
const later = speedups.map((s) => ({ start: s.start / 1000, end: s.end / 1000 }))
const laterLen = later.reduce((n, s) => n + s.end - s.start, 0)
const round1Len = round1.reduce((n, s) => n + s.end - s.start, 0)
const normalLen = end - laterLen - round1Len + round1Len / ROUND1_SPEED
const speed = laterLen === 0 ? 1 : Math.max(2, Math.ceil(laterLen / Math.max(8, target - normalLen)))
const fast = [...round1, ...later.map((s) => ({ ...s, speed }))].sort((a, b) => a.start - b.start)
const fastLen = round1Len + laterLen

const assTime = (s) => {
  const cs = Math.round(s * 100)
  const h = Math.floor(cs / 360000)
  const m = Math.floor((cs % 360000) / 6000)
  const sec = Math.floor((cs % 6000) / 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}
const events = captions.map((c, i) => {
  const stop = (c.end ?? captions[i + 1]?.start ?? c.start + 3000) / 1000
  return `Dialogue: 0,${assTime(c.start / 1000)},${assTime(stop)},Cap,,0,0,0,,${c.text}`
})
for (const s of fast) events.push(`Dialogue: 1,${assTime(s.start)},${assTime(s.end)},Fast,,0,0,0,,快轉 ×${s.speed}`)
writeFileSync(
  join(dir, 'captions.ass'),
  [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 1080',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Cap,Microsoft JhengHei,40,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,2,40,40,20,1',
    'Style: Fast,Microsoft JhengHei,44,&H0042B9F5,&H0042B9F5,&H00202020,&H80000000,1,0,0,0,100,100,0,0,3,10,0,8,40,40,24,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n'),
  'utf8',
)

// 原速與快轉交錯的區段
// 錄影開頭約 1–2 秒頁面仍在載入（客人視角白畫面），成品從 LEAD_IN 秒開始
const LEAD_IN = 2
const segs = []
let t = LEAD_IN
for (const s of fast) {
  if (s.start > t) segs.push({ start: t, end: s.start, speed: 1 })
  segs.push(s)
  t = s.end
}
if (end > t) segs.push({ start: t, end, speed: 1 })

const base = [
  `[1:v]tpad=start_duration=${(guestOffset / 1000).toFixed(3)}:start_mode=clone[g]`,
  `[0:v][g]hstack=inputs=2,fps=30,pad=1920:1080:0:0:color=0x14283c,subtitles=captions.ass:fontsdir=C\\\\:/Windows/Fonts,split=${segs.length}${segs.map((_, i) => `[s${i}]`).join('')}`,
  ...segs.map((s, i) => `[s${i}]trim=${s.start.toFixed(3)}:${s.end.toFixed(3)},setpts=(PTS-STARTPTS)/${s.speed}[v${i}]`),
  `${segs.map((_, i) => `[v${i}]`).join('')}concat=n=${segs.length}:v=1:a=0,fps=30[out]`,
].join(';')

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd: dir, stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`ffmpeg 失敗：${r.status}`)
}
ffmpeg(['-i', 'host.webm', '-i', 'guest.webm', '-filter_complex', base, '-map', '[out]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'acceptance.mp4'])
ffmpeg(['-i', 'acceptance.mp4', '-vf', 'fps=1,scale=320:-1,tile=8x16', '-frames:v', '1', 'acceptance.sheet.png'])
const total = segs.reduce((n, s) => n + (s.end - s.start) / s.speed, 0)
console.log(`快轉素材 ${fastLen.toFixed(1)}s（第一局 ×${ROUND1_SPEED}、第 2 局起 ×${speed}），成品約 ${total.toFixed(1)}s`)
