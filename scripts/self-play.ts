import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runSelfPlay } from '../src/engine/selfplay'

const games = Number(process.argv[2] ?? 400)
const metrics = runSelfPlay(games)
const out = resolve(import.meta.dirname, '../docs/metrics/self-play.json')
mkdirSync(resolve(out, '..'), { recursive: true })
writeFileSync(out, `${JSON.stringify(metrics, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(metrics, null, 2)}\n已寫入 ${out}\n`)
