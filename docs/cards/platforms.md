# Platforms

A native SVG stacked bar chart for visualizing platform usage across your squad: Xbox, PlayStation, PC, and Nintendo. Nintendo only appears when there's Nintendo playtime in the time window. PC launchers, such as Steam and Epic Games, can each have their own part of the bar.

![Platforms card showing one bar split between platforms, with hours for each](../images/platforms.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the chart.
* **Time Window:** Choose the time period to display, for everyone who views the dashboard: **Week**, **Month**, **Year**, or **All Time**. See [Time Windows](../features/time-windows.md).
* **Rolling:** On for the past 7 days, 4 weeks, or 12 months. Off to start on Sunday, the 1st of the month, or January 1. On by default.
* **Range Picker:** Show **Week**, **Month**, **Year**, and **All** buttons on the card, so anyone can switch without editing the dashboard. Off by default.
* **Period Arrows:** Show arrows for going back to earlier weeks, months, or years. Off by default.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players. For a friend's player, the current week only counts their 20 most recent sessions.
* **PC Launchers to Show Separately:** Select the launchers that get their own part of the bar, such as **Steam**, **Epic Games**, or **Battle.net**. The list has the launchers your players have used. Time on the others stays together as **Other PC**. A launcher only appears when it has playtime in the time window. None are selected by default, which shows all of them as **PC**. **Month**, **Year**, **All Time**, and earlier weeks need Gaming Status 2026.12.17 or later; before that, they show all PC time as **PC**. On **All Time**, Gaming Status Agent time from before the play history began is in **Other PC**, because its launcher wasn't saved.
* **Color Palette:** **Platform Colors (Default)** (native Xbox green, PlayStation blue, PC teal, Nintendo red, and each launcher's own color), one of the named presets (Vivid, Material, Muted, Soft), or **Custom Colors** for a manually entered comma-separated list.
* **Custom Colors** *(Color Palette: Custom only)*: A comma-separated list of CSS colors, in order: Xbox, PlayStation, PC, and optionally Nintendo, then the launchers in the order you selected them. Without a fourth color, Nintendo uses Nintendo red, and launchers without one use their own colors.
* **Legend:** Toggle the platform legend below the bar on or off. The legend automatically wraps to multiple rows on narrow screens. Defaults to on.
* **Total:** Toggle the grand total playtime line below the legend on or off. Defaults to on.

![The Platforms card's visual editor](../images/editor-platforms.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-donut-card
title: Platform Split
window: week # Options: week, month, year, all
rolling: true # true for the past 7 days, 4 weeks, or 12 months; false to start on Sunday, the 1st, or January 1
show_window_picker: false # Set to true to show Week, Month, Year, and All buttons on the card
show_period_arrows: false # Set to true to show arrows for earlier weeks, months, or years
mode: all # Options: all, single, selected
single_entity: " " # A single sensor ID (used when mode is 'single')
selected_entities: " " # Comma-separated player names or entity IDs (used when mode is 'selected')
launchers: [] # PC launchers to show separately, such as [Steam, Epic Games]
color_palette: platform # Options: platform, vivid, material, muted, soft, custom
custom_colors: " " # Override the default colors (Xbox, PlayStation, PC, optional Nintendo, then any launchers) -- only used when color_palette is 'custom'
show_legend: true # Set to false to hide the platform legend; legend wraps automatically on narrow screens when shown
show_total: true # Set to false to hide the grand total playtime line
```
