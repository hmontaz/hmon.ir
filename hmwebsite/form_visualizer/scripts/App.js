import { SongDto } from "./SongDto.js";
import { Song } from "./Song.js";
import { escapeHtml } from "./html.js";

async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Could not load ${url}: ${response.status} ${response.statusText}`);
    }
    return response.json();
}

export class App {
    constructor({ target, songsUrl, themeUrl }) {
        this.target = document.getElementById(target);
        if (!this.target) {
            throw new Error(`App target not found: ${target}`);
        }
        if (typeof songsUrl !== "string" || !songsUrl.trim()) {
            throw new Error("App requires a songsUrl");
        }
        if (typeof themeUrl !== "string" || !themeUrl.trim()) {
            throw new Error("App requires a themeUrl");
        }
        this.songsUrl = songsUrl;
        this.themeUrl = themeUrl;
        this.initialize();
    }

    async initialize() {
        try {
            const [songData, theme] = await Promise.all([
                loadJson(this.songsUrl),
                loadJson(this.themeUrl)
            ]);

            document.body.style.background = theme.background?.fillColor || "#1d2027";
            document.body.style.color = theme.textColor || "#f4f6f8";

            this.target.innerHTML = (songData.songs || [])
                .map((song) => new Song(new SongDto(song), theme).render())
                .join("");
        } catch (error) {
            this.target.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
        }
    }
}
