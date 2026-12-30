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
const stage = process.argv[2]
writeFileSync(join(stage, 'Moye-LICENSE.txt'), readFileSync('LICENSE'))
let notices = ''
for (const [dir, info] of Object.entries(locks)) {
  if (!dir || info.dev || !existsSync(dir)) continue
  const file = readdirSync(dir).find(name => /^licen[cs]e(?:-[\w.-]+)?(?:\.(md|txt))?$/i.test(name))
  if (!file) throw new Error('Missing third-party license for ' + dir)
  notices += dir + ' ' + info.version + '\n' + readFileSync(join(dir, file), 'utf8') + '\n\n'
}
// idb-keyval ships only a short Apache notice. KaTeX fonts have their own license.
notices += 'idb-keyval — Apache License 2.0\n' + readFileSync('licenses/Apache-2.0.txt', 'utf8')
notices += '\n\nKaTeX fonts\n' + readFileSync('licenses/KaTeX-fonts.txt', 'utf8')
writeFileSync(join(stage, 'ThirdParty.txt'), notices)
