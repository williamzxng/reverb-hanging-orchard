import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)
const read = (name, encoding = 'utf8') => readFileSync(new URL(name, dist), encoding)
const license = read('../node_modules/three/LICENSE').trim()
const page = read('index.html')
// Production minification removes module comments. Preserve provenance in
// the self-contained game as well as in the adjacent text file.
const foley = read('../src/foley-takes.js').match(/^\/\*! @license ([\s\S]*?)\*\//)?.[1].replace(/^ \* /gm,'').trim()
assert(foley?.startsWith('CC0-1.0') && !foley.includes('-->'), 'Missing foley credits')

// Vite emits a single entry module and stylesheet. Fail loudly if the
// bundle splits, so the portable copy never silently needs a local server.
const entry = page.match(/<script type="module"[^>]* src="\/(assets\/[\w.-]+\.js)"><\/script>/)
const style = page.match(/<link rel="stylesheet"[^>]* href="\/(assets\/[\w.-]+\.css)">/)
assert(entry && style, 'Expected a Vite module and stylesheet in dist/index.html')
const css = read(style[1])
let js = read(entry[1])
assert.doesNotMatch(js, /\bimport\s*(?:\(|["'{*])|<\/script/i)
assert.doesNotMatch(css, /@import|url\(\s*["']?(?!data:)|<\/style/i)

for (const name of ['paving.png','rig-lod.bin']) {
  const path = '/' + name
  assert.equal(js.split(path).length, 2, 'Expected one texture reference to ' + path)
  js = js.replace(path, () => 'data:'+(name.endsWith('.bin')?'application/octet-stream':'image/png')+';base64,'+read(name, 'base64'))
}

// Keep module execution deferred until the DOM is ready. Replacement
// callbacks preserve any literal dollar sequences inside the bundles.
const portable = page
  .replace(style[0], () => '<style>' + css + '</style>')
  .replace(entry[0], () => '<!-- Three.js\n' + license + '\n\n' + foley + '\n-->\n  <script type="module">\n' + js + '\n</script>')
assert.doesNotMatch(portable, /<(?:script|link|img)\b[^>]*\s(?:src|href)="(?!data:)/i)

writeFileSync(new URL('THREE-LICENSE.txt', dist), license + '\n')
writeFileSync(new URL('FOLEY-CREDITS.txt', dist), foley + '\n')
writeFileSync(new URL('REVERB.html', dist), portable)
console.log('Offline game written to dist/REVERB.html (' + (Buffer.byteLength(portable) / 1048576).toFixed(2) + ' MiB)')
