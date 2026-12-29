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

## Deploy to Netlify

This project includes a Netlify Function API backed by Netlify Blobs. Netlify
does not run the local SQLite server, and its function filesystem is temporary,
so SQLite is only used for local development.

1. Deploy this project to Netlify with the repository root as the base directory.
2. In **Site configuration → Environment variables**, add:
   - `ADMIN_PASSWORD`: 12 digit password
   - `ADMIN_SESSION_SECRET`: a separate random secret of at least 32 characters.
3. Trigger a new deploy so the function receives the variables.

Do not put either secret in this repository. If a password was previously
written into a project file, replace it with a new one before deploying.
