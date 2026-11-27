MINI ROCK ID OFFLINE TEST

Upload the contents of this folder to an HTTPS static website, keeping the testimages folder alongside rocktest.html and sw.js.
Open that HTTPS address on iPhone in Safari, add it to the Home Screen, open the installed app, then tap Download for offline use. Wait for Ready offline. Test in airplane mode with Wi-Fi off, closing and reopening the app. All five images must display.

Opening rocktest.html from Files tests local file access only. It cannot install the service worker. A ZIP alone is not an iOS web app installer.

Desktop local preview: python3 -m http.server 8766 --bind 127.0.0.1
Then open http://localhost:8766/rocktest.html (localhost only applies to the same computer).

Images are separate .webp files, not embedded. This package has not yet passed testing on a physical iPhone.
