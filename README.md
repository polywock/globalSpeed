# Global Speed

Universal speed control for video and audio.

![Edge users](https://img.shields.io/badge/Edge%20users-5.9M%2B-blue)
![Chrome users](https://img.shields.io/chrome-web-store/users/jpbjcnkcffbooppibceonlgknpkniiff?label=Chrome%20users)
![Firefox users](https://img.shields.io/amo/users/global-speed?label=Firefox%20users)

## Install the [Edge](https://microsoftedge.microsoft.com/addons/detail/mjhlabbcmjflkpjknnicihkfnmbdfced), [Firefox](https://addons.mozilla.org/firefox/addon/global-speed/), or [Chrome](https://chrome.google.com/webstore/detail/global-speed-youtube-netf/jpbjcnkcffbooppibceonlgknpkniiff) extension.

<img src="https://github.com/polywock/globalSpeed/blob/master/screenshot.png?raw=true" width="600">

### Speed Control

- Set the speed once and forget: it automatically applies to all video and audio
- Define URL rules to auto-apply your favorite speeds on specific sites
- Compatible with YouTube, Netflix, Spotify, podcast sites, and more

### Media Hotkeys

- Conveniently change speed through customizable shortcuts
- Rewind/forward, frame-by-frame analysis, volume up/down and more
- Support for multiple trigger modes, including context menu and global shortcuts; control background music or PiP videos while using another app

### Filters & Effects

- Netflix movie too dark? Brighten it and dial in the contrast
- Video too quiet? Boost volume up to 600%
- Listen to songs or shows in a new way with pitch shift
- Optionally assign hotkeys to toggle filters and effects on the fly  
  _Audio Effects [Chromium Only]_

## Audio effects (Chromium)

Use the main Pitch slider for whole-tab playback.

At the top of the speaker panel, use **Mono** to merge the channels or
**Split** to adjust the left and right channels separately.

The speaker panel offers Equalizer, Voice changer, Volume leveler, Reverb,
Lo-fi, Stereo and Delay. Filter presets are under Equalizer. Stereo combines
pan and width. In split mode Stereo runs once on the combined output. Volume
leveler raises quiet passages and lowers loud ones. Set Strength to zero to
turn it off. Lo-fi offers Lo-fi, Radio and 8-bit with a shared Mix control.

Choose **Other effects → Reverse audio → Create** for a single card at the
end of the list. Press and hold to record the combined output, then release
to play it backwards. Press again to stop playback early.

### Voice changer

In the speaker panel, choose **Other effects → Voice changer → Create**.
Start with Robot for exaggerated pitch steps or Hard tune for singing. Try
Monster, Chipmunk, Alien and Choir on speech. The card's pitch slider follows
one voice and leaves its vowel resonances in place. Voice size changes those
resonances separately. Use the main Pitch control for full songs.

The extension processes tab audio locally, with about 35 ms of additional
delay per active voice card. It cannot separate a singer from backing music.

## Build

1. `npm install` to install required dependencies.
1. `npm run dev` build unpacked version.
1. Load the unpacked folder
   1. Chrome: open extensions page, enable dev mode, load unpacked.
   1. Edge: open extensions page, load unpacked.

### Bundled audio modules (Chromium)

The modified SoundTouchJS
0.1.30 processor in `staticCh/sound-touch-processor.js` runs locally and
ships as readable source under LGPL-2.1-or-later. It combines stereo overlap
search and resampling in one rolling buffer. To replace or modify the module,
edit the file, rebuild, and reload the unpacked extension. The license is in
`staticCh/SoundTouch-LICENSE.txt`.

The bundled module in `staticCh/intone.wasm` builds from the sibling Intone
repository. See `../intone/web/README.md` for rebuild and test instructions.
