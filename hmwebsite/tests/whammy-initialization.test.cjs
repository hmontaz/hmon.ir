const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const root = path.join(__dirname, '..', 'digitech')
const html = fs.readFileSync(path.join(root, 'whammy.htm'), 'utf8')
const scripts = [...html.matchAll(/<script>\s*([\s\S]*?)\s*<\/script>/g)]
const pageScript = scripts[scripts.length - 1][1]
const bundle = fs.readFileSync(path.join(root, 'resources', 'scripts', 'bundle.js'), 'utf8')

function openPage(requestMIDIAccess) {
	const state = { panelVisible: false, columns: 0, rows: 0, zoom: null, options: [] }
	const window = {}
	const document = {}
	const events = {}
	const ready = []
	const storage = new Map()

	function element(selector) {
		const item = { selector, handlers: {} }
		const chain = {
			show() { if (selector === '#panel') state.panelVisible = true; return chain },
			toggle() { return chain },
			attr() { return chain },
			prop(name, value) { item[name] = value; return chain },
			html(value) { item.name = value; return chain },
			addClass() { return chain },
			removeClass() { return chain },
			toggleClass() { return chain },
			css() { return chain },
			on(name, callback) { item.handlers[name] = callback; return chain },
			empty() { if (selector === '#pnlOutput>.optionContainer') state.options = []; return chain },
			appendTo(target) { if (target.selector === '#pnlOutput>.optionContainer') state.options.push(item); return chain },
			each() { return chain },
			selector
		}
		return chain
	}

	function $(selector) {
		if (selector === document) return { ready(callback) { ready.push(callback) } }
		if (selector === window) return {
			width: () => 320,
			height: () => 400,
			on(name, callback) { events[name] = callback },
			resize(callback) { if (callback) events.resize = callback; else events.resize() }
		}
		if (selector === '#divMain') return {
			width: () => 400,
			height: () => state.panelVisible && state.columns === 2 && state.rows === 2 ? 600 : 50,
			css(value) { state.zoom = value.zoom }
		}
		return element(selector)
	}

	const context = vm.createContext({
		$, window, document,
		navigator: requestMIDIAccess ? { requestMIDIAccess: () => requestMIDIAccess(state) } : {},
		localStorage: {
			getItem: key => storage.get(key) ?? null,
			setItem: (key, value) => storage.set(key, value)
		},
		console: { log() {} }
	})
	vm.runInContext(bundle, context)
	const UIHandler = vm.runInContext('UIHandler', context)
	UIHandler.prototype.fillColumn = () => { state.columns++ }
	UIHandler.prototype.fill_dt = () => { state.rows++ }
	UIHandler.prototype.setupEventListeners = () => {}
	vm.runInContext(pageScript, context)
	ready.forEach(callback => callback())
	return { state, events }
}

test('populates and fits the UI before requesting MIDI, even while permission remains pending', () => {
	let requested = false
	const page = openPage(state => {
		requested = true
		assert.equal(state.panelVisible, true)
		assert.equal(state.columns, 2)
		assert.equal(state.rows, 2)
		assert.equal(state.zoom, 0.6)
		return new Promise(() => {})
	})
	assert.equal(requested, true)
	page.events.load()
	assert.equal(page.state.zoom, 0.6)
})

test('connects MIDI outputs after permission is granted', async () => {
	const sent = []
	const outputs = [
		{ id: 'output-1', name: 'First', send: message => sent.push(['first', ...message]) },
		{ id: 'output-2', name: 'Second', send: message => sent.push(['second', ...message]) }
	]
	const page = openPage(() => Promise.resolve({ outputs: new Map(outputs.map(output => [output.id, output])) }))
	await Promise.resolve()
	assert.deepEqual(page.state.options.map(option => option.id), ['output-1', 'output-2'])
	assert.deepEqual(sent, [['first', 192, 0]])
	page.state.options[1].handlers.click()
	assert.deepEqual(sent[1], ['second', 192, 0])
	assert.equal(page.state.zoom, 0.6)
})

test('keeps the fitted UI available when MIDI permission is denied or unsupported', async () => {
	const denied = openPage(() => Promise.reject(new Error('Permission denied')))
	const unsupported = openPage()
	await Promise.resolve()
	for (const page of [denied, unsupported]) {
		assert.equal(page.state.panelVisible, true)
		assert.equal(page.state.zoom, 0.6)
		assert.deepEqual(page.state.options, [])
	}
})
