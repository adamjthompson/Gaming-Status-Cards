# Recent Activity

A configurable table (or icon grid) of recently completed play sessions or recently unlocked achievements/trophies, newest first, with optional blurred artwork behind each row. Event Type picks the data source; when Achievements is selected, Display Mode further picks Table or Icon Grid. *Achievements requires **Enable Achievement/Trophy Tracking** under the integration's Achievements & Ratings menu — the card shows a friendly notice instead of an empty table/grid if it's off. Sessions has no such requirement.*

**Sessions**

![Recent Activity card showing a table of recent play sessions](../images/recent-sessions.png)

**Achievements**

![Recent Activity card showing a table of recent achievements](../images/recent-achievements.png)

**Icon Grid**

![Recent Activity card showing a grid of achievement icons, with details of one shown on hover](../images/recent-icons.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the card.
* **Event Type:** **Sessions** (play sessions) or **Achievements/Trophies** (unlock history).
* **Display Mode** *(Achievements only)*: **Table** (one row per unlock) or **Icon Grid** (a compact grid of icons with hover detail). Sessions is always a table.
* **Platforms:** Sessions offers Steam, Xbox, PlayStation, Nintendo, Playnite, GSA (Gaming Status Agent), Custom, and Discord; Achievements offers Steam, Xbox, and PlayStation. Both also offer **Epic Games**, **Ubisoft**, and **GOG** once a player has games from that store. Select only the platforms to include. For sessions, the three stores follow the **GSA** checkbox until you change them, so a card with GSA deselected keeps them hidden.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players. In **Single Player** mode, the Player column/hover field is automatically hidden since it would be redundant. **Display Gamertags** and **Show Friends' Names** are hidden too.
* **Display Gamertags:** Appends each row's own platform-specific real account name (gamertag) next to the player's name, in both table and icon-grid hover modes. Off by default; has no effect for a row from a platform with no gamertag concept (Playnite, Custom). Epic, GOG, and Ubisoft rows use the account name from that platform's library scan (Epic display name, GOG username, or the Ubisoft name set in Gaming Status Agent) when the row has none of its own. GSA sessions are shown under the launcher they came from (e.g. "Epic"). Epic, GOG, and Ubisoft have their own checkboxes, and other launchers are filtered by the GSA checkbox, except Steam and Xbox games from GSA's optional Steam/Xbox detection, which show and filter as Steam and Xbox. Custom sensor sessions show and filter as Custom.
* **Show Friends' Names:** In Table mode, shows the friend's name after the friends icon on a friend's player. Off by default. The Icon Grid hover always shows a friend's player as "Sam (Alex)", with or without this option, so two players with the same name can be told apart. See [Friends' Players](../features/friends-players.md).
* **Number of Sessions/Achievements to Display** *(Table modes only)*: How many recent rows to show (default: 10, max: 20). If more than 10 would be shown, the list scrolls instead of growing taller. Type a value and select **Apply** to confirm it.
* **Sort By** *(Sessions, All Tracked Players / Selected Players only)*: **Start Time** (default), **End Time**, or **Player Name**. Only reorders the sessions being shown -- the most recent sessions are always the ones selected.
* **Achievements Per Game** *(Achievements only, both Table and Icon Grid)*: **All** (default) or a per-game cap (the editor offers 1–20 in Table mode and 1–30 in Icon Grid; YAML accepts up to 30 in either) on how many unlocks from the same game can appear before older ones for that game are excluded — the most recent per game are always kept. Prevents one recently-played game with a lot of unlocks from crowding out every other game, the same idea as the Gamercard's own fixed 4-per-game limit.
* **Icons Per Row / Rows** *(Icon Grid only)*: How many icons appear per row (2–6) and how many rows to show (1–5). Total icons shown = Icons Per Row × Rows.
* **Icon Background / Artwork Size** *(Icon Grid only)*: A backdrop behind each icon — **None (Transparent)**, **Black**, or **White** — since some platforms' icons have transparent backgrounds; and **Crop to Square** or **Show Full Image** for how each icon fills its cell.
* **Hover Info** *(Icon Grid only)*: Independently toggle which fields appear when hovering an icon — Player, Platform, Game, Achievement, Description, and Date/Time. **Description** is nested under **Achievement** and only offered while it's selected, since a description on its own (with no achievement name shown) wouldn't say what it's describing; it's also only shown when the platform actually provided unlock text for that achievement/trophy — some entries (especially "secret" Steam achievements) have none.
* **Background** *(Table modes only)*: Choose what renders (blurred) behind each row — **Game Artwork**, **Achievement Icon** *(Achievements only — the unlock's own icon/trophy image, falling back to the game's artwork then the player's avatar)*, **Player Avatar**, or **None**.
* **Color Mode** *(Table modes only, hidden when Background is None)*: Sessions offers **Game Artwork (Dynamic)** (default; tints from that session's own recorded game color) or **Platform Native (Pre-Defined)** (fixed per-platform brand color); Achievements offers **Platform Native** (default), **None** (untinted), or **Game Artwork (Dynamic)** *(only offered when Game Color Extraction is enabled integration-wide, falling back to Platform Native if later disabled)*. Rows without a stored/extracted game color fall back to a neutral black gradient in Dynamic mode.
* **Show Header Row** *(Table modes only)*: Toggle the column header row on or off.
* **Visible Columns** *(Table modes only)*: Sessions offers Avatar, Player, Game, Platform, Duration, Date, Start, and End; Achievements offers Avatar, Player, Game, Platform, Achievement, Date, and Time. Avatar adds a small profile picture inside the Player cell (not its own column) and, like Player, is hidden automatically in Single Player mode.
* **Show Achievement Description on Hover** *(Achievements Table mode only)*: Hovering the Achievement column shows its description text as a tooltip, when the platform provided one. Uses the same `show_hover_description` setting as Icon Grid's Hover Info, so it stays in sync if you switch Display Mode.
* **Game Details Artwork:** The artwork in the pop-up that opens when you select a game: **Cover Art** (default), **Logo Art**, or **None**. See [Game Details](../features/game-details.md).

An icon without its own captured artwork (Icon Grid mode) falls back to that unlock's game artwork, then a generic trophy glyph — recency order is always preserved regardless of which unlocks have art.

![The Recent Activity card's visual editor](../images/editor-recent-activity.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-recent-activity-card
title: Recent Activity
event_type: sessions # Options: sessions, achievements
display_mode: table # Options: table, icons (achievements only -- sessions is always a table)
show_platform_steam: true # Sessions: steam/xbox/playstation/nintendo/playnite/gsa/custom/discord; Achievements: steam/xbox/playstation; both: epic/ubisoft/gog
show_platform_xbox: true
show_platform_playstation: true
show_platform_nintendo: true # Sessions only
show_platform_playnite: true # Sessions only
show_platform_gsa: true # Sessions only
show_platform_custom: true # Sessions only
show_platform_discord: true # Sessions only
show_platform_epic: true # These three follow show_platform_gsa for sessions when they aren't set
show_platform_ubisoft: true
show_platform_gog: true
mode: all # Options: all, single, selected
single_entity: " " # A single sensor ID (used when mode is 'single')
selected_entities: " " # Comma-separated player names or entity IDs (used when mode is 'selected')
max_sessions: 10 # Sessions/table: number of rows to display (max 20); scrolls once more than 10 are shown
session_sort: start_time # Sessions (all/selected modes): start_time, end_time, player
max_achievements: 10 # Achievements/table: number of rows to display (max 20); scrolls once more than 10 are shown
achievements_per_game: all # Achievements only (both table and icon grid). Options: all, or 1-30 (editor offers 1-20 in table mode) -- caps how many unlocks from the same game can appear before older ones for that game are excluded
icons_per_row: 4 # Achievements/icons only. Options: 2, 3, 4, 5, 6
rows: 1 # Achievements/icons only. 1-5; total icons shown = icons_per_row * rows
icon_background: none # Achievements/icons only. Options: none (transparent), black, white
artwork_size: crop # Achievements/icons only. Options: crop, contain
show_hover_player: true # Achievements/icons only. Automatically hidden when mode is 'single'
show_hover_platform: true # Achievements/icons only
show_hover_game: true # Achievements/icons only
show_hover_achievement: true # Achievements/icons only
show_hover_description: true # Achievements only (both table and icon grid modes). Icon grid: only takes effect while show_hover_achievement is also true. Table mode: governs the Achievement column's own hover tooltip. Either way, only shown when the unlock has description text
show_hover_datetime: true # Achievements/icons only
background: art # Table modes only. Sessions options: art, avatar, none; Achievements options: art, icon, avatar, none
color_mode: game # Table modes only. Default: game for sessions, platform for achievements. Sessions options: game, platform; Achievements options: none, platform, game
show_header: true # Table modes only. Set to false to hide the column header row
show_column_avatar: false # Table modes only. Adds a small profile picture inside the Player cell -- off by default, automatically hidden when mode is 'single'
show_column_player: true # Table modes only. Automatically hidden when mode is 'single'
show_column_game: true # Table modes only
show_column_platform: true # Table modes only
show_column_duration: true # Sessions/table only
show_column_date: true # Table modes only
show_column_start: true # Sessions/table only
show_column_end: true # Sessions/table only
show_column_achievement: true # Achievements/table only
show_column_time: true # Achievements/table only
show_gamertags: false # Append each row's own platform-specific real account name (gamertag) next to the player's name, in both table and icon-grid modes
show_friend_names: false # A friend's player (shared through Gaming Status Server) always has a small friends icon after their name; true also shows the friend's name
details_artwork: cover # Artwork in the game details pop-up. Options: cover, logo, none
```
