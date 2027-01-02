const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

function loadModule(name, replace = value => value) {
	const filename = path.join(__dirname, '..', 'form_visualizer', 'scripts', name)
	let source = replace(fs.readFileSync(filename, 'utf8'))
	if (name === 'App.js') source = source.replaceAll('import.meta.url', '"http://localhost/scripts/App.js"')
	return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
}

function createAppTarget(elements, songSelector = { addEventListener(name, callback) { this[name] = callback } }) {
	const setlistSelector = { addEventListener(name, callback) { this[name] = callback } }
	const modeButton = {}
	const makeModeOption = () => ({
		addEventListener(name, callback) { this[name] = callback },
		setAttribute(name, value) { this[name] = value }
	})
	const practiceButton = makeModeOption()
	const liveButton = makeModeOption()
	const liveSongList = {
		html: '',
		buttons: {},
		get innerHTML() { return this.html },
		set innerHTML(value) {
			this.html = value
			this.buttons = {}
			for (const [selector, attribute, dataset] of [
				['[data-live-song-index]', 'data-live-song-index', 'liveSongIndex'],
				['[data-live-play-index]', 'data-live-play-index', 'livePlayIndex']
			]) {
				this.buttons[selector] = [...value.matchAll(new RegExp(`${attribute}="(\\d+)"`, 'g'))].map(match => ({
					dataset: { [dataset]: match[1] },
					row: { dataset: {} },
					addEventListener(name, callback) { this[name] = callback },
					setAttribute(name, val) { this[name] = val },
					closest() { return this.row }
				}))
			}
		},
		querySelectorAll(selector) { return this.buttons[selector] || [] }
	}
	const controls = new Map([
		['#song-select', songSelector],
		['#setlist-select', setlistSelector],
		['[data-song-selector]', { hidden: false }],
		['[data-song-artist]', { textContent: '', hidden: false }],
		['[data-setlist-selector]', { hidden: true }],
		['[data-setlist-subtitle]', { textContent: '', hidden: false }],
		['[data-mode-toggle]', modeButton],
		['[data-select-mode="practice"]', practiceButton],
		['[data-select-mode="live"]', liveButton],
		['[data-live-setlist]', { hidden: true }],
		['[data-live-song-list]', liveSongList],
		['[data-live-setlist-total]', { textContent: '' }],
		['[data-setlist-loading]', { hidden: true }],
		['[data-setlist-loading-text]', { textContent: '' }],
		['[data-setlist-progress]', {}],
		['[data-setlist-loading-error]', { hidden: true }],
		['[data-setlist-error-text]', { textContent: '' }],
		['[data-setlist-retry]', { addEventListener(name, callback) { this[name] = callback } }]
	])
	return {
		target: {
			innerHTML: '',
			dataset: {},
			querySelector: selector => controls.get(selector) || null,
			querySelectorAll: () => elements
		},
		songSelector,
		setlistSelector,
		modeButton,
		practiceButton,
		liveButton,
		liveSongList,
		elements
	}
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
	assert.ok(html.indexOf('class="tempo-control"') > html.indexOf('class="audio-controls"'))
	assert.doesNotMatch(html, /transport-heading/)
	assert.match(html, /data-audio-play/)
	assert.match(html, /data-audio-stop aria-label="Stop" title="Stop" disabled/)
	assert.match(html, /data-audio-loop aria-label="Loop selected section" aria-keyshortcuts="\/" aria-pressed="false" title="[^"]*"><img src="[^"]*\/loop\.svg" alt=""><\/button>/)
	assert.match(html, /data-tempo-down aria-label="Decrease tempo"/)
	assert.match(html, /data-tempo-value type="number" min="80"\s+max="120" step="1" value="100"/)
	assert.match(html, /data-tempo-up aria-label="Increase tempo"/)
	assert.match(html, /data-tempo-reset aria-label="Restore original tempo"/)
	assert.match(html, /class="mixer-volume"[^>]*min="0" max="100"/)
	assert.match(html, /aria-label="Drums left level \(dBFS\)"/)
	assert.match(html, /aria-label="Drums right level \(dBFS\)"\s+aria-valuemin="-60" aria-valuemax="0" aria-valuenow="-60" aria-valuetext="silence">/)
	assert.doesNotMatch(new Song({ ...song, audio: [] }, {}).render(), /class="audio-player"/)
})

test('mixer settings synchronize between songs and restore from local storage', async t => {
	const old = { document: global.document, fetch: global.fetch, localStorage: global.localStorage, dependencies: global.__formVisualizerTest }
	t.after(() => {
		global.document = old.document; global.fetch = old.fetch
		global.localStorage = old.localStorage; global.__formVisualizerTest = old.dependencies
	})
	const stored = new Map()
	global.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) }
	const songs = [{ title: 'A', audio: [{ name: 'Click' }] }, { title: 'B', audio: [{ name: 'click' }] }]
	global.fetch = async url => ({ ok: true, json: async () => url === 'songs.json' ? { songs } : url === 'setlists.json' ? { setlists: global.__formVisualizerTest.setlists } : {} })
	global.document = { baseURI: 'http://localhost/form/', body: { style: {} }, addEventListener() {} }
	let players = []
	global.__formVisualizerTest = {
		SongDto: class { constructor(song) { Object.assign(this, song) } },
		Song: class { render() { return '' } },
		AudioPlayer: class {
			constructor(element, tracks, base, callbacks) { this.callbacks = callbacks; this.settings = new Map(); players.push(this) }
			applyMixerSettings(name, settings) { this.settings.set(name, settings) }
			stop() {}
		},
		BarHighlighter: class { constructor() { this.tempo = 0 } },
		escapeHtml: String,
		setlists: []
	}
	const { App } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, '')
		.replace('async function loadJson', 'const { SongDto, Song, AudioPlayer, BarHighlighter, escapeHtml, setlists } = globalThis.__formVisualizerTest;\nasync function loadJson') + '\n// mixer test')
	async function start() {
		const controls = createAppTarget([{}, {}])
		const { target } = controls
		await Object.assign(Object.create(App.prototype), { target, songsUrl: 'songs.json', setlistsUrl: 'setlists.json', themeUrl: 'theme.json' }).initialize()
		return controls
	}
	const initial = await start()
	assert.equal(initial.modeButton.hidden, true)
	const settings = { volume: 35, pan: 0.5, muted: true, solo: false }
	players[0].callbacks.onMixerChange('Click', settings)
	assert.deepEqual(players[1].settings.get('click'), settings)
	players = []
	await start()
	assert.deepEqual(players.map(player => player.settings.get('click')), [settings, settings])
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
		{ code: '01SK', title: '01SK First', artist: 'Band', tempo: 120, audio: [{ name: 'Track' }] },
		{ code: '02SK', title: '02SK Second', artist: 'Another Band', audio: [] }
	]
	let data = songs
	global.fetch = async url => ({ ok: true, json: async () => url === 'songs.json' ? { songs: data } : url === 'setlists.json' ? { setlists: global.__formVisualizerTest.setlists } : {} })
	global.document = { baseURI: 'http://localhost/form/', body: { style: {} }, addEventListener() {} }
	let stopped = 0
	const seeks = []
	const section = {
		addEventListener(name, callback) { this[name] = callback },
		setAttribute(name, value) { this[name] = value },
		removeAttribute(name) { delete this[name] }
	}
	global.__formVisualizerTest = {
		SongDto: class { constructor(song) { Object.assign(this, song) } },
		Song: class { render() { return '<article class="song"></article>' } },
		AudioPlayer: class { stop() { stopped++ } selectSection(start, end) { seeks.push([start, end]) } },
		BarHighlighter: class { constructor() { this.tempo = 120; this.sectionStarts = new Map([[section, 12]]); this.sectionEnds = new Map([[section, 20]]) } },
		escapeHtml: String,
		setlists: []
	}
	const { App } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, '')
		.replace('async function loadJson', 'const { SongDto, Song, AudioPlayer, BarHighlighter, escapeHtml, setlists } = globalThis.__formVisualizerTest;\nasync function loadJson'))
	async function start() {
		const elements = data.map(() => ({}))
		const controls = createAppTarget(elements)
		const { target } = controls
		const app = Object.assign(Object.create(App.prototype), { target, songsUrl: 'songs.json', setlistsUrl: 'setlists.json', themeUrl: 'theme.json' })
		await app.initialize()
		return { selector: controls.songSelector, elements, target }
	}
	const first = await start()
	assert.equal(first.selector.value, '0')
	assert.equal(first.target.querySelector('[data-song-artist]').textContent, 'Band')
	section.click()
	const keyEvent = { key: ' ', preventDefault() { this.prevented = true } }
	section.keydown(keyEvent)
	assert.deepEqual(seeks, [[6, 10], [6, 10]])
	assert.equal(section['data-selected'], 'true')
	assert.equal(keyEvent.prevented, true)
	first.selector.change({ target: { value: '1' } })
	assert.equal(stopped, 1)
	assert.equal(stored.get('form-visualizer:selected-song:http://localhost/form/songs.json'), '02SK')
	assert.equal(first.elements[0].hidden, true)
	assert.equal(first.elements[1].hidden, false)
	assert.equal(first.target.querySelector('[data-song-artist]').textContent, 'Another Band')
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
	assert.equal(warnings.length, 5)
})

test('tempo is stored and restored independently for each song', async t => {
	const old = { document: global.document, fetch: global.fetch, localStorage: global.localStorage, dependencies: global.__formVisualizerTest }
	t.after(() => {
		global.document = old.document
		global.fetch = old.fetch
		global.localStorage = old.localStorage
		global.__formVisualizerTest = old.dependencies
	})
	const stored = new Map()
	global.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) }
	const songs = [
		{ code: '01SK', title: '01SK First', artist: 'Band', tempo: 100, audio: [{ name: 'Track' }] },
		{ code: '02SK', title: '02SK Second', artist: 'Band', tempo: 120, audio: [{ name: 'Track' }] }
	]
	let data = songs
	global.fetch = async url => ({ ok: true, json: async () => url === 'assets/songs.json' ? { songs: data } : url === 'setlists.json' ? { setlists: global.__formVisualizerTest.setlists } : {} })
	global.document = { baseURI: 'http://localhost/form/', body: { style: {} }, addEventListener() {} }
	const players = []
	global.__formVisualizerTest = {
		SongDto: class { constructor(song) { Object.assign(this, song) } },
		Song: class { render() { return '' } },
		AudioPlayer: class {
			constructor(element, tracks, base, options) { this.options = options; players.push(this) }
			stop() {}
		},
		BarHighlighter: class {
			constructor() { this.tempo = 0 }
			setPlaybackRate() {}
		},
		escapeHtml: String,
		setlists: []
	}
	const { App } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, '')
		.replace('async function loadJson', 'const { SongDto, Song, AudioPlayer, BarHighlighter, escapeHtml, setlists } = globalThis.__formVisualizerTest;\nasync function loadJson') + '\n// tempo persistence test')
	async function start() {
		const { target } = createAppTarget(data.map(() => ({})))
		await Object.assign(Object.create(App.prototype), { target, songsUrl: 'assets/songs.json', storageUrl: 'songs.json', setlistsUrl: 'setlists.json', themeUrl: 'theme.json' }).initialize()
		return target
	}
	const firstTarget = await start()
	assert.deepEqual(players.map(player => player.options.tempoBpm), [100, 120], firstTarget.innerHTML)
	players[0].options.onTempoChange(1.05, 105)
	players[1].options.onTempoChange(1.05, 126)
	const tempoKeys = [...stored.keys()].filter(key => key.startsWith('form-visualizer:tempo:'))
	assert.deepEqual(tempoKeys.map(key => key.slice(key.lastIndexOf(':') + 1)).sort(), ['01SK', '02SK'])
	assert.equal(stored.get('form-visualizer:tempo:http://localhost/form/songs.json:01SK'), '105')
	data = [songs[1], songs[0]]
	players.length = 0
	await start()
	assert.deepEqual(players.map(player => player.options.tempoBpm), [126, 105])
})

test('song data separates code and name while retaining a display title', async () => {
	const { SongDto } = await loadModule('SongDto.js')
	const songs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'form_visualizer', 'assets', 'songs.json'), 'utf8')).songs
	const codes = songs.map(song => song.code)
	assert.ok(songs.every(song => typeof song.code === 'string' && song.code &&
		typeof song.name === 'string' && song.name && !Object.hasOwn(song, 'title')))
	assert.equal(new Set(codes).size, songs.length)
	const song = new SongDto(songs[0])
	assert.equal(song.code, songs[0].code)
	assert.equal(song.name, songs[0].name)
	assert.equal(song.title, `${songs[0].code} ${songs[0].name}`)
	for (const entry of songs) {
		for (const track of entry.audio || []) {
			assert.ok(fs.existsSync(path.resolve(__dirname, '..', 'form_visualizer', 'assets', track.url)), track.url)
		}
	}
})

test('song duration uses section units, repeated sections, meter and selected tempo', async () => {
	const { Song } = await loadModule('Song.js', source => source
		.replace('import { SectionDto } from "./SectionDto.js";', 'class SectionDto { constructor(item) { Object.assign(this, item) } }')
		.replace('import { Section } from "./Section.js";', '')
		.replace('import { escapeHtml } from "./html.js";', 'const escapeHtml = String;')
		.replace('import { trackIcon } from "./TrackIcons.js";', 'const trackIcon = () => "";'))
	const song = new Song({
		tempo: 120,
		beatsPerBar: 3,
		structure: [
			{ section: 'Intro', length: 2, unit: 'bars' },
			{ section: 'Verse', length: 4, unit: 'beats', repeat: 2 },
			{ section: 'Verse' },
			{ section: 'Outro', length: 1, unit: 'bars', repeat: 3, dontRepeat: true }
		]
	}, {})
	assert.equal(song.durationSeconds(), 15.5)
	assert.equal(song.durationSeconds(60), 31)
	assert.equal(new Song({ tempo: 0, structure: [] }, {}).durationSeconds(), null)
})

test('Live mode follows setlist order, shows tempos and derives total length from song structures', async t => {
	const old = {
		document: global.document,
		fetch: global.fetch,
		localStorage: global.localStorage,
		dependencies: global.__formVisualizerTest
	}
	t.after(() => {
		global.document = old.document
		global.fetch = old.fetch
		global.localStorage = old.localStorage
		global.__formVisualizerTest = old.dependencies
	})
	const stored = new Map([
		['form-visualizer:mode:http://localhost/form/songs.json', 'live'],
		['form-visualizer:selected-song:http://localhost/form/songs.json', '03SK'],
		['form-visualizer:tempo:live:http://localhost/form/songs.json:02SK', '71']
	])
	global.localStorage = {
		getItem: key => stored.get(key) ?? null,
		setItem: (key, value) => stored.set(key, value)
	}
	const songs = [
		{ code: '01SK', name: 'First', title: '01SK First', tempo: 120, structure: [{ section: 'A', length: 4 }], audio: [{ name: 'Click' }] },
		{ code: '02SK', name: 'Second', title: '02SK Second', tempo: 60, structure: [{ section: 'B', length: 2, repeat: 2 }], audio: [{ name: 'Click' }] },
		{ code: '03SK', name: 'Not Listed', title: '03SK Not Listed', tempo: 100, structure: [{ section: 'C', length: 1 }], audio: [{ name: 'Click' }] }
	]
	global.fetch = async url => ({ ok: true, json: async () => url === 'songs.json' ? { songs } : url === 'setlists.json' ? { setlists: global.__formVisualizerTest.setlists } : {} })
	global.document = { baseURI: 'http://localhost/form/', body: { style: {} }, addEventListener() {} }
	const players = []
	global.__formVisualizerTest = {
		SongDto: class { constructor(song) { Object.assign(this, song) } },
		Song: class {
			constructor(song) { this.song = song }
			render() { return '<article class="song"></article>' }
			durationSeconds(tempo) {
				const beats = this.song.structure.reduce((total, section) =>
					total + section.length * (section.unit === 'beats' ? 1 : 4) * (section.repeat || 1), 0)
				return beats * 60 / tempo
			}
		},
		AudioPlayer: class {
			constructor(element, tracks, base, options) {
				this.options = options
				this.tempoBpm = options.tempoBpm
				this.liveModes = []
				this.plays = []
				this.stops = 0
				players.push(this)
			}
			setLiveMode(enabled) { this.liveModes.push(enabled) }
			setTempoBpm(bpm) {
				if (this.tempoBpm === bpm) return
				this.tempoBpm = bpm
				this.options.onTempoChange(bpm / this.options.tempo, bpm)
			}
			stop() { this.stops++ }
			play(offset) { this.plays.push(offset) }
			preloadTrack() { return Promise.resolve() }
		},
		BarHighlighter: class {
			constructor() { this.tempo = 0 }
			setPlaybackRate() {}
		},
		escapeHtml: String,
		setlists: [
			{ title: 'Test set', subtitle: 'At the venue', songs: [{ code: '02SK', tempo: 66 }, { code: '01SK', name: 'Alternate First' }] },
			{ title: 'Other set', songs: [{ code: '02SK', tempo: 72 }] }
		]
	}
	const { App } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, '')
		.replace('async function loadJson', 'const { SongDto, Song, AudioPlayer, BarHighlighter, escapeHtml, setlists } = globalThis.__formVisualizerTest;\nasync function loadJson') + '\n// live mode test')
	const controls = createAppTarget(songs.map(() => ({})))
	const app = Object.assign(Object.create(App.prototype), {
		target: controls.target,
		songsUrl: 'songs.json',
		setlistsUrl: 'setlists.json',
		themeUrl: 'theme.json'
	})
	await app.initialize()
	assert.equal(controls.target.dataset.mode, 'live')
	assert.equal(controls.songSelector.value, '1')
	assert.equal(controls.target.querySelector('[data-song-selector]').hidden, true)
	assert.equal(controls.target.querySelector('[data-setlist-selector]').hidden, false)
	assert.equal(controls.target.querySelector('[data-setlist-subtitle]').textContent, 'At the venue')
	assert.equal(controls.target.querySelector('[data-setlist-subtitle]').hidden, false)
	assert.deepEqual(players[1].liveModes, [true])
	assert.ok(controls.liveSongList.innerHTML.indexOf('Second') < controls.liveSongList.innerHTML.indexOf('First'))
	assert.match(controls.liveSongList.innerHTML, /Alternate First/)
	assert.match(controls.liveSongList.innerHTML, /class="live-song-number">1\./)
	assert.match(controls.liveSongList.innerHTML, /class="live-song-number">2\./)
	assert.doesNotMatch(controls.liveSongList.innerHTML, /0[12]SK/)
	assert.equal(controls.liveButton['aria-pressed'], 'true')
	assert.equal(controls.practiceButton['aria-pressed'], 'false')
	assert.match(controls.liveSongList.innerHTML, /66 BPM/)
	assert.match(controls.liveSongList.innerHTML, /120 BPM/)
	assert.equal(players[1].tempoBpm, 66)
	assert.equal(controls.target.querySelector('[data-live-setlist-total]').textContent, '23 sec')
	controls.liveSongList.querySelectorAll('[data-live-play-index]')[1].click()
	assert.equal(players[1].stops, 1)
	assert.deepEqual(players[0].plays, [0])
	assert.equal(controls.songSelector.value, '0')
	controls.liveSongList.querySelectorAll('[data-live-song-index]')[0].click()
	assert.equal(players[0].stops, 1)
	assert.equal(controls.songSelector.value, '1')
	players[1].setTempoBpm(70)
	assert.match(controls.liveSongList.innerHTML, /70 BPM/)
	assert.equal(controls.target.querySelector('[data-live-setlist-total]').textContent, '22 sec')
	controls.practiceButton.click()
	assert.equal(controls.target.dataset.mode, 'practice')
	assert.equal(controls.practiceButton['aria-pressed'], 'true')
	assert.equal(controls.liveButton['aria-pressed'], 'false')
	assert.equal(stored.get('form-visualizer:mode:http://localhost/form/songs.json'), 'practice')
	assert.deepEqual(players[1].liveModes, [true, false, true, false])
	assert.equal(players[1].tempoBpm, 60)
	players[1].setTempoBpm(65)
	controls.liveButton.click()
	assert.equal(players[1].tempoBpm, 66)
	assert.match(controls.liveSongList.innerHTML, /66 BPM/)
	assert.equal(stored.get('form-visualizer:tempo:http://localhost/form/songs.json:02SK'), '65')
	assert.equal(stored.get('form-visualizer:tempo:live:http://localhost/form/songs.json:02SK'), '71')
	controls.setlistSelector.change({ target: { value: '1' } })
	assert.equal(controls.target.querySelector('[data-setlist-subtitle]').hidden, true)
	assert.equal(players[1].tempoBpm, 72)
	assert.match(controls.liveSongList.innerHTML, /72 BPM/)
	controls.setlistSelector.change({ target: { value: '0' } })
	assert.equal(controls.target.querySelector('[data-setlist-subtitle]').textContent, 'At the venue')
	assert.equal(controls.target.querySelector('[data-setlist-subtitle]').hidden, false)
	assert.equal(players[1].tempoBpm, 66)
	controls.practiceButton.click()
	assert.equal(players[1].tempoBpm, 65)
	players.length = 0
	await app.initialize()
	assert.equal(players[1].tempoBpm, 65)
	controls.liveButton.click()
	assert.equal(players[1].tempoBpm, 66)
})

test('setlist data references existing songs', () => {
	const { setlists } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'form_visualizer', 'assets', 'setlists.json'), 'utf8'))
	const { songs } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'form_visualizer', 'assets', 'songs.json'), 'utf8'))
	const codes = new Set(songs.map(song => song.code))
	for (const setlist of setlists) {
		for (const entry of setlist.songs) assert.ok(codes.has(entry.code), entry.code)
	}
})

test('setlist loading follows song order, supports retry and ignores stale completions', async t => {
	const old = { document: global.document, fetch: global.fetch, localStorage: global.localStorage, dependencies: global.__formVisualizerTest }
	t.after(() => {
		global.document = old.document; global.fetch = old.fetch
		global.localStorage = old.localStorage; global.__formVisualizerTest = old.dependencies
	})
	global.localStorage = {
		getItem: key => key.startsWith('form-visualizer:mode:') ? 'live' : null,
		setItem() {}
	}
	const songs = [
		{ code: 'A', title: 'A', tempo: 100, audio: [{ name: 'Click' }, { name: 'Drums' }, { name: 'Keys' }] },
		{ code: 'B', title: 'B', tempo: 100, audio: [{ name: 'Click' }, { name: 'Bass' }] }
	]
	global.fetch = async url => ({ ok: true, json: async () => url === 'songs.json' ? { songs } :
		url === 'setlists.json' ? { setlists: global.__formVisualizerTest.setlists } : {} })
	global.document = { baseURI: 'http://localhost/form/', body: { style: {} }, addEventListener() {} }
	const pending = []
	global.__formVisualizerTest = {
		SongDto: class { constructor(song) { Object.assign(this, song) } },
		Song: class { render() { return '' } durationSeconds() { return 1 } },
		AudioPlayer: class {
			constructor(element, tracks) { this.tracks = tracks }
			setLiveMode() {}
			setTempoBpm() {}
			preloadTrack(index) {
				return new Promise((resolve, reject) => pending.push({ name: this.tracks[index].name, resolve, reject }))
			}
		},
		BarHighlighter: class { constructor() { this.tempo = 0 } },
		escapeHtml: String,
		setlists: [{ title: 'Set', songs: [
			{ code: 'A', tracks: [{ name: 'Drums', disabled: true }, { name: 'Keys', disabled: false }] },
			{ code: 'B', tracks: [{ name: 'Bass', disabled: false }, { name: 'Click', disabled: true }] }
		] }]
	}
	const { App } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, '')
		.replace('async function loadJson', 'const { SongDto, Song, AudioPlayer, BarHighlighter, escapeHtml } = globalThis.__formVisualizerTest;\nasync function loadJson') + '\n// preload test')
	const controls = createAppTarget(songs.map(() => ({})))
	await Object.assign(Object.create(App.prototype), { target: controls.target, songsUrl: 'songs.json', setlistsUrl: 'setlists.json', themeUrl: 'theme.json' }).initialize()
	const panel = controls.target.querySelector('[data-setlist-loading]')
	const text = controls.target.querySelector('[data-setlist-loading-text]')
	const progress = controls.target.querySelector('[data-setlist-progress]')
	const error = controls.target.querySelector('[data-setlist-loading-error]')
	const errorText = controls.target.querySelector('[data-setlist-error-text]')
	const retry = controls.target.querySelector('[data-setlist-retry]')
	assert.equal(panel.hidden, false)
	assert.deepEqual(pending.map(item => item.name), ['Click'])
	assert.equal(progress.max, 2)
	pending[0].resolve()
	await new Promise(resolve => setImmediate(resolve))
	assert.deepEqual(pending.map(item => item.name), ['Click', 'Keys'])
	assert.equal(progress.value, 0)
	pending[1].resolve()
	await new Promise(resolve => setImmediate(resolve))
	assert.deepEqual(pending.map(item => item.name), ['Click', 'Keys', 'Bass'])
	assert.equal(progress.value, 1)
	assert.match(text.textContent, /1 \/ 2 songs/)
	pending[2].reject(new Error('network error'))
	await new Promise(resolve => setImmediate(resolve))
	assert.match(errorText.textContent, /network error/)
	assert.equal(error.hidden, false)
	retry.click()
	assert.equal(panel.hidden, false)
	assert.equal(error.hidden, true)
	pending[3].resolve()
	await new Promise(resolve => setImmediate(resolve))
	pending[4].resolve()
	await new Promise(resolve => setImmediate(resolve))
	pending[5].resolve()
	await new Promise(resolve => setImmediate(resolve))
	assert.equal(panel.hidden, true)
	retry.click()
	controls.practiceButton.click()
	pending[6].resolve()
	await new Promise(resolve => setImmediate(resolve))
	assert.equal(panel.hidden, true)
	assert.equal(pending.length, 7)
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
	assert.equal(trackIcon({ name: 'Vocals' }), trackIcon({ name: 'microphone' }))
	assert.equal(trackIcon({ name: 'Backing Vocals' }), trackIcon({ name: 'microphone' }))
	assert.equal(trackIcon({ name: 'Vocals', icon: 'guitar' }), guitar)
	assert.equal(trackIcon({ name: 'Unrecognized' }), trackIcon({ name: 'generic' }))
	for (const name of ['drums-snare', 'horn', 'microphone', 'violin']) {
		assert.match(trackIcon({ name: name.toUpperCase() }), new RegExp(`/${name}\\.svg"`))
		assert.equal(trackIcon({ name: 'Drums', icon: name }), trackIcon({ name }))
	}
	for (const name of ['click', 'drums', 'bass', 'guitar', 'generic', 'play', 'stop', 'tempo-minus', 'tempo-plus', 'tempo-reset']) {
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
	handleSpacebar({
		...event,
		target: { closest: selector => selector.includes('[tabindex]') ? {} : null },
		prevented: false
	}, player)
	handleSpacebar({ ...event, repeat: true, prevented: false }, player)
	handleSpacebar({ ...event, ctrlKey: true, prevented: false }, player)
	assert.equal(player.active, null)
})

test('C toggles click except while editing or using modifiers', async () => {
	const { handleClickShortcut } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, ''))
	const player = { count: 0, toggleClick() { this.count++ } }
	const event = { code: 'KeyC', target: { closest: () => null }, preventDefault() { this.prevented = true } }
	handleClickShortcut(event, player)
	assert.equal(player.count, 1)
	assert.equal(event.prevented, true)
	handleClickShortcut({ ...event, target: { closest: () => ({}) } }, player)
	handleClickShortcut({ ...event, ctrlKey: true }, player)
	handleClickShortcut({ ...event, repeat: true }, player)
	assert.equal(player.count, 1)
})

test('/ toggles looping even without a selected section, outside editable controls', async () => {
	const { handleLoopShortcut } = await loadModule('App.js', source => source.replace(/^import .+;$/gm, ''))
	const player = { selectedSection: null, count: 0, toggleLoop() { this.count++ } }
	const event = { key: '/', target: { closest: () => null }, preventDefault() { this.prevented = true } }
	handleLoopShortcut(event, player)
	assert.equal(player.count, 1)
	assert.equal(event.prevented, true)
	player.selectedSection = { start: 0, end: 4 }
	handleLoopShortcut(event, player)
	assert.equal(player.count, 2)
	assert.equal(event.prevented, true)
	handleLoopShortcut({ ...event, target: { closest: () => ({}) } }, player)
	handleLoopShortcut({ ...event, ctrlKey: true }, player)
	handleLoopShortcut({ ...event, repeat: true }, player)
	handleLoopShortcut({ ...event, defaultPrevented: true }, player)
	handleLoopShortcut({ ...event, key: '?' }, player)
	assert.equal(player.count, 2)
	handleLoopShortcut({ ...event, shiftKey: true }, player)
	assert.equal(player.count, 3)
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
	assert.equal(highlighter.sectionEnds.get(firstSection), 12)
	assert.equal(highlighter.sectionEnds.get(lastSection), 16)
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
	highlighter.start(context, 20, 0, { start: 0, end: 6 })
	context.currentTime = 26
	nextFrame()
	assert.ok(first.classes.has('current-bar'))
	highlighter.stop()
	assert.equal(nextFrame, null)
})

test('tempo changes update bar highlighting using the adjusted audio rate', async t => {
	const { BarHighlighter } = await loadModule('BarHighlighter.js')
	const previousRequest = global.requestAnimationFrame
	const previousCancel = global.cancelAnimationFrame
	t.after(() => { global.requestAnimationFrame = previousRequest; global.cancelAnimationFrame = previousCancel })
	let nextFrame
	global.requestAnimationFrame = callback => { nextFrame = callback; return 1 }
	global.cancelAnimationFrame = () => { nextFrame = null }
	const makeBar = beats => {
		const classes = new Set()
		return {
			dataset: { beats: String(beats) },
			classes,
			classList: { add: value => classes.add(value), remove: value => classes.delete(value) }
		}
	}
	const first = makeBar(4)
	const second = makeBar(4)
	const group = { dataset: { barRepeat: '1' }, querySelectorAll: () => [first, second], closest: () => null }
	const highlighter = new BarHighlighter({ querySelectorAll: () => [group] }, 120)
	const context = { currentTime: 5 }
	highlighter.start(context, 5)
	context.currentTime = 5.5
	highlighter.setPlaybackRate(1.1)
	context.currentTime = 6.9
	nextFrame()
	assert.ok(second.classes.has('current-bar'))
	assert.equal(first.classes.size, 0)
	highlighter.stop()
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
