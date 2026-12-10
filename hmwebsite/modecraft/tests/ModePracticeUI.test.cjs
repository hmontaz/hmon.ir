const fs = require('node:fs')
const assert = require('node:assert/strict')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const typescript = require('typescript')
const modePracticeTests = require('./mode-practice-cases.js')

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'ModePracticeUI.ts'), 'utf8')
const javascript = typescript.transpileModule(source, {
	compilerOptions: { target: typescript.ScriptTarget.ES2020 }
}).outputText
const math = Object.create(Math)
const ModePracticeUI = vm.runInNewContext(`${javascript}\nModePracticeUI`, { Math: math })

for (const testCase of modePracticeTests(ModePracticeUI, math)) {
	test(testCase.name, testCase.run)
}

test('Space toggles panel headings without also toggling playback', () => {
	class FakeElement {
		constructor(inPanelSummary = false) {
			this.inPanelSummary = inPanelSummary
			this.style = {}
			this.classList = { toggle() {} }
		}
		addEventListener() {}
		replaceChildren() {}
		closest(selector) {
			return selector === '.selection-panel summary' && this.inPanelSummary ? this : null
		}
	}

	const elements = new Map()
	const listeners = {}
	const document = {
		querySelector(selector) {
			if (!elements.has(selector)) elements.set(selector, new FakeElement())
			return elements.get(selector)
		},
		createDocumentFragment: () => ({}),
		addEventListener(type, handler) { listeners[type] = handler }
	}
	const UI = vm.runInNewContext(`${javascript}\nModePracticeUI`, { document, Element: FakeElement })
	let plays = 0
	new UI({ data: [], player: { getPlayerState: () => 0, playVideo: () => { plays++ } } })

	listeners.keydown({ code: 'Space', target: new FakeElement(true) })
	assert.equal(plays, 0)
	listeners.keydown({ code: 'Space', target: new FakeElement() })
	assert.equal(plays, 1)
})
