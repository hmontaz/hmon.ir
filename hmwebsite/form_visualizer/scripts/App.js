import { SongDto } from "./SongDto.js";
import { Song } from "./Song.js";
import { escapeHtml } from "./html.js";
import { AudioPlayer } from "./AudioPlayer.js";
import { BarHighlighter } from "./BarHighlighter.js";

async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Could not load ${url}: ${response.status} ${response.statusText}`);
    }
    return response.json();
}

export function handleSpacebar(event, player) {
    if (!player || event.code !== "Space" || event.defaultPrevented || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target?.closest?.('button, [role="button"], input, select, textarea, a, [contenteditable]:not([contenteditable="false"])')) {
        return;
    }
    event.preventDefault();
    if (player.active) player.stop();
    else player.play();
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

            const songs = (songData.songs || []).map((song) => new SongDto(song));
            const selector = `<label class="sr-only" for="song-select">Select a song</label>
                <span class="song-selector"><select id="song-select" class="song-title">
                    ${songs.map((song, index) => `<option value="${index}">${escapeHtml(song.title)}</option>`).join("")}
                </select></span>`;
            this.target.innerHTML = selector + songs
                .map((song) => new Song(song, theme).render())
                .join("");

            const songsBaseUrl = new URL(this.songsUrl, document.baseURI);
            const storageKey = `form-visualizer:selected-song:${songsBaseUrl.href}`;
            const songKey = (song) => JSON.stringify([song.title, song.artist ?? ""]);
            let savedSong = null;
            try {
                savedSong = localStorage.getItem(storageKey);
            } catch (error) {
                console.warn("Could not read the selected song from local storage", error);
            }
            const savedIndex = songs.findIndex((song) => songKey(song) === savedSong);
            let selectedIndex = savedIndex < 0 ? 0 : savedIndex;
            const songSelector = this.target.querySelector("#song-select");
            songSelector.value = String(selectedIndex);
            const elements = [...this.target.querySelectorAll(".song")];
            const players = elements.map((element, index) => {
                element.hidden = index !== selectedIndex;
                if (songs[index].audio?.length) {
                    const highlighter = new BarHighlighter(element, songs[index].tempo);
                    const player = new AudioPlayer(element, songs[index].audio, songsBaseUrl, {
                        onStart: (context, when, offset) => highlighter.start(context, when, offset),
                        onStop: () => highlighter.stop()
                    });
                    if (Number.isFinite(highlighter.tempo) && highlighter.tempo > 0) {
                        highlighter.sectionStarts.forEach((beat, section) => {
                            const playSection = () => player.seek(beat * 60 / highlighter.tempo);
                            section.addEventListener("click", playSection);
                            section.addEventListener("keydown", (event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                    event.preventDefault();
                                    playSection();
                                }
                            });
                        });
                    }
                    return player;
                }
                return null;
            });
            songSelector.addEventListener("change", (event) => {
                players[selectedIndex]?.stop();
                elements[selectedIndex].hidden = true;
                selectedIndex = Number(event.target.value);
                elements[selectedIndex].hidden = false;
                try {
                    localStorage.setItem(storageKey, songKey(songs[selectedIndex]));
                } catch (error) {
                    console.warn("Could not save the selected song to local storage", error);
                }
            });
            document.addEventListener("keydown", (event) => handleSpacebar(event, players[selectedIndex]));
        } catch (error) {
            this.target.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
        }
    }
}
