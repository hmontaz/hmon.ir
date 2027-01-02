import { LevelMeter } from "./LevelMeter.js";

const UNITY_FADER_POSITION = 80;
const MAX_FADER_GAIN = 10 ** (6 / 20);
const MIN_TEMPO_RATIO = 0.8;
const MAX_TEMPO_RATIO = 1.2;
const TEMPO_STEP = 1;

export class AudioPlayer {
    constructor(element, tracks, baseUrl, {
        onStart = () => {},
        onStop = () => {},
        onLoopChange = () => {},
        onMixerChange = () => {},
        onTempoChange = () => {},
        tempo = 0,
        tempoBpm = tempo,
        createMediaElement = () => new Audio()
    } = {}) {
        this.tracks = tracks;
        this.baseUrl = baseUrl;
        this.onStart = onStart;
        this.onStop = onStop;
        this.onLoopChange = onLoopChange;
        this.onMixerChange = onMixerChange;
        this.onTempoChange = onTempoChange;
        this.baseTempo = Number(tempo);
        this.minTempo = Math.max(1, Math.ceil(this.baseTempo * MIN_TEMPO_RATIO));
        this.maxTempo = Math.max(this.minTempo, Math.floor(this.baseTempo * MAX_TEMPO_RATIO));
        this.tempoBpm = this.baseTempo > 0
            ? Math.max(this.minTempo, Math.min(this.maxTempo, Number(tempoBpm) || this.baseTempo))
            : this.baseTempo;
        this.tempoFactor = this.baseTempo > 0 ? this.tempoBpm / this.baseTempo : 1;
        this.selectedSection = null;
        this.loopEnabled = false;
        this.liveMode = false;
        this.liveMixerSnapshot = null;
        this.context = null;
        this.active = null;
        this.buffers = new Map();
        this.preloadedTracks = new Map();
        this.nativeTracks = new Map();
        this.createMediaElement = createMediaElement;
        this.channels = tracks.map(() => ({
            volume: 1, pan: 0, muted: false, solo: false,
            gain: null, panner: null, meter: null, mediaGain: null
        }));
        this.meterFrame = null;
        this.playButton = element.querySelector("[data-audio-play]");
        this.stopButton = element.querySelector("[data-audio-stop]");
        this.loopButton = element.querySelector("[data-audio-loop]");
        this.tempoDownButton = element.querySelector("[data-tempo-down]");
        this.tempoUpButton = element.querySelector("[data-tempo-up]");
        this.tempoValue = element.querySelector("[data-tempo-value]");
        this.tempoResetButton = element.querySelector("[data-tempo-reset]");
        this.tempoControl = element.querySelector("[data-tempo-control]");
        this.tempoLiveValue = element.querySelector("[data-tempo-live]");
        this.errorElement = element.querySelector(".audio-error");

        this.playButton.addEventListener("click", () => this.play());
        this.stopButton.addEventListener("click", () => this.stop());
        this.loopButton?.addEventListener("click", () => this.toggleLoop());
        this.tempoDownButton?.addEventListener("click", () => this.adjustTempo(-TEMPO_STEP));
        this.tempoUpButton?.addEventListener("click", () => this.adjustTempo(TEMPO_STEP));
        this.tempoResetButton?.addEventListener("click", () => this.setTempoBpm(this.baseTempo));
        this.tempoValue?.addEventListener("focus", () => this.tempoValue.select());
        this.tempoValue?.addEventListener("change", () => this.setTempoBpm(this.tempoValue.valueAsNumber));
        this.tempoValue?.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                this.setTempoBpm(this.tempoValue.valueAsNumber);
                this.tempoValue.blur();
            } else if (event.key === "Escape") {
                event.preventDefault();
                this.updateTempoControls();
                this.tempoValue.blur();
            } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                event.preventDefault();
                this.adjustTempo(event.key === "ArrowUp" ? TEMPO_STEP : -TEMPO_STEP);
            }
        });
        this.tempoControl?.addEventListener("wheel", (event) => {
            if (!event.deltaY) return;
            event.preventDefault();
            this.adjustTempo(event.deltaY < 0 ? TEMPO_STEP : -TEMPO_STEP);
        }, { passive: false });
        this.updateTempoControls();
        element.querySelectorAll("[data-audio-channel]").forEach((channelElement) => {
            const index = Number(channelElement.dataset.audioChannel);
            const channel = this.channels[index];
            channel.meter = new LevelMeter(channelElement.querySelector(".meter-column"));
            const volume = channelElement.querySelector(".mixer-volume");
            const solo = channelElement.querySelector(".mixer-solo");
            const mute = channelElement.querySelector(".mixer-mute");
            const pan = channelElement.querySelector(".mixer-pan");
            const panValue = channelElement.querySelector(".pan-value");
            channel.controls = { volume, solo, mute, pan, panValue };
            volume.value = String(UNITY_FADER_POSITION);
            const updateVolume = () => {
                const position = Number(volume.value);
                channel.volume = position <= UNITY_FADER_POSITION
                    ? position / UNITY_FADER_POSITION
                    : 1 + (position - UNITY_FADER_POSITION) / (100 - UNITY_FADER_POSITION) * (MAX_FADER_GAIN - 1);
                volume.setAttribute("aria-valuetext", channel.volume === 0
                    ? "Silence"
                    : `${(20 * Math.log10(channel.volume)).toFixed(1)} dB`);
                this.updateGains();
            };
            const updatePan = () => {
                channel.pan = Number(pan.value);
                if (Math.abs(channel.pan) < 0.08) {
                    channel.pan = 0;
                    pan.value = "0";
                }
                const amount = Math.round(Math.abs(channel.pan) * 100);
                const label = amount === 0 ? "Center" : `${amount}% ${channel.pan < 0 ? "left" : "right"}`;
                panValue.textContent = amount === 0 ? "C" : `${amount}${channel.pan < 0 ? "L" : "R"}`;
                pan.setAttribute("aria-valuetext", label);
                if (channel.panner) {
                    channel.panner.pan.setTargetAtTime(channel.pan, this.context.currentTime, 0.005);
                }
            };
            volume.addEventListener("input", () => {
                updateVolume();
                this.notifyMixerChange(index);
            });
            volume.addEventListener("dblclick", () => {
                volume.value = String(UNITY_FADER_POSITION);
                updateVolume();
                this.notifyMixerChange(index);
            });
            pan.addEventListener("input", () => {
                updatePan();
                this.notifyMixerChange(index);
            });
            pan.addEventListener("dblclick", () => {
                pan.value = "0";
                updatePan();
                this.notifyMixerChange(index);
            });
            solo.addEventListener("click", () => {
                channel.solo = !channel.solo;
                solo.setAttribute("aria-pressed", String(channel.solo));
                this.updateGains();
                this.notifyMixerChange(index);
            });
            mute.addEventListener("click", () => {
                channel.muted = !channel.muted;
                mute.setAttribute("aria-pressed", String(channel.muted));
                this.updateGains();
                this.notifyMixerChange(index);
            });
            channel.updateVolume = updateVolume;
            channel.updatePan = updatePan;
        });
    }

    notifyMixerChange(index) {
        const channel = this.channels[index];
        this.onMixerChange(this.tracks[index].name, {
            volume: Number(channel.controls.volume.value),
            pan: channel.pan,
            muted: channel.muted,
            solo: channel.solo
        });
    }

    applyMixerSettings(name, settings) {
        this.tracks.forEach((track, index) => {
            if (track.name.trim().toLowerCase() !== name.trim().toLowerCase()) return;
            const channel = this.channels[index];
            const { volume, pan, mute, solo } = channel.controls;
            volume.value = String(settings.volume);
            pan.value = String(settings.pan);
            channel.muted = settings.muted;
            channel.solo = settings.solo;
            mute.setAttribute("aria-pressed", String(channel.muted));
            solo.setAttribute("aria-pressed", String(channel.solo));
            channel.updateVolume();
            channel.updatePan();
        });
    }

    toggleClick() {
        const index = this.tracks.findIndex((track) => track.name.trim().toLowerCase() === "click");
        if (index !== -1) this.channels[index].controls.mute.click();
    }

    selectSection(start, end) {
        this.selectedSection = { start, end };
        return this.seek(start);
    }

    toggleLoop() {
        if (this.liveMode) return;
        this.loopEnabled = !this.loopEnabled;
        this.loopButton.setAttribute("aria-pressed", String(this.loopEnabled));
        const loop = this.loopEnabled ? this.selectedSection : null;
        if (this.active) {
            if (this.active.mode === "buffer" && Number.isFinite(this.active.when)) {
                this.active.offset = this.getPlaybackPosition(this.active);
                this.active.when = this.context.currentTime;
            }
            this.active.loop = loop;
            if (this.active.mode === "buffer") {
                this.active.sources.forEach((source) => {
                    source.loop = !!loop;
                    if (loop) {
                        source.loopStart = loop.start;
                        source.loopEnd = loop.end;
                    }
                });
            }
        }
        this.onLoopChange(loop);
    }

    setLiveMode(enabled, trackSettings = []) {
        if (enabled === this.liveMode && !enabled) return;

        const clickIndex = enabled
            ? this.tracks.findIndex((track) => track.name.trim().toLowerCase() === "click")
            : -1;
        if (enabled && clickIndex === -1) {
            throw new Error("Live mode requires a Click track");
        }

        if (enabled && !this.liveMode) {
            this.liveMixerSnapshot = this.channels.map(({ muted, solo }) => ({ muted, solo }));
            if (this.loopEnabled) this.toggleLoop();
        }
        if (enabled) {
            const settings = new Map(trackSettings.map((track) => [track.name.trim().toLowerCase(), track]));
            const disabled = this.tracks.map((track, index) =>
                settings.get(track.name.trim().toLowerCase())?.disabled ?? index !== clickIndex);
            if (this.active && this.channels.some((channel, index) => channel.liveDisabled !== disabled[index])) {
                this.stop();
            }
            const onlyClick = disabled.every((value, index) => index === clickIndex || value);
            this.channels.forEach((channel, index) => {
                channel.liveDisabled = disabled[index];
                channel.solo = onlyClick && index === clickIndex && !disabled[index];
                if (!disabled[index]) channel.muted = false;
            });
        } else if (this.liveMixerSnapshot) {
            this.channels.forEach((channel, index) => {
                channel.muted = this.liveMixerSnapshot[index].muted;
                channel.solo = this.liveMixerSnapshot[index].solo;
                channel.liveDisabled = false;
            });
            this.liveMixerSnapshot = null;
        }

        this.liveMode = enabled;
        this.channels.forEach((channel) => {
            const { volume, pan, mute, solo } = channel.controls;
            [volume, pan, mute, solo].forEach((control) => {
                control.disabled = enabled;
            });
            mute.setAttribute("aria-pressed", String(channel.muted));
            solo.setAttribute("aria-pressed", String(channel.solo));
        });
        if (this.loopButton) {
            this.loopButton.hidden = enabled;
            this.loopButton.disabled = enabled;
        }
        this.updateGains();
    }

    adjustTempo(amount) {
        this.setTempoBpm(this.tempoBpm + amount);
    }

    setTempoFactor(factor) {
        if (!Number.isFinite(factor) || this.baseTempo <= 0) {
            this.updateTempoControls();
            return;
        }
        this.setTempoBpm(this.baseTempo * factor);
    }

    setTempoBpm(bpm) {
        if (!Number.isFinite(bpm) || this.baseTempo <= 0) {
            this.updateTempoControls();
            return;
        }
        const nextTempo = Math.max(this.minTempo, Math.min(this.maxTempo, Math.round(bpm)));
        if (nextTempo === this.tempoBpm) {
            this.updateTempoControls();
            return;
        }
        const position = this.active?.mode === "buffer" ? this.getPlaybackPosition(this.active) : null;
        this.tempoBpm = nextTempo;
        this.tempoFactor = nextTempo / this.baseTempo;
        this.updateTempoControls();
        this.onTempoChange(this.tempoFactor, this.tempoBpm);
        if (this.active?.mode === "native") {
            this.active.mediaElements.forEach((media) => this.setMediaPlaybackRate(media, this.tempoFactor));
        } else if (this.active && this.tempoFactor !== 1) {
            this.seek(position);
        }
    }

    updateTempoControls() {
        if (this.tempoValue && Number.isFinite(this.baseTempo) && this.baseTempo > 0) {
            this.tempoValue.value = String(this.tempoBpm);
        }
        if (this.tempoDownButton) {
            this.tempoDownButton.disabled = this.tempoBpm <= this.minTempo;
        }
        if (this.tempoUpButton) {
            this.tempoUpButton.disabled = this.tempoBpm >= this.maxTempo;
        }
        if (this.tempoResetButton) {
            this.tempoResetButton.disabled = this.tempoBpm === this.baseTempo;
            this.tempoResetButton.title = `Restore original tempo (${this.baseTempo} BPM)`;
            this.tempoResetButton.setAttribute("aria-label", `Restore original tempo (${this.baseTempo} BPM)`);
        }
        if (this.tempoControl) {
            this.tempoControl.setAttribute("data-modified", String(this.tempoBpm !== this.baseTempo));
        }
        if (this.tempoLiveValue) {
            this.tempoLiveValue.textContent = `${this.tempoBpm} BPM`;
        }
    }

    setPreservesPitch(media) {
        if ("preservesPitch" in media) media.preservesPitch = true;
        else if ("webkitPreservesPitch" in media) media.webkitPreservesPitch = true;
        else if ("mozPreservesPitch" in media) media.mozPreservesPitch = true;
        else throw new Error("This browser does not support pitch-preserving tempo adjustment");
    }

    setMediaPlaybackRate(media, factor) {
        this.setPreservesPitch(media);
        media.playbackRate = factor;
    }

    getPlaybackPosition(state) {
        if (!this.context || !Number.isFinite(state.when)) return state.offset ?? 0;
        const elapsed = Math.max(0, this.context.currentTime - state.when) * state.tempoFactor;
        let position = state.offset + elapsed;
        if (state.loop && position >= state.loop.end) {
            position = state.loop.start + (position - state.loop.start) % (state.loop.end - state.loop.start);
        }
        return position;
    }

    async play(offset = this.loopEnabled && this.selectedSection ? this.selectedSection.start : 0) {
        if (this.active) return;
        if (this.tempoFactor !== 1) return this.playNative(offset);
        const enabledTracks = this.tracks.map((track, index) => ({ track, index }))
            .filter(({ index }) => !this.liveMode || !this.channels[index].liveDisabled);
        const state = { mode: "buffer", sources: [], started: [], remaining: enabledTracks.length };
        this.active = state;
        this.updateButtons();
        this.errorElement.textContent = "";

        try {
            if (!Number.isFinite(offset) || offset < 0) {
                throw new Error("Invalid playback position");
            }
            if (!enabledTracks.length) throw new Error("No tracks are enabled");
            this.prepareAudioGraph();
            const [, buffers] = await Promise.all([
                this.context.resume(),
                Promise.all(enabledTracks.map(({ track, index }) => this.loadBuffer(track, index)))
            ]);
            if (this.active !== state) return;
            if (buffers.every((buffer) => offset >= buffer.duration)) {
                throw new Error("The selected section starts after all backing tracks end");
            }
            const loop = this.loopEnabled ? this.selectedSection : null;
            state.loop = loop;
            if (loop && buffers.some((buffer) => loop.end > buffer.duration)) {
                throw new Error("The selected section ends after a backing track ends");
            }

            buffers.forEach((buffer, position) => {
                const { index } = enabledTracks[position];
                if (buffer.numberOfChannels !== 1 && buffer.numberOfChannels !== 2) {
                    throw new Error(`${this.tracks[index].name}: expected mono or stereo audio, got ${buffer.numberOfChannels} channels`);
                }
                const source = this.context.createBufferSource();
                source.buffer = buffer;
                if (loop) {
                    source.loop = true;
                    source.loopStart = loop.start;
                    source.loopEnd = loop.end;
                }
                source.connect(this.channels[index].gain);
                source.onended = () => {
                    if (this.active === state && --state.remaining === 0) this.finish(state);
                };
                state.sources.push(source);
            });
            const when = this.context.currentTime + 0.05;
            state.when = when;
            state.offset = offset;
            state.tempoFactor = this.tempoFactor;
            state.sources.forEach((source) => {
                source.start(when, offset);
                state.started.push(source);
            });
            this.onStart(this.context, when, offset, loop, this.tempoFactor);
            this.startMeters();
        } catch (error) {
            if (this.active !== state) return;
            this.stopSources(state);
            this.finish(state);
            this.errorElement.textContent = `Unable to play backing tracks: ${error.message}`;
        }
    }

    prepareAudioGraph() {
        if (!this.context) this.context = new AudioContext();
        let createdGain = false;
        this.channels.forEach((channel) => {
            if (channel.gain) return;
            const gain = this.context.createGain();
            const panner = this.context.createStereoPanner();
            panner.pan.value = channel.pan;
            gain.connect(panner);
            panner.connect(this.context.destination);
            channel.meter.connect(this.context, panner);
            channel.gain = gain;
            channel.panner = panner;
            createdGain = true;
        });
        this.updateGains(createdGain);
    }

    async playNative(offset) {
        if (this.active) return;
        const enabledTracks = this.tracks.map((track, index) => ({ track, index }))
            .filter(({ index }) => !this.liveMode || !this.channels[index].liveDisabled);
        const state = {
            mode: "native",
            sources: [],
            started: [],
            mediaElements: [],
            mediaGains: [],
            remaining: enabledTracks.length
        };
        this.active = state;
        this.updateButtons();
        this.errorElement.textContent = "";

        try {
            if (!Number.isFinite(offset) || offset < 0) {
                throw new Error("Invalid playback position");
            }
            if (!enabledTracks.length) throw new Error("No tracks are enabled");
            this.prepareAudioGraph();
            const entries = await Promise.all(enabledTracks.map(async ({ track, index }) => {
                const bytes = this.liveMode ? await this.preloadTrack(index) : null;
                return this.loadNativeTrack(track, index, bytes);
            }));
            if (this.active !== state) return;
            state.sources = entries.map((entry) => entry.source);
            state.mediaElements = entries.map((entry) => entry.media);
            state.mediaGains = entries.map((entry) => entry.gain);
            const playPromises = entries.map((entry) => {
                this.setMediaPlaybackRate(entry.media, this.tempoFactor);
                entry.gain.gain.setValueAtTime(0, this.context.currentTime);
                entry.media.currentTime = offset;
                entry.media.onended = () => this.handleNativeEnded(state);
                state.started.push(entry.media);
                return entry.media.play();
            });
            const [, durations] = await Promise.all([
                this.context.resume(),
                Promise.all(entries.map((entry) => entry.metadata)),
                Promise.all(playPromises)
            ]);
            if (this.active !== state) return;
            if (durations.every((duration) => offset >= duration)) {
                throw new Error("The selected section starts after all backing tracks end");
            }
            const loop = this.loopEnabled ? this.selectedSection : null;
            if (loop && durations.some((duration) => loop.end > duration)) {
                throw new Error("The selected section ends after a backing track ends");
            }
            await Promise.all(entries.map((entry) => this.seekMedia(entry.media, offset)));
            if (this.active !== state) return;

            const when = this.context.currentTime + 0.05;
            state.when = when;
            state.offset = offset;
            state.loop = loop;
            state.tempoFactor = this.tempoFactor;
            entries.forEach((entry) => {
                entry.gain.gain.setValueAtTime(1, when);
            });
            this.onStart(this.context, when, offset, loop, this.tempoFactor);
            this.startMeters();
        } catch (error) {
            if (this.active !== state) return;
            this.stopSources(state);
            this.finish(state);
            this.errorElement.textContent = `Unable to play backing tracks: ${error.message}`;
        }
    }

    loadNativeTrack(track, index, bytes = null) {
        const existing = this.nativeTracks.get(index);
        if (existing && (!bytes || existing.preloaded)) return existing;
        if (existing) {
            if (existing.objectUrl) URL.revokeObjectURL(existing.objectUrl);
            existing.media.pause();
            existing.source.disconnect();
        }
        const media = this.createMediaElement();
        media.preload = "auto";
        this.setPreservesPitch(media);
        const metadata = new Promise((resolve, reject) => {
            if (media.readyState >= 1 && Number.isFinite(media.duration)) {
                resolve(media.duration);
                return;
            }
            media.addEventListener("loadedmetadata", () => resolve(media.duration), { once: true });
            media.addEventListener("error", () => {
                reject(new Error(`${track.name}: ${media.error?.message || "Could not load audio"}`));
            }, { once: true });
        });
        media.addEventListener("timeupdate", () => {
            if (this.active?.mode === "native") this.updateNativeLoop(this.active);
        });
        const objectUrl = bytes ? URL.createObjectURL(new Blob([bytes])) : null;
        media.src = objectUrl || new URL(track.url, this.baseUrl).href;
        const source = this.context.createMediaElementSource(media);
        const gain = this.context.createGain();
        gain.gain.setValueAtTime(0, this.context.currentTime);
        source.connect(gain);
        gain.connect(this.channels[index].gain);
        media.load();
        const entry = { media, source, gain, metadata, objectUrl, preloaded: !!bytes };
        this.nativeTracks.set(index, entry);
        return entry;
    }

    seekMedia(media, offset) {
        if (!media.seeking && Math.abs(media.currentTime - offset) < 0.01) return Promise.resolve();
        return new Promise((resolve) => {
            media.addEventListener("seeked", resolve, { once: true });
            media.currentTime = offset;
        });
    }

    handleNativeEnded(state) {
        if (this.active !== state) return;
        state.remaining--;
        if (state.remaining === 0) this.finish(state);
    }

    startMeters() {
        const update = (timestamp) => {
            if (this.active?.mode === "native") this.updateNativeLoop(this.active);
            this.channels.forEach((channel) => channel.meter.update(timestamp));
            this.meterFrame = requestAnimationFrame(update);
        };
        this.meterFrame = requestAnimationFrame(update);
    }

    updateNativeLoop(state) {
        if (!state.loop || state.mediaElements[0]?.currentTime < state.loop.end) return;
        state.mediaElements.forEach((media) => {
            media.currentTime = state.loop.start;
        });
    }

    stopMeters() {
        if (this.meterFrame !== null) cancelAnimationFrame(this.meterFrame);
        this.meterFrame = null;
        this.channels.forEach((channel) => channel.meter.reset());
    }

    updateGains(immediate = false) {
        const hasSolo = this.channels.some((channel) => channel.solo);
        this.channels.forEach((channel) => {
            if (!channel.gain) return;
            const value = channel.muted || (hasSolo && !channel.solo) ? 0 : channel.volume;
            if (immediate) {
                channel.gain.gain.setValueAtTime(value, this.context.currentTime);
            } else {
                channel.gain.gain.setTargetAtTime(value, this.context.currentTime, 0.005);
            }
        });
    }

    async loadBuffer(track, index) {
        if (this.buffers.has(index)) return this.buffers.get(index);
        try {
            let bytes;
            if (this.liveMode || this.preloadedTracks.has(index)) {
                bytes = await this.preloadTrack(index);
            } else {
                const response = await fetch(new URL(track.url, this.baseUrl));
                if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
                bytes = await response.arrayBuffer();
            }
            const buffer = await this.context.decodeAudioData(bytes.slice(0));
            this.buffers.set(index, buffer);
            return buffer;
        } catch (error) {
            if (error.message.startsWith(`${track.name}:`)) throw error;
            throw new Error(`${track.name}: ${error.message}`);
        }
    }

    preloadTrack(index) {
        if (this.preloadedTracks.has(index)) return this.preloadedTracks.get(index);
        const track = this.tracks[index];
        const request = (async () => {
            try {
                const response = await fetch(new URL(track.url, this.baseUrl));
                if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
                return await response.arrayBuffer();
            } catch (error) {
                throw new Error(`${track.name}: ${error.message}`);
            }
        })().catch((error) => {
            this.preloadedTracks.delete(index);
            throw error;
        });
        this.preloadedTracks.set(index, request);
        return request;
    }

    stop() {
        if (!this.active) return;
        const state = this.active;
        this.finish(state);
        this.stopSources(state);
    }

    seek(offset) {
        this.stop();
        return this.play(offset);
    }

    stopSources(state) {
        if (state.mode === "native") {
            state.mediaElements.forEach((media) => {
                media.onended = null;
                media.pause();
            });
            state.mediaGains.forEach((gain) => {
                gain.gain.setValueAtTime(0, this.context.currentTime);
            });
            return;
        }
        state.started.forEach((source) => {
            source.onended = null;
            source.stop();
        });
    }

    finish(state) {
        if (this.active !== state) return;
        this.active = null;
        this.stopMeters();
        this.onStop();
        this.updateButtons();
    }

    updateButtons() {
        this.playButton.disabled = !!this.active;
        this.stopButton.disabled = !this.active;
    }
}
