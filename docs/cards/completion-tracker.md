# Completion Tracker

A single player's 100%-complete or near-complete games, shown as a slideshow, a scrollable grid, or a ranked bar list. Filter picks which set of games; Display Mode picks how they're shown. *Requires **Full Game Library Scan** to be enabled for at least one platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

**100% Complete, as a Grid**

![Completion Tracker card showing a grid of covers of completed games](../images/completion-grid.png)

**Near Completion, as a Ranked List**

![Completion Tracker card showing games ranked by how close they are to completion](../images/completion-near.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the card.
* **Player:** A single player dropdown.
* **Filter:** **100% Complete** (100% of achievements/trophies earned) or **Near Completion** (highest percentage first, excluding anything already at 100%).
* **Platforms:** Select Steam, Xbox, PlayStation, or any mix of them. **Epic Games**, **Ubisoft**, and **GOG** are offered too once the player has a library from that store. Only games from the selected platforms are included.
* **Exclude PlayStation Games Without Platinum Trophies** *(Filter: 100% Complete only, shown when PlayStation is selected above):* Some PlayStation titles (e.g. Journey) have no platinum trophy at all, so 100% completion is achievable without earning one. Select this to only show 100%-complete PlayStation games that actually have a platinum trophy. Off by default.
* **Exclude Games Inactive For** *(Filter: Near Completion only):* **Never (Show All)** (default) or 1–12 months. Based on each game's last recorded activity: Xbox uses its last-played timestamp, while PlayStation and Steam use their last-achievement/trophy-earned timestamp instead (neither API exposes a separate "last played" signal). *(Note: for PlayStation and Steam specifically, this means a game you're actively stuck on without earning anything new could still get excluded.)* A game with no recorded activity at all is never excluded.
* **Max Games to Display:** How many games to show at most (1–50). Select **Apply** to confirm the value.
* **Display Mode:** **Grid** (a responsive grid of artwork), **Slideshow** (one game crossfading into the next, using the same CSS-animated crossfade as the Slideshow card), or **Ranked List** *(Filter: Near Completion only — Ranked List isn't offered under 100% Complete, since sorting by percentage is meaningless when everything shown is already at 100%)*.
* **Artwork** *(Grid/Slideshow only):* Which image to show per game — **Cover/Grid (Vertical Portrait)** (default), **Hero (Horizontal Landscape)**, **Logo (Transparent Title)**, or **Icon (Small Square)**. Falls back to Cover, then Hero, if the selected type wasn't captured for a given game. **Logo and Icon aren't offered when Display Mode is Slideshow** — their transparent backgrounds can look broken crossfading over whatever's behind them — the field resets to Cover if you switch a saved Logo/Icon config to Slideshow.
* **Grid Columns** / **Rows Before Scrolling** *(Grid mode only):* 1–4 images per row; how many rows show before the grid scrolls instead of growing taller (default: 3, max: 20).
* **Time Per Slide** / **Transition Fade Time** *(Slideshow mode only):* Seconds each game's artwork is shown, and seconds spent crossfading into the next one.
* **Scroll After (Entries)** *(Ranked List only):* How many rows show before the list scrolls instead of growing taller (default: 10, max: 50).
* **Bar Color** *(Ranked List only):* **Platform Colors** (default — each bar tinted by that game's own platform: Steam blue, Xbox green, PlayStation blue), or the same named palettes (Vivid, Material, Muted, Soft) and Custom Colors option available on the Leaderboard/Weekly Activity/Platforms cards.
* **Game Details Artwork** *(Grid/Ranked List only)*: The artwork in the pop-up that opens when you select a game: **Cover Art** (default), **Logo Art**, or **None**. See [Game Details](../features/game-details.md).

In Grid mode, hovering an image shows a tooltip with the game's title (and platform, if more than one platform is selected) — matching the same tooltip style used elsewhere in this bundle. Slideshow mode shows artwork only, with no title or tooltip — a hover tooltip isn't technically possible there, since every slide occupies the same on-screen position and only differs by which one is currently faded in.

![The Completion Tracker card's visual editor](../images/editor-completion-tracker.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-completion-tracker-card
title: Completion Tracker
single_entity: " " # A single player's master sensor ID
filter: complete # Options: complete (100% Complete), near (Near Completion)
show_platform_steam: true # Set any of these to false to exclude that platform's games
show_platform_xbox: true
show_platform_playstation: true
show_platform_epic: true
show_platform_ubisoft: true
show_platform_gog: true
exclude_playstation_no_platinum: false # filter: complete only
exclude_inactive_months: 0 # filter: near only. Options: 0 (never exclude, default), 1-12 -- PlayStation/Steam use last trophy/achievement-earned time; games with no recorded activity are never excluded
max_games: 12 # Number of games to display (max 50)
display_mode: grid # Options: grid, slideshow, list (list -- Ranked List -- is only offered when filter is 'near')
artwork_mode: cover # Grid/Slideshow only. Options: cover, hero, logo, icon (logo/icon are only valid when display_mode is 'grid')
grid_columns: 3 # Grid mode only. Options: 1, 2, 3, 4
grid_max_rows: 3 # Grid mode only. Rows before the grid scrolls (editor: 1-20)
time_per_slide: 5 # Slideshow mode only. Seconds per slide
transition_time: 1 # Slideshow mode only. Crossfade duration in seconds
scroll_after: 10 # List mode only. Number of rows before the list scrolls (editor: 1-50)
color_palette: platform # List mode only. Options: platform (default, per-game platform color), vivid, material, muted, soft, custom
custom_colors: "" # List mode only. Comma-separated hex colors (used when color_palette is 'custom')
details_artwork: cover # Artwork in the game details pop-up. Options: cover, logo, none
```
