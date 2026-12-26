# The browser version is standalone, not served from the desktop app

SightKick also runs as a static web app, for any device with a current Chromium browser. It downloads Songs straight from Enchor and keeps them, with their Player data, in the browser's own storage, so the drummer can practice with no internet and without the desktop app. It is a second build target in this repo that shares the renderer with the desktop app. The price is that each browser and the desktop app have their own Library and Player data, and nothing syncs them.

## Considered Options

- **Serving the browser version from the desktop app over the home network**: rejected. It would share one Library and one set of Edited Drum parts, but the computer running the desktop app would have to be on, and there would be a server to run and secure.

## Consequences

- It depends on Enchor allowing cross-origin requests to its search API and its song files. If that stops, the browser version needs a proxy.
- Clearing the browser's site data erases the Player data, so the browser version needs to export and import it as a file.
