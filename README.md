# IU Campus Lost and Found

## Run locally

Install Node.js 22.13 or newer, then run:

```sh
$env:ADMIN_PASSWORD = "choose-a-password-at-least-12-characters"
npm start
```

Open [http://localhost:3000](http://localhost:3000). The server creates and seeds
`data/lost-and-found.sqlite` the first time it starts. Items and claims are stored
there instead of in browser storage. Keep the server running while using the app.
Set a private administrator password of at least 12 characters in the terminal
before starting the server; do not put it in project files or share it. The admin
login lasts up to eight hours or until the server restarts.
On the first launch, existing browser-saved reports and claims for this same
origin are imported once. Browser storage from another host or port is isolated
by the browser and cannot be imported automatically.

This local setup is intended for development on one computer; other users cannot
share the database unless the app and database are deployed on a server.

ADMIN_PASSWORD = admin1227252
