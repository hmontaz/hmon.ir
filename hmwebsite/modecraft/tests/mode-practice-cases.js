function modePracticeTests(ModePracticeUI, math) {
	function equal(actual, expected, message) {
		if (actual !== expected) {
			throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
		}
	}

	return [{
		name: 'Random selection skips drone pads and loads the selected mode',
		run() {
			const drone = { index: 1, tonic: 'C', mode: 'Drone Pad' }
			const mode = { index: 2, tonic: 'D', mode: 'Dorian', videoId: 'video', startTime: 0 }
			const ui = Object.create(ModePracticeUI.prototype)
			ui.data = [drone, mode]
			ui.touchedIds = []
			let modesRefreshed = false
			let uiRefreshed = false
			let loaded
			ui.fillModes = () => { modesRefreshed = true }
			ui.loadVideo = video => { loaded = video }
			ui.updateUIState = () => { uiRefreshed = true }

			const originalRandom = math.random
			try {
				math.random = () => 0
				ui.selectRandomMode()
			} finally {
				math.random = originalRandom
			}

			equal(ui.currentTonic, 'D', 'Selected key')
			equal(ui.currentMode, mode, 'Selected mode')
			equal(ui.touchedIds.length, 1, 'Touched mode count')
			equal(ui.touchedIds[0], '2', 'Touched mode')
			equal(loaded, mode, 'Loaded video')
			equal(modesRefreshed, true, 'Modes refreshed')
			equal(uiRefreshed, true, 'UI refreshed')
		}
	}, {
		name: 'Title reflects visible key and mode panels',
		run() {
			const ui = Object.create(ModePracticeUI.prototype)
			ui.currentMode = { tonic: 'D', mode: 'Dorian' }
			ui.ui = {
				title: { textContent: '' },
				tonicsPanel: { open: true },
				modesPanel: { open: true }
			}

			ui.updateTitle()
			equal(ui.ui.title.textContent, 'D Dorian', 'Both panels open')
			ui.ui.tonicsPanel.open = false
			ui.updateTitle()
			equal(ui.ui.title.textContent, 'Dorian', 'Only mode visible')
			ui.ui.tonicsPanel.open = true
			ui.ui.modesPanel.open = false
			ui.updateTitle()
			equal(ui.ui.title.textContent, 'D', 'Only key visible')
			ui.ui.tonicsPanel.open = false
			ui.updateTitle()
			equal(ui.ui.title.textContent, 'Mode selected', 'Both panels closed')
			ui.currentMode = { isBlank: true }
			ui.updateTitle()
			equal(ui.ui.title.textContent, 'Select a Key and Mode', 'No mode selected')
		}
	}]
}

if (typeof module !== 'undefined') module.exports = modePracticeTests
