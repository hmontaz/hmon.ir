# Mode Craft

A web application for practicing musical modes with YouTube backing tracks in every key.

## Prerequisites

- **Node.js / Python** (for local web server)
  - `python` command for running `python -m http.server`, or
  - Any static web server of your choice
- **TypeScript** (optional, for development)
  - Install globally: `npm install -g typescript`
  - Or use the included batch files which assume `tsc` is available
- **Node.js and npm** for compiling LESS during development: run `npm install`
  in the parent `hmwebsite` folder once.

## Project Structure

```
modecraft-new/
├── index.htm                 # Main HTML page
├── src/                      # TypeScript source files
│   ├── data.ts              # Mode/backing track data
│   ├── ModePracticeUI.ts    # UI controller
│   └── ModePracticeOptions.ts # Type definitions
├── resources/
│   ├── scripts/
│   │   ├── data.js          # Compiled from src/data.ts
│   │   ├── ModePracticeUI.js # Compiled from src/ModePracticeUI.ts
│   │   ├── YTPlayer.js      # YouTube player wrapper
│   │   └── YTPlayer.js.map
│   ├── css/
│   │   ├── theme_default.css
│   │   └── theme_dark.css
│   └── images/
│       ├── favicon.ico
│       ├── app_icon.png
│       └── svg/
├── tsconfig.json            # TypeScript configuration
├── run.bat                  # Start web server only
├── watch.bat                # Start TypeScript watcher only
├── dev.bat                  # Start web server + TypeScript and LESS watchers
└── README.md                # This file
```

## Usage

Use the eye icons on the Keys and Modes panels to hide or reveal their contents.
The displayed title follows those visibility settings, including when using shuffle.

### Quick Start (No Build)
```bash
run.bat
```
Opens the page at `http://127.0.0.1:8000/modecraft-new/index.htm`. Use this if you're not modifying the TypeScript files.

### Development (With Watchers)
```bash
dev.bat
```
Starts:
- **Web server** at `http://127.0.0.1:8000`
- **TypeScript watcher** that automatically compiles `src/*.ts` → `resources/scripts/*.js`
- **LESS watcher** that compiles both themes on startup and when LESS files change

Edit any `.ts` file in `src/`, refresh your browser, and see changes immediately.
Edit theme sources in `resources/css/less/`; the watcher updates the CSS files
loaded by the page. Errors are displayed in the LESS watcher window.

### TypeScript Watcher Only
```bash
watch.bat
```
Just monitors and compiles TypeScript files without starting the web server. Useful if you're running your own server elsewhere.

### LESS Only

From the Mode Craft folder, run `npm --prefix .. run modecraft:build-css` to
compile the themes once, or `npm --prefix .. run modecraft:watch-css` to
compile them on startup and watch for changes. These use the parent project's
shared Node.js dependencies.

## Deployment

The app is a **static site** — no build step required for deployment:

1. Copy the entire `modecraft-new/` folder to your server
2. Serve it with any static web server (Apache, nginx, Node.js, Python, etc.)
3. Open `index.htm` via HTTP (not `file://`) to allow YouTube embeds

**Note:** YouTube iframes require an HTTP referrer, so the page must be served over `http://` or `https://`, not as a local file.

## TypeScript Compilation

- **Source files:** `src/*.ts`
- **Output:** `resources/scripts/*.js` (compiled files)
- **Configuration:** `tsconfig.json`

The TypeScript compiler is set to:
- Target ES6 JavaScript
- Strict type checking disabled (for compatibility)
- Generate source maps for debugging
- Remove comments from output

To manually compile:
```bash
tsc
```

To compile once (no watch):
```bash
tsc --noEmit
```

## Tests

Start the local server with `run.bat` or `dev.bat`, then open
`http://127.0.0.1:8000/modecraft/tests/index.htm`. The browser runner uses the
compiled JavaScript, so run `tsc` or use the watcher after changing TypeScript.
Tests run automatically on opening the page and can be rerun with the button.

To run the same tests from the command line, with Node.js and the parent
project's TypeScript dependency installed:

```bash
node --test tests\ModePracticeUI.test.cjs
```

The command-line runner transpiles the TypeScript source in memory. Both
runners use stubs and do not require YouTube.

## File Descriptions

| File | Purpose |
|------|---------|
| `index.htm` | Main page; loads scripts and UI |
| `src/data.ts` | Array of modes with YouTube video IDs and metadata |
| `src/ModePracticeUI.ts` | Main UI controller; handles mode selection and playback |
| `src/ModePracticeOptions.ts` | TypeScript type definitions |
| `resources/scripts/YTPlayer.js` | Wrapper for YouTube iframe API |
| `resources/css/theme_*.css` | Light/dark theme stylesheets |

## Development Notes

- The app uses native DOM APIs with TypeScript
- YouTube API is loaded dynamically via iframe
- Mode data is stored as a global `modes` array
- The UI class `ModePracticeUI` manages all interaction

To add a new mode:
1. Edit `src/data.ts` and add an entry to the `modes` array
2. Save; TypeScript watcher compiles `src/data.ts` → `resources/scripts/data.js`
3. Refresh the page

## Troubleshooting

**YouTube embed shows error 153:**
- Ensure the page is served over `http://` or `https://`, not `file://`
- Use `run.bat` or `dev.bat` to start a local server

**TypeScript watcher not running:**
- Verify `tsc` is installed: `tsc --version`
- Install globally: `npm install -g typescript`

**Styles or scripts not loading:**
- Check that `../resources/hm-glyphs/style.css` exists in the parent folder
- Ensure the web server is started from the correct directory

## Author

Hossein Montazeri  
https://www.hmon.ir

