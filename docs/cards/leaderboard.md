# Leaderboard

A dependency-free native CSS bar chart that ranks your squad across a variety of gaming metrics.

**Most Played Hours**

![Leaderboard card showing players ranked by hours](../images/leaderboard-hours.png)

**Top Games**

![Leaderboard card showing games ranked by hours](../images/leaderboard-games.png)

**Longest Gaming Session**

![Leaderboard card showing players ranked by their longest session](../images/leaderboard-longest.png)

**Most Different Games**

![Leaderboard card showing players ranked by the number of games they played](../images/leaderboard-variety.png)

**Achievements**

![Leaderboard card showing players ranked by achievements unlocked](../images/leaderboard-achievements.png)

## Options

All of these are in the card's visual editor.

* **Leaderboard Metric:** Choose what stat to rank players by:
    * **Most Played Hours (Weekly)** - who logged the most time this week.
    * **Longest Gaming Session** - who had the single longest unbroken session.
    * **Most Different Games Played** - who has the broadest taste.
    * **Top Players: Achievements** - who unlocked the most achievements and trophies. It counts dated unlocks in the [play history](https://adamjthompson.github.io/Gaming-Status/reference/play-history/), so it needs **Enable Achievement/Trophy Tracking** and Gaming Status 2026.12.14 or later. On the public page, it needs a Gaming Status release newer than 2026.12.14. Friends' players aren't included. See [Showing Achievements](../features/showing-achievements.md).
    * **Top Games: Hours Per Game (Aggregate)** - ranks games instead of players, showing which titles consumed the most time across your whole squad this week.
    * **All-Time Total Hours** — ranks players by their entire lifetime tracked playtime, not just the current window.
    * **All-Time Session Count** - ranks players by how many completed sessions they've logged, ever.
    * **Top Games: All-Time Hours Per Game (Aggregate)** - like the weekly version, but ranks games by lifetime hours across your whole squad.
    * **Steam Games: Total Playtime** - a per-game breakdown of lifetime Steam playtime, sourced from Steam's own official playtime data (requires **Full Game Library Scan** to be enabled for Steam). Works with all three Player Filter modes just like the other Top Games metrics — a game more than one selected player has played combines into one total bar. A player without Full Game Library Scan enabled for Steam simply contributes nothing; if none of the selected players have any data, the card shows "No playtime totals available" instead of a chart.
* **Time Window:** Choose the time period to display, for everyone who views the dashboard: **Week**, **Month**, **Year**, or **All Time**. See [Time Windows](../features/time-windows.md). Automatically hidden when an All-Time metric or **Steam Games: Total Playtime** is selected, since neither is scoped to a window.
* **Trophy Tier** *(Top Players: Achievements only)*: **All Achievements and Trophies** (default), or only PlayStation trophies of one tier: **Bronze**, **Silver**, **Gold**, or **Platinum**.
* **Rolling:** On for the past 7 days, 4 weeks, or 12 months. Off to start on Sunday, the 1st of the month, or January 1. On by default.
* **Range Picker:** Show **Week**, **Month**, **Year**, and **All** buttons on the card, so anyone can switch without editing the dashboard. Off by default.
* **Period Arrows:** Show arrows for going back to earlier weeks, months, or years. Off by default.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players.
* **Items to Display (Rows):** Set how many ranked entries are shown (default: 3, max: 20).
* **Color Palette:** **Vivid** (default), **Material**, **Muted**, **Soft**, or **Custom Colors**. Colors are assigned to rows in order and cycle if there are more than the palette's 10 colors.
* **Custom Colors** *(Color Palette: Custom only)*: A comma-separated list of CSS colors (e.g., `#ffbe0b, rgb(251, 86, 7), blue`). Older configs that set `custom_colors` without a `color_palette` are treated as Custom automatically.
* **Display Gamertags** *(player-ranking metrics only)*: Appends each player's real account name (gamertag) next to their name. Off by default; has no effect on the Top Games metrics, which rank games rather than players.
* **Show Friends' Names:** Shows the friend's name after the friends icon on a friend's player. Off by default; has no effect on the Top Games metrics. See [Friends' Players](../features/friends-players.md).
* **Game Details Artwork** *(metrics that show games)*: The artwork in the pop-up that opens when you select a game: **Cover Art** (default), **Logo Art**, or **None**. See [Game Details](../features/game-details.md).

![The Leaderboard card's visual editor](../images/editor-leaderboard.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-leaderboard-card
title: Gaming Leaderboard
metric: hours # Options: hours, longest, games, achievements, game_hours, all_time_hours, all_time_sessions, all_time_top_games, steam_total_playtime
window: week # Options: week, month, year, all
rolling: true # true for the past 7 days, 4 weeks, or 12 months; false to start on Sunday, the 1st, or January 1
show_window_picker: false # Set to true to show Week, Month, Year, and All buttons on the card
show_period_arrows: false # Set to true to show arrows for earlier weeks, months, or years
trophy_tier: "" # metric: achievements only. Options: "" (everything), bronze, silver, gold, platinum
mode: all # Options: all, single, selected
single_entity: " " # A single sensor ID (used when mode is 'single')
selected_entities: " " # Comma-separated player names or entity IDs (used when mode is 'selected')
max_players: 3 # Number of ranked rows to display
color_palette: vivid # Options: vivid (default), material, muted, soft, custom
custom_colors: " " # Comma-separated colors -- only used when color_palette is 'custom'
show_gamertags: false # Append each player's real account name (gamertag) next to their name -- player-ranking metrics only
show_friend_names: false # A friend's player (shared through Gaming Status Server) always has a small friends icon after their name; true also shows the friend's name
details_artwork: cover # Artwork in the game details pop-up. Options: cover, logo, none
```
