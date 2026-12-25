# Reel Studio

A video editor for finance reels that runs on your own computer. It exports 1080 × 1920 MP4s ready to upload to Instagram.

## Start it

You need [Node.js](https://nodejs.org) 20.11 or newer.

```
cd reel-studio
npm install
npm start
```

Then open http://localhost:4400 in Chrome, Edge, Safari or Firefox. If you have [ffmpeg](https://ffmpeg.org) installed the app uses it; otherwise it uses the copy that `npm install` adds.

## Make a reel

1. **Formats**: open a format (Nobody shows you how, Cost of waiting, This vs that, Three steps, Budget breakdown, Myth check) or start blank.
2. **Media**: drop in your talking clip and press **Footage**. Add b-roll clips, photos and music the same way.
3. **Subtitles**: press **Transcribe footage**, fix any words, pick a style. **Cut pauses** removes silences and keeps everything in sync.
4. **Suggestions**: adds graphics for figures you mention, and b-roll where the screen sits still.
5. **Reel check**: covers the hook, pacing, Instagram's button areas, promise-like wording and the disclaimer.
6. **Export reel**.

Keys: Space plays, S splits, Delete removes, arrow keys step one frame (Shift: one second), Ctrl or Cmd + Z undoes.

## Good to know

- Everything stays in `reel-studio/data`. Nothing is uploaded. The first transcription downloads a 103 MB English speech model from GitHub.
- The checks are editing rules of thumb. They don't predict views.
- The figures in the formats are examples. Check rates and claims before you post.

## For developers

`npm test` runs the logic and server tests. There is no build step: `public/js/compositor.js` draws every frame for both preview and export, `public/js/graphics.js` holds the infographics, and `server/` handles files, speech and encoding. Settings: `PORT`, `REEL_DATA`, `FFMPEG_PATH`.
