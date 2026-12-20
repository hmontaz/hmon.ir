const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const root = path.join(__dirname, '..')
const pages = [
	['index.html', 'https://hmon.ir/'],
	['vstplugins/midimapper/index.html', 'https://hmon.ir/vstplugins/midimapper/'],
	['beat/calculator.htm', 'https://hmon.ir/beat/calculator.htm'],
	['digitech/whammy.htm', 'https://hmon.ir/digitech/whammy.htm'],
	['chords/default.htm', 'https://hmon.ir/chords/default.htm'],
	['icons/index.html', 'https://hmon.ir/icons/index.html'],
	['icons/daw.html', 'https://hmon.ir/icons/daw.html']
]

test('pages expose unique, consistent search and sharing metadata in their HTML', () => {
	const titles = new Set()
	const descriptions = new Set()
	for (const [file, canonical] of pages) {
		const html = fs.readFileSync(path.join(root, ...file.split('/')), 'utf8')
		const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
		const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1]
		const ogUrl = html.match(/<meta property="og:url" content="([^"]+)"/)?.[1]
		const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1]
		assert.ok(title, file)
		assert.ok(description, file)
		assert.ok(!titles.has(title), file)
		assert.ok(!descriptions.has(description), file)
		titles.add(title)
		descriptions.add(description)
		assert.ok(html.includes(`<link rel="canonical" href="${canonical}"`), file)
		assert.equal(ogUrl, canonical, file)
		assert.ok(html.includes('name="twitter:card"'), file)
		assert.ok(image?.startsWith('https://hmon.ir/'), file)
		const imagePath = decodeURIComponent(new URL(image).pathname).slice(1)
		assert.ok(fs.existsSync(path.join(root, ...imagePath.split('/'))), file)
	}
})

test('homepage search and sharing metadata describe the site consistently', () => {
	const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
	const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
	const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1]
	assert.match(description, /music tools.*free open-source MIDI Mapper VST3 plugin.*coding projects and music/i)
	assert.ok(html.includes('<meta property="og:type" content="website"'))
	for (const selector of ['property="og:title"', 'name="twitter:title"']) {
		assert.ok(html.includes(`<meta ${selector} content="${title}"`))
	}
	for (const selector of ['property="og:description"', 'name="twitter:description"']) {
		assert.ok(html.includes(`<meta ${selector} content="${description}"`))
	}
})

test('MIDI Mapper describes its free and open-source status on the page and in sharing metadata', () => {
	const html = fs.readFileSync(path.join(root, 'vstplugins', 'midimapper', 'index.html'), 'utf8')
	for (const selector of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
		const tag = html.match(new RegExp(`<meta ${selector}[^>]*>`))?.[0]
		assert.match(tag, /free, open-source/i)
	}
	assert.match(html, /<p>[^<]*free, open-source[^<]*<\/p>/i)
})
