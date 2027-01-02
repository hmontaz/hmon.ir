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

function formatDuration(seconds) {
    const rounded = Math.round(seconds);
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const remainder = rounded % 60;
    if (hours) return `${hours} hr ${minutes} min ${remainder} sec`;
    if (minutes) return `${minutes} min ${remainder} sec`;
    return `${remainder} sec`;
}

export function handleSpacebar(event, player) {
    if (!player || event.code !== "Space" || event.defaultPrevented || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target?.closest?.('button, [role="button"], input, select, textarea, a, [tabindex], [contenteditable]:not([contenteditable="false"])')) {
        return;
    }
    event.preventDefault();
    if (player.active) player.stop();
    else player.play();
}

export function handleClickShortcut(event, player) {
    if (!player || player.liveMode || event.code !== "KeyC" || event.defaultPrevented || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target?.closest?.('input:not([type="range"]), select, textarea, [contenteditable]:not([contenteditable="false"])')) {
        return;
    }
    event.preventDefault();
    player.toggleClick();
}

export function handleLoopShortcut(event, player) {
    if (!player || player.liveMode || event.key !== "/" || event.defaultPrevented || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey ||
        event.target?.closest?.('input:not([type="range"]), select, textarea, [contenteditable]:not([contenteditable="false"])')) {
        return;
    }
    event.preventDefault();
    player.toggleLoop();
}

export class App {
    constructor({ target, songsUrl, setlistsUrl, themeUrl, storageUrl = songsUrl }) {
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
        if (typeof setlistsUrl !== "string" || !setlistsUrl.trim()) {
            throw new Error("App requires a setlistsUrl");
        }
        if (typeof storageUrl !== "string" || !storageUrl.trim()) {
            throw new Error("App requires a storageUrl");
        }
        this.songsUrl = songsUrl;
        this.setlistsUrl = setlistsUrl;
        this.storageUrl = storageUrl;
        this.themeUrl = themeUrl;
        this.initialize();
    }

    async initialize() {
        try {
            const [songData, setlistData, theme] = await Promise.all([
                loadJson(this.songsUrl),
                loadJson(this.setlistsUrl),
                loadJson(this.themeUrl)
            ]);

            document.body.style.background = theme.background?.fillColor || "#1d2027";
            document.body.style.color = theme.textColor || "#f4f6f8";

            const songs = (songData.songs || []).map((song) => new SongDto(song));
            if (!songs.length) throw new Error("No songs are defined");
            const setlists = setlistData.setlists;
            if (!Array.isArray(setlists)) throw new Error("Setlists must be an array");
            const songIndexes = new Map(songs.map((song, index) => [song.code, index]));
            setlists.forEach((setlist) => {
                if (!setlist || typeof setlist.title !== "string" ||
                    !Array.isArray(setlist.songs) || !setlist.songs.length) {
                    throw new Error("Invalid setlist definition");
                }
                setlist.songs.forEach((entry) => {
                    if (!entry || typeof entry.code !== "string" ||
                        (entry.name !== undefined && (typeof entry.name !== "string" || !entry.name.trim()))) {
                        throw new Error(`Invalid song entry in setlist "${setlist.title}"`);
                    }
                    if (!songIndexes.has(entry.code)) {
                        throw new Error(`Setlist "${setlist.title}" references unknown song ${entry.code}`);
                    }
                    if (entry.tracks !== undefined) {
                        if (!Array.isArray(entry.tracks)) throw new Error(`Invalid tracks for ${entry.code}`);
                        const trackNames = new Set((songs[songIndexes.get(entry.code)].audio || [])
                            .map((track) => track.name.trim().toLowerCase()));
                        const seen = new Set();
                        entry.tracks.forEach((track) => {
                            const name = typeof track?.name === "string" ? track.name.trim().toLowerCase() : "";
                            if (!trackNames.has(name) || seen.has(name) || typeof track.disabled !== "boolean") {
                                throw new Error(`Invalid track setting for ${entry.code}: ${track?.name || ""}`);
                            }
                            seen.add(name);
                        });
                    }
                    if (entry.tempo !== undefined) {
                        const originalTempo = Number(songs[songIndexes.get(entry.code)].tempo);
                        if (!Number.isFinite(originalTempo) || originalTempo <= 0 ||
                            !Number.isInteger(entry.tempo) ||
                            entry.tempo < Math.max(1, Math.ceil(originalTempo * 0.8)) ||
                            entry.tempo > Math.floor(originalTempo * 1.2)) {
                            throw new Error(`Invalid tempo for ${entry.code} in setlist "${setlist.title}"`);
                        }
                    }
                });
            });

            const toolbar = `
                <div class="setlist-loading" data-setlist-loading hidden>
                  <progress data-setlist-progress aria-label="Setlist loading progress"></progress>
                  <span class="sr-only" data-setlist-loading-text role="status"></span>
                  <div class="setlist-loading-error" data-setlist-loading-error hidden role="alert">
                    <span data-setlist-error-text></span>
                    <button type="button" class="transport-button" data-setlist-retry>Retry</button>
                  </div>
                </div>
                <div class="app-toolbar">
                  <div class="toolbar-selector" data-song-selector>
                    <span class="song-selector">
                      <label class="sr-only" for="song-select">Select a song</label>
                      <select id="song-select" class="song-title">
                        ${songs.map((song, index) => `<option value="${index}">${escapeHtml(song.title)}</option>`).join("")}
                      </select>
                    </span>
                    <div class="song-artist toolbar-subtitle" data-song-artist></div>
                  </div>
                  <div class="toolbar-selector" data-setlist-selector hidden>
                    <span class="song-selector">
                      <label class="sr-only" for="setlist-select">Select a setlist</label>
                      <select id="setlist-select" class="song-title">
                        ${setlists.map((setlist, index) => `<option value="${index}">${escapeHtml(setlist.title)}</option>`).join("")}
                      </select>
                    </span>
                    <div class="song-artist toolbar-subtitle" data-setlist-subtitle></div>
                  </div>
                  <div class="mode-toggle" data-mode-toggle role="group" aria-label="Mode"
                       ${setlists.length ? "" : "hidden"}>
                    <button type="button" data-select-mode="practice" aria-pressed="true">PRACTICE</button>
                    <button type="button" data-select-mode="live" aria-pressed="false">LIVE</button>
                  </div>
                </div>
                <section class="live-setlist" data-live-setlist hidden aria-label="Live setlist">
                  <ol class="live-song-list" data-live-song-list></ol>
                  <p class="live-setlist-total" data-live-setlist-total></p>
                </section>`;
            const songViews = songs.map((song) => new Song(song, theme));
            this.target.innerHTML = toolbar + songViews.map((song) => song.render()).join("");

            const songsBaseUrl = new URL(this.songsUrl, document.baseURI);
            const storageBaseUrl = new URL(this.storageUrl || this.songsUrl, document.baseURI);
            const storageKey = `form-visualizer:selected-song:${storageBaseUrl.href}`;
            const mixerStorageKey = `form-visualizer:mixer:${storageBaseUrl.href}`;
            const modeStorageKey = `form-visualizer:mode:${storageBaseUrl.href}`;
            const mixerSettings = new Map();
            try {
                const stored = JSON.parse(localStorage.getItem(mixerStorageKey) || "[]");
                if (!Array.isArray(stored)) throw new Error("Invalid mixer settings");
                stored.forEach((entry) => {
                    if (!Array.isArray(entry) || entry.length !== 2) throw new Error("Invalid mixer entry");
                    const [name, settings] = entry;
                    if (typeof name !== "string" || !settings ||
                        !Number.isFinite(settings.volume) || settings.volume < 0 || settings.volume > 100 ||
                        !Number.isFinite(settings.pan) || settings.pan < -1 || settings.pan > 1 ||
                        typeof settings.muted !== "boolean" || typeof settings.solo !== "boolean") {
                        throw new Error("Invalid mixer settings");
                    }
                    mixerSettings.set(name, settings);
                });
            } catch (error) {
                mixerSettings.clear();
                console.warn("Could not read mixer settings from local storage", error);
            }
            const songKey = (song) => song.code || JSON.stringify([song.title, song.artist ?? ""]);
            const tempoStorageKey = (song) =>
                `form-visualizer:tempo:${storageBaseUrl.href}:${encodeURIComponent(songKey(song))}`;
            const tempoValues = { practice: new Map(), live: new Map() };
            const getTempo = (song, tempoMode) => {
                if (tempoValues[tempoMode].has(song)) return tempoValues[tempoMode].get(song);
                if (!Number.isFinite(Number(song.tempo)) || Number(song.tempo) <= 0) return song.tempo;
                let tempo = Number(song.tempo);
                if (tempoMode === "practice") {
                    try {
                        const stored = localStorage.getItem(tempoStorageKey(song));
                        if (stored !== null) {
                            const parsed = Number(stored);
                            const minimum = Math.max(1, Math.ceil(Number(song.tempo) * 0.8));
                            const maximum = Math.floor(Number(song.tempo) * 1.2);
                            if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) {
                                throw new Error("Invalid stored tempo");
                            }
                            tempo = parsed;
                        }
                    } catch (error) {
                        console.warn("Could not read tempo from local storage", error);
                    }
                }
                tempoValues[tempoMode].set(song, tempo);
                return tempo;
            };
            let savedSong = null;
            try {
                savedSong = localStorage.getItem(storageKey);
            } catch (error) {
                console.warn("Could not read the selected song from local storage", error);
            }
            const savedIndex = songs.findIndex((song) => songKey(song) === savedSong);
            let selectedIndex = savedIndex < 0 ? 0 : savedIndex;
            let selectedSetlistIndex = 0;
            let mode = "practice";
            try {
                if (localStorage.getItem(modeStorageKey) === "live" && setlists.length) mode = "live";
            } catch (error) {
                console.warn("Could not read the display mode from local storage", error);
            }
            const getSetlistSongIndexes = () =>
                (setlists[selectedSetlistIndex]?.songs || []).map((entry) => songIndexes.get(entry.code));
            const getLiveTrackSettings = (index) =>
                setlists[selectedSetlistIndex]?.songs.find((entry) => entry.code === songs[index].code)?.tracks || [];
            const isLiveTrackEnabled = (index, track) => {
                const name = track.name.trim().toLowerCase();
                const setting = getLiveTrackSettings(index).find((item) => item.name.trim().toLowerCase() === name);
                return !(setting?.disabled ?? name !== "click");
            };
            const resetLiveTempos = () => {
                tempoValues.live.clear();
                (setlists[selectedSetlistIndex]?.songs || []).forEach((entry) => {
                    if (entry.tempo !== undefined) {
                        tempoValues.live.set(songs[songIndexes.get(entry.code)], entry.tempo);
                    }
                });
            };
            resetLiveTempos();
            if (mode === "live" && !getSetlistSongIndexes().includes(selectedIndex)) {
                selectedIndex = getSetlistSongIndexes()[0];
            }

            const songSelector = this.target.querySelector("#song-select");
            const setlistSelector = this.target.querySelector("#setlist-select");
            const songPicker = this.target.querySelector("[data-song-selector]");
            const songArtist = this.target.querySelector("[data-song-artist]");
            const setlistPicker = this.target.querySelector("[data-setlist-selector]");
            const setlistSubtitle = this.target.querySelector("[data-setlist-subtitle]");
            const modeButton = this.target.querySelector("[data-mode-toggle]");
            const practiceButton = this.target.querySelector('[data-select-mode="practice"]');
            const liveButton = this.target.querySelector('[data-select-mode="live"]');
            const liveSetlist = this.target.querySelector("[data-live-setlist]");
            const liveSongList = this.target.querySelector("[data-live-song-list]");
            const liveSetlistTotal = this.target.querySelector("[data-live-setlist-total]");
            const loadingPanel = this.target.querySelector("[data-setlist-loading]");
            const loadingText = this.target.querySelector("[data-setlist-loading-text]");
            const loadingProgress = this.target.querySelector("[data-setlist-progress]");
            const loadingError = this.target.querySelector("[data-setlist-loading-error]");
            const loadingErrorText = this.target.querySelector("[data-setlist-error-text]");
            const loadingRetry = this.target.querySelector("[data-setlist-retry]");
            songSelector.value = String(selectedIndex);
            setlistSelector.value = String(selectedSetlistIndex);
            const updateSongArtist = () => {
                songArtist.textContent = songs[selectedIndex].artist ?? "";
                songArtist.hidden = !songArtist.textContent;
            };
            updateSongArtist();
            const updateSetlistSubtitle = () => {
                setlistSubtitle.textContent = setlists[selectedSetlistIndex]?.subtitle ?? "";
                setlistSubtitle.hidden = !setlistSubtitle.textContent;
            };
            updateSetlistSubtitle();
            const updateModeView = () => {
                this.target.dataset.mode = mode;
                songPicker.hidden = mode === "live";
                setlistPicker.hidden = mode !== "live";
                liveSetlist.hidden = mode !== "live";
                modeButton.hidden = !setlists.length;
                practiceButton.setAttribute("aria-pressed", String(mode === "practice"));
                liveButton.setAttribute("aria-pressed", String(mode === "live"));
            };
            updateModeView();
            const elements = [...this.target.querySelectorAll(".song")];
            if (elements.length !== songs.length) throw new Error("Song views do not match song data");
            let players = [];
            const updateLiveSongSelection = () => {
                liveSongList.querySelectorAll("[data-live-song-index]").forEach((button) => {
                    const selected = String(Number(button.dataset.liveSongIndex) === selectedIndex);
                    button.setAttribute("aria-current", selected);
                    button.closest(".live-song").dataset.selected = selected;
                });
            };
            const renderLiveSetlist = () => {
                if (!setlists.length) return;
                const songIndexesInSetlist = getSetlistSongIndexes();
                liveSongList.innerHTML = songIndexesInSetlist.map((index, position) => {
                    const song = songs[index];
                    const tempo = getTempo(song, "live");
                    const songName = setlists[selectedSetlistIndex].songs[position].name ?? song.name ?? song.title;
                    return `<li class="live-song" data-selected="${String(index === selectedIndex)}">
                            <button type="button" class="live-song-select" data-live-song-index="${index}"
                                aria-current="${String(index === selectedIndex)}">
                              <span class="live-song-number">${position + 1}.</span>
                              <span class="live-song-name">${escapeHtml(songName)}</span>
                              <span class="live-song-tempo" data-live-tempo="${index}">${escapeHtml(tempo)} BPM</span>
                            </button>
                            <button type="button" class="live-song-play" data-live-play-index="${index}"
                                    aria-label="Play ${escapeHtml(songName)}" title="Play ${escapeHtml(songName)}"
                                    ${song.audio?.length ? "" : "disabled"}>
                              <img src="${new URL("../icons/play.svg", import.meta.url).href}" alt="">
                            </button></li>`;
                }).join("");
                liveSongList.querySelectorAll("[data-live-song-index]").forEach((button) => {
                    button.addEventListener("click", () => selectSong(Number(button.dataset.liveSongIndex)));
                });
                liveSongList.querySelectorAll("[data-live-play-index]").forEach((button) => {
                    button.addEventListener("click", () => {
                        const index = Number(button.dataset.livePlayIndex);
                        selectSong(index);
                        players[index]?.play(0);
                    });
                });
                const duration = songIndexesInSetlist.reduce((total, index) => {
                    const songDuration = songViews[index].durationSeconds(getTempo(songs[index], "live"));
                    if (!Number.isFinite(songDuration)) {
                        throw new Error(`Could not calculate duration for ${songs[index].title}`);
                    }
                    return total + songDuration;
                }, 0);
                liveSetlistTotal.textContent = `${formatDuration(duration)}`;
            };
            const persistSelectedSong = () => {
                try {
                    localStorage.setItem(storageKey, songKey(songs[selectedIndex]));
                } catch (error) {
                    console.warn("Could not save the selected song to local storage", error);
                }
            };
            const selectSong = (index) => {
                if (!Number.isInteger(index) || index < 0 || index >= songs.length) return;
                if (index !== selectedIndex) {
                    players[selectedIndex]?.stop();
                    players[selectedIndex]?.setLiveMode?.(false);
                    elements[selectedIndex].hidden = true;
                    selectedIndex = index;
                    elements[selectedIndex].hidden = false;
                    if (mode === "live") players[selectedIndex]?.setLiveMode?.(true, getLiveTrackSettings(selectedIndex));
                    persistSelectedSong();
                }
                songSelector.value = String(selectedIndex);
                updateSongArtist();
                updateLiveSongSelection();
            };
            let applyingModeTempos = false;
            players = elements.map((element, index) => {
                element.hidden = index !== selectedIndex;
                if (songs[index].audio?.length) {
                    const highlighter = new BarHighlighter(element, songs[index].tempo);
                    const player = new AudioPlayer(element, songs[index].audio, songsBaseUrl, {
                        onStart: (context, when, offset, loop, tempoFactor) =>
                            highlighter.start(context, when, offset, loop, tempoFactor),
                        onStop: () => highlighter.stop(),
                        onLoopChange: (loop) => highlighter.setLoop(loop),
                        onTempoChange: (tempoFactor, tempoBpm) => {
                            highlighter.setPlaybackRate(tempoFactor);
                            if (applyingModeTempos) return;
                            tempoValues[mode].set(songs[index], tempoBpm);
                            if (mode === "practice") {
                                try {
                                    localStorage.setItem(tempoStorageKey(songs[index]), String(tempoBpm));
                                } catch (error) {
                                    console.warn("Could not save tempo to local storage", error);
                                }
                            }
                            if (mode === "live") renderLiveSetlist();
                        },
                        tempo: songs[index].tempo,
                        tempoBpm: getTempo(songs[index], mode),
                        onMixerChange: (name, settings) => {
                            const key = name.trim().toLowerCase();
                            mixerSettings.set(key, settings);
                            players.forEach((other) => other?.applyMixerSettings(key, settings));
                            try {
                                localStorage.setItem(mixerStorageKey, JSON.stringify([...mixerSettings]));
                            } catch (error) {
                                console.warn("Could not save mixer settings to local storage", error);
                            }
                        }
                    });
                    mixerSettings.forEach((settings, name) => player.applyMixerSettings(name, settings));
                    if (Number.isFinite(highlighter.tempo) && highlighter.tempo > 0) {
                        let selectedSection = null;
                        highlighter.sectionStarts.forEach((beat, section) => {
                            const playSection = () => {
                                selectedSection?.removeAttribute("data-selected");
                                selectedSection = section;
                                section.setAttribute("data-selected", "true");
                                player.selectSection(beat * 60 / highlighter.tempo,
                                    highlighter.sectionEnds.get(section) * 60 / highlighter.tempo);
                            };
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
            let loadingGeneration = 0;
            const preloadSetlist = async () => {
                const generation = ++loadingGeneration;
                const tasks = getSetlistSongIndexes().map((index) => ({
                    index,
                    tracks: (songs[index].audio || [])
                        .map((track, trackIndex) => ({ track, trackIndex }))
                        .filter(({ track }) => isLiveTrackEnabled(index, track))
                }));
                if (!tasks.some(({ tracks }) => tracks.length)) {
                    loadingPanel.hidden = true;
                    return;
                }
                loadingPanel.hidden = false;
                loadingError.hidden = true;
                loadingProgress.max = tasks.length;
                loadingProgress.value = 0;
                loadingText.textContent = `Loading setlist: 0 / ${tasks.length} songs`;
                let completed = 0;
                const errors = [];
                for (const { index, tracks } of tasks) {
                    let failed = false;
                    for (const { track, trackIndex } of tracks) {
                        try {
                            await players[index].preloadTrack(trackIndex);
                        } catch (error) {
                            failed = true;
                            errors.push(`${songs[index].title} / ${track.name}: ${error.message}`);
                        }
                        if (generation !== loadingGeneration) return;
                    }
                    if (!failed) completed++;
                    loadingProgress.value = completed;
                    loadingText.textContent = `Loading setlist: ${completed} / ${tasks.length} songs`;
                }
                if (generation !== loadingGeneration) return;
                if (errors.length) {
                    loadingErrorText.textContent = `Setlist loading failed: ${errors.join("; ")}`;
                    loadingError.hidden = false;
                } else {
                    loadingPanel.hidden = true;
                }
            };
            loadingRetry.addEventListener("click", preloadSetlist);
            if (mode === "live") {
                players[selectedIndex]?.setLiveMode?.(true, getLiveTrackSettings(selectedIndex));
                renderLiveSetlist();
                preloadSetlist();
            }
            songSelector.addEventListener("change", (event) => selectSong(Number(event.target.value)));
            const applyModeTempos = () => {
                applyingModeTempos = true;
                try {
                    players.forEach((player, index) => {
                        if (player) player.setTempoBpm(getTempo(songs[index], mode));
                    });
                } finally {
                    applyingModeTempos = false;
                }
            };
            setlistSelector.addEventListener("change", (event) => {
                const index = Number(event.target.value);
                if (!Number.isInteger(index) || index < 0 || index >= setlists.length) return;
                selectedSetlistIndex = index;
                updateSetlistSubtitle();
                if (mode === "live") {
                    const setlistSongs = getSetlistSongIndexes();
                    if (!setlistSongs.includes(selectedIndex)) selectSong(setlistSongs[0]);
                    else players[selectedIndex]?.setLiveMode?.(true, getLiveTrackSettings(selectedIndex));
                    resetLiveTempos();
                    applyModeTempos();
                    renderLiveSetlist();
                    preloadSetlist();
                }
            });
            const setMode = (nextMode) => {
                if (mode === nextMode) return;
                if (nextMode === "live") {
                    const setlistSongs = getSetlistSongIndexes();
                    if (!setlistSongs.includes(selectedIndex)) selectSong(setlistSongs[0]);
                    players[selectedIndex]?.setLiveMode?.(true, getLiveTrackSettings(selectedIndex));
                } else {
                    players[selectedIndex]?.setLiveMode?.(false);
                    loadingGeneration++;
                    loadingPanel.hidden = true;
                }
                mode = nextMode;
                if (mode === "live") resetLiveTempos();
                applyModeTempos();
                updateModeView();
                try {
                    localStorage.setItem(modeStorageKey, mode);
                } catch (error) {
                    console.warn("Could not save the display mode to local storage", error);
                }
                if (mode === "live") {
                    renderLiveSetlist();
                    preloadSetlist();
                }
            };
            practiceButton.addEventListener("click", () => setMode("practice"));
            liveButton.addEventListener("click", () => setMode("live"));
            document.addEventListener("keydown", (event) => {
                handleSpacebar(event, players[selectedIndex]);
                handleClickShortcut(event, players[selectedIndex]);
                handleLoopShortcut(event, players[selectedIndex]);
            });
        } catch (error) {
            this.target.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
        }
    }
}
