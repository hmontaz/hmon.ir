const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const script = fs.readFileSync(path.join(__dirname, '..', 'icons', 'resources', 'scripts', 'page.js'), 'utf8')

function openPage(search, collection = 'blackfolder') {
	const document = { title: '', body: { dataset: { collection } } }
	const text = {}
	const attributes = {}
	const calls = []
	function $(selector) {
		if (selector === document) return { ready(callback) { callback() } }
		return {
			text(value) { text[selector] = value },
			attr(name, value) { attributes[selector] = { name, value } },
			remove() { attributes[selector] = 'removed' }
		}
	}
	vm.runInNewContext(script, {
		$, document, URLSearchParams,
		window: { location: { search } },
		icons: { blackfolder: [], daw: [] },
		handler: { init(src, icons) { calls.push({ src, icons }) } }
	})
	return { document, text, attributes, calls }
}

test('shows the selected icon collection and initializes its downloads', () => {
	for (const [search, collection, title, format, src, canonical] of [
		['', 'blackfolder', 'Black Folder Icons', 'ICO', 'blackfolder', 'index.html'],
		['?src=blackfolder', 'blackfolder', 'Black Folder Icons', 'ICO', 'blackfolder', 'index.html'],
		['?src=daw', 'blackfolder', 'DAW Track Icons', 'PNG', 'daw', 'daw.html'],
		['', 'daw', 'DAW Track Icons', 'PNG', 'daw', 'daw.html']
	]) {
		const page = openPage(search, collection)
		assert.equal(page.document.title, `${title} | ${format} Downloads`)
		assert.equal(page.text['#page-title'], title)
		assert.match(page.text['#page-description'], new RegExp(format))
		assert.equal(page.calls.length, 1)
		assert.equal(page.calls[0].src, src)
		assert.equal(page.attributes['link[rel="canonical"]'].value, `https://hmon.ir/icons/${canonical}`)
	}
})

test('reports an unknown icon collection without initializing downloads', () => {
	const page = openPage('?src=unknown')
	assert.equal(page.document.title, 'Icon collection not found')
	assert.match(page.text['#page-description'], /home page/)
	assert.equal(page.calls.length, 0)
	assert.equal(page.attributes['meta[name="robots"]'].value, 'noindex, follow')
	assert.equal(page.attributes['link[rel="canonical"]'], 'removed')
})
