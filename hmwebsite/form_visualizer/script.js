const app = document.querySelector("#app");

async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Could not load ${url}: ${response.status} ${response.statusText}`);
    }
    return response.json();
}

function escapeHtml(value) {
    const element = document.createElement("div");
    element.textContent = String(value ?? "");
    return element.innerHTML;
}

function normalizedSections(structure) {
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
            normalized.push({
                name: sectionName,
                label: resolved.label,
                length: Number(resolved.length),
                unit: String(resolved.unit || "bars").toLowerCase(),
                color: resolved.color,
                dontRepeat: true,
                repeat
            });
            return;
        }

        for (let repetition = 0; repetition < repeat; repetition++) {
            normalized.push({
                name: sectionName,
                label: resolved.label,
                length: Number(resolved.length),
                unit: String(resolved.unit || "bars").toLowerCase(),
                color: resolved.color,
                dontRepeat: false,
                repeat: 1
            });
        }
    });

    return normalized;
}

function renderSong(song, theme) {
    const sections = normalizedSections(song.structure || []);
    const layout = theme.layout || {};
    const barWidth = Number(layout.barWidth ?? 12);
    const barHeight = Number(layout.barHeight ?? 4);
    const barGap = Number(layout.barGap ?? 1);
    const sectionHeight = Number(layout.sectionHeight ?? 40);
    const sectionGap = Number(layout.sectionGap ?? 1);
    const sectionRadius = Number(layout.sectionBorderRadius ?? 6);

    let x = 0;
    let totalWidth = 0;
    const svgElements = [];

    sections.forEach((item) => {
        if (!Number.isFinite(item.length) || item.length <= 0) return;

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

        svgElements.push(`
            <rect x="${x}" y="0" width="${sectionWidth}" height="${sectionHeight}"
                  rx="${sectionRadius}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="1">
                <title>${escapeHtml(displayLabel)} — ${barCount} bar${barCount === 1 ? "" : "s"}</title>
            </rect>
            <text class="section-label" x="${x + sectionWidth / 2}" y="${sectionHeight / 2}"
                  fill="${textColor}">${escapeHtml(displayLabel)}</text>`);

        for (let barIndex = 0; barIndex < barCount; barIndex++) {
            const barX = x + barIndex * (barWidth + barGap);
            svgElements.push(`
                <rect x="${barX}" y="${sectionHeight + barGap}" width="${barWidth}" height="${barHeight}"
                      fill="${fillColor}">
                    <title>Bar ${barIndex + 1}</title>
                </rect>`);
        }

        x += sectionWidth + sectionGap;
        totalWidth = x;
    });

    if (sections.length > 0) {
        totalWidth = Math.max(0, totalWidth - sectionGap);
    }

    const svgHeight = sectionHeight + barGap + barHeight;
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

async function initialize() {
    try {
        const [songData, theme] = await Promise.all([
            loadJson("./songs.json"),
            loadJson("./theme.json")
        ]);

        document.body.style.background = theme.background?.fillColor || "#1d2027";
        document.body.style.color = theme.textColor || "#f4f6f8";

        app.innerHTML = (songData.songs || [])
            .map((song) => renderSong(song, theme))
            .join("");
    } catch (error) {
        app.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
    }
}

initialize();
