const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const scripts = path.join(__dirname, '..', 'form_visualizer', 'scripts')
const meterSource = fs.readFileSync(path.join(scripts, 'LevelMeter.js'), 'utf8')
const meterUrl = `data:text/javascript;base64,${Buffer.from(meterSource).toString('base64')}`
const source = fs.readFileSync(path.join(scripts, 'AudioPlayer.js'), 'utf8')
	.replace('./LevelMeter.js', meterUrl)
const playerModule = import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

function control() {
	return {
		addEventListener(name, callback) { this[name] = callback },
		setAttribute(name, value) { this[name] = value }
	}
}

function meterView() {
	const readout = { textContent: '' }
	const lanes = [0, 1].map(index => {
		const fill = { style: { setProperty(name, value) { this[name] = value } } }
		const peak = { hidden: true, style: { setProperty(name, value) { this[name] = value } } }
		return { ...control(), hidden: false, querySelector: selector => selector === '.meter-fill' ? fill : peak, fill, peak }
	})
	return {
		readout, lanes,
		querySelector: () => readout,
		querySelectorAll: () => lanes
	}
}

function setup(t, fetchAudio = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }), channelCounts = [2, 2]) {
	const oldFetch = global.fetch
	const oldAudioContext = global.AudioContext
	const oldRequest = global.requestAnimationFrame
	const oldCancel = global.cancelAnimationFrame
	t.after(() => {
		global.fetch = oldFetch; global.AudioContext = oldAudioContext
		global.requestAnimationFrame = oldRequest; global.cancelAnimationFrame = oldCancel
	})
	global.fetch = fetchAudio
	let frame
	global.requestAnimationFrame = callback => { frame = callback; return 1 }
	global.cancelAnimationFrame = () => { frame = null }
	const sources = []
	const gains = []
	const analysers = []
	const splitters = []
	const panners = []
	let decoded = 0
	global.AudioContext = class {
		constructor() { this.currentTime = 3; this.destination = {} }
		resume() { return Promise.resolve() }
		decodeAudioData() { return Promise.resolve({ duration: 10, numberOfChannels: channelCounts[decoded++ % channelCounts.length] }) }
		createGain() {
			const gain = {
				connections: [],
				connect(destination) { this.connections.push(destination) },
				gain: {
					setValueAtTime(value) { this.value = value },
					setTargetAtTime(value) { this.value = value }
				}
			}
			gains.push(gain)
			return gain
		}
		createStereoPanner() {
			const panner = {
				connections: [],
				connect(destination) { this.connections.push(destination) },
				pan: { value: 0, setTargetAtTime(value) { this.value = value } }
			}
			panners.push(panner)
			return panner
		}
		createChannelSplitter() {
			const splitter = { connections: [], connect(node, index) { this.connections.push({ node, index }) } }
			splitters.push(splitter)
			return splitter
		}
		createAnalyser() {
			const node = { sample: 0, getFloatTimeDomainData(samples) { samples.fill(this.sample) } }
			analysers.push(node)
			return node
		}
		createBufferSource() {
			const source = {
				connect(destination) { this.destination = destination },
				start(when, offset) { this.when = when; this.offset = offset },
				stop() { this.stopped = true }
			}
			sources.push(source)
			return source
		}
	}
	const playButton = { addEventListener(name, callback) { this.click = callback } }
	const stopButton = { addEventListener(name, callback) { this.click = callback } }
	const loopButton = control()
	const tempoDownButton = control()
	const tempoUpButton = control()
	const tempoResetButton = control()
	const tempoControl = control()
	const tempoLiveValue = { textContent: '' }
	const tempoValue = { ...control(), value: '', select() {}, blur() {} }
	Object.defineProperty(tempoValue, 'valueAsNumber', { get() { return Number(this.value) } })
	const error = { textContent: '' }
	const elements = {
		'[data-audio-play]': playButton, '[data-audio-stop]': stopButton, '[data-audio-loop]': loopButton,
		'[data-tempo-down]': tempoDownButton, '[data-tempo-up]': tempoUpButton,
		'[data-tempo-reset]': tempoResetButton, '[data-tempo-control]': tempoControl,
		'[data-tempo-value]': tempoValue, '[data-tempo-live]': tempoLiveValue, '.audio-error': error
	}
	const channels = [0, 1].map(index => {
		const controls = {
			'.mixer-volume': control(), '.mixer-solo': control(), '.mixer-mute': control(),
			'.mixer-pan': control(), '.pan-value': { textContent: 'C' }, '.meter-column': meterView()
		}
		return { dataset: { audioChannel: String(index) }, controls, querySelector: selector => controls[selector] }
	})
	const element = { querySelector: selector => elements[selector], querySelectorAll: () => channels }
	const tracks = [{ name: 'Click', url: 'click.mp3' }, { name: 'Drums', url: 'drums.mp3' }]
	return {
		element, tracks, playButton, stopButton, loopButton, tempoDownButton, tempoUpButton,
		tempoResetButton, tempoControl, tempoValue, tempoLiveValue, error, sources, channels,
		gains, panners, analysers, splitters, runFrame: time => frame?.(time), hasFrame: () => !!frame
	}
}

test('tempo controls step by one BPM, scroll, clamp and reset to the original', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, tempoDownButton, tempoUpButton, tempoResetButton, tempoControl, tempoValue } = setup(t)
	const changes = []
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'), {
		tempo: 100,
		onTempoChange: (factor, bpm) => changes.push([factor, bpm])
	})
	assert.equal(tempoValue.value, '100')
	assert.equal(tempoResetButton.disabled, true)
	tempoDownButton.click()
	assert.equal(tempoValue.value, '99')
	assert.equal(tempoControl['data-modified'], 'true')
	assert.equal(tempoResetButton.disabled, false)
	let prevented = false
	tempoControl.wheel({ deltaY: -1, preventDefault() { prevented = true } })
	assert.equal(prevented, true)
	assert.equal(tempoValue.value, '100')
	tempoControl.wheel({ deltaY: 1, preventDefault() {} })
	assert.equal(tempoValue.value, '99')
	tempoValue.value = '105'
	tempoValue.change()
	assert.equal(tempoValue.value, '105')
	for (let index = 0; index < 20; index++) tempoUpButton.click()
	assert.equal(tempoValue.value, '120')
	assert.equal(tempoUpButton.disabled, true)
	tempoResetButton.click()
	assert.equal(tempoValue.value, '100')
	assert.equal(tempoControl['data-modified'], 'false')
	assert.equal(tempoResetButton.disabled, true)
	assert.deepEqual(changes.at(-1), [1, 100])
	for (let index = 0; index < 20; index++) tempoDownButton.click()
	assert.equal(tempoValue.value, '80')
	assert.equal(tempoDownButton.disabled, true)
})

test('looping can be toggled during playback without restarting or stopping sources', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, sources, loopButton, error } = setup(t)
	const starts = []
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'), {
		onStart: (context, when, offset, loop) => starts.push({ offset, loop })
	})
	await player.selectSection(2, 6)
	const playingSources = [...sources]
	player.context.currentTime = playingSources[0].when + 1
	loopButton.click()
	assert.equal(loopButton['aria-pressed'], 'true')
	assert.deepEqual(playingSources.map(source => [source.loop, source.loopStart, source.loopEnd]),
		[[true, 2, 6], [true, 2, 6]])
	assert.equal(sources.length, 2)
	assert.equal(starts.length, 1)
	player.context.currentTime = playingSources[0].when + 5.5
	loopButton.click()
	assert.equal(loopButton['aria-pressed'], 'false')
	assert.ok(playingSources.every(source => !source.stopped))
	assert.ok(playingSources.every(source => !source.loop))
	assert.equal(sources.length, 2)
	assert.equal(starts.length, 1)
	player.stop()
	loopButton.click()
	await player.selectSection(8, 11)
	assert.match(error.textContent, /section ends after a backing track ends/)
})

test('loop can be armed before selecting a section without restarting normal playback', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, sources, loopButton } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	loopButton.click()
	assert.equal(loopButton['aria-pressed'], 'true')
	await player.play()
	assert.deepEqual(sources.map(source => [source.offset, source.loop]), [[0, undefined], [0, undefined]])
	loopButton.click()
	loopButton.click()
	assert.equal(sources.length, 2)
	assert.ok(sources.every(source => !source.stopped))
	assert.ok(sources.every(source => !source.loop))
	await player.selectSection(2, 6)
	assert.ok(sources.slice(0, 2).every(source => source.stopped))
	assert.deepEqual(sources.slice(2).map(source => [source.offset, source.loopStart, source.loopEnd]),
		[[2, 2, 6], [2, 2, 6]])
})

test('mixer settings apply by name and click mute uses the normal mixer callback', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, channels, gains, panners } = setup(t)
	const changes = []
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'), {
		onMixerChange: (name, settings) => changes.push([name, settings])
	})
	player.applyMixerSettings('CLICK', { volume: 40, pan: -0.5, muted: false, solo: true })
	await player.play()
	assert.equal(gains[0].gain.value, 0.5)
	assert.equal(gains[1].gain.value, 0)
	assert.equal(panners[0].pan.value, -0.5)
	player.toggleClick()
	assert.equal(channels[0].controls['.mixer-mute']['aria-pressed'], 'true')
	assert.deepEqual(changes, [['Click', { volume: 40, pan: -0.5, muted: true, solo: true }]])
	assert.equal(gains[0].gain.value, 0)
})

test('changing sections while looping and restarting preserves the selected loop', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, sources, loopButton } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.selectSection(1, 3)
	loopButton.click()
	await new Promise(resolve => setImmediate(resolve))
	await player.selectSection(4, 7)
	assert.deepEqual(sources.slice(-2).map(source => [source.offset, source.loopStart, source.loopEnd]),
		[[4, 4, 7], [4, 4, 7]])
	player.stop()
	await player.play()
	assert.deepEqual(sources.slice(-2).map(source => [source.offset, source.loopStart, source.loopEnd]),
		[[4, 4, 7], [4, 4, 7]])
})

test('play schedules every track at exactly the same time and stop stops all', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, playButton, stopButton, sources } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.play()
	assert.equal(sources.length, 2)
	assert.equal(sources[0].when, sources[1].when)
	assert.equal(sources[0].offset, 0)
	assert.equal(sources[1].offset, 0)
	assert.equal(playButton.disabled, true)
	assert.equal(stopButton.disabled, false)
	player.stop()
	assert.ok(sources.every(source => source.stopped))
	assert.equal(playButton.disabled, false)
	assert.equal(stopButton.disabled, true)
	await player.play()
	assert.equal(sources[2].offset, 0)
	assert.equal(sources[2].when, sources[3].when)
})

test('playback lifecycle reports the scheduled audio time and clears on stop and end', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, sources } = setup(t)
	const starts = []
	let stops = 0
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'), {
		onStart: (context, when, offset) => starts.push({ context, when, offset }),
		onStop: () => stops++
	})
	await player.play()
	assert.equal(starts[0].context, player.context)
	assert.equal(starts[0].when, sources[0].when)
	assert.equal(starts[0].offset, 0)
	player.stop()
	assert.equal(stops, 1)
	await player.play()
	sources[2].onended()
	sources[3].onended()
	assert.equal(stops, 2)
})

test('seeking restarts all tracks at the same offset and rejects positions beyond the tracks', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, sources, error, playButton } = setup(t)
	const starts = []
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'), {
		onStart: (context, when, offset) => starts.push({ when, offset })
	})
	await player.play()
	await player.seek(4.5)
	assert.ok(sources.slice(0, 2).every(source => source.stopped))
	assert.deepEqual(sources.slice(2).map(source => source.offset), [4.5, 4.5])
	assert.equal(sources[2].when, sources[3].when)
	assert.deepEqual(starts[1], { when: sources[2].when, offset: 4.5 })
	await player.seek(10)
	assert.ok(sources.slice(2).every(source => source.stopped))
	assert.equal(sources.length, 4)
	assert.match(error.textContent, /section starts after all backing tracks end/)
	assert.equal(playButton.disabled, false)
	await player.play()
	assert.equal(sources[4].offset, 0)
})

test('seeking during loading cancels the previous start', async t => {
	const { AudioPlayer } = await playerModule
	const pending = []
	const { element, tracks, sources } = setup(t, () => new Promise(resolve => pending.push(resolve)))
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	const first = player.play()
	const second = player.seek(5)
	assert.equal(pending.length, 4)
	pending.forEach(resolve => resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }))
	await Promise.all([first, second])
	assert.equal(sources.length, 2)
	assert.deepEqual(sources.map(source => source.offset), [5, 5])
	assert.equal(sources[0].when, sources[1].when)
})

test('stopping while loading cancels the entire pending playback', async t => {
	const { AudioPlayer } = await playerModule
	const pending = []
	const { element, tracks, playButton, sources } = setup(t, () => new Promise(resolve => pending.push(resolve)))
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	const loading = player.play()
	player.stop()
	pending.forEach(resolve => resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }))
	await loading
	assert.equal(sources.length, 0)
	assert.equal(playButton.disabled, false)
})

test('a failed track prevents all playback, reports the error and allows retry', async t => {
	const { AudioPlayer } = await playerModule
	let failed = false
	const { element, tracks, error, sources } = setup(t, async url => {
		if (!failed && url.pathname.endsWith('drums.mp3')) {
			failed = true
			return { ok: false, status: 404, statusText: 'Not Found' }
		}
		return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }
	})
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.play()
	assert.match(error.textContent, /Drums: 404/)
	assert.equal(sources.length, 0)
	await player.play()
	assert.equal(error.textContent, '')
	assert.equal(sources.length, 2)
})

test('live mode temporarily solos Click, locks the mixer, hides looping and restores prior settings', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, loopButton } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	player.channels[0].muted = true
	player.channels[1].solo = true
	player.toggleLoop()

	player.setLiveMode(true)
	assert.equal(player.liveMode, true)
	assert.deepEqual(player.channels.map(channel => [channel.muted, channel.solo]), [[false, true], [false, false]])
	assert.equal(player.channels[0].controls.volume.disabled, true)
	assert.equal(player.channels[0].controls.pan.disabled, true)
	assert.equal(player.channels[0].controls.mute.disabled, true)
	assert.equal(player.channels[0].controls.solo.disabled, true)
	assert.equal(loopButton.hidden, true)
	assert.equal(loopButton.disabled, true)
	assert.equal(player.loopEnabled, false)

	player.setLiveMode(false)
	assert.equal(player.liveMode, false)
	assert.deepEqual(player.channels.map(channel => [channel.muted, channel.solo]), [[true, false], [false, true]])
	assert.equal(player.channels[0].controls.volume.disabled, false)
	assert.equal(loopButton.hidden, false)
	assert.equal(loopButton.disabled, false)
	assert.equal(player.loopEnabled, false)
})

test('live playback fetches only enabled tracks and reuses a complete preload', async t => {
	const { AudioPlayer } = await playerModule
	const fetched = []
	let finishLoading
	const { element, tracks, sources } = setup(t, url => {
		fetched.push(url.pathname)
		return new Promise(resolve => { finishLoading = resolve })
	})
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	player.setLiveMode(true, [{ name: 'Drums', disabled: true }, { name: 'Click', disabled: false }])
	const preloading = player.preloadTrack(0)
	const playing = player.play()
	assert.deepEqual(fetched, ['/click.mp3'])
	finishLoading({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })
	await Promise.all([preloading, playing])
	assert.equal(sources.length, 1)
	assert.deepEqual(fetched, ['/click.mp3'])
	player.stop()
	player.setLiveMode(false)
	const practice = player.play()
	assert.deepEqual(fetched, ['/click.mp3', '/drums.mp3'])
	finishLoading({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })
	await practice
	assert.equal(sources.length, 3)
})

test('live native-tempo playback waits for the full enabled track before using a blob', async t => {
	const { AudioPlayer } = await playerModule
	const requests = []
	let finishLoading
	const { element, tracks } = setup(t, url => {
		requests.push(url.pathname)
		return new Promise(resolve => { finishLoading = resolve })
	})
	global.AudioContext.prototype.createMediaElementSource = () => ({ connect() {}, disconnect() {} })
	const media = {
		readyState: 1, duration: 10, currentTime: 0, seeking: false, preservesPitch: false,
		addEventListener() {}, load() {}, play() { this.played = true; return Promise.resolve() }, pause() {}
	}
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'), {
		tempo: 100, tempoBpm: 110, createMediaElement: () => media
	})
	player.setLiveMode(true)
	const playing = player.play()
	assert.deepEqual(requests, ['/click.mp3'])
	assert.equal(media.played, undefined)
	finishLoading({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })
	await playing
	assert.equal(media.played, true)
	assert.match(media.src, /^blob:/)
	assert.equal(media.preservesPitch, true)
	player.stop()
	URL.revokeObjectURL(media.src)
})

test('setlist settings can enable additional live tracks', async t => {
	const { AudioPlayer } = await playerModule
	const fetched = []
	const { element, tracks, sources } = setup(t, async url => {
		fetched.push(url.pathname)
		return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) }
	})
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	player.setLiveMode(true, [{ name: 'Click', disabled: false }, { name: 'Drums', disabled: false }])
	await player.play()
	assert.deepEqual(fetched, ['/click.mp3', '/drums.mp3'])
	assert.equal(sources.length, 2)
	assert.deepEqual(player.channels.map(channel => channel.solo), [false, false])
	player.stop()
})

test('controls reset only after every track ends', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, playButton, sources } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.play()
	sources[0].onended()
	assert.equal(playButton.disabled, true)
	sources[1].onended()
	assert.equal(playButton.disabled, false)
})

test('a scheduling failure stops any sources already started', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, error, sources } = setup(t)
	const BaseContext = global.AudioContext
	global.AudioContext = class extends BaseContext {
		createBufferSource() {
			const source = super.createBufferSource()
			if (sources.length === 2) source.start = () => { throw new Error('Scheduling failed') }
			return source
		}
	}
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.play()
	assert.equal(sources[0].stopped, true)
	assert.match(error.textContent, /Scheduling failed/)
})

test('mixer controls volume, multiple solos, and mute precedence across playback', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, channels, gains, sources } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	const [click, drums] = channels.map(channel => channel.controls)
	click['.mixer-volume'].value = '32'
	click['.mixer-volume'].input()
	click['.mixer-solo'].click()
	await player.play()
	assert.equal(sources[0].destination, gains[0])
	assert.equal(sources[1].destination, gains[1])
	assert.deepEqual(gains.map(gain => gain.gain.value), [0.4, 0])
	drums['.mixer-solo'].click()
	assert.deepEqual(gains.map(gain => gain.gain.value), [0.4, 1])
	click['.mixer-mute'].click()
	assert.deepEqual(gains.map(gain => gain.gain.value), [0, 1])
	assert.equal(click['.mixer-mute']['aria-pressed'], 'true')
	player.stop()
	await player.play()
	assert.deepEqual(gains.map(gain => gain.gain.value), [0, 1])
	click['.mixer-mute'].click()
	click['.mixer-solo'].click()
	drums['.mixer-solo'].click()
	assert.deepEqual(gains.map(gain => gain.gain.value), [0.4, 1])
})

test('mono and stereo sources both have independent post-pan stereo meters', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, channels, gains, panners, analysers, splitters, runFrame, hasFrame } = setup(t, undefined, [1, 2])
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.play()
	assert.equal(gains[0].connections[0], panners[0])
	assert.equal(panners[0].connections[0], player.context.destination)
	assert.equal(panners[0].connections[1], splitters[0])
	assert.deepEqual(splitters[0].connections.map(item => item.index), [0, 1])
	analysers[0].sample = 0.1
	analysers[1].sample = -0.5
	analysers[2].sample = 0.1
	analysers[3].sample = -0.5
	runFrame(0)
	const mono = channels[0].controls['.meter-column']
	const stereo = channels[1].controls['.meter-column']
	const meter = mono.lanes[0]
	assert.equal(mono.lanes[1].hidden, false)
	assert.equal(stereo.lanes[1].hidden, false)
	assert.equal(mono.readout.textContent, 'L -20.0\nR -6.0')
	assert.equal(stereo.readout.textContent, 'L -20.0\nR -6.0')
	assert.equal(stereo.lanes[0]['aria-valuenow'], '-20.0')
	assert.equal(stereo.lanes[1]['aria-valuenow'], '-6.0')
	const rightMeter = mono.lanes[1]
	assert.equal(meter['aria-valuenow'], '-20.0')
	assert.equal(rightMeter['aria-valuenow'], '-6.0')
	assert.ok(parseFloat(rightMeter.fill.style['--level']) > 89)
	const peak = rightMeter.peak.style['--peak']
	assert.equal(rightMeter.peak.hidden, false)
	analysers[0].sample = 0
	analysers[1].sample = 0
	runFrame(75)
	assert.ok(Number(rightMeter['aria-valuenow']) < -6)
	assert.ok(Number(rightMeter['aria-valuenow']) > -60)
	assert.equal(rightMeter.peak.style['--peak'], peak)
	const hold = Number(meterSource.match(/const PEAK_HOLD_MS = (\d+);/)[1])
	runFrame(hold - 1)
	assert.equal(rightMeter.peak.style['--peak'], peak)
	runFrame(hold + 1)
	assert.equal(mono.readout.textContent, 'L <-60\nR <-60')
	assert.equal(rightMeter.peak.hidden, true)
	player.stop()
	assert.equal(mono.readout.textContent, 'L -inf\nR -inf')
	assert.equal(stereo.readout.textContent, 'L -inf\nR -inf')
	assert.equal(meter['aria-valuetext'], 'silence')
	assert.equal(meter.fill.style['--level'], '0%')
	assert.equal(meter.peak.hidden, true)
	assert.equal(hasFrame(), false)
})

test('volume headroom and double-click resets apply before and during playback', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, channels, gains, panners } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	const controls = channels[0].controls
	const volume = controls['.mixer-volume']
	const pan = controls['.mixer-pan']
	assert.equal(volume.value, '80')
	volume.value = '100'
	volume.input()
	pan.value = '-0.75'
	pan.input()
	await player.play()
	assert.ok(Math.abs(20 * Math.log10(gains[0].gain.value) - 6) < 1e-10)
	assert.equal(panners[0].pan.value, -0.75)
	volume.dblclick()
	pan.dblclick()
	assert.equal(volume.value, '80')
	assert.equal(gains[0].gain.value, 1)
	assert.equal(volume['aria-valuetext'], '0.0 dB')
	assert.equal(pan.value, '0')
	assert.equal(panners[0].pan.value, 0)
	assert.equal(pan['aria-valuetext'], 'Center')
	assert.equal(controls['.pan-value'].textContent, 'C')
	player.stop()
	volume.value = '15'
	volume.input()
	pan.value = '0.5'
	pan.input()
	volume.dblclick()
	pan.dblclick()
	await player.play()
	assert.equal(gains[0].gain.value, 1)
	assert.equal(panners[0].pan.value, 0)
})

test('fader maps silence, unity and headroom continuously', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, channels, gains } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.play()
	const volume = channels[0].controls['.mixer-volume']
	for (const [position, gain] of [[0, 0], [40, 0.5], [80, 1], [90, (1 + 10 ** (6 / 20)) / 2], [100, 10 ** (6 / 20)]]) {
		volume.value = String(position)
		volume.input()
		assert.ok(Math.abs(gains[0].gain.value - gain) < 1e-10)
	}
	volume.value = '0'
	volume.input()
	assert.equal(volume['aria-valuetext'], 'Silence')
})

test('pan changes apply before and during playback and survive stop', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, channels, panners } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	const controls = channels[0].controls
	controls['.mixer-pan'].value = '-0.75'
	controls['.mixer-pan'].input()
	assert.equal(controls['.pan-value'].textContent, '75L')
	assert.equal(controls['.mixer-pan']['aria-valuetext'], '75% left')
	await player.play()
	assert.equal(panners[0].pan.value, -0.75)
	controls['.mixer-pan'].value = '0.5'
	controls['.mixer-pan'].input()
	assert.equal(panners[0].pan.value, 0.5)
	assert.equal(controls['.pan-value'].textContent, '50R')
	player.stop()
	await player.play()
	assert.equal(panners[0].pan.value, 0.5)
	controls['.mixer-pan'].value = '0'
	controls['.mixer-pan'].input()
	assert.equal(controls['.mixer-pan']['aria-valuetext'], 'Center')
})

test('pan control snaps near the center notch', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, channels, panners } = setup(t)
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	const controls = channels[0].controls
	const pan = controls['.mixer-pan']
	pan.value = '0.04'
	pan.input()
	assert.equal(pan.value, '0')
	assert.equal(controls['.pan-value'].textContent, 'C')
	await player.play()
	assert.equal(panners[0].pan.value, 0)
	pan.value = '-0.05'
	pan.input()
	assert.equal(player.channels[0].pan, -0.05)
})

test('unsupported multichannel audio reports an error without starting playback', async t => {
	const { AudioPlayer } = await playerModule
	const { element, tracks, error, sources } = setup(t, undefined, [3, 2])
	const player = new AudioPlayer(element, tracks, new URL('http://localhost/songs.json'))
	await player.play()
	assert.match(error.textContent, /Click: expected mono or stereo audio, got 3 channels/)
	assert.equal(sources.length, 0)
})

test('setting the smoothing time to zero makes the meter respond immediately', async () => {
	const source = meterSource.replace(/const SMOOTHING_MS = \d+;/, 'const SMOOTHING_MS = 0;')
	const { LevelMeter } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
	const view = meterView()
	const meter = new LevelMeter(view, 'Test')
	let sample = 0.5
	meter.lanes.forEach(lane => {
		lane.analyser = { getFloatTimeDomainData: data => data.fill(sample) }
		lane.samples = new Float32Array(2)
	})
	meter.update(0)
	assert.equal(view.readout.textContent, 'L -6.0\nR -6.0')
	sample = 0
	meter.update(1)
	assert.equal(view.readout.textContent, 'L -inf\nR -inf')
})
