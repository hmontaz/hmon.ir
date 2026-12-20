const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')

test('requested cards wrap their content in one link to the existing destination', () => {
	const cards = [...html.matchAll(/<div class="card[^"]*\blinked-card\b[^"]*">\s*<a\s+([^>]*)>([\s\S]*?)<\/a>\s*<\/div>/g)]
	const expected = new Map([
		['Whammy MIDI Assistant', ['digitech/whammy.htm', true]],
		['Beat Calculator', ['beat/calculator.htm', false]],
		['Fretboard', ['fretboard/fretboard.html', true]],
		['Guitar Chord Voicings', ['chords/default.htm', true]],
		['Mode Craft', ['modecraft', true]],
		['MIDI Mapper', ['vstplugins/midimapper', false]],
		['Black Folder Icons', ['icons/index.html', false]],
		['DAW Track Icons', ['icons/daw.html', false]],
		['Harmonious Mayhem', ['mymusic/harmoniousmayhem', false]],
		['Skeleton Crew', ['https://skeletoncrewband.ca/', true]]
	])
	assert.equal(cards.length, expected.size)
	for (const [, attributes, content] of cards) {
		const title = content.match(/<h4>([^<]+)<\/h4>/)?.[1]
		assert.ok(expected.has(title), `Unexpected linked card: ${title}`)
		const [destination, newTab] = expected.get(title)
		assert.equal(attributes.match(/href="([^"]+)"/)?.[1], destination)
		assert.equal(/target="_blank"/.test(attributes), newTab)
		assert.match(content, /<img\b/)
		assert.doesNotMatch(content, /<a\b/)
		expected.delete(title)
	}
	assert.equal(expected.size, 0)
})

test('Effect Finder offers both demos without embedded videos', () => {
	const card = html.split('<div class="card effects-finder-card">')[1].split('<div class="card linked-card">')[0]
	assert.doesNotMatch(card, /<iframe\b/)
	for (const id of ['WGa3Yyb-j4s', 'wgsdMF9ZyEs']) {
		assert.ok(card.includes(`href="https://www.youtube.com/watch?v=${id}"`))
	}
	assert.match(card, /href="helix\/fx_finder\.htm"/)
})

test('Harmonious Mayhem logo stays slightly smaller than the visible Skeleton Crew logo', () => {
	const script = [...html.matchAll(/<script>\s*([\s\S]*?)\s*<\/script>/g)]
		.map(match => match[1]).find(content => content.includes('new ResizeObserver'))
	const harmonious = { style: {} }
	const skeleton = {}
	let onResize
	vm.runInNewContext(script, {
		document: { getElementById: id => id === 'harmonious-logo' ? harmonious : skeleton },
		ResizeObserver: class {
			constructor(callback) { onResize = callback }
			observe(element) { assert.equal(element, skeleton) }
		}
	})
	onResize([{ contentRect: { width: 350, height: 302 } }])
	assert.equal(harmonious.style.maxWidth, '271.8px')
	onResize([{ contentRect: { width: 0, height: 0 } }])
	assert.equal(harmonious.style.maxWidth, '271.8px')
	onResize([{ contentRect: { width: 260, height: 300 } }])
	assert.equal(harmonious.style.maxWidth, '234px')
})
