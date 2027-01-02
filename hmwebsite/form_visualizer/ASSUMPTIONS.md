# Song Form Visualizer — Assumptions

## Data model
- `assets/songs.json` contains a top-level `songs` array; `assets/setlists.json` contains a top-level `setlists` array.
- Both files link to JSON Schemas in `assets/` for editor completion, property descriptions, and validation. Cross-file song and track references, duplicate codes or track names, section inheritance, and setlist tempo ranges still require runtime or manual checks.
- Each song has a `code`, a `name`, optional `artist`, optional `tempo` in beats per minute, and a `structure` array.
- `beatsPerBar` defaults to 4 (4/4); the tempo counts the beats used by this value.
- A song may have an `audio` array of `{ "name": "...", "url": "..." }` backing tracks. Relative URLs resolve against the songs JSON file.
- Each audio track may specify an `icon` name. Otherwise its track name selects the icon, case-insensitively; names containing `vocal` or `vocals` use the `microphone` icon. Available SVG icons are `click`, `drums`, `drums-snare`, `bass`, `guitar`, `horn`, `microphone`, `violin`, and `generic`; unrecognized names use `generic`.
- Each structure item has `section`, `length`, `unit`, and `color`.
- `SongDto` holds song data; `SectionDto` holds each normalized section after template inheritance and repeat handling.
- `length` is measured in bars, or in beats when `unit` is `beat` or `beats`. Beat-length sections show full bars and a proportionally sized partial bar for remaining beats.
- Unknown units are treated as bars for a predictable, fail-safe visualization.
- Invalid or non-positive lengths are omitted.
- Unknown color names fall back to the theme's `gray` color, with hardcoded fallback colors if unavailable.
- The default theme's `transparent` color has no visible section box and uses black bar blocks. An explicit empty `label` hides its label, while an omitted label uses the section name.

## Rendering
- A song is rendered as two aligned rows: section rectangles above individual bars.
- The bar row uses 12 px × 4 px bars with a 1 px bar gap by default.
- A section is 40 px tall by default.
- A section width equals its length in bars multiplied by bar width, plus the gaps between its bar blocks.
- Sections and section groups use a 1 px gap by default.
- Section rectangles have rounded corners.
- Section labels wrap as needed at spaces and punctuation, keeping punctuation visible and words intact. An unbreakable word wider than its section can overflow; the full label remains available as a tooltip.
- Individual bars have tooltips indicating their bar number within the section.
- The full visualization is horizontally scrollable for songs wider than the viewport.
- Sections use their matching theme fill and stroke colors. Measure blocks use `measureBoxFillColor` when provided, otherwise the section fill color.
- The title selector shows one song at a time; switching songs stops the previous song. The selection is saved in local storage by song code for the songs JSON URL and restored on reload; an unavailable song falls back to the first.
- When setlists are defined in `assets/setlists.json`, the mode switch offers Practice and Live. An optional setlist `subtitle` appears beneath its selector. Each setlist song specifies a `code` and may override its displayed `name` and `tempo` (for example, `{ "code": "03SK", "tempo": 130 }`). Live displays the selected setlist's numbered songs and tempos instead of the song structure, hides the mixer, tempo control and Loop, and plays enabled tracks. Each row has a play button. Its total length uses section lengths, repeats, beats per bar, and each song's Live tempo.
- Practice tempo is saved per song. Live tempo starts from the setlist override or original song tempo and is not saved; it resets on reload, re-entering Live, or switching setlists. The permitted range is 80% to 120% of the original tempo.
- A setlist song may contain `tracks` entries such as `{ "name": "Drums", "disabled": true }`; names match song tracks case-insensitively. Unlisted tracks default to disabled except Click. Disabled tracks are not loaded or played in Live mode, and Practice mixer settings are unchanged.
- In Live mode the selected setlist's enabled tracks are fully downloaded in setlist order, one song at a time. A fixed progress bar at the top counts loaded songs and hides after loading without moving the page; failures remain visible with a Retry button. Compressed audio is retained in memory for the session, while decoding occurs when a song is played.
- During playback, the current bar has a red border. Timing starts at audio position zero, uses the song tempo and beats per bar, and loops over the displayed blocks for compact repeats. The border is refreshed at the browser's visual frame rate, not at audio-sample precision.
- For songs with audio and a positive tempo, clicking a section (or focusing it and pressing Enter or Space) starts all tracks at its beginning, replacing any current playback. A compact repeated section starts at its first repetition. A section beyond the end of every track reports an error.
- Loop can be turned on before selecting a section; playback continues normally until one is selected. Loop repeats the entire selected section, including compact repeats; selecting another section changes the loop. Turning Loop off continues from the current position. Looping requires every track to extend to the section end.

## Theme parameters
`theme.json.layout` controls rendering dimensions:
- `barWidth`, `barHeight`, `barGap`
- `sectionHeight`, `sectionGap`, `sectionBorderRadius`
- `songGap`

The theme also controls `background.fillColor`, `textColor`, and named section colors (`fillColor`, `strokeColor`, optional `textColor`, and optional `measureBoxFillColor`). The `transparent` color is configured like any other named color.

## Runtime assumptions
- The app is a browser-based HTML/JavaScript application with no build step.
- `images/form-visualizer-icon.png` provides the browser and home-screen icon; `images/social-preview.png` is used for social sharing. The social metadata assumes deployment at `https://hmon.ir/form_visualizer/`.
- From the `hmwebsite` folder, run `run-tests.bat` to execute repository Node and TypeScript/Jest tests and open an HTML report. Node.js and the project's npm development dependencies are required; failures are shown in the report.
- Import `App` from `scripts/App.js` in a module script, then create an instance with a target element ID and JSON URLs, for example `new App({ target: "app", songsUrl: "./assets/songs.json", setlistsUrl: "./assets/setlists.json", themeUrl: "./theme.json" })`. An optional `storageUrl` retains settings associated with an older songs URL. The other modules are loaded through their imports.
- JSON files are loaded using `fetch`; the app should be served through a local web server rather than opened with `file://`, which may block fetch requests in some browsers.
- On Windows, run `run.bat` to start the local server and open the app. It requires Python 3 and an available port 8000; keep its window open while using the app.
- The app is read-only and does not support editing data or theme values.
- Backing tracks are decoded into Web Audio buffers when first played. Play starts all tracks for a song together from the beginning; Stop stops them all. Section selection starts all tracks together from the selected position. Loading or playback errors are shown beside the controls.
- Each track has volume, pan, mute, and solo controls. Volume ranges from silence to +6 dB, with unity gain as the default at 80% of the fader travel. Double-clicking volume or pan resets it to unity or center, respectively. If any tracks are soloed, only soloed tracks are audible; mute takes precedence over solo. Mixer settings are shared across songs by case-insensitive track name and saved in local storage for the songs JSON URL. Boosting tracks may cause clipping.
- Post-fader, post-pan meters show independent left and right short-window RMS levels in dBFS, from -60 to 0, for mono and stereo audio. `-inf` means silence and `<-60` is below the displayed range. Mute and solo affect the meters, which reset when playback stops.
- Meters use the `SMOOTHING_MS` time constant in `scripts/LevelMeter.js` (set to 0 to disable smoothing). The peak marker holds the highest displayed level for the `PEAK_HOLD_MS` interval before following the meter again.
- Songs with audio show their mixer above the transport panel at the bottom of the page.
- Space toggles playback for the selected song when focus is outside interactive controls; it also cancels a pending load.
- C toggles the Click track's mute when focus is outside text inputs and editable fields.
- / toggles Loop when focus is outside text inputs and editable fields.
- Tracks intended to synchronize must have matching start positions in their source audio. Web Audio schedules playback on a shared sample clock; MP3 encoder delay or mismatched source files can still affect alignment.

## Compact rendering
- `repeat` is an optional positive integer defaulting to `1`.
