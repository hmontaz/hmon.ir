import { escapeHtml } from "./html.js";

export class Section {
    constructor(item, theme, x, beatsPerBar = 4) {
        this.item = item;
        this.theme = theme;
        this.x = x;
        this.beatsPerBar = beatsPerBar;
    }

    render() {
        const { item, theme, x } = this;
        const layout = theme.layout || {};
        const barWidth = Number(layout.barWidth ?? 12);
        const barHeight = Number(layout.barHeight ?? 4);
        const barGap = Number(layout.barGap ?? 1);
        const sectionHeight = Number(layout.sectionHeight ?? 40);
        const sectionRadius = Number(layout.sectionBorderRadius ?? 6);

        const beatLength = item.unit === "beat" || item.unit === "beats"
            ? item.length
            : item.length * this.beatsPerBar;
        const barCount = Math.ceil(beatLength / this.beatsPerBar);
        const sectionWidth = beatLength / this.beatsPerBar * barWidth + Math.max(0, barCount - 1) * barGap;
        const color = theme.colors?.[item.color] || theme.colors?.gray;
        const fillColor = color?.fillColor || "#75828e";
        const barColor = color?.measureBoxFillColor ?? fillColor;
        const strokeColor = color?.strokeColor || fillColor;
        const textColor = color?.textColor || "#fff";
        const baseLabel = item.label ?? item.name;
        const displayLabel = baseLabel && item.dontRepeat && item.repeat > 1
            ? `${baseLabel} x${item.repeat}`
            : baseLabel;
        const labelContent = displayLabel && String(displayLabel)
            .split(/([^\p{L}\p{N}\p{M}])/u)
            .map((part, index) => `${escapeHtml(part)}${index % 2 ? "<wbr>" : ""}`)
            .join("");

        const svgElements = [`
            <rect x="${x}" y="0" width="${sectionWidth}" height="${sectionHeight}"
                  rx="${sectionRadius}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="1">
                <title>${escapeHtml(displayLabel || item.name)} — ${barCount} bar${barCount === 1 ? "" : "s"}</title>
            </rect>`,
            ...(displayLabel ? [`
            <foreignObject class="section-label" x="${x}" y="0" width="${sectionWidth}" height="${sectionHeight}">
                <div xmlns="http://www.w3.org/1999/xhtml" class="section-label-content" style="color: ${escapeHtml(textColor)}">
                    <span>${labelContent}</span>
                </div>
            </foreignObject>`] : [])];

        svgElements.push(`<g data-bar-repeat="${item.dontRepeat ? item.repeat : 1}">`);
        for (let barIndex = 0; barIndex < barCount; barIndex++) {
            const barX = x + barIndex * (barWidth + barGap);
            const beats = Math.min(this.beatsPerBar, beatLength - barIndex * this.beatsPerBar);
            const width = barWidth * beats / this.beatsPerBar;
            svgElements.push(`
                <rect class="song-bar" data-beats="${beats}" x="${barX}" y="${sectionHeight + barGap}" width="${width}" height="${barHeight}"
                      fill="${barColor}">
                    <title>Bar ${barIndex + 1}</title>
                </rect>`);
        }
        svgElements.push("</g>");

        return { svgElements, sectionWidth };
    }
}
