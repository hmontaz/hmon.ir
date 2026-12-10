const runButton = document.getElementById('run-tests')
const status = document.getElementById('status')
const results = document.getElementById('results')
const error = document.getElementById('error')

function runTests() {
	results.replaceChildren()
	error.hidden = true
	document.getElementById('total').textContent = '0'
	document.getElementById('passed').textContent = '0'
	document.getElementById('failed').textContent = '0'

	try {
		if (typeof ModePracticeUI === 'undefined' || typeof modePracticeTests !== 'function') {
			throw new Error('Could not load the UI script or test cases. Compile the app and check the script paths.')
		}
		const cases = modePracticeTests(ModePracticeUI, Math)
		if (!cases.length) throw new Error('No test cases were found.')
		let passed = 0
		let failed = 0
		for (const testCase of cases) {
			const row = document.createElement('li')
			const description = document.createElement('div')
			const name = document.createElement('strong')
			const badge = document.createElement('span')
			name.textContent = testCase.name
			description.append(name)
			try {
				testCase.run()
				passed++
				badge.textContent = 'Passed'
				badge.className = 'badge passed'
			} catch (failure) {
				failed++
				badge.textContent = 'Failed'
				badge.className = 'badge failed'
				const detail = document.createElement('p')
				detail.className = 'failure-detail'
				detail.textContent = failure instanceof Error ? failure.message : String(failure)
				description.append(detail)
			}
			row.append(description, badge)
			results.append(row)
		}
		document.getElementById('total').textContent = String(cases.length)
		document.getElementById('passed').textContent = String(passed)
		document.getElementById('failed').textContent = String(failed)
		status.textContent = failed ? 'Tests failed' : 'All tests passed'
		status.className = failed ? 'status is-failed' : 'status is-passed'
	} catch (failure) {
		status.textContent = 'Runner error'
		status.className = 'status is-failed'
		error.textContent = failure instanceof Error ? failure.message : String(failure)
		error.hidden = false
	}
}

runButton.addEventListener('click', runTests)
runTests()
