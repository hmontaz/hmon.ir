# Helix Effect Finder

Run `dev.bat` to build the TypeScript and Less sources, watch them for changes,
and open the finder on a local server at port 8000. Close the server and
watcher windows to stop development. The launcher uses Python and the existing
TypeScript, Less, and chokidar packages in the parent folder's `node_modules`.
Less sources are in `resources\css\less`; compiled styles remain in
`resources\css`.

Shared images and glyphs are served from the parent folder. jQuery and Google
Analytics are loaded from external services.
