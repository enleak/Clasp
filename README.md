# Clasp

A menu bar clipboard manager for Apple Silicon Macs. Search recent text, images and Finder file references from the menu bar. Pin items to the top and reuse them with a shortcut.

**[Download Clasp for Mac ↓](https://github.com/enleak/Clasp/releases/latest/download/Clasp-macOS-arm64.dmg)** · Apple Silicon (M-series) · macOS 13 or later · [Release notes and checksum](https://github.com/enleak/Clasp/releases/latest)

## Install

1. Open the downloaded disk image and drag **Clasp** into **Applications**.
2. Eject the disk image and open **Clasp** from Applications.
3. Click **Start Clipboard History**, then press **⌘⇧V** to open the picker.

**First launch** — This build is ad hoc signed and has no Apple notarization. If macOS says it cannot verify the developer, first confirm you downloaded Clasp from this repository. If you trust the app, open **System Settings → Privacy & Security → Open Anyway** after the blocked launch. [Apple’s guidance](https://support.apple.com/en-us/102445)

## First run

If macOS asks, allow paste access to capture new copies. Use **⌘⇧V** or the paperclip in the menu bar. Use **Keyboard shortcuts** in Settings to change the picker, pause and paste queue shortcuts. Capture starts paused unless you enable **Start history when Clasp opens** in the ••• menu.

For screenshots, enable **Copy** in Shottr and turn off **Save** and **Show**. Use Shottr’s capture menu or its own assigned shortcuts. Clasp reads the clipboard and does not take screenshots.

| Action | Control |
| --- | --- |
| Search or filter | Type or choose All, Text, Images, Files or Pinned |
| Navigate | ↑ and ↓ |
| Copy | Return, click, ⌘1–9 or the pinned letter shown |
| Paste directly | ⌥Return, ⌥click or ⌥1–9 |
| Paste plain text | Add ⇧ to direct paste |
| Preview | Right-click, ⌘Return or Space with an empty search |
| Pin or unpin | ⌥P or the star |
| Remove | ⌥Delete or × |
| Clear unpinned | Clear recent twice or ⌥⌘Delete |
| Clear everything including pins | ⇧⌥⌘Delete |
| Pause or resume | Pause button or ⌥click the menu bar icon |
| Skip one copy | Settings or ⇧⌥click the menu bar icon |
| Dismiss | Esc |

The normal workflow is Return, then ⌘V in the destination. Direct paste is optional and needs macOS Accessibility permission for Clasp. It checks the previous app and clipboard change count before sending ⌘V. Check the destination field yourself. The ••• menu also offers launch at login, history limits, paste on selection and an ignore list for foreground apps.

## Organize your history

- Choose **Smart** search for ranked substring and fuzzy matches, **Contains** for a literal substring or **Prefix** for matches at the beginning. Searches ignore case and accents.
- Switch filters with Control-Tab and jump to the first or last result with Home or End.
- Pin a row with ⌥P, then use ⌘Return to open the preview and give the pin a name. The label is searchable and leaves the original content intact.
- Use ⌘, to open settings. Choose which content types to capture, adjust the history size and sort by last copy, first copy or frequency.

## Work with clips

- Open **•••** on a row or press ⌘Return. Use **Copy** or **Paste** for a one-time change. **Save edit** replaces a text clip with plain text. Try ⇧⌘E to jump to the editor.
- **Transform** changes case, tidies whitespace, removes common tracking parameters and creates Markdown links. Enable **Show developer tools** for JSON validation and formatting, Base64, URL encoding, Unix timestamps, indicator extraction and defanging. Review the output before using it.
- ⌘click individual rows or ⇧click a range. ⇧Space toggles selection and ⇧↑/↓ extends it. Join text in selection order, assign a collection, delete in bulk or queue items. Use ⇧⌘J once per queued item in the destination, or open Clasp and click **Next**. Direct paste requires Accessibility. The queue ends when you quit or switch sessions.
- **Filter** lists collections and source apps. Combine searches like `app:"Google Chrome" last:2h type:link`, `in:Work is:pinned` or `is:qr`. Source labels and icons depend on the foreground app at capture time.
- Apple Vision reads text and QR codes locally in new images. Search the results or copy them from the preview. QR contents never open automatically. **Capture** lets you disable recognition or scan older images explicitly.

## Privacy and limits

Use **Start private session** for separate temporary history. Leaving discards those entries and restores the previous capture state. Copies still reach the macOS clipboard. Under **Privacy**, clear unpinned entries from the last hour or day, expire them automatically, or adjust the default filters for common password managers, passcodes and likely secrets. These filters can miss secrets, including those in images, and skip ordinary numbers. Pauses can be indefinite or last 5, 15 or 30 minutes.


Clasp checks for changes every 350 ms while active. It skips preexisting copies, changes made while paused, and formats marked concealed, transient, autogenerated or password-related. Rapid copies can be missed. The foreground app is only a heuristic for the source. **Unmarked secrets can enter history.** Pause before copying sensitive content. Clearing history does not erase the system clipboard.

History and pins live in memory by default. Optional **Remember history on this Mac** stores history locally using Electron safeStorage and the macOS Keychain. Turning it off removes the app’s history file. Settings are stored separately. There is no account, sync or analytics. Only manual or opt-in update checks and downloads contact GitHub. Clipboard contents stay on the Mac. This is not a secure vault.

The default limit is 80 items, with a 64 MiB payload budget. Clasp evicts the oldest unpinned entries first. Text over 262,144 UTF-16 units and images over 24 MiB input or 32 megapixels are skipped. Clasp supports plain text, accompanying RTF under 1 MiB, PNG, JPEG, TIFF and local file URLs. Image copies become PNG. File references can break when the original moves.

## Build and test

Run from a clean checkout on an Apple Silicon Mac. Install Apple’s Command Line Tools for Swift. The first build needs internet access. No npm install is needed.

```sh
bash build.sh
ELECTRON_RUN_AS_NODE=1 dist/Clasp.app/Contents/MacOS/Clasp --test test/*.test.js
dist/Clasp.app/Contents/MacOS/Clasp --self-test
```

The build verifies pinned Electron and Koffi archive digests, generates icons and signs the app ad hoc. The build is not Apple-notarized. The smoke test uses synthetic examples and an isolated named pasteboard. It leaves the general clipboard alone. Test direct paste in a blank document with harmless text before relying on it. Quit older copies before replacing the app.

## Implementation

Electron provides the window and menu bar. Koffi calls AppKit from the main process. A sandboxed renderer receives history entries and image thumbnails through a narrow IPC bridge. Clipboard text is rendered with text nodes. Generated binaries and dependencies are excluded from version control.

## Local preferences

With Clasp stopped, run its executable with `--preferences` to report the history limit, encrypted storage status, login registration and automatic capture setting. The report excludes clipboard contents. Add `--history-limit=500`, `--remember-history` and/or `--launch-at-login` to configure these options. Launching at login does not automatically start capturing. Choose **Start history when Clasp opens** separately if desired. Count and memory limits both apply.


## Package a release

Maintainers can build the drag-and-drop disk image from a clean checkout on Apple Silicon with Python 3 and the macOS command line tools. Use a virtual environment outside the app bundle.

```sh
python3 -m venv .build/packaging
.build/packaging/bin/python -m pip install dmgbuild==2.0.0
PYTHON=.build/packaging/bin/python bash packaging/release.sh
```

The script tests the app, builds the DMG and SHA-256 file in `dist/`, then mounts the DMG and checks a copy of the app before release.

## Updates

Open **Settings → Updates** to check manually or opt into daily checks while running. The app asks before downloading and restarting. Install in a writable Applications folder. Clasp verifies a release-specific Ed25519 signature before mounting the image and checks the app version and code signature before swapping. It retains the previous app in a hidden update folder for recovery. This project signature is independent of Apple notarization.

For official releases run `node packaging/sign.cjs` after packaging and publish the DMG, checksum and signature together. Keep the matching private key off-repository. Independent builds can use the packaging script without that key.
