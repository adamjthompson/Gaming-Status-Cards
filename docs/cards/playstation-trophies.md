# PlayStation Trophies

A single player's lifetime Bronze/Silver/Gold/Platinum trophy totals, shown as four columns of large trophy icons with each tier's count below it. *Requires **Full Game Library Scan** to be enabled for PlayStation — the card shows a friendly notice instead if that data source isn't available for the selected player.*

![PlayStation Trophies card showing a player's bronze, silver, gold, and platinum trophies](../images/trophies.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the row.
* **Player:** A single player dropdown (this card always shows exactly one player at a time).
* **Background:** A backdrop behind the row of four columns — **None (Transparent)**, **Black**, or **White**.
* **Show Tier Labels:** Toggle the "Bronze"/"Silver"/"Gold"/"Platinum" text under each icon.
* **Show Total Available:** Toggle the "of Y" total-possible line under each earned count.
* **Show Active Game Trophies:** When selected, shows trophy counts for whatever PlayStation game this player is *currently* playing instead of their full library totals. Falls back to the full-library totals whenever no PlayStation game is currently active, or the active game hasn't been resolved by a library scan yet. Off by default.
* **Show Game Title** *(only shown when Show Active Game Trophies is selected)*: Adds a centered line below the trophies naming the active game — its specific console too, if known (e.g. "Ratchet & Clank (PS3)"). On by default.
* **Show Active Game Artwork** *(only shown when Show Active Game Trophies is selected)*: Displays the active game's hero art as a blurred, slightly darkened background behind the whole card. Off by default.
* **Trophy Images:** **Official Trophy Images** (default — tries PSN's own official trophy image per tier, falling back to a `mdi:trophy` icon tinted to approximate that tier's real-world color if the image fails to load) or **Icons Only** (always use the tinted icon, never attempt to load an image).

![The PlayStation Trophies card's visual editor](../images/editor-playstation-trophies.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-playstation-trophies-card
title: PlayStation Trophies
single_entity: " " # A single player's master sensor ID
background: none # Options: none (transparent), black, white
show_labels: true # Set to false to hide the Bronze/Silver/Gold/Platinum label under each icon
show_total: true # Set to false to hide the "of Y" total-possible line under each count
show_active_game: false # Set to true to show the currently-played PlayStation game's trophies instead of library totals
show_game_title: true # show_active_game only. Names the active game below the trophies
show_active_artwork: false # show_active_game only. Blurred hero-art background of the active game
image_style: official # Options: official (try PSN's own image, fall back to a tinted icon), icons (icon only, never attempt an image)
```
