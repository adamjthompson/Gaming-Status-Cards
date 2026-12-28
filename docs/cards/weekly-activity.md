# Weekly Activity

A native SVG stacked bar chart showing gaming hours by day over the past week, or by week, month, or year over a [longer window](../features/time-windows.md), stacked by player, game, or platform. It can also count achievements instead of hours.

**Stacked by Player**

![Weekly Activity card showing a bar for each day of the week, stacked by player](../images/weekly-player.png)

**Stacked by Game**

![Weekly Activity card showing a bar for each day of the week, stacked by game](../images/weekly-game.png)

**A Year, with the Range Picker and Arrows**

![Weekly Activity card showing a bar for each month of the year, with range buttons and arrows](../images/weekly-year.png)

**Trophies by Tier**

![Weekly Activity card showing PlayStation trophies for each month, stacked by tier](../images/weekly-achievements.png)

## Options

All of these are in the card's visual editor.

* **Chart Title:** Optional title displayed above the chart.
* **Show:** **Playtime** (default) or **Achievements**, which counts unlocks instead of hours. *Achievements need Gaming Status 2026.12.14 or later.* See [Showing Achievements](../features/showing-achievements.md).
* **Stack By:** **Player** (each player's own hours, stacked) or **Game** (hours aggregated across all selected players, broken down by individual game title). With **Show** set to **Achievements**, also **Platform** and **Trophy Tier (PlayStation Only)**.
* **Time Window:** Choose the time period to display, for everyone who views the dashboard: **Week**, **Month**, **Year**, or **All Time**. See [Time Windows](../features/time-windows.md).
* **Rolling:** On for the past 7 days, 4 weeks, or 12 months. Off to start on Sunday, the 1st of the month, or January 1. On by default.
* **Range Picker:** Show **Week**, **Month**, **Year**, and **All** buttons on the card, so anyone can switch without editing the dashboard. Off by default.
* **Period Arrows:** Show arrows for going back to earlier weeks, months, or years. Off by default.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players.
* **Max Games to Display** *(Stack By: Game only)*: Ranks games by total hours across all selected players and shows the top N titles (default: 6, max: 20).
* **Color Palette:** **Vivid** (default), **Material**, **Muted**, **Soft**, or **Custom Colors**. Colors are assigned to players (or games) in order and cycle if there are more than the palette's 10 colors.
* **Custom Colors** *(Color Palette: Custom only)*: A comma-separated list of CSS colors (e.g., `#ffbe0b, rgb(251, 86, 7), blue`). Older configs that set `custom_colors` without a `color_palette` are treated as Custom automatically.
* **Legend:** Toggle the legend below the chart on or off. Hiding it reclaims the legend area and gives the chart more vertical space. Defaults to on.
* **Exclusions** *(Stack By: Player only)*: When enabled, players with no hours in the selected time window are excluded from both the chart and the legend. Useful for squads where not everyone plays every week. Defaults to off.
* **Display Gamertags** *(Stack By: Player only)*: Appends each player's real account name (gamertag) to their label in the legend. Off by default.
* **Show Friends' Names** *(Stack By: Player only)*: Labels a friend's player as "Sam (Alex)" in the legend. Off by default. See [Friends' Players](../features/friends-players.md).

![The Weekly Activity card's visual editor](../images/editor-weekly-activity.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-weekly-activity-card
title: Weekly Activity
show: playtime # Options: playtime, achievements
stack_by: player # Options: player, game; also platform and tier when show is 'achievements'
window: week # Options: week, month, year, all
rolling: true # true for the past 7 days, 4 weeks, or 12 months; false to start on Sunday, the 1st, or January 1
show_window_picker: false # Set to true to show Week, Month, Year, and All buttons on the card
show_period_arrows: false # Set to true to show arrows for earlier weeks, months, or years
mode: all # Options: all, single, selected
single_entity: " " # A single sensor ID (used when mode is 'single')
selected_entities: " " # Comma-separated player names or entity IDs (used when mode is 'selected')
max_games: 6 # Number of top games to display (stack_by: game only)
color_palette: vivid # Options: vivid (default), material, muted, soft, custom
custom_colors: " " # Comma-separated colors -- only used when color_palette is 'custom'
show_legend: true # Set to false to hide the legend and give more space to the chart
hide_empty: false # Set to true to exclude players with no hours in the selected window (stack_by: player only)
show_gamertags: false # Append each player's real account name (gamertag) to their legend label (stack_by: player only)
show_friend_names: false # Label a friend's player (shared through Gaming Status Server) as "Sam (Alex)" in the legend (stack_by: player only)
```
