const MIN_DB = -60;
const SMOOTHING_MS = 50;
const PEAK_HOLD_MS = 500;

export class LevelMeter {
    constructor(element) {
        this.element = element;
        this.readout = element.querySelector(".meter-readout");
        this.lanes = [...element.querySelectorAll(".level-meter")].map((meter) => ({
            element: meter,
            fill: meter.querySelector(".meter-fill"),
            peak: meter.querySelector(".meter-peak"),
            analyser: null
        }));
        this.reset();
    }

    connect(context, gain) {
        const splitter = context.createChannelSplitter(2);
        gain.connect(splitter);
        this.lanes.forEach((lane, index) => {
            const node = context.createAnalyser();
            node.fftSize = 2048;
            splitter.connect(node, index);
            lane.analyser = node;
            lane.samples = new Float32Array(node.fftSize);
        });
    }

    update(timestamp) {
        const values = this.lanes.map((lane) => {
            lane.analyser.getFloatTimeDomainData(lane.samples);
            let sum = 0;
            for (const sample of lane.samples) sum += sample * sample;
            const rms = Math.sqrt(sum / lane.samples.length);
            const elapsed = lane.lastTimestamp === null ? Infinity : Math.max(0, timestamp - lane.lastTimestamp);
            const blend = SMOOTHING_MS > 0 ? 1 - Math.exp(-elapsed / SMOOTHING_MS) : 1;
            lane.smoothed += (rms - lane.smoothed) * blend;
            if (rms === 0 && lane.smoothed < 0.000001) lane.smoothed = 0;
            lane.lastTimestamp = timestamp;
            const db = lane.smoothed > 0 ? 20 * Math.log10(lane.smoothed) : -Infinity;
            const level = Math.max(MIN_DB, Math.min(0, db));
            if (db > lane.peakDb || timestamp >= lane.peakUntil) {
                lane.peakDb = db;
                lane.peakUntil = timestamp + PEAK_HOLD_MS;
            }
            const peak = Math.max(MIN_DB, Math.min(0, lane.peakDb));
            lane.peak.hidden = lane.peakDb <= MIN_DB;
            lane.peak.style.setProperty("--peak", `${(peak - MIN_DB) / -MIN_DB * 100}%`);
            const text = db === -Infinity ? "-inf" : db < MIN_DB ? "<-60" : level.toFixed(1);
            lane.fill.style.setProperty("--level", `${(level - MIN_DB) / -MIN_DB * 100}%`);
            lane.element.setAttribute("aria-valuenow", level.toFixed(1));
            lane.element.setAttribute("aria-valuetext", db === -Infinity ? "silence" : `${text} dBFS`);
            return text;
        });
        this.readout.textContent = `L ${values[0]}\nR ${values[1]}`;
    }

    reset() {
        this.lanes.forEach((lane) => {
            lane.fill.style.setProperty("--level", "0%");
            lane.peak.hidden = true;
            lane.peak.style.setProperty("--peak", "0%");
            lane.element.setAttribute("aria-valuenow", String(MIN_DB));
            lane.element.setAttribute("aria-valuetext", "silence");
            lane.smoothed = 0;
            lane.lastTimestamp = null;
            lane.peakDb = -Infinity;
            lane.peakUntil = 0;
        });
        this.readout.textContent = "L -inf\nR -inf";
    }
}
