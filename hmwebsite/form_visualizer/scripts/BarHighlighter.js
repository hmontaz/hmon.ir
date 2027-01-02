export class BarHighlighter {
    constructor(element, tempo) {
        this.tempo = Number(tempo);
        this.sequence = [];
        this.sectionStarts = new Map();
        this.sectionEnds = new Map();
        this.scroller = element.querySelector?.(".scroll-container") || null;
        this.frame = null;
        this.current = null;
        this.loop = null;
        this.context = null;
        this.when = null;
        this.offset = 0;
        this.playbackRate = 1;
        this.rateChanges = [];
        let beat = 0;
        element.querySelectorAll("[data-bar-repeat]").forEach((group) => {
            const bars = [...group.querySelectorAll(".song-bar")];
            const repeats = Number(group.dataset.barRepeat);
            const section = group.closest("[data-song-section]");
            if (section) this.sectionStarts.set(section, beat);
            for (let repeat = 0; repeat < repeats; repeat++) {
                bars.forEach((bar) => {
                    const start = beat;
                    beat += Number(bar.dataset.beats);
                    this.sequence.push({ bar, start, end: beat });
                });
            }
            if (section) this.sectionEnds.set(section, beat);
        });
    }

    start(context, when, offset = 0, loop = null, playbackRate = this.playbackRate) {
        this.stop();
        this.loop = loop;
        this.context = context;
        this.when = when;
        this.offset = offset;
        this.playbackRate = playbackRate;
        this.rateChanges = [{ time: when, rate: playbackRate }];
        if (!Number.isFinite(this.tempo) || this.tempo <= 0) return;
        const update = () => {
            let position = this.positionAt(context.currentTime);
            if (this.loop && position >= this.loop.end) {
                position = this.loop.start + (position - this.loop.start) % (this.loop.end - this.loop.start);
            }
            const beat = context.currentTime < when ? -1 : position * this.tempo / 60;
            const entry = this.sequence.find((item) => beat >= item.start && beat < item.end);
            const bar = entry?.bar || null;
            if (bar !== this.current) {
                this.current?.classList.remove("current-bar");
                bar?.classList.add("current-bar");
                this.current = bar;
                this.followBar(bar);
            }
            this.frame = requestAnimationFrame(update);
        };
        update();
    }

    setLoop(loop) {
        this.loop = loop;
    }

    setPlaybackRate(playbackRate) {
        this.playbackRate = playbackRate;
        if (!this.context || this.when === null) return;
        const time = Math.max(this.context.currentTime, this.when);
        const last = this.rateChanges.at(-1);
        if (last?.time === time) {
            last.rate = playbackRate;
        } else {
            this.rateChanges.push({ time, rate: playbackRate });
        }
    }

    positionAt(time) {
        let position = this.offset;
        let segmentStart = this.when;
        let rate = this.rateChanges[0]?.rate ?? this.playbackRate;
        for (let index = 1; index < this.rateChanges.length; index++) {
            const change = this.rateChanges[index];
            const segmentEnd = Math.min(time, change.time);
            position += Math.max(0, segmentEnd - segmentStart) * rate;
            if (time <= change.time) return position;
            segmentStart = change.time;
            rate = change.rate;
        }
        return position + Math.max(0, time - segmentStart) * rate;
    }

    followBar(bar) {
        if (!bar || !this.scroller?.clientWidth) return;
        const barBounds = bar.getBoundingClientRect?.();
        const scrollerBounds = this.scroller.getBoundingClientRect?.();
        if (!barBounds || !scrollerBounds) return;
        const padding = 50;
        let offset = 0;
        if (barBounds.left < scrollerBounds.left + padding) {
            offset = barBounds.left - scrollerBounds.left - padding;
        } else if (barBounds.right > scrollerBounds.right - padding) {
            offset = barBounds.right - scrollerBounds.right + padding;
        }
        if (!offset) return;
        if (typeof this.scroller.scrollBy === "function") {
            this.scroller.scrollBy({ left: offset, behavior: "smooth" });
        } else {
            this.scroller.scrollLeft += offset;
        }
    }

    stop() {
        if (this.frame !== null) cancelAnimationFrame(this.frame);
        this.frame = null;
        this.current?.classList.remove("current-bar");
        this.current = null;
        this.context = null;
        this.when = null;
        this.rateChanges = [];
    }
}
