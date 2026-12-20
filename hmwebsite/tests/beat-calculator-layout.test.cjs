const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const html = fs.readFileSync(path.join(__dirname, '..', 'beat', 'calculator.htm'), 'utf8')
const scripts = [...html.matchAll(/<script>\s*([\s\S]*?)\s*<\/script>/g)]
const script = scripts[scripts.length - 1][1]

function openPage(width, height) {
	const controls = {
		style: {},
		getBoundingClientRect() { return { width: 240, height: 450 } }
	}
	const page = {
		clientWidth: width - 24,
		getBoundingClientRect() { return { height: 150 + 450 * controls.style.zoom } }
	}
	const widget = {}
	const styles = new Map([
		[page, { marginTop: '12px', marginBottom: '12px', paddingLeft: '16px', paddingRight: '16px' }],
		[widget, { paddingLeft: '10px', paddingRight: '10px', borderLeftWidth: '1px', borderRightWidth: '1px' }]
	])
	const events = {}
	const document = {
		querySelector(selector) {
			return { '.calculator-page': page, '.calculator-widget': widget, '.calculator-controls': controls }[selector]
		}
	}
	const window = { innerHeight: height, addEventListener(name, callback) { events[name] = callback } }
	vm.runInNewContext(script, {
		document, window, getComputedStyle: element => styles.get(element),
		BeatCalculator: { init() {} }, $: () => ({ ready(callback) { callback() } })
	})
	return { controls, page, window, events }
}

test('fits the calculator vertically and refits when the viewport changes', () => {
	const page = openPage(800, 600)
	assert.ok(150 + 450 * page.controls.style.zoom + 24 <= 600)
	page.window.innerHeight = 450
	page.events.resize()
	assert.ok(150 + 450 * page.controls.style.zoom + 24 <= 450)
	page.window.innerHeight = 1200
	page.events.resize()
	assert.equal(page.controls.style.zoom, 1.75)
})

test('also fits the controls on a narrow viewport', () => {
	const page = openPage(280, 900)
	assert.ok(240 * page.controls.style.zoom + 32 + 22 <= page.page.clientWidth)
})
