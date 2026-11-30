import { escapeHtml } from "./html.js";

export class Section {
    constructor(item, theme, x) {
        this.item = item;
        this.theme = theme;
        this.x = x;
    }

    render() {
        const { item, theme, x } = this;
        const layout = theme.layout || {};
        const barWidth = Number(layout.barWidth ?? 12);
        const barHeight = Number(layout.barHeight ?? 4);
        const barGap = Number(layout.barGap ?? 1);
        const sectionHeight = Number(layout.sectionHeight ?? 40);
        const sectionRadius = Number(layout.sectionBorderRadius ?? 6);

        const barCount = item.length;
        const sectionWidth = barCount * barWidth + Math.max(0, barCount - 1) * barGap;
        const color = theme.colors?.[item.color] || theme.colors?.gray;
        const fillColor = color?.fillColor || "#75828e";
        const strokeColor = color?.strokeColor || fillColor;
        const textColor = color?.textColor || "#fff";
        const baseLabel = item.label || item.name;
        const displayLabel = item.dontRepeat && item.repeat > 1
            ? `${baseLabel} x${item.repeat}`
            : baseLabel;

        const svgElements = [`
            <rect x="${x}" y="0" width="${sectionWidth}" height="${sectionHeight}"
                  rx="${sectionRadius}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="1">
                <title>${escapeHtml(displayLabel)} — ${barCount} bar${barCount === 1 ? "" : "s"}</title>
            </rect>
            <text class="section-label" x="${x + sectionWidth / 2}" y="${sectionHeight / 2}"
                  fill="${textColor}">${escapeHtml(displayLabel)}</text>`];

        for (let barIndex = 0; barIndex < barCount; barIndex++) {
            const barX = x + barIndex * (barWidth + barGap);
            svgElements.push(`
                <rect x="${barX}" y="${sectionHeight + barGap}" width="${barWidth}" height="${barHeight}"
                      fill="${fillColor}">
                    <title>Bar ${barIndex + 1}</title>
                </rect>`);
        }

        return { svgElements, sectionWidth };
    }
}
