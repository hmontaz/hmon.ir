const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
const scripts = [...html.matchAll(/<script>\s*([\s\S]*?)\s*<\/script>/g)]
const script = scripts[scripts.length - 1][1]

function openPage(url, saved) {
	const names = ['tools', 'vstPlugins', 'codeLab', 'music', 'about']
	const cards = names.map(name => ({ attrs: {}, name, visible: true }))
	const sections = names.map((name, i) => ({ attrs: { sectionName: name }, children: [cards[i]] }))
	const buttons = names.map(name => ({ attrs: { sectionName: name }, selected: false }))
	const store = new Map(saved ? [['current_tab', saved]] : [])
	const warnings = []
	const events = {}
	const entries = [url]
	const states = [null]
	let current = 0
	const window = {
		location: { href: url },
		addEventListener(name, callback) { events[name] = callback },
		history: {
			state: null,
			replaceState(state, title, next) {
				states[current] = state
				this.state = state
				if (next !== undefined) { entries[current] = next; window.location.href = next }
			},
			pushState(state, title, next) {
				entries.splice(current + 1)
				states.splice(current + 1)
				entries.push(next)
				states.push(state)
				current++
				this.state = state
				window.location.href = next
			}
		}
	}

	function wrap(items) {
		const result = { length: items.length, isWrapper: true }
		items.forEach((item, index) => { result[index] = item })
		result.map = callback => ({ get: () => items.map((item, index) => callback(index, item)) })
		result.each = callback => { items.forEach((item, index) => callback(index, item)); return result }
		result.attr = (name, value) => {
			if (value === undefined) return items[0].attrs[name]
			items.forEach(item => { item.attrs[name] = value })
			return result
		}
		result.children = () => wrap(items.flatMap(item => item.children))
		result.show = () => { items.forEach(item => { item.visible = true }); return result }
		result.hide = () => { items.forEach(item => { item.visible = false }); return result }
		result.removeClass = () => { items.forEach(item => { item.selected = false }); return result }
		result.addClass = () => { items.forEach(item => { item.selected = true }); return result }
		result.click = callback => { items.forEach(item => { item.click = callback }); return result }
		return result
	}
	function $(selector) {
		if (selector?.isWrapper) return selector
		if (typeof selector !== 'string') return wrap([selector])
		if (selector === 'section[sectionName]') return wrap(sections)
		if (selector === '.card') return wrap(cards)
		if (selector === '.section_button') return wrap(buttons)
		const name = selector.match(/^\.section_button\[sectionName=(.+)\]$/)?.[1]
		if (name) return wrap(buttons.filter(button => button.attrs.sectionName === name))
		throw new Error(`Unexpected selector: ${selector}`)
	}
	vm.runInNewContext(script, {
		$, URL, window,
		localStorage: {
			getItem: key => store.get(key) ?? null,
			setItem: (key, value) => store.set(key, value)
		},
		console: { warn: (...args) => warnings.push(args) }
	})
	return {
		window, entries, cards, buttons, store, warnings,
		click(name) { const button = buttons.find(item => item.attrs.sectionName === name); button.click.call(button) },
		go(offset) {
			current += offset
			window.location.href = entries[current]
			window.history.state = states[current]
			events.popstate({ state: states[current] })
		}
	}
}

test('a tab query overrides the saved tab and matches case-insensitively', () => {
	for (const name of ['tools', 'vstPlugins', 'codeLab', 'music', 'about']) {
		const page = openPage(`https://hmon.ir/index.html?tab=${name.toLowerCase()}`, 'about')
		assert.deepEqual(page.cards.filter(card => card.visible).map(card => card.name), [name])
		assert.equal(new URL(page.window.location.href).searchParams.get('tab'), name.toLowerCase())
		assert.equal(page.store.get('current_tab'), name)
	}
})

test('tab clicks update the URL and back/forward restore the selected tab', () => {
	const page = openPage('https://hmon.ir/index.html?other=value#section', 'music')
	page.click('codeLab')
	page.click('vstPlugins')
	page.click('vstPlugins')
	assert.equal(page.entries.length, 3)
	assert.equal(page.window.location.href, 'https://hmon.ir/index.html?other=value&tab=vstPlugins#section')
	page.go(-1)
	assert.deepEqual(page.cards.filter(card => card.visible).map(card => card.name), ['codeLab'])
	assert.equal(page.store.get('current_tab'), 'codeLab')
	page.go(-1)
	assert.deepEqual(page.cards.filter(card => card.visible).map(card => card.name), ['music'])
	assert.equal(page.window.location.href, 'https://hmon.ir/index.html?other=value#section')
	page.go(1)
	assert.deepEqual(page.buttons.filter(button => button.selected).map(button => button.attrs.sectionName), ['codeLab'])
})

test('an invalid tab falls back to the saved tab or Tools', () => {
	for (const [saved, expected] of [['music', 'music'], ['unknown', 'tools'], [undefined, 'tools']]) {
		const page = openPage('https://hmon.ir/index.html?tab=invalid', saved)
		assert.deepEqual(page.cards.filter(card => card.visible).map(card => card.name), [expected])
		assert.equal(new URL(page.window.location.href).searchParams.get('tab'), 'invalid')
		assert.equal(page.warnings.length, 1)
	}
})

test('opening the homepage without a tab leaves the URL unchanged', () => {
	for (const saved of [undefined, 'music']) {
		const url = 'https://hmon.ir/index.html?other=value#section'
		const page = openPage(url, saved)
		assert.equal(page.window.location.href, url)
		assert.deepEqual(page.cards.filter(card => card.visible).map(card => card.name), [saved || 'tools'])
	}
})
