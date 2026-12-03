AUDIOFORGE - NETLIFY DEPLOYMENT

1. Extract this ZIP.
2. Upload the CONTENTS of the AudioForge-Netlify folder to the root of your Netlify site.
   index.html and _redirects must be at the site root.
3. Open the HTTPS Netlify site in Chrome. Do not open the HTML using file://.
4. Select an MP4 file, choose MP3, and press Convert audio.

This build uses the official @ffmpeg/ffmpeg 0.12.10 ESM package and
@ffmpeg/core 0.12.10 UMD core. Netlify same-origin redirects serve the
FFmpeg files. The core JS and WASM URLs are passed directly to FFmpeg
instead of being wrapped as Blob URLs, avoiding mobile worker/core import
and relative WASM path problems.

The first conversion downloads the FFmpeg WebAssembly core (about 32 MB).
Conversion runs locally in the browser; no file is uploaded to a server.
Large files may exceed available memory on some phones.

If an error still appears, copy the full error text shown in the conversion
status panel. This build also checks the Core HTTP response before loading.
