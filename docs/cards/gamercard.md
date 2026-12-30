# Gamercard

An Exophase-style summary card for a single player on a single platform: avatar, a blurred/darkened hero-art background of their most recently played game, and rows for their most-recently-played games each showing that game's own artwork alongside up to four of its most recently unlocked achievement/trophy icons — plus a set of individually toggleable stats. *Requires **Full Game Library Scan** to be enabled for the selected platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

**PlayStation**

![Gamercard card showing a player's PlayStation summary with recent games and trophies](../images/gamercard.png)

**Xbox**

![Gamercard card showing a player's Xbox summary with recent games and achievements](../images/gamercard-xbox.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the card.
* **Player:** A single player dropdown.
* **Platform:** Steam, Xbox, PlayStation, Epic Games, Ubisoft, or GOG — a single platform at a time. Epic Games, Ubisoft, and GOG are offered once a player has that platform's library sensor, same as the Library card. Epic and GOG libraries come from the player's public profile and work without Gaming Status Agent, but each game row's achievement icons, and Epic's recently-played order, need the Agent, since those unlocks and sessions are recorded on the player's Agent sensor. (GOG's library has its own last-played time, so its rows are in order either way.) Ubisoft needs the Agent for everything, because the Agent sends the Ubisoft library.
* **Recent Games to Show:** How many of the player's most-recently-played games get their own row (1–10). They come from the player's recent sessions on this platform, then from the game library for older games, by when they were last played on Xbox, or when their last achievement or trophy was earned on other platforms.
* **Stats to Display:** Total Games in Library, Total Completion Percentage, and Game Completion Percentage (all three always offered — the last one shows each game row's own completion % next to its icons, distinct from the library-wide average above), plus whichever of these apply to the selected platform — **Total Gamerscore** (Xbox), **Total Trophies**/**Total Achievements** (every platform except Xbox), **Total XP** (Epic), **Total Playtime** (Steam and GOG — automatically hidden whenever it's 0, even if selected), and **Trophy Breakdown** (PlayStation — a compact Bronze/Silver/Gold/Platinum count row).
* **Exclude Games With Zero Completion:** Keeps a game out of the recently-played rows above if it has no real completion data (off by default — shows everything). Useful if this platform's sensor sometimes mis-tracks a game actually played through a different platform (e.g. a PC game launched via a different launcher that an Xbox sensor picks up anyway) — it'll always show 0% since it was never really played here, so hiding it avoids a misleading row. Only affects which games are eligible for these rows, not the Total Games/Completion Percentage stats above, which still reflect the whole library.
* **Trophy Images** *(PlayStation only, shown when Trophy Breakdown is selected)*: **Official Trophy Images** or **Icons Only**, same option as the PlayStation Trophies card.
* **Show Achievement Hover:** Toggle the tooltip that appears when hovering an achievement/trophy icon (on by default). Turn off to disable hovering entirely.
* **Show Achievement Description** *(shown while Show Achievement Hover is selected)*: Include the achievement/trophy's description text in that tooltip, when the platform provided one — some entries (especially "secret" Steam achievements) have none.
* **Display Gamertag:** Appends the player's real account name (persona name, gamertag, or online ID) for the selected platform next to their name. For Epic, Ubisoft, and GOG, it's the account name from that platform's library (Epic display name, GOG username, or the Ubisoft name set in Gaming Status Agent's Gamertags menu), falling back to the account on the player's latest Gaming Status Agent session from that launcher. Off by default.
* **Show Friend's Name:** For a friend's player, shows the friend's name after the friends icon. Off by default. See [Friends' Players](../features/friends-players.md).

Hovering an achievement/trophy icon (when enabled) shows a tooltip with its name, description (if available and enabled), and the date/time it was earned. A game row with no captured logo/icon/cover art falls back to its plain title text instead; a game with fewer than four recorded recent unlocks (or none at all) just shows fewer icons rather than a placeholder.

![The Gamercard card's visual editor](../images/editor-gamercard.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-gamercard-card
title: Gamercard
single_entity: " " # A single player's master sensor ID
platform: playstation # Options: steam, xbox, playstation, epic, ubisoft, gog (single platform at a time)
recent_games_count: 2 # Number of most-recently-played games to show as rows (1-10)
show_game_count: true # Total games in library -- always offered
show_completion_percent: true # Average completion % across the whole library -- always offered
show_game_completion: true # Each game row's own completion % next to its icons -- always offered
show_gamerscore: true # Xbox only
show_xp: true # Epic only
show_total_trophies: true # Every platform except Xbox (Total Trophies on PlayStation, Total Achievements elsewhere)
show_total_playtime: true # Steam and GOG only -- hidden automatically when playtime is 0, even if true
show_trophy_breakdown: true # PlayStation only
image_style: official # Options: official, icons (PlayStation trophy breakdown only)
exclude_zero_completion: false # Keep out of the recently-played rows any game with no real completion data (e.g. one this platform's sensor mis-tracked). Doesn't affect the stats above.
show_achievement_hover: true # Set to false to disable the achievement/trophy icon hover tooltip entirely
show_achievement_description: true # Only used while show_achievement_hover is true. Only shown when the unlock has description text
show_gamertags: false # Append the player's real account name (gamertag) for the selected platform next to their name
show_friend_names: false # For a friend's player (shared through Gaming Status Server), show the friend's name after the friends icon
```
