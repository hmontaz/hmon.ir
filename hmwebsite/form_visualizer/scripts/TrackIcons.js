const icons = new Set(["click", "drums", "drums-snare", "bass", "guitar", "horn", "microphone", "violin", "generic"]);

export function trackIcon(track) {
    const name = String(track.icon || track.name || "").trim().toLowerCase();
    const icon = icons.has(name) ? name : /\bvocals?\b/.test(name) ? "microphone" : "generic";
    const url = new URL(`../icons/${icon}.svg`, import.meta.url);
    return `<img class="mixer-icon" src="${url.href}" alt="" aria-hidden="true">`;
}
