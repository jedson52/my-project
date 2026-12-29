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

## Use it on your phone

1. On your computer, press **Use on phone** and scan the code. Both devices need the same Wi-Fi.
2. Your phone warns that the connection isn't private, because the page comes from your own computer. On iPhone: Show Details, then visit this website. On Android: Advanced, then Proceed.
3. If your computer asks whether Node.js may accept connections, allow it.

Your computer does the heavy work, so keep it awake with Reel Studio running. Reels sync between the two. **Turn off phone access** disconnects every phone. On iPhone the preview ignores volume settings; the exported reel is right.

## Film yourself

Pick a format, edit its script, then press **Record**. The script scrolls while you talk and the visuals appear in front of you, or above you in a split screen. Afterwards the app trims the ends, adds subtitles and moves each visual to the moment you said its line. Only the camera is recorded, so you can still change every visual. **Use camera app** films with your phone's own camera for the best quality.

## Use an avatar instead of your face

1. Open **Avatar** and pick a character: Sol, Remy, Noor or Kit. Change the hair, skin, outfit, beard and glasses to make it yours.
2. Press **Record your voice**, or drop in a voice memo. Your camera stays off.
3. The avatar speaks your recording, subtitles are added and each visual moves to its line. When a visual appears, the avatar moves to the lower half.

New reels start with the character you used last. Lip movement comes from the sound itself, on your computer, so it costs nothing per reel and works in any language.

## Make a reel

1. **Formats**: open a format (Nobody shows you how, Cost of waiting, This vs that, Three steps, Budget breakdown, Myth check) or start blank.
2. **Media**: record yourself, or drop in a talking clip and press **Footage**. Add b-roll clips, photos and music the same way.
3. **Subtitles**: press **Transcribe footage**, fix any words, pick a style. If you read the format's script, its visuals move to the moment you said each line. **Cut pauses** removes silences and keeps everything in sync.
4. **Suggestions**: adds graphics for figures you mention, and b-roll where the screen sits still.
5. **Reel check**: covers the hook, pacing, Instagram's button areas, promise-like wording and the disclaimer.
6. **Export reel**.

Keys: Space plays, S splits, Delete removes, arrow keys step one frame (Shift: one second), Ctrl or Cmd + Z undoes.

## Change the theme

Press **Theme** at the top (on a phone: **My reels**, then **Theme**) and pick Studio, Ocean, Vault, Sunset, Daylight or Linen. This changes only the app's own colors, and each device remembers its choice. A reel's colors are under **Reel settings**.

## Good to know

- Everything stays in `reel-studio/data`. Nothing is uploaded to the internet. The first transcription downloads a 103 MB English speech model from GitHub.
- The checks are editing rules of thumb. They don't predict views.
- The figures in the formats are examples. Check rates and claims before you post.

## For developers

`npm test` runs the logic and server tests. There is no build step: `public/js/compositor.js` draws every frame for both preview and export, `public/js/graphics.js` holds the infographics, `public/js/avatar.js` draws the presenter from the mouth data made in `server/mouth.js`, and `server/` handles files, speech and encoding. Settings: `PORT`, `PHONE_PORT`, `REEL_DATA`, `FFMPEG_PATH`.
