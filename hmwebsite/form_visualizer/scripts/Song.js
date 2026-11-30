import { SectionDto } from "./SectionDto.js";
import { Section } from "./Section.js";
import { escapeHtml } from "./html.js";

export class Song {
    constructor(song, theme) {
        this.song = song;
        this.theme = theme;
    }

    normalizedSections(structure) {
        const templates = new Map();
        const normalized = [];

        (structure || []).forEach((item) => {
            const sectionName = item.section;
            if (!sectionName) return;

            const previous = templates.get(sectionName) || {};
            const resolved = { ...previous, ...item };
            templates.set(sectionName, resolved);

            const repeatValue = Number(resolved.repeat);
            const repeat = Number.isFinite(repeatValue)
                ? Math.max(1, Math.floor(repeatValue))
                : 1;

            if (resolved.dontRepeat === true) {
                normalized.push(new SectionDto({
                    name: sectionName,
                    label: resolved.label,
                    length: Number(resolved.length),
                    unit: String(resolved.unit || "bars").toLowerCase(),
                    color: resolved.color,
                    dontRepeat: true,
                    repeat
                }));
                return;
            }

            for (let repetition = 0; repetition < repeat; repetition++) {
                normalized.push(new SectionDto({
                    name: sectionName,
                    label: resolved.label,
                    length: Number(resolved.length),
                    unit: String(resolved.unit || "bars").toLowerCase(),
                    color: resolved.color,
                    dontRepeat: false,
                    repeat: 1
                }));
            }
        });

        return normalized;
    }

    render() {
        const { song, theme } = this;
        const layout = theme.layout || {};
        const sections = this.normalizedSections(song.structure || []);
        const sectionGap = Number(layout.sectionGap ?? 1);
        const svgElements = [];
        let totalWidth = 0;

        sections.forEach((item) => {
            if (!Number.isFinite(item.length) || item.length <= 0) return;

            const section = new Section(item, theme, totalWidth);
            const rendered = section.render();
            rendered.svgElements.forEach((element) => svgElements.push(element));
            totalWidth += rendered.sectionWidth + sectionGap;
        });

        if (sections.length > 0) {
            totalWidth = Math.max(0, totalWidth - sectionGap);
        }

        const svgHeight = Number(layout.sectionHeight ?? 40)
            + Number(layout.barGap ?? 1) + Number(layout.barHeight ?? 4);
        const artist = song.artist ? `<span class="song-artist">${escapeHtml(song.artist)}</span>` : "";
        const tempo = song.tempo ? `<div class="tempo">${escapeHtml(song.tempo)} BPM</div>` : "";

        return `
        <article class="song" style="margin-bottom: ${layout.songGap ?? 24}px">
          <header class="song-header">
            <h2 class="song-title">${escapeHtml(song.title)}</h2>
            ${artist}            
          </header>  
          ${tempo}        
          <div class="scroll-container">
            <div class="visualization">
              <svg class="song-svg" width="${totalWidth}" height="${svgHeight}" viewBox="0 0 ${totalWidth} ${svgHeight}"
                   role="img" aria-label="${escapeHtml(song.title)} song form">
                ${svgElements.join("")}
              </svg>
            </div>
          </div>
        </article>`;
    }
}
