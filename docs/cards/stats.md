# Stats

A configurable, two-column summary of a single player's completion/trophy/achievement stats. *Requires **Full Game Library Scan** to be enabled for at least one platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

![Stats card showing a player's completion stats, grouped by platform](../images/stats.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the grid.
* **Player:** A single player dropdown.
* **Platforms:** Select or deselect Steam, Xbox, PlayStation, Epic Games, Ubisoft, and GOG (only platforms with a library sensor are listed). Deselecting a platform removes its contribution from every stat below, not just the platform-specific ones.
* **Stats to Display:** Independently toggle any of:
    * **All selected platforms:** Games Tracked, Average Completion, Total Achievements, and Games Completed (games with every achievement earned).
    * **Xbox:** Total Gamerscore and Xbox Achievements.
    * **PlayStation:** Total Trophies and Platinum/Gold/Silver/Bronze Trophies.
    * **Steam:** Steam Achievements and Total Steam Hours.
    * **Epic Games:** Epic Achievements and Epic XP.
    * **GOG:** GOG Achievements and Total GOG Hours.
    * **Ubisoft:** Ubisoft Achievements.

    **Show group headings** (off by default) adds a heading above each group (General, Xbox, PlayStation, Steam, Epic Games, GOG, Ubisoft). A group with no visible stats gets no heading.

    Each shows as "earned / total" where a total naturally exists (all except Games Tracked, Average Completion, Games Completed, and the hours). A platform's own stats are hidden when that platform is deselected or the player has no games on it, so the card never shows "0 / 0" for a platform the player doesn't use. Total Achievements counts PlayStation trophies as achievements. A GOG game whose achievement page hasn't been read yet is left out of the achievement counts.

![The Stats card's visual editor](../images/editor-stats.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-stats-card
title: Stats
single_entity: " " # A single player's master sensor ID
show_platform_steam: true # Set any of these to false to exclude that platform from every stat below (and hide its own stats)
show_platform_xbox: true
show_platform_playstation: true
show_platform_epic: true
show_platform_ubisoft: true
show_platform_gog: true
show_group_headings: false # Adds General / Xbox / PlayStation / Steam / Epic Games / GOG / Ubisoft headings above each group of stats
show_stat_games_tracked: true # Set any of these to false to hide that stat
show_stat_avg_completion: true
show_stat_total_achievements: true
show_stat_games_completed: true
show_stat_total_gamerscore: true # Xbox
show_stat_xbox_achievements: true # Xbox
show_stat_total_trophies: true # PlayStation
show_stat_platinum_trophies: true # PlayStation
show_stat_gold_trophies: true # PlayStation
show_stat_silver_trophies: true # PlayStation
show_stat_bronze_trophies: true # PlayStation
show_stat_steam_achievements: true # Steam
show_stat_total_steam_hours: true # Steam
show_stat_epic_achievements: true # Epic Games
show_stat_epic_xp: true # Epic Games
show_stat_gog_achievements: true # GOG
show_stat_total_gog_hours: true # GOG
show_stat_ubisoft_achievements: true # Ubisoft
```
