import { LevelMeter } from "./LevelMeter.js";

const UNITY_FADER_POSITION = 80;
const MAX_FADER_GAIN = 10 ** (6 / 20);

export class AudioPlayer {
    constructor(element, tracks, baseUrl, { onStart = () => {}, onStop = () => {} } = {}) {
        this.tracks = tracks;
        this.baseUrl = baseUrl;
        this.onStart = onStart;
        this.onStop = onStop;
        this.context = null;
        this.active = null;
        this.buffers = new Map();
        this.channels = tracks.map(() => ({ volume: 1, pan: 0, muted: false, solo: false, gain: null, panner: null, meter: null }));
        this.meterFrame = null;
        this.playButton = element.querySelector("[data-audio-play]");
        this.stopButton = element.querySelector("[data-audio-stop]");
        this.errorElement = element.querySelector(".audio-error");

        this.playButton.addEventListener("click", () => this.play());
        this.stopButton.addEventListener("click", () => this.stop());
        element.querySelectorAll("[data-audio-channel]").forEach((channelElement) => {
            const index = Number(channelElement.dataset.audioChannel);
            const channel = this.channels[index];
            channel.meter = new LevelMeter(channelElement.querySelector(".meter-column"));
            const volume = channelElement.querySelector(".mixer-volume");
            const solo = channelElement.querySelector(".mixer-solo");
            const mute = channelElement.querySelector(".mixer-mute");
            const pan = channelElement.querySelector(".mixer-pan");
            const panValue = channelElement.querySelector(".pan-value");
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
            volume.addEventListener("input", updateVolume);
            volume.addEventListener("dblclick", () => {
                volume.value = String(UNITY_FADER_POSITION);
                updateVolume();
            });
            pan.addEventListener("input", updatePan);
            pan.addEventListener("dblclick", () => {
                pan.value = "0";
                updatePan();
            });
            solo.addEventListener("click", () => {
                channel.solo = !channel.solo;
                solo.setAttribute("aria-pressed", String(channel.solo));
                this.updateGains();
            });
            mute.addEventListener("click", () => {
                channel.muted = !channel.muted;
                mute.setAttribute("aria-pressed", String(channel.muted));
                this.updateGains();
            });
        });
    }

    async play(offset = 0) {
        if (this.active) return;
        const state = { sources: [], started: [], remaining: this.tracks.length };
        this.active = state;
        this.updateButtons();
        this.errorElement.textContent = "";

        try {
            if (!Number.isFinite(offset) || offset < 0) {
                throw new Error("Invalid playback position");
            }
            if (!this.context) {
                this.context = new AudioContext();
            }
            let createdGain = false;
            this.channels.forEach((channel) => {
                if (!channel.gain) {
                    const gain = this.context.createGain();
                    const panner = this.context.createStereoPanner();
                    panner.pan.value = channel.pan;
                    gain.connect(panner);
                    panner.connect(this.context.destination);
                    channel.meter.connect(this.context, panner);
                    channel.gain = gain;
                    channel.panner = panner;
                    createdGain = true;
                }
            });
            this.updateGains(createdGain);
            const [, buffers] = await Promise.all([
                this.context.resume(),
                Promise.all(this.tracks.map((track, index) => this.loadBuffer(track, index)))
            ]);
            if (this.active !== state) return;
            if (buffers.every((buffer) => offset >= buffer.duration)) {
                throw new Error("The selected section starts after all backing tracks end");
            }

            buffers.forEach((buffer, index) => {
                if (buffer.numberOfChannels !== 1 && buffer.numberOfChannels !== 2) {
                    throw new Error(`${this.tracks[index].name}: expected mono or stereo audio, got ${buffer.numberOfChannels} channels`);
                }
                const source = this.context.createBufferSource();
                source.buffer = buffer;
                source.connect(this.channels[index].gain);
                source.onended = () => {
                    if (this.active === state && --state.remaining === 0) this.finish(state);
                };
                state.sources.push(source);
            });
            const when = this.context.currentTime + 0.05;
            state.sources.forEach((source) => {
                source.start(when, offset);
                state.started.push(source);
            });
            this.onStart(this.context, when, offset);
            this.startMeters();
        } catch (error) {
            if (this.active !== state) return;
            this.stopSources(state);
            this.finish(state);
            this.errorElement.textContent = `Unable to play backing tracks: ${error.message}`;
        }
    }

    startMeters() {
        const update = (timestamp) => {
            this.channels.forEach((channel) => channel.meter.update(timestamp));
            this.meterFrame = requestAnimationFrame(update);
        };
        this.meterFrame = requestAnimationFrame(update);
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
            const response = await fetch(new URL(track.url, this.baseUrl));
            if (!response.ok) {
                throw new Error(`${response.status} ${response.statusText}`);
            }
            const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
            this.buffers.set(index, buffer);
            return buffer;
        } catch (error) {
            throw new Error(`${track.name}: ${error.message}`);
        }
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
