# Retro Games

Retro Games is a Virtual Desktop app for the browser-playable games of the Internet Archive
(archive.org): MS-DOS, the Internet Arcade, the Console Living Room, Commodore 64, Amiga, Apple II,
ZX Spectrum and Windows 3.x — about 72,500 titles when the index was last checked; the number follows the current state of archive.org.
You search them, keep favorites, see what you played last, and play a game in a desktop window. A curated Hall of
Fame of 46 classics is the start page. The browser is drawn as an arcade hall (see [The hall](#the-hall)).

## How it works

- **Index:** on first use AuraGo downloads the list of playable games from archive.org's search API
  (about a dozen requests, one second apart) into `<data_dir>/retrogames/retrogames.db`
  (`directories.data_dir`) and searches it locally. Each platform refreshes itself when its list is older
  than seven days and the app or the agent tool is used; after a failed automatic refresh AuraGo waits an
  hour before it tries again. "Update index" (in the service panel at the bottom of the side panel) refreshes everything at once. A platform is replaced
  in one step, and an empty answer from archive.org (or one with less than half of the known games) keeps the
  old list. Nothing is downloaded while Retro Games is off.
- **Playing:** a game starts as soon as you open it. AuraGo serves a small player page of its own that runs
  archive.org's emulators (Emularity: DOSBox, MAME, VICE, SAE and others) and loads the game files from
  archive.org; the picture is always scaled to fit the window. The first start of an arcade or console game
  can take up to 40 seconds while the emulator downloads. Click into the screen to play with the keyboard;
  click outside to release it. The 🔊/🔇 key on the control panel switches the game's sound; the choice is
  remembered in this browser. If the browser blocks sound, the game shows "Click for sound" — one click into
  the screen turns it on. In-game saves are not kept between sessions. If a game freezes after it started,
  press the restart key (⟲) on the control panel.
- **Doesn't start:** not every archived title runs. Mark such a game with ⚠ (the broken key on the game's control panel,
  or "Mark as not starting" in the context menu of a game card). It then no longer shows up in search results
  — in the app and for the agent — and appears in the Hall of Fame, Recently played and Favorites with a grey
  picture and a warning badge. The "Doesn't start" view lists all marked games; "It starts after all" (context
  menu, or the broken key again on the game screen) undoes the mark.
- **Lists:** Recently played shows your last 50 games; the database keeps the 200 most recently played games with their play counts. Favorites and "Doesn't start" hold up to 500 games
  each (a full list answers "This list is full (500 games). Remove some first."). A favorite that archive.org no longer lists stays in your
  list and its cabinet shows a paper note, "No longer on archive.org". While a list loads, the app shows unlit
  cabinets or a thin progress line; a failed list offers "Try again". While the Virtual Desktop is read-only,
  favorites, marks and "Update index" are refused (the app says that the desktop is read-only) and starts are
  not recorded. With Retro Games switched off, the hall is unlit and its controls are inactive.
- **Agent:** with "Let the agent search and start games" on, the agent's `retro_games` tool searches the
  index. It opens a game in the app only when the Virtual Desktop also allows agent control; otherwise it
  names the game and you start it yourself.

## The hall

The browser is drawn as an arcade hall at night. Light comes from the signs and the cabinets; the rest is dark.

- **Sign:** a lit sign across the top with the logo and, when the index is not empty, an LED counter for the
  index size (for example `072591 GAMES`). The ♪ key in the sign turns the hall sounds on or off.
- **Navigation:** the views are neon signs. Each view has its own colour.
- **Filters:** platforms and, for consoles, their sub-systems are lit push-buttons. A lit button is the active
  filter.
- **Service panel:** at the bottom of the side panel. It shows the index status and "Update index".
- **Games:** each game is a small arcade cabinet in its platform colour. A marquee above the screen shows the
  title, the screen shows the cover picture (or the platform's glyph when there is none), and a control deck
  with the favorite button sits below. A cabinet lights up when the pointer or the keyboard is on it. On touch
  screens the "Play" sign on the screen is always shown.
- **Hall of Fame:** at the top, an attract monitor shows one Hall of Fame game. It moves on to the next game
  every 8 seconds. It stops while the pointer or the keyboard focus is on it, while the page is hidden and while
  a game runs. With reduced motion or desktop animations off it does not move by itself. The big button starts
  the shown game; the ▸▸ button shows the next one.
- **Floor:** a carpet strip under the list with "INSERT COIN" and a static "CREDIT 00" counter.
- **Loading and empty lists:** while a list loads, the cabinets are unlit. An empty list shows a message on a
  green phosphor screen; a failed list shows an amber one with "Try again".
- **Narrow window:** when the app container is narrower than 720 px (the query reads the container, not the browser window) the sign has no LED counter and the floor strip is hidden.

## The cabinet

A game opens in a cabinet instead of the list.

- **Marquee:** a green EXIT sign ("Back to the arcade") on the left, the game title and its platform and year in
  the middle, and a "CREDIT 01" counter on the right.
- **Screen:** the game is shown behind smoked glass. In a wide window the sides of the bezel show printed art
  with the platform's glyph and the release year. The art only shows when there is room for it.
- **Control panel:** a joystick ornament and six round keys with captions: Favorite, Broken, Sound, restart,
  fullscreen and archive.org. Favorite, Broken and Sound are toggles; their lit key shows the state. The
  instruction plate next to the keys lists the controls of the platform.
- **Start:** every start, including a restart, plays a short power-on effect on the screen.

## Control sprites

The round buttons and the joysticks are pictures from two sprite sheets in `ui/img/retro-games/`
(`keys.webp` and `stick.webp`), not drawn in CSS.

- **Buttons:** each button comes in 11 colours, one per key or platform. Each colour has three pictures:
  released with the lamp on, pressed with the lamp on, and released with the lamp off. The lamp-off picture
  shows that a toggle is off or that an item is not selected. A press shows the pressed picture and moves the
  symbol on the button 2 px down; the button stays in place.
- **Joysticks:** the lever has five positions, from 25 degrees left to 25 degrees right. The cabinet joystick
  swings through them once when the game starts and when you hover over it. The lever on a game card moves once
  when you hover over or focus the card. Both stop with reduced motion and when desktop animations are off.
  The cabinet joystick is hidden in narrow windows.
- **Rebuilding:** the art is generated from raw masters in `assets/retro-games-art/`. Run
  `python scripts/build_retro_games_sprites.py` (needs Pillow) to rebuild both sheets; the script's docstring
  describes the layout.

## Hall sounds

The hall has short, quiet arcade tones, for example a coin sound when a game starts and a short blip when you
change a filter. The tones are made in the browser; no audio files are loaded.

- They follow the Virtual Desktop sound setting. With desktop sounds off there is no sound and the ♪ key is
  hidden.
- The ♪ key in the sign mutes the hall tones. The choice is remembered in this browser.
- They are separate from the game's own sound and its 🔊/🔇 key.

## Settings

Config → Apps & workspaces → Virtual Desktop → Retro Games:

```yaml
retro_games:
  enabled: true        # show the app and allow the index download
  agent_access: true   # allow the retro_games agent tool
```

The toggles are called **Enable Retro Games** and **Let the agent search and start games**. **Check index**
reports how many games the index holds, that it is being built or that it will be built on first use;
it never starts the download itself. Both settings are on by default. The Virtual Desktop must be
enabled for the app.

## Privacy and rights

- AuraGo talks only to `archive.org` (search API over HTTPS, no redirects, no private addresses).
  Thumbnails, the emulators and the game files load directly from archive.org in your browser, so
  archive.org sees your IP address while you browse and play.
- The player page runs archive.org's emulator code in an isolated sandbox: it has no access to AuraGo's
  cookies, storage, pages or API and may only connect to archive.org hosts.
- AuraGo does not download, host or redistribute game files; the player loads them from archive.org.
  Availability on archive.org does not mean you may redistribute a game.
- If SQLite reports the index file as corrupt, AuraGo moves it aside (`retrogames.db.corrupt-<UTC time as
  YYYYMMDD-HHMMSS>`, with its `-wal` and `-shm` files) and builds a new one; favorites and history start empty
  in that case. Other open errors never move the file.
- **Backups:** favorites, history and "Doesn't start" marks live in `retrogames.db` together with the game
  index, so AuraGo backups include that file (a consistent snapshot whose size follows the current index,
  roughly 30 MB with a full index). If the file cannot be read, the backup fails with an error and no
  backup is created (HTTP 500).

## Related

- Tool parameters: [Internal tools — `retro_games`](manuals/en/22-internal-tools.md).
- HTTP contract of the app: [Desktop HTTP and SDK contract](desktop-api.md#retro-games-apidesktopretro-games).
