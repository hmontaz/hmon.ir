import { SectionDto } from "./SectionDto.js";
import { Section } from "./Section.js";
import { escapeHtml } from "./html.js";
import { trackIcon } from "./TrackIcons.js";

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

    durationSeconds(tempo = this.song.tempo) {
        const beatsPerBar = this.song.beatsPerBar == null ? 4 : Number(this.song.beatsPerBar);
        const beatsPerMinute = Number(tempo);
        if (!Number.isFinite(beatsPerBar) || beatsPerBar <= 0 ||
            !Number.isFinite(beatsPerMinute) || beatsPerMinute <= 0) {
            return null;
        }

        const beats = this.normalizedSections(this.song.structure || []).reduce((total, section) => {
            if (!Number.isFinite(section.length) || section.length <= 0) return total;
            const sectionBeats = section.unit === "beat" || section.unit === "beats"
                ? section.length
                : section.length * beatsPerBar;
            const repeat = section.dontRepeat ? section.repeat : 1;
            return total + sectionBeats * repeat;
        }, 0);
        return beats * 60 / beatsPerMinute;
    }

    render() {
        const { song, theme } = this;
        const layout = theme.layout || {};
        const beatsPerBar = song.beatsPerBar == null ? 4 : Number(song.beatsPerBar);
        if (!Number.isFinite(beatsPerBar) || beatsPerBar <= 0) {
            throw new Error(`Invalid beatsPerBar for ${song.title}`);
        }
        const sections = this.normalizedSections(song.structure || []);
        const sectionGap = Number(layout.sectionGap ?? 1);
        const validTempo = Number.isFinite(Number(song.tempo)) && Number(song.tempo) > 0;
        const canPlaySections = validTempo && song.audio?.length;
        const svgElements = [];
        let totalWidth = 0;

        sections.forEach((item) => {
            if (!Number.isFinite(item.length) || item.length <= 0) return;

            const section = new Section(item, theme, totalWidth, beatsPerBar);
            const rendered = section.render();
            const action = canPlaySections
                ? ` role="button" tabindex="0" aria-label="Play from ${escapeHtml(item.label || item.name)}"`
                : "";
            svgElements.push(`<g data-song-section${action}>`);
            rendered.svgElements.forEach((element) => svgElements.push(element));
            svgElements.push("</g>");
            totalWidth += rendered.sectionWidth + sectionGap;
        });

        if (sections.length > 0) {
            totalWidth = Math.max(0, totalWidth - sectionGap);
        }

        const svgHeight = Number(layout.sectionHeight ?? 40)
            + Number(layout.barGap ?? 1) + Number(layout.barHeight ?? 4);
        const canAdjustTempo = validTempo && song.audio?.length;
        const staticTempo = song.tempo && !canAdjustTempo
            ? `<div class="tempo">${escapeHtml(song.tempo)} BPM</div>`
            : "";
        const audio = (song.audio || []).map((track, index) => `
            <div class="mixer-channel" data-audio-channel="${index}" role="group" aria-label="${escapeHtml(track.name)}">
              <div class="mixer-controls">
                <input class="mixer-volume" type="range" min="0" max="100" step="0.1"
                       aria-label="${escapeHtml(track.name)} volume" aria-valuetext="0.0 dB">
                <div class="meter-column">
                  <div class="meter-bars">
                    <div class="level-meter" role="meter" aria-label="${escapeHtml(track.name)} left level (dBFS)"
                         aria-valuemin="-60" aria-valuemax="0" aria-valuenow="-60" aria-valuetext="silence">
                      <div class="meter-fill"></div>
                      <div class="meter-peak" hidden></div>
                    </div>
                    <div class="level-meter" role="meter" aria-label="${escapeHtml(track.name)} right level (dBFS)"
                         aria-valuemin="-60" aria-valuemax="0" aria-valuenow="-60" aria-valuetext="silence">
                      <div class="meter-fill"></div>
                      <div class="meter-peak" hidden></div>
                    </div>
                  </div>
                  <span class="meter-readout" aria-hidden="true">L -inf&#10;R -inf</span>
                  <span class="meter-unit" aria-hidden="true">dBFS</span>
                </div>
              </div>
              <div class="pan-control">
                <span class="pan-label">Pan</span>
                <span class="pan-slider">
                  <input class="mixer-pan" type="range" min="-1" max="1" step="0.01" value="0"
                         aria-label="${escapeHtml(track.name)} pan" aria-valuetext="Center">
                </span>
                <span class="pan-value" aria-hidden="true">C</span>
              </div>
              <button type="button" class="mixer-solo" aria-pressed="false" aria-label="Solo ${escapeHtml(track.name)}">S</button>
              <button type="button" class="mixer-mute" aria-pressed="false" aria-label="Mute ${escapeHtml(track.name)}">M</button>
              ${trackIcon(track)}
              <span class="mixer-name">${escapeHtml(track.name)}</span>
            </div>`).join("");

        return `
        <article class="song" style="margin-bottom: ${layout.songGap ?? 24}px">
          ${staticTempo}
          <div class="scroll-container">
            <div class="visualization">
              <svg class="song-svg" width="${totalWidth}" height="${svgHeight}" viewBox="0 0 ${totalWidth} ${svgHeight}"
                   role="${canPlaySections ? "group" : "img"}" aria-label="${escapeHtml(song.title)} song form">
                ${svgElements.join("")}
              </svg>
            </div>
          </div>
          ${audio ? `<div class="mixer" aria-label="Track mixer">${audio}</div>` : ""}
          ${audio ? `
          <div class="audio-player" role="group" aria-label="${escapeHtml(song.title)} backing tracks">
            <div class="audio-controls">
              <button type="button" class="transport-button" data-audio-loop aria-label="Loop selected section" aria-keyshortcuts="/" aria-pressed="false" title="Loop selected section (/)"><img src="${new URL("../icons/loop.svg", import.meta.url).href}" alt=""></button>
              <button type="button" class="transport-button transport-stop" data-audio-stop aria-label="Stop" title="Stop" disabled><img src="${new URL("../icons/stop.svg", import.meta.url).href}" alt=""></button>
              <button type="button" class="transport-button transport-play" data-audio-play aria-label="Play" title="Play"><img src="${new URL("../icons/play.svg", import.meta.url).href}" alt=""></button>
              ${canAdjustTempo ? `
              <div class="tempo-control" data-tempo-control role="group" aria-label="Playback tempo">
                <div class="tempo-stepper">
                  <button type="button" class="tempo-adjust" data-tempo-down aria-label="Decrease tempo" title="Decrease tempo">
                    <img src="${new URL("../icons/tempo-minus.svg", import.meta.url).href}" alt="">
                  </button>
                  <label class="tempo-display">
                    <input class="tempo-value" data-tempo-value type="number" min="${Math.ceil(Number(song.tempo) * 0.8)}"
                           max="${Math.floor(Number(song.tempo) * 1.2)}" step="1" value="${escapeHtml(song.tempo)}"
                           aria-label="Tempo in beats per minute">
                    <span>BPM</span>
                  </label>
                  <button type="button" class="tempo-adjust" data-tempo-up aria-label="Increase tempo" title="Increase tempo">
                    <img src="${new URL("../icons/tempo-plus.svg", import.meta.url).href}" alt="">
                  </button>
                </div>
                <button type="button" class="tempo-reset" data-tempo-reset aria-label="Restore original tempo"
                        title="Restore original tempo (${escapeHtml(song.tempo)} BPM)">
                  <img src="${new URL("../icons/tempo-reset.svg", import.meta.url).href}" alt="">
                </button>
                <span class="sr-only" data-tempo-live aria-live="polite"></span>
              </div>` : ""}
              <span class="audio-error" role="status"></span>
            </div>
            ${canAdjustTempo ? "" : `<div class="audio-error">Bar highlighting requires a positive tempo.</div>`}
          </div>` : ""}
        </article>`;
    }
}
