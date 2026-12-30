# Projects and collaboration

Choose **Projects** in the editor header. A project has a name, a design, a version history and its own discussion. When you close it, the editor returns to your personal workspace.

## Start a project

1. Choose **This device** or **Cloud**. The standard static build supports local projects. The live build adds cloud libraries.
2. Optionally create a folder. Choose **New project**, enter a name and select **Current design** or **Starter palette**. Choose **Create project**.
3. Make an edit and watch the save status below the title. Use **Projects** to search by name, filter by folder, or open another design. The pencil beside an entry lets you rename, move or delete it.

A library holds up to 80 projects and 40 folders. Empty a folder before deleting it. Deleting a project permanently removes its versions, feedback and share links. Other copies are independent.

**This device** stores projects in IndexedDB for this browser profile and site. Local versions include resized website uploads and your generator and preview choices. Clearing site data removes them. Sessions and recent palettes use separate storage.

**Cloud** saves the palette, website, preset artwork, gradient and website theme. Resized uploads, their descriptions, pending generator inputs and personal analysis settings stay on your device. To share a local design, choose **Share project → Save cloud copy**. The cloud copy begins at version 1 with no comments. Future edits are independent of the original.

## Connect another device

On a trusted device open **Projects → Cloud → Sync devices → Show private link**. Keep a copy in a safe place. Open it in the other browser and choose **Connect library**. Each browser connects to one cloud library at a time. Back up the previous library link before switching.

**Anyone with the private library link has owner access to every project in it.** There is no account sign-in or email recovery. Losing the link and every connected browser means losing access. To remove the library from this browser, close the cloud project, show the private link, then choose **Disconnect library** and confirm. This keeps the library online and leaves the link valid.

## Invite a collaborator

Open a cloud project and choose **Share project**. Create a link for the role you want. A new tab opened from that link joins only this project. Send the full link from **Copy link**. The editor clears the access token from the address bar after opening it.

| Role | What the link allows |
| --- | --- |
| Viewer | Preview the website and palette, read open and resolved comments |
| Commenter | Viewer access, plus starting threads and replying |
| Editor | Commenter access, plus editing the design, reviewing history, naming versions, resolving and reopening feedback |
| Owner | Full library access, including moving or deleting projects, managing links, removing discussions, unpinning versions and restoring designs |

There is one active invitation per role and project. **Revoke** disconnects everyone using that link and blocks future requests with it. Create a fresh link to invite a smaller group. Revocation cannot recall content someone has already seen or copied. The online count represents connected tabs. Display names are editable labels. Use the pencil beside your name to choose how your edits appear.

## Review and restore

- Open **Comments** and choose an area or a swatch. A swatch comment records the original hex value and version. If the design changes while you type, review the new version before posting. Replies stay attached to the original thread.
- Open **History**, enter a name and choose **Save version** to pin a milestone. Each project keeps up to 40 versions, including up to 12 named versions. When history fills up, the oldest unpinned version expires.
- Choose a version to preview it. The owner can choose **Restore version** to create a new current version. The discussion stays intact. Restoring an older design leaves later versions available under the same retention rules.

Independent edits merge automatically, including changes to different swatches. If edits overlap, **Use latest** loads the saved design. **Keep my design** saves your entire design over the current one as a new version. **Save a copy** keeps your edits as a separate local project.

If a connection drops, keep the tab open and use **Retry sync** once connected. The editor also retries automatically and tries to keep a pending draft for that tab. Browser storage limits can prevent recovery. Save a local copy if you need to close the tab before the cloud save completes.

## Run and verify locally

```sh
npm ci
npm run dev:live
```

Open `http://127.0.0.1:8787/`. Wrangler runs the Worker and its SQLite-backed `ProjectSpace` Durable Objects locally. Use separate browser profiles to try the private library and invitation flows. Local simulator links work on the machine running the simulator.

Run `npm run dev` for the browser-only version. The Vite and Wrangler ports have separate browser storage. For the automated checks, install Chromium with `npx playwright install chromium` and run `npm run test:projects`. The suite builds the live frontend, starts a local Worker on port 8796 and runs the model, library and multi-browser collaboration tests. Set `PROJECT_TEST_PORT` to choose another free port. Run other frontend build and browser suites separately because they share the same output directory.

The Worker handles same-origin requests under `/api/projects/`. It checks permissions and revision numbers before writing to storage. Each cloud library has a separate Durable Object. The server stores digests of access tokens. WebSockets carry presence and change notices after authentication. The editor fetches the latest authorized project state when notified.

The existing Live Preview service remains independent. The v2 migration adds the project class and retains the v1 room class. Each project has its own live preview session. Opening another project pauses updates to the previous preview.
