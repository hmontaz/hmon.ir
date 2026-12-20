const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, '..', 'resources', 'scripts', 'lightbox.js'), 'utf8')

function setup(supported = true) {
	function element() {
		return {
			listeners: {},
			addEventListener(type, handler) { this.listeners[type] = handler },
			setAttribute() {}
		}
	}

	const nodes = Object.fromEntries([
		'.lightbox-image', '.lightbox-caption', '.lightbox-counter', '.lightbox-navigation',
		'.lightbox-close', '.lightbox-previous', '.lightbox-next'
	].map(selector => [selector, element()]))
	const dialog = Object.assign(element(), {
		querySelector(selector) { return nodes[selector] },
		showModal() { this.open = true },
		close() { this.open = false }
	})
	const document = {
		listeners: {},
		body: { appendChild(child) { this.child = child } },
		createElement() { return dialog },
		addEventListener(type, handler) { this.listeners[type] = handler }
	}
	const context = { document }
	if (supported) context.HTMLDialogElement = class { showModal() {} }
	vm.runInNewContext(source, context)

	function gallery(items) {
		const group = { querySelectorAll() { return items } }
		for (const item of items) {
			item.closest = () => group
			item.querySelector = () => ({ alt: item.alt })
			item.getAttribute = () => item.description || null
			item.target = { closest: () => item }
		}
		return group
	}

	function click(item, options = {}) {
		const event = {
			button: 0,
			target: item.target,
			preventDefault() { this.defaultPrevented = true },
			...options
		}
		document.listeners.click(event)
		return event
	}

	return { document, dialog, nodes, gallery, click }
}

test('opens a gallery, shows descriptions and navigates its visible images', () => {
	const ui = setup()
	const first = { href: 'first.png', alt: 'First image', description: 'First description' }
	const hidden = { href: 'hidden.png', hidden: true }
	const last = { href: 'last.png', alt: 'Last image' }
	ui.gallery([first, hidden, last])

	assert.equal(ui.click(first).defaultPrevented, true)
	assert.equal(ui.dialog.open, true)
	assert.equal(ui.nodes['.lightbox-image'].src, 'first.png')
	assert.equal(ui.nodes['.lightbox-caption'].textContent, 'First description')
	assert.equal(ui.nodes['.lightbox-counter'].textContent, '1 / 2')
	ui.nodes['.lightbox-next'].listeners.click()
	assert.equal(ui.nodes['.lightbox-image'].src, 'last.png')
	assert.equal(ui.nodes['.lightbox-caption'].textContent, 'Last image')
	assert.equal(ui.nodes['.lightbox-counter'].textContent, '2 / 2')
	ui.dialog.listeners.keydown({ key: 'ArrowRight', preventDefault() {} })
	assert.equal(ui.nodes['.lightbox-image'].src, 'first.png')
	ui.nodes['.lightbox-previous'].listeners.click()
	assert.equal(ui.nodes['.lightbox-image'].src, 'last.png')
	ui.nodes['.lightbox-close'].listeners.click()
	assert.equal(ui.dialog.open, false)
})

test('hides navigation for a single image', () => {
	const ui = setup()
	const image = { href: 'only.png', alt: 'Only image' }
	ui.gallery([image])
	ui.click(image)
	assert.equal(ui.nodes['.lightbox-navigation'].hidden, true)
})

test('preserves modified clicks and does not intercept links without dialog support', () => {
	const ui = setup()
	const image = { href: 'first.png', alt: 'First image' }
	ui.gallery([image])
	assert.notEqual(ui.click(image, { ctrlKey: true }).defaultPrevented, true)
	assert.notEqual(ui.dialog.open, true)
	assert.equal(setup(false).document.listeners.click, undefined)
})

test('the MIDI Mapper gallery pages one screenshot at a time', () => {
	const html = fs.readFileSync(path.join(__dirname, '..', 'vstplugins', 'midimapper', 'index.html'), 'utf8')
	const script = html.match(/<script>\s*([\s\S]*?)\s*<\/script>/)[1]
	const items = [{}, {}, {}]
	const controls = { hidden: true }
	const counter = {}
	const previous = { addEventListener(type, handler) { this.click = handler } }
	const next = { addEventListener(type, handler) { this.click = handler } }
	const gallery = {
		querySelectorAll() { return items },
		querySelector(selector) {
			return {
				'.gallery-controls': controls,
				'.gallery-counter': counter,
				'.gallery-previous': previous,
				'.gallery-next': next
			}[selector]
		}
	}
	vm.runInNewContext(script, { document: { querySelector() { return gallery } } })

	assert.deepEqual(items.map(item => item.hidden), [false, true, true])
	assert.equal(controls.hidden, false)
	assert.equal(counter.textContent, '1 / 3')
	next.click()
	assert.deepEqual(items.map(item => item.hidden), [true, false, true])
	assert.equal(counter.textContent, '2 / 3')
	previous.click()
	previous.click()
	assert.deepEqual(items.map(item => item.hidden), [true, true, false])
	assert.equal(counter.textContent, '3 / 3')
})
