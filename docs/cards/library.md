# Library

A scrollable, artwork-and-stats browser of a single player's full game library for one platform at a time. *Requires **Full Game Library Scan** to be enabled for the selected platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

![Library card showing a player's Steam games with covers and achievement counts](../images/library.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the list.
* **Player:** A single player dropdown.
* **Platforms:** Steam, Xbox, PlayStation, Epic Games, Ubisoft, and/or GOG — select which to include. With more than one enabled, icon tabs appear so you can switch between them live (each game row's available stat fields depend on whichever tab is currently active). Epic Games is offered once a player has an Epic library sensor (an Epic account set in Gaming Status), Ubisoft once a player has a Ubisoft library sensor (sent by Gaming Status Agent), and GOG once a player has a GOG library sensor (a GOG profile set in Gaming Status); each tab only appears when that player's library actually has games on it. The Epic library lists the games on the player's public Epic profile (those with at least one Epic achievement unlocked); the Ubisoft library lists the games with achievement data on the player's gaming PC; the GOG library lists the games on the player's public GOG profile that were played through GOG Galaxy.
* **Exclude Games With Zero Completion:** Hide games with no progress at all (off by default — shows everything).
* **Show Search Box:** Adds a search field next to the platform tabs, or below them when the card is too narrow for both (off by default), that filters the current tab's list live as you type a partial title — it doesn't require opening the editor, and switching tabs keeps whatever you've typed.
* **Sort By:** **Title (A-Z)** (default), **Completion %** (highest first), or **Recently Played**. "Recently Played" uses Xbox's true last-played time, but PlayStation/Steam's last-achievement-earned time, since that's the only recency signal those platforms' library data provides. Ubisoft uses each game's last unlock and GOG its true last-played time. Epic's library data has no recency signal, so Epic games keep their library order.
* **Artwork:** Same **Cover/Grid (Vertical Portrait)** (default) / **Hero (Horizontal Landscape)** / **Logo (Transparent Title)** / **Icon (Small Square)** options as the Completion Tracker card's Grid/Slideshow modes (Logo/Icon remain available here, since this card is a static list, not a crossfading slideshow). Cover/Logo/Icon display to the left of each game's data, boxed to a fixed size with square corners; Hero displays above it instead, scaled to the row's full width at its own natural aspect ratio, since a wide banner doesn't suit a narrow side thumbnail.
* **Scroll After (Entries):** How many games show before the list scrolls instead of growing taller (default: 4, 1–50).
* **Show Total:** Toggle a "`N` games" count above the list.
* **Fields to Display:** Title, Completion Percentage, and either **Trophy Counts** (PlayStation — four lines, one per tier: "Bronze: X / Y", etc.) or **Achievement Count** (Steam/Xbox — one "X / Y" line), whichever applies to the selected platform.
* **Game Details Artwork:** The artwork in the pop-up that opens when you select a game: **Cover Art** (default), **Logo Art**, or **None**. See [Game Details](../features/game-details.md).

![The Library card's visual editor](../images/editor-library.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-library-card
title: Library
single_entity: " " # A single player's master sensor ID
show_platform_steam: true # Independently toggle which platforms to include -- tabs appear when more than one is enabled
show_platform_xbox: true
show_platform_playstation: true
show_platform_epic: true # The Epic tab only appears when the player's library has Epic games
show_platform_ubisoft: true # Likewise for Ubisoft
show_platform_gog: true # And for GOG
exclude_zero_completion: false # Set to true to hide games with no progress at all
show_search: false # Set to true to add a live title-search field next to the platform tabs
sort_by: title # Options: title, completion, recent
artwork_mode: cover # Options: cover, hero, logo, icon (all four remain available -- this card is a static list, not a slideshow)
scroll_after: 4 # Number of entries before the list scrolls (editor: 1-50)
show_total: true # Set to false to hide the "N games" count above the list
show_field_title: true
show_field_percent: true
show_field_counts: true # Trophy Counts (PlayStation) or Achievement Count (Steam/Xbox/Epic/Ubisoft/GOG), depending on the active tab
details_artwork: cover # Artwork in the game details pop-up. Options: cover, logo, none
```
