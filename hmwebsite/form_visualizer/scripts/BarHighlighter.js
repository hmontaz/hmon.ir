export class BarHighlighter {
    constructor(element, tempo) {
        this.tempo = Number(tempo);
        this.sequence = [];
        this.sectionStarts = new Map();
        this.scroller = element.querySelector?.(".scroll-container") || null;
        this.frame = null;
        this.current = null;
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
        });
    }

    start(context, when, offset = 0) {
        this.stop();
        if (!Number.isFinite(this.tempo) || this.tempo <= 0) return;
        const update = () => {
            const beat = context.currentTime < when ? -1 : (context.currentTime - when + offset) * this.tempo / 60;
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
    }
}
