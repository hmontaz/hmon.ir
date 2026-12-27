const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const root = path.resolve(__dirname, '..')
const excludedDirectories = new Set(['node_modules', 'dist', 'bin', 'obj'])

function findTests(directory) {
	const files = []
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const location = path.join(directory, entry.name)
		if (entry.isDirectory() && !entry.name.startsWith('.') && !excludedDirectories.has(entry.name)) {
			files.push(...findTests(location))
		} else if (entry.isFile() && /\.(test|spec)\.(cjs|mjs|js|ts)$/.test(entry.name)) {
			files.push(location)
		}
	}
	return files.sort()
}

function runSuite(name, args) {
	const result = spawnSync(process.execPath, args, {
		cwd: root,
		encoding: 'utf8',
		maxBuffer: 32 * 1024 * 1024
	})
	const output = [result.stdout, result.stderr, result.error?.message, result.signal && `Terminated by ${result.signal}`]
		.filter(Boolean).join('\n')
	return { name, passed: result.status === 0 && !result.error, output: output || 'The runner produced no output.' }
}

function escapeHtml(value) {
	return String(value).replace(/[&<>"']/g, character => ({
		'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
	})[character])
}

function renderReport(suites) {
	const passed = suites.every(suite => suite.passed)
	const sections = suites.map(suite => `
		<section>
			<h2>${escapeHtml(suite.name)} <span class="${suite.passed ? 'pass' : 'fail'}">${suite.passed ? 'PASSED' : 'FAILED'}</span></h2>
			<pre>${escapeHtml(suite.output)}</pre>
		</section>`).join('')
	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>Repository test results</title>
	<style>
		body { margin: 0; padding: 2rem; background: #171b22; color: #e6edf3; font: 16px system-ui, sans-serif; }
		main { max-width: 1000px; margin: auto; }
		h1 { margin-bottom: .5rem; }
		h2 { font-size: 1.15rem; display: flex; justify-content: space-between; gap: 1rem; }
		section { margin: 1.5rem 0; padding: 1rem; background: #252c36; border-radius: 6px; }
		pre { overflow-x: auto; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
		.pass { color: #72dc9b; } .fail { color: #ff8e8e; }
	</style>
</head>
<body><main>
	<h1>Repository test results</h1>
	<p class="${passed ? 'pass' : 'fail'}">${passed ? 'All suites passed' : 'One or more suites failed'}</p>
	<p>Completed ${escapeHtml(new Date().toLocaleString())}</p>
	${sections}
</main></body>
</html>`
}

function main() {
	const tests = findTests(root)
	const nodeTests = tests.filter(file => !file.endsWith('.ts'))
	const typescriptTests = tests.filter(file => file.endsWith('.ts'))
	const suites = []

	if (nodeTests.length) {
		console.error(`Running ${nodeTests.length} Node test files...`)
		suites.push(runSuite('Node tests', ['--test', '--test-reporter=spec', ...nodeTests]))
	}
	if (typescriptTests.length) {
		console.error(`Running ${typescriptTests.length} TypeScript test files...`)
		const config = {
			rootDir: root,
			testMatch: ['**/?(*.)+(spec|test).ts'],
			transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: { module: 'commonjs' } }] }
		}
		suites.push(runSuite('TypeScript / Jest tests', [
			path.join(root, 'node_modules', 'jest', 'bin', 'jest.js'),
			'--runInBand', '--config', JSON.stringify(config), '--runTestsByPath', ...typescriptTests
		]))
	}
	if (!suites.length) suites.push({ name: 'Test discovery', passed: false, output: 'No test files were found.' })

	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hmwebsite-test-report-'))
	const reportPath = path.join(directory, 'report.html')
	fs.writeFileSync(reportPath, renderReport(suites), 'utf8')
	console.error(`Report: ${reportPath}`)
	const status = suites.every(suite => suite.passed) ? 0 : 1
	console.log(`${status}|${reportPath}`)
	return status
}

if (require.main === module) {
	try {
		process.exitCode = main()
	} catch (error) {
		console.error(`Could not run tests or write the report: ${error.message}`)
		process.exitCode = 1
	}
}

module.exports = { findTests, runSuite, renderReport }
