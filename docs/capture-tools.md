# Capture tools → Loupe canvas

Loupe has its own canvas and annotation tools. This doc covers another path: you capture and annotate a
screenshot in a **desktop** tool (outside the browser) and send it straight onto Loupe's canvas.

Loupe does not ship a capture tool. It has one endpoint that takes an image, and any capture tool can send to
it. Because nothing is bundled, the tools' licenses (Flameshot is GPL-3.0) don't apply to Loupe.

The examples below use `${PORT:-3002}`: the API port of `npm run dev`, which is `3002` unless you set `PORT`
in `.env` or on the command line. With `npm start` the port is `3001`, or the one you pass to `--port`.

## The endpoint

`POST http://localhost:${PORT:-3002}/api/canvas/ingest` sends the image to every open Loupe tab, where it
lands on the canvas in a new slot. **Nothing is written to disk** until you create the bead.

It accepts:

- a **raw image body** (`Content-Type: image/*` or `application/octet-stream`). `curl --data-binary` with no
  `Content-Type` header also works, as long as the bytes are a PNG, JPEG, GIF or WebP;
- **JSON** `{ "data": "<base64 or data: URL>" }`.

A raw body can be up to 25 MB. The reply is `{ "ok": true, "bytes": N }`, or `400` when there is no image.

Source: `server/src/routes/canvas.ts` → `broadcastCanvasImage()` (`server/src/services/sse-hub.ts`) → client
event `loupe:canvas-image` → `App.addScreenshotSlot`.

## Clipboard (no setup)

Capture and annotate in any tool → **copy to the clipboard** → focus Loupe → **`Ctrl+V`**. Loupe puts the
image on the canvas. No endpoint, no config.

## Flameshot (Linux / X11)

[Flameshot](https://flameshot.org/) works best on Linux. Bind one key to send the annotated capture to Loupe:

```bash
flameshot gui --raw | curl --data-binary @- "http://localhost:${PORT:-3002}/api/canvas/ingest"
```

Select a region, annotate it with Flameshot's tools, and it lands on Loupe's canvas. On Windows and WSL
Flameshot is awkward to run (it is X11-first); use WinShot or the clipboard there.

License: GPL-3.0. Loupe only calls it from your shell; it is not bundled.

## WinShot (Windows)

[WinShot](https://github.com/mrgoonie/winshot) is a Windows screenshot tool with annotation (Wails: Go plus
React/TypeScript). License: BSD-3-Clause. It runs on Windows 10 and later; macOS and Linux are on its roadmap.

WinShot does not document a way to run a command after a capture. Two ways to get its image into Loupe:

- copy it (`Ctrl+C` in WinShot's editor), then paste it into Loupe with `Ctrl+V`;
- save it with Quick Save (`Ctrl+S`, to `%USERPROFILE%\Pictures\WinShot` by default) and send the file:

  ```bash
  curl --data-binary @"<captured.png>" -H "Content-Type: image/png" "http://localhost:${PORT:-3002}/api/canvas/ingest"
  ```

## Any other tool

Any tool that can write the capture to stdout or to a file can send it:

```bash
your-capture-tool --output - | curl --data-binary @- "http://localhost:${PORT:-3002}/api/canvas/ingest"
# or, from a saved file:
curl --data-binary @"/path/shot.png" -H "Content-Type: image/png" "http://localhost:${PORT:-3002}/api/canvas/ingest"
```

## Notes

- Each image is added in a new canvas slot. It never replaces work already on the canvas.
- Loupe must be **open in a browser** to receive the image: it is pushed to the open tabs only.
