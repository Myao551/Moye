import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const svg = readFileSync('public/feather.svg', 'utf8').replaceAll('#cf663f', 'white')
const png = new Resvg(svg, { background: '#d97140', fitTo: { mode: 'width', value: 256 } }).render().asPng()
const header = Buffer.alloc(22)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
header.writeUInt16LE(1, 10)
header.writeUInt16LE(32, 12)
header.writeUInt32LE(png.length, 14)
header.writeUInt32LE(22, 18)
writeFileSync('.cache/moye.ico', Buffer.concat([header, png]))

const locks = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
let notices = ''
for (const [dir, info] of Object.entries(locks)) {
  if (!dir || info.dev || !existsSync(dir)) continue
  const file = readdirSync(dir).find(name => /^license(\.(md|txt))?$/i.test(name))
  if (file) notices += dir + ' ' + info.version + '\n' + readFileSync(join(dir, file), 'utf8') + '\n\n'
}
writeFileSync(join(process.argv[2], 'ThirdParty.txt'), notices)
