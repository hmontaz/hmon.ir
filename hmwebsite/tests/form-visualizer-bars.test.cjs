const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

function loadModule(name, replace = value => value) {
	const filename = path.join(__dirname, '..', 'form_visualizer', 'scripts', name)
	const source = replace(fs.readFileSync(filename, 'utf8'))
	return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
}

test('song renders the transport after the mixer only when it has audio', async () => {
	const { Song } = await loadModule('Song.js', source => source
		.replace('import { SectionDto } from "./SectionDto.js";', '')
		.replace('import { Section } from "./Section.js";', '')
		.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;')
		.replace('import { trackIcon } from "./TrackIcons.js";', 'const trackIcon = () => "<img>";')
		.replaceAll('import.meta.url', '"http://localhost/scripts/Song.js"'))
	const song = { title: 'Test', tempo: 100, structure: [], audio: [{ name: 'Drums' }] }
	const html = new Song(song, {}).render()
	assert.ok(html.indexOf('class="mixer"') < html.indexOf('class="audio-player"'))
	assert.match(html, /data-audio-play/)
	assert.match(html, /data-audio-stop aria-label="Stop" title="Stop" disabled/)
	assert.match(html, /class="mixer-volume"[^>]*min="0" max="100"/)
	assert.match(html, /aria-label="Drums left level \(dBFS\)"/)
	assert.match(html, /aria-label="Drums right level \(dBFS\)"\s+aria-valuemin="-60" aria-valuemax="0" aria-valuenow="-60" aria-valuetext="silence">/)
	assert.doesNotMatch(new Song({ ...song, audio: [] }, {}).render(), /class="audio-player"/)
})

test('playable sections are keyboard-accessible while non-playable sections remain non-interactive', async () => {
	const { Song } = await loadModule('Song.js', source => source
		.replace('import { SectionDto } from "./SectionDto.js";', 'class SectionDto { constructor(item) { Object.assign(this, item) } }')
		.replace('import { Section } from "./Section.js";', 'class Section { render() { return { svgElements: [], sectionWidth: 12 } } }')
		.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;')
		.replace('import { trackIcon } from "./TrackIcons.js";', 'const trackIcon = () => "";')
		.replaceAll('import.meta.url', '"http://localhost/scripts/Song.js"'))
	const song = { title: 'Test', tempo: 100, structure: [{ section: 'Verse', length: 1 }], audio: [{ name: 'Drums' }] }
	assert.match(new Song(song, {}).render(), /data-song-section role="button" tabindex="0" aria-label="Play from Verse"/)
	assert.doesNotMatch(new Song({ ...song, audio: [] }, {}).render(), /data-song-section role="button"/)
	assert.doesNotMatch(new Song({ ...song, tempo: 0 }, {}).render(), /data-song-section role="button"/)
})

test('song selection persists by identity, restores after reordering and falls back when missing', async t => {
	const old = { document: global.document, fetch: global.fetch, localStorage: global.localStorage, dependencies: global.__formVisualizerTest, warn: console.warn }
	t.after(() => {
		global.document = old.document
		global.fetch = old.fetch
		global.localStorage = old.localStorage
		global.__formVisualizerTest = old.dependencies
		console.warn = old.warn
	})
	const stored = new Map()
	global.localStorage = {
		getItem: key => stored.get(key) ?? null,
		setItem: (key, value) => stored.set(key, value)
	}
	const songs = [
		{ title: 'First', artist: 'Band', tempo: 120, audio: [{ name: 'Track' }] },
		{ title: 'Second', artist: 'Band', audio: [] }
	]
	let data = songs
	global.fetch = async url => ({ ok: true, json: async () => url === 'songs.json' ? { songs: data } : {} })
	global.document = { baseURI: 'http://localhost/form/', body: { style: {} }, addEventListener() {} }
	let stopped = 0
	const seeks = []
	const section = { addEventListener(name, callback) { this[name] = callback } }
	global.__formVisualizerTest = {
		SongDto: class { constructor(song) { Object.assign(this, song) } },
		Song: class { render() { return '<article class="song"></article>' } },
		AudioPlayer: class { stop() { stopped++ } seek(offset) { seeks.push(offset) } },
		BarHighlighter: class { constructor() { this.tempo = 120; this.sectionStarts = new Map([[section, 12]]) } },
		escapeHtml: String
	}
	const { App } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, '')
		.replace('async function loadJson', 'const { SongDto, Song, AudioPlayer, BarHighlighter, escapeHtml } = globalThis.__formVisualizerTest;\nasync function loadJson'))
	async function start() {
		const selector = { addEventListener(name, callback) { this[name] = callback } }
		const elements = data.map(() => ({}))
		const target = { innerHTML: '', querySelector: () => selector, querySelectorAll: () => elements }
		const app = Object.assign(Object.create(App.prototype), { target, songsUrl: 'songs.json', themeUrl: 'theme.json' })
		await app.initialize()
		return { selector, elements }
	}
	const first = await start()
	assert.equal(first.selector.value, '0')
	section.click()
	const keyEvent = { key: ' ', preventDefault() { this.prevented = true } }
	section.keydown(keyEvent)
	assert.deepEqual(seeks, [6, 6])
	assert.equal(keyEvent.prevented, true)
	first.selector.change({ target: { value: '1' } })
	assert.equal(stopped, 1)
	assert.equal(first.elements[0].hidden, true)
	assert.equal(first.elements[1].hidden, false)
	const reloaded = await start()
	assert.equal(reloaded.selector.value, '1')
	assert.equal(reloaded.elements[0].hidden, true)
	assert.equal(reloaded.elements[1].hidden, false)
	data = [songs[1], songs[0]]
	const restored = await start()
	assert.equal(restored.selector.value, '0')
	assert.equal(restored.elements[0].hidden, false)
	assert.equal(restored.elements[1].hidden, true)
	data = [songs[0]]
	const missing = await start()
	assert.equal(missing.selector.value, '0')
	assert.equal(missing.elements[0].hidden, false)
	data = songs
	const warnings = []
	console.warn = message => warnings.push(message)
	global.localStorage = {
		getItem() { throw new Error('Storage unavailable') },
		setItem() { throw new Error('Storage unavailable') }
	}
	const unavailable = await start()
	assert.equal(unavailable.selector.value, '0')
	unavailable.selector.change({ target: { value: '1' } })
	assert.equal(unavailable.elements[1].hidden, false)
	assert.equal(warnings.length, 2)
})

test('track names select SVG icons and the optional override takes precedence', async () => {
	const { trackIcon } = await loadModule('TrackIcons.js', source =>
		source.replaceAll('import.meta.url', '"http://localhost/scripts/TrackIcons.js"'))
	const guitar = trackIcon({ name: 'Guitar' })
	const drums = trackIcon({ name: 'Drums' })
	assert.match(guitar, /^<img\b[^>]*\/guitar\.svg"/)
	assert.notEqual(guitar, drums)
	assert.equal(trackIcon({ name: 'GUITAR' }), guitar)
	assert.equal(trackIcon({ name: 'Drums', icon: 'guitar' }), guitar)
	assert.equal(trackIcon({ name: 'Unrecognized' }), trackIcon({ name: 'generic' }))
	for (const name of ['drums-snare', 'horn', 'microphone', 'violin']) {
		assert.match(trackIcon({ name: name.toUpperCase() }), new RegExp(`/${name}\\.svg"`))
		assert.equal(trackIcon({ name: 'Drums', icon: name }), trackIcon({ name }))
	}
	for (const name of ['click', 'drums', 'bass', 'guitar', 'generic', 'play', 'stop']) {
		assert.match(fs.readFileSync(path.join(__dirname, '..', 'form_visualizer', 'icons', `${name}.svg`), 'utf8'), /<svg\b/)
	}
})

test('space toggles the selected transport without overriding interactive controls', async () => {
	const { handleSpacebar } = await loadModule('App.js', source =>
		source.replace(/^import .+;$/gm, ''))
	const player = { active: null, play() { this.active = true }, stop() { this.active = null } }
	const event = { code: 'Space', target: { closest: () => null }, preventDefault() { this.prevented = true } }
	handleSpacebar(event, player)
	assert.equal(player.active, true)
	assert.equal(event.prevented, true)
	handleSpacebar(event, player)
	assert.equal(player.active, null)
	handleSpacebar({ ...event, target: { closest: () => ({}) }, prevented: false }, player)
	handleSpacebar({ ...event, repeat: true, prevented: false }, player)
	handleSpacebar({ ...event, ctrlKey: true, prevented: false }, player)
	assert.equal(player.active, null)
})

test('beat-length sections render a proportional final partial bar', async () => {
	const { Section } = await loadModule('Section.js', source =>
		source.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;'))
	const section = new Section({ name: 'Intro', unit: 'beats', length: 6, repeat: 2, dontRepeat: true }, {}, 0, 4)
	const result = section.render()
	const html = result.svgElements.join('')
	assert.equal(result.sectionWidth, 19)
	assert.match(html, /data-bar-repeat="2"/)
	assert.match(html, /data-beats="4"[^>]*width="12"/)
	assert.match(html, /data-beats="2"[^>]*width="6"/)
})

test('transparent sections with an empty label show only visible bar blocks', async () => {
	const { Section } = await loadModule('Section.js', source =>
		source.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;'))
	const theme = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'form_visualizer', 'theme.json'), 'utf8'))
	const item = { name: 'Count In', label: '', unit: 'bars', length: 1, color: 'transparent', repeat: 2, dontRepeat: true }
	const html = new Section(item, theme, 0).render().svgElements.join('')
	assert.match(html, /fill="transparent" stroke="none"/)
	assert.doesNotMatch(html, /class="section-label"/)
	assert.match(html, /class="song-bar"[^>]*fill="#000000"/)
	assert.match(html, /data-bar-repeat="2"/)
})

test('measure blocks use the configured color or fall back to their section fill', async () => {
	const { Section } = await loadModule('Section.js', source =>
		source.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;'))
	const theme = { colors: {
		gray: { fillColor: '#111111', measureBoxFillColor: '#222222' },
		blue: { fillColor: '#333333' },
		transparent: { fillColor: '#444444', strokeColor: '#555555', measureBoxFillColor: '#666666' }
	} }
	const item = { name: 'Intro', unit: 'bars', length: 1 }
	const render = color => new Section({ ...item, color }, theme, 0).render().svgElements.join('')
	assert.match(render('gray'), /class="song-bar"[^>]*fill="#222222"/)
	assert.match(render('blue'), /class="song-bar"[^>]*fill="#333333"/)
	assert.match(render('unknown'), /class="song-bar"[^>]*fill="#222222"/)
	assert.match(render('transparent'), /fill="#444444" stroke="#555555"/)
	assert.match(render('transparent'), /class="song-bar"[^>]*fill="#666666"/)
})

test('empty labels remain hidden on colored sections, while omitted labels use the name', async () => {
	const { Section } = await loadModule('Section.js', source =>
		source.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;'))
	const item = { name: 'Intro', unit: 'bars', length: 1, color: 'blue' }
	const theme = { colors: { blue: { fillColor: '#123456' } } }
	const empty = new Section({ ...item, label: '' }, theme, 0).render().svgElements.join('')
	const omitted = new Section(item, theme, 0).render().svgElements.join('')
	assert.doesNotMatch(empty, /class="section-label"/)
	assert.match(empty, /fill="#123456"/)
	assert.match(omitted, /class="section-label"[\s\S]*<span>Intro<\/span>/)
})

test('section labels offer breaks after separators while keeping words and punctuation intact', async () => {
	const { Section } = await loadModule('Section.js', source =>
		source.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;'))
	const item = { name: 'Pre Chorus/Verse-2', unit: 'bars', length: 1 }
	const html = new Section(item, {}, 0).render().svgElements.join('')
	assert.match(html, /<span>Pre <wbr>Chorus\/<wbr>Verse-<wbr>2<\/span>/)
	assert.match(html, /<title>Pre Chorus\/Verse-2 — 1 bar<\/title>/)
})

test('highlight follows the audio clock across partial bars and compact repeats', async t => {
	const { BarHighlighter } = await loadModule('BarHighlighter.js')
	const previousRequest = global.requestAnimationFrame
	const previousCancel = global.cancelAnimationFrame
	t.after(() => { global.requestAnimationFrame = previousRequest; global.cancelAnimationFrame = previousCancel })
	let nextFrame
	global.requestAnimationFrame = callback => { nextFrame = callback; return 1 }
	global.cancelAnimationFrame = () => { nextFrame = null }
	function bar(beats) {
		const classes = new Set()
		return { dataset: { beats: String(beats) }, classes, classList: {
			add: value => classes.add(value),
			remove: value => classes.delete(value)
		} }
	}
	const first = bar(4)
	const partial = bar(2)
	const last = bar(4)
	const firstSection = {}
	const lastSection = {}
	const groups = [
		{ dataset: { barRepeat: '2' }, querySelectorAll: () => [first, partial], closest: () => firstSection },
		{ dataset: { barRepeat: '1' }, querySelectorAll: () => [last], closest: () => lastSection }
	]
	const highlighter = new BarHighlighter({ querySelectorAll: () => groups }, 120)
	assert.equal(highlighter.sectionStarts.get(firstSection), 0)
	assert.equal(highlighter.sectionStarts.get(lastSection), 12)
	const context = { currentTime: 9.9 }
	highlighter.start(context, 10)
	assert.equal(first.classes.size, 0)
	context.currentTime = 10
	nextFrame()
	assert.ok(first.classes.has('current-bar'))
	context.currentTime = 12
	nextFrame()
	assert.ok(partial.classes.has('current-bar'))
	assert.equal(first.classes.size, 0)
	context.currentTime = 13
	nextFrame()
	assert.ok(first.classes.has('current-bar'))
	context.currentTime = 16
	nextFrame()
	assert.ok(last.classes.has('current-bar'))
	context.currentTime = 18
	nextFrame()
	assert.equal(last.classes.size, 0)
	context.currentTime = 19.9
	highlighter.start(context, 20, 6)
	assert.equal(last.classes.size, 0)
	context.currentTime = 20
	nextFrame()
	assert.ok(last.classes.has('current-bar'))
	highlighter.stop()
	assert.equal(nextFrame, null)
})

test('highlight keeps the active measure inside an overflowing structure', async () => {
	const { BarHighlighter } = await loadModule('BarHighlighter.js')
	const previousRequest = global.requestAnimationFrame
	const previousCancel = global.cancelAnimationFrame
	try {
		let nextFrame
		global.requestAnimationFrame = callback => { nextFrame = callback; return 1 }
		global.cancelAnimationFrame = () => { nextFrame = null }
		const classes = new Set()
		const bar = {
			dataset: { beats: '4' },
			classList: { add: value => classes.add(value), remove: value => classes.delete(value) },
			getBoundingClientRect: () => ({ left: 418, right: 430 })
		}
		const scrolls = []
		const scroller = {
			clientWidth: 320,
			scrollLeft: 40,
			getBoundingClientRect: () => ({ left: 100, right: 420 }),
			scrollBy: options => scrolls.push(options)
		}
		const group = { dataset: { barRepeat: '1' }, querySelectorAll: () => [bar], closest: () => null }
		const element = {
			querySelector: selector => selector === '.scroll-container' ? scroller : null,
			querySelectorAll: () => [group]
		}
		const highlighter = new BarHighlighter(element, 120)
		highlighter.start({ currentTime: 1 }, 1)
		assert.ok(classes.has('current-bar'))
		assert.deepEqual(scrolls, [{ left: 22, behavior: 'smooth' }])
		highlighter.stop()
	} finally {
		global.requestAnimationFrame = previousRequest
		global.cancelAnimationFrame = previousCancel
	}
})
