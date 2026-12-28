# Year Calendar

A year of days, shaded by hours played or achievements unlocked. Point at a day for its hours and top game, or select it to list its sessions below. On narrow cards, the year splits into rows of months so the squares stay big enough to tap. *Requires Gaming Status 2026.12.14 or later, which reads it from its permanent [play history](https://adamjthompson.github.io/Gaming-Status/reference/play-history/).*

**Hours**

![Year Calendar card showing a year of days shaded by hours, with one day's sessions listed](../images/calendar-hours.png)

**Colored by Platform**

![Year Calendar card showing a year of days in the color of the platform played most](../images/calendar-platform.png)

**Achievements**

![Year Calendar card showing a year of days shaded by achievements, with one day's unlocks listed](../images/calendar-achievements.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the calendar.
* **Show:** **Playtime** (default) or **Achievements**. With achievements, days are shaded by the number of unlocks (1, 3, 6, or 10 and up), and selecting a day lists them. *Achievements need Gaming Status 2026.12.14 or later.* See [Showing Achievements](../features/showing-achievements.md).
* **Trophy Tier Badges** *(Show: Achievements only)*: Show a bronze, silver, gold, or platinum trophy after each PlayStation trophy's name. On by default.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players, combined into one calendar.
* **Player Picker:** Show a list on the card for picking one of its players, or **All**. A viewer's choice changes only their own screen, and resets when the page is reloaded. Off by default, and not offered for a single player.
* **Rolling:** On for the past 12 months, including this one. Off to start on January 1. Off by default.
* **Period Arrows:** Show arrows for going back to earlier years. On by default, but not shown on the public page.
* **Summary:** Show the total time, days played, longest streak, and busiest day. On by default.
* **Color By:** What a day's color stands for. The shade always shows the hours: any play, 1, 2, or 4 hours and up.
    * **Hours** (default) - one color for every day.
    * **Platform**, **Game**, or **Player** - each day takes the color of the platform or game played most, or the player who played most, that day. Point at a name in the legend to fade the other days, or select it to keep them faded.
* **Color** *(Color By: Hours only)*: A CSS color, such as `#38B000`. Uses your theme's main color if empty.
* **Color Palette** *(Color By: Platform, Game, or Player)*: **Vivid**, **Material**, **Muted**, **Soft**, or **Custom Colors**. Platform also has **Platform Colors** (its default), and Game has **Game Artwork Colors**, which cover only recently played games.
* **Games With Their Own Color** *(Color By: Game only)*: How many of the year's most played games get a color (default: 6, max: 10). Other games are gray.

On the [public page](https://adamjthompson.github.io/Gaming-Status/configuration/public-page/), selecting a day lists its games and hours, but not when they were played. Friends' players have no play history on your Home Assistant, so they aren't included.

![The Year Calendar card's visual editor](../images/editor-year-calendar.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-calendar-card
title: Year in Games
mode: all # Options: all, single, selected
single_entity: " " # A single sensor ID (used when mode is 'single')
selected_entities: " " # Comma-separated player names or entity IDs (used when mode is 'selected')
show_player_picker: false # Set to true to show a list for picking one player or all of them
rolling: false # true for the past 12 months; false to start on January 1
show_period_arrows: true # Set to false to hide the arrows for earlier years
show_summary: true # Set to false to hide the total, days played, longest streak, and busiest day
show: playtime # Options: playtime, achievements
show_tier_badges: true # Trophy tier after each PlayStation trophy's name -- only used when show is 'achievements'
color_by: hours # Options: hours, platform, game, player
color: " " # Any CSS color; blank uses the theme's main color -- only used when color_by is 'hours'
color_palette: vivid # Options: vivid, material, muted, soft, custom, native (platform colors or game artwork colors) -- not used when color_by is 'hours'
custom_colors: " " # Comma-separated colors -- only used when color_palette is 'custom'
max_games: 6 # Games that get their own color -- only used when color_by is 'game'
```
