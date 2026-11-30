# Song Form Visualizer — Assumptions

## Data model
- `songs.json` contains a top-level `songs` array.
- Each song has `title`, optional `artist`, and a `structure` array.
- Each structure item has `section`, `length`, `unit`, and `color`.
- `SongDto` holds song data; `SectionDto` holds each normalized section after template inheritance and repeat handling.
- `length` is assumed to be an integer number of bars when `unit` is `bars`.
- Unknown units are treated as bars for a predictable, fail-safe visualization.
- Invalid or non-positive lengths are omitted.
- Unknown color names fall back to the theme's `gray` color, with hardcoded fallback colors if unavailable.

## Rendering
- A song is rendered as two aligned rows: section rectangles above individual bars.
- The bar row uses 12 px × 4 px bars with a 1 px bar gap by default.
- A section is 40 px tall by default.
- A section width equals the number of bars multiplied by bar width, plus the gaps between those bars.
- Sections and section groups use a 1 px gap by default.
- Section rectangles have rounded corners.
- Section names are shown where space allows and remain available as a tooltip.
- Individual bars have tooltips indicating their bar number within the section.
- The full visualization is horizontally scrollable for songs wider than the viewport.
- Bars and section fills use the matching theme color; section borders use the theme stroke color.

## Theme parameters
`theme.json.layout` controls rendering dimensions:
- `barWidth`, `barHeight`, `barGap`
- `sectionHeight`, `sectionGap`, `sectionBorderRadius`
- `songGap`

The theme also controls `background.fillColor`, `textColor`, and named section colors (`fillColor` and `strokeColor`).

## Runtime assumptions
- The app is a browser-based HTML/JavaScript application with no build step.
- Import `App` from `scripts/App.js` in a module script, then create an instance with a target element ID and JSON URLs, for example `new App({ target: "app", songsUrl: "./songs.json", themeUrl: "./theme.json" })`. The other modules are loaded through their imports.
- JSON files are loaded using `fetch`; the app should be served through a local web server rather than opened with `file://`, which may block fetch requests in some browsers.
- On Windows, run `run.bat` to start the local server and open the app. It requires Python 3 and an available port 8000; keep its window open while using the app.
- The app is read-only and does not support editing data or theme values.

## Compact rendering
- `repeat` is an optional positive integer defaulting to `1`.
