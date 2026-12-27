const assert = require('node:assert/strict')
const path = require('node:path')
const test = require('node:test')
const { findTests, runSuite, renderReport } = require('./run-report.cjs')

test('discovers source Node and TypeScript tests without generated output', () => {
	const root = path.resolve(__dirname, '..')
	const files = findTests(root)
	assert.ok(files.includes(path.join(root, 'modecraft', 'tests', 'ModePracticeUI.test.cjs')))
	assert.ok(files.includes(path.join(root, 'tests', 'music', 'MIDINote.test.ts')))
	assert.ok(!files.some(file => file.startsWith(path.join(root, 'dist') + path.sep)))
})

test('report identifies failed suites and escapes runner output', () => {
	const suite = runSuite('Example <suite>', ['-e', 'console.error("<failure>"); process.exitCode = 1'])
	assert.equal(suite.passed, false)
	const html = renderReport([suite])
	assert.match(html, /One or more suites failed/)
	assert.match(html, /Example &lt;suite&gt;/)
	assert.match(html, /&lt;failure&gt;/)
	assert.doesNotMatch(html, /<failure>/)
})

test('report marks a successful test run as passed', () => {
	const suite = runSuite('Passing suite', ['-e', 'console.log("1 test passed")'])
	assert.equal(suite.passed, true)
	const html = renderReport([suite])
	assert.match(html, /All suites passed/)
	assert.match(html, /1 test passed/)
})
