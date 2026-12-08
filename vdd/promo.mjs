// 用 record.mjs 的真實雙視角素材剪約 60 秒宣傳片：標題卡 → 真實對局片段 → 結尾卡。
// 用法：node vdd/promo.mjs <素材資料夾>
// 產出：<素材資料夾>/promo.mp4、promo.sheet.png
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2]
if (!dir) throw new Error('用法：node vdd/promo.mjs <素材資料夾>')
const { guestOffset, captions, speedups } = JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8'))

const at = (prefix) => {
  const c = captions.find((x) => x.text.startsWith(prefix))
  if (!c) throw new Error(`timeline 找不到字幕：${prefix}`)
  return c.start / 1000
}
const fast = speedups[0]
const fastStart = fast.start / 1000
const fastEnd = fast.end / 1000
const firstAction = captions.find((c) => c.text.startsWith('從牌庫') || c.text.startsWith('直接拿'))
const playStart = (firstAction?.start ?? captions.find((c) => c.text.startsWith('開局')).start) / 1000

// 每段：素材起點、長度、播放速度、宣傳字幕
const clips = [
  { from: at('在大廳點'), len: 4.5, speed: 1, text: '從 game.yanchen.app 大廳一鍵進場，不用另外註冊' },
  { from: at('房主輸入暱稱'), len: 7, speed: 1, text: '開一間房，把房號傳給朋友就能一起玩' },
  { from: playStart, len: 12, speed: 1, text: '抽牌、拿棄牌，收集成對的海洋卡' },
  { from: playStart + 12, len: 16, speed: 2, text: '打出對子發動效果：偷看棄牌、多一回合、多抽一張' },
  { from: at('第一局結算'), len: 5, speed: 1, text: '湊到 7 分就能喊停，雙方即時看到同一份分數' },
  { from: fastStart, len: Math.min(30, fastEnd - fastStart), speed: 6, text: '一局接一局，先達目標分的人獲勝' },
  { from: at('遊戲結束'), len: 5, speed: 1, text: '線上 2–4 人，手機桌機都能玩' },
]
const TITLE = 5
const ENDCARD = 5

const segOut = clips.map((c) => c.len / c.speed)
const total = TITLE + segOut.reduce((a, b) => a + b, 0) + ENDCARD

const assTime = (s) => {
  const cs = Math.round(s * 100)
  const h = Math.floor(cs / 360000)
  const m = Math.floor((cs % 360000) / 6000)
  const sec = Math.floor((cs % 6000) / 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}
const events = [
  `Dialogue: 0,${assTime(0.3)},${assTime(TITLE)},Title,,0,0,0,,{\\fad(400,300)}海鹽與紙`,
  `Dialogue: 0,${assTime(0.8)},${assTime(TITLE)},Sub,,0,0,0,,{\\fad(400,300)}Sea Salt & Paper・線上 2–4 人卡牌遊戲`,
  `Dialogue: 0,${assTime(1.4)},${assTime(TITLE)},Url,,0,0,0,,{\\fad(400,300)}salt.yanchen.app`,
]
let t = TITLE
clips.forEach((c, i) => {
  events.push(`Dialogue: 0,${assTime(t + 0.2)},${assTime(t + segOut[i] - 0.1)},Cap,,0,0,0,,${c.text}`)
  if (c.speed > 1) events.push(`Dialogue: 1,${assTime(t)},${assTime(t + segOut[i])},Fast,,0,0,0,,快轉 ×${c.speed}`)
  t += segOut[i]
})
events.push(
  `Dialogue: 0,${assTime(t + 0.2)},${assTime(total)},Title,,0,0,0,,{\\fad(400,0)}找朋友來一局`,
  `Dialogue: 0,${assTime(t + 0.6)},${assTime(total)},Url,,0,0,0,,{\\fad(400,0)}game.yanchen.app → 海鹽與紙`,
)
writeFileSync(
  join(dir, 'promo.ass'),
  [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 1080',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Title,Microsoft JhengHei,120,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,8,0,1,0,0,5,40,40,0,1',
    'Style: Sub,Microsoft JhengHei,48,&H00E8D9B8,&H00E8D9B8,&H00000000,&H00000000,0,0,0,0,100,100,2,0,1,0,0,2,40,40,380,1',
    'Style: Url,Microsoft JhengHei,44,&H0042B9F5,&H0042B9F5,&H00000000,&H00000000,1,0,0,0,100,100,2,0,1,0,0,2,40,40,300,1',
    'Style: Cap,Microsoft JhengHei,48,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,2,40,40,18,1',
    'Style: Fast,Microsoft JhengHei,44,&H0042B9F5,&H0042B9F5,&H00202020,&H80000000,1,0,0,0,100,100,0,0,3,10,0,8,40,40,24,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n'),
  'utf8',
)

const BG = '0x14283c'
const filter = [
  `[1:v]tpad=start_duration=${(guestOffset / 1000).toFixed(3)}:start_mode=clone[g]`,
  `[0:v][g]hstack=inputs=2,fps=30,pad=1920:1080:0:0:color=${BG},split=${clips.length}${clips.map((_, i) => `[s${i}]`).join('')}`,
  ...clips.map((c, i) => `[s${i}]trim=${c.from.toFixed(3)}:${(c.from + c.len).toFixed(3)},setpts=(PTS-STARTPTS)/${c.speed}[v${i}]`),
  `color=c=${BG}:s=1920x1080:r=30:d=${TITLE}[title]`,
  `color=c=${BG}:s=1920x1080:r=30:d=${ENDCARD}[end]`,
  `[title]${clips.map((_, i) => `[v${i}]`).join('')}[end]concat=n=${clips.length + 2}:v=1:a=0,fps=30,subtitles=promo.ass:fontsdir=C\\\\:/Windows/Fonts[out]`,
].join(';')

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd: dir, stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`ffmpeg 失敗：${r.status}`)
}
ffmpeg(['-i', 'host.webm', '-i', 'guest.webm', '-filter_complex', filter, '-map', '[out]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'promo.mp4'])
ffmpeg(['-i', 'promo.mp4', '-vf', 'fps=1,scale=320:-1,tile=8x8', '-frames:v', '1', 'promo.sheet.png'])
console.log(`宣傳片約 ${total.toFixed(1)}s`)
