# Composer for Mac

Install [Vite+](https://viteplus.dev/guide/) and [Xcode 26 or newer](https://developer.apple.com/xcode/). Open Xcode once to finish setup. The speech helper needs the macOS 26 SDK or newer. The build looks for Xcode in Applications if your command line tools are older.

```sh
git clone https://github.com/dreamweaver-inc/composer.git
cd composer
vp install --frozen-lockfile
vp run composer install
```

The last command builds for this Mac, verifies the app and puts it in Applications. It keeps the previous Composer in `release/previous.*`. To make a copy under `release/composer` without installing it, use `vp run composer build`.

**Quit T3 Code before opening Composer.** The two apps use the same local profile and server home. A newer server can upgrade the database. Back up your profile before switching. macOS may ask for Keychain access.

The local app works without a Dreamweaver account. For T3 Connect, supply the public client settings in [the environment example](../../.env.example) in your own `.env` before building. Keep that file out of Git.

## Updates

Quit Composer. In a clean checkout on the `composer` branch, run

```sh
vp run composer update
```

This fast-forwards to the latest published Composer commit, installs the locked dependencies and replaces the local app. It stops if your branch has diverged. A local build uses this command for updates. Signed release builds use the Composer release feed on GitHub.

### Custom frontend builds on macOS

For a custom frontend, start from a clean checkout of the published branch you trust. Use an HTTPS GitHub origin, Git and npm. The first build installs its own tools.

```sh
bash scripts/composer.sh frontend
```

In **View → Use Custom Frontend…**, select `~/Library/Application Support/Composer Frontends/Current` and choose **Trust and Use**. This gives builds from that branch access to Composer, including conversations and command execution.

The sidebar shows a read-only build label. For example, `v261221.0139-k` means December 21, 2026 at 1:39 AM PT, built by K. Set `COMPOSER_BUILD_ORIGIN` to the builder’s initial or use the local account’s first letter. Hover for the full revision. To refresh from the configured branch, run `bash "$HOME/Library/Application Support/Composer Frontends/Updater/update.sh"`. The updater skips unchanged revisions and stops on a divergent branch or a changed T3 release.

The same folder contains `Previous` for rollback after an update and `Updater/update.log` for diagnostics. If the first build fails after setup, retry with `bash "$HOME/Library/Application Support/Composer Frontends/Updater/update.sh"`. You can return to the bundled frontend from the View menu.

## Moving through threads

When the right panel fits beside the chat, it and Thread details keep their open or closed state across chats and workspaces. The Linear board shows linked teams across connected environments. Files, terminals and browser tabs stay with their own chat.

Use ⌘Enter from the composer, conversation or sidebar to send and open the next unsent draft, then the first unread thread when there are no other drafts. With an empty composer the same shortcut advances without sending anything. A new chat shows zero context until the provider reports usage. When there are no unread threads, repeat it to walk through idle agents. Adjust **Settings → Appearance → Agent flash duration** to change how long the destination appears. Set the slider to zero to turn it off.

The shortcuts for more and less effort stop at the highest and lowest levels. To use Control with plus and minus, add `ctrl+=` and `ctrl++` for **Composer: Increase Effort**, and `ctrl+-` for **Composer: Decrease Effort**, in **Settings → Keybindings**. They're saved on the server Composer connects to first, so a new frontend keeps them.

Shift and Control with plus or minus change the model, walking your favorites in the order the model menu lists them and starting over past either end. Star a model in that menu to add it. Favorites that can't be used are skipped.

Each agent takes one line in the sidebar. A name that doesn't fit ends in an ellipsis, and resting the pointer on it shows the whole name.

Right-click the sidebar and choose **New folder** to keep agents together. Drag agents in, out or into another order, or right-click one and choose **Move to folder**. Folders start below the list, just above the bottom of the sidebar, where nothing moves them. Drag one by its name to put it anywhere else: on top, between two agents, or back below. A folder in the list keeps its spot and the agents move around it. Opened below the list, folders take up to half the sidebar and scroll. Agents in a folder hold their places while they run. Click a folder to close it to one line of faces, and click a face to open that agent. When an agent finishes or asks something, both it and its folder carry the bar until you have opened everything waiting. ⌘Enter reaches agents in a closed folder too. A settled agent returns to its folder when you reopen it. Folders are saved in this window's local storage, so other devices don't show them.

⌘N and **New thread** open the new-chat page at once and never ask for a project first. The page takes the project of the chat you're viewing. With no chat open, or one without a project, no project is selected, and you can pick one on the page.

Settling a thread plays a sound, which starts as you press the check, before you let go. Pick another, or turn it off, in **Settings → General → Settle sound**. Drop, Home, Bowl and Glass climb in pitch as you settle several in a row.

Choose **Settings → Appearance → Character style → Quarry** for grayscale machined parts, or **Marble** for classical stone that bends, pours and comes apart. Each keeps its own assignments, so switching back restores the previous characters. **Enable legacy shapes** temporarily overrides the style with the original sixteen characters.

While an agent works its painted character travels to the right without stopping, in a way that suits its shape: legs walk, rims roll, shells clap, boats sail. They blink and look around as they go. Each one has its own entry in `characterGaits.ts`, built from the parts in `characterGait.ts`. The entries hold coordinates from the sheet, so check them if the art changes. The loops are drawn in a worker the first time a character works, so no motion assets ship for the painted styles. Quarry and Marble play prerendered loops from `apps/web/src/assets/quarry-motion` and `marble-motion`. After changing a painted sheet, run `node scripts/generate-character-metrics.ts` so the eyes stay in place. With reduced motion turned on, working characters hold still beside two small marks.

The context and usage bars start neutral, turn amber as capacity runs low and turn red near the limit. The line on Usage shows even consumption up to the next reset. Running ahead of that line can also trigger a warning.

## Sketchpad

Click the pencil beside the paperclip or press **⌘J** on Mac to open or close Sketchpad. It shares the bottom drawer with Terminal. Drag its top edge to resize it. Switching tabs keeps your shell running.

Choose **Open in browser** beside **Add to chat** for a full tab in your default browser. The drawing and undo history follow you. Keep Composer running. You can switch chats while you draw. To attach the drawing, switch back to its original chat. Close the tab, choose **Return to drawer** or press **⌘J** in the original chat to bring the drawing back.

On a trackpad, drag with two fingers to pan and pinch to zoom, with any tool. With a mouse, scroll or drag empty space to pan, and hold **⌘** while scrolling to zoom. Hold **Shift** or **⌘** and drag to select blocks. Choose **Pen** to draw with one of six colors and three pen widths. Hold Space and drag to pan while drawing. Click the zoom percentage to bring the drawing back into view.

With the sketchpad focused, **⌘Z** steps back to a pause, corner or bend. Long sweeps unwind in sections. **⇧⌘Z** restores a section. Use Ctrl in place of ⌘ on Windows or Linux. Clearing the drawing is also undoable.

Choose **Outline** to type a diagram. Each line creates a block. **Tab** moves it a column to the right and links it to its parent. Use **Shift+Tab** to move back. Put a short description after a spaced hyphen. An arrow can refer to any existing block by name without changing the layout.

```text
Input
  Filter - Remove empty records
    Preview -> Input
    Archive
```

Choose **Done** to work on the canvas. Double-click a block to edit its name and description. Click a socket to grow a branch, or drag to a block to add a wire. Double-click a wire or its label, or select the wire and press **F2**, to name the data it carries. **Enter** saves, **Escape** cancels, and saving a blank field clears the label. Agents can set the same text with the optional `label` on each arrow in `draw_block_diagram`. Drag a wire segment sideways to move it while keeping both ends connected. **Arrange** orders branches to reduce crossings and resets manual wire adjustments. **⌘Z** undoes either action. Select several blocks and choose **Group** to give them a shared frame.

Agents draw with `draw_block_diagram` and get back a picture of the drawing, laid out and painted by the same code as the canvas, so they can check it before you see it. Their newest drawing is in Sketchpad however you open it, and appears by itself when Sketchpad is already open. A drawing under the same title replaces the last one in its place. Another title goes beside it. **Open in Sketchpad** in the chat brings a drawing into view.

For a rough diagram, draw closed boxes and lines between them, then choose **Convert**. Handwriting inside a box stays attached as ink until you type a name. Unmatched strokes stay on the canvas. One undo restores the sketch.

Press **Enter** on the canvas or choose **Add to chat** to attach the whole drawing to your draft, including anything outside the current view. The grid stays out of the image. Review the draft and send it when ready. Each chat keeps a separate editable sketch in this window’s session. Attach it before closing the window if you want to keep a copy.

### The drawing tool

`draw_block_diagram` is a local MCP server, installed once on each machine that runs agents. The picture needs a graphics library beside the script. Without it, the drawing still reaches Sketchpad and the agent is told it hasn't seen the layout. Sessions that are already running keep the version they started with.

```sh
(cd scripts && vp run sketchpad:build)
mkdir -p "$HOME/.local/share/composer-sketchpad"
cp .t3/sketchpad.cjs "$HOME/.local/share/composer-sketchpad/"
(cd "$HOME/.local/share/composer-sketchpad" && npm install @napi-rs/canvas@1.0.13)
```

Register it as `composer_sketchpad` with the command `node` and the script's absolute path.

### Browser tabs for a custom Mac frontend

The web app uses a same-origin tab. On Mac, the desktop app and browser use separate storage. Install the on-demand bridge once per custom frontend folder with Node 22 or newer and the repo dependencies installed. Substitute your active frontend directory if it differs.

```sh
(cd scripts && vp run sketchpad:browser)
python3 scripts/composer-sketchpad-browser.py "$(command -v node)" "$HOME/Library/Application Support/Composer Frontends/Current" .t3/sketchpad-browser.cjs
```

The per-user LaunchAgent listens on `127.0.0.1:43127`. It serves the drawing page and passes messages between a pair of sockets per sketch. It stores no drawings. The helper exits when idle. To remove it, close any open drawing tabs and run `python3 scripts/composer-sketchpad-browser.py remove`.

## Linear board (experimental)

Connect Linear and link your team to a project under **Settings → Source control & issues → Issue trackers**. In the right panel, choose **+ → Linear board**. Use the regular right panel toggle to close or reopen it. Use **Mine** to filter by assignee, search by title or ID, and select a status to jump to its column. Open a card to follow its link to Linear. The board is read-only. Use Linear to edit issues, move them between columns or comment. **Load more** brings in older issues when counts end in a plus. Drag the left edge to resize the panel. Composer remembers that width separately across projects.

## Updating the fork

`composer` is our default branch. `main` is the original fork point. The [release record](../../.composer-upstream) pins a stable T3 tag and its commit. Use [GitHub CLI](https://cli.github.com/) to check for new releases.

```sh
vp run composer status
vp run composer sync
```

Sync fetches the latest stable tag from the original repository, checks its ancestry and stages a merge for review. It runs the checks against that release. If there is a conflict, resolve it, update the release record as printed, stage your changes and run `vp install --frozen-lockfile` followed by `vp run composer verify`. To cancel a pending merge, use `git merge --abort`.

Review the diff, build the Mac app, then commit and push to `origin composer`. The sync command never publishes. Leave upstream deployment workflows disabled on this fork.

[Development guide](00_development.md) · [T3 documentation](https://github.com/pingdotgg/t3code/tree/main/docs)
