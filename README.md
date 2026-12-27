# Gaming Status Cards for Home Assistant

A collection of beautiful, highly customizable dashboard cards designed specifically to work with the **[Gaming Status Integration](https://github.com/adamjthompson/Gaming-Status)**.

This plugin includes thirteen unique cards to visualize (and manage) your squad's gaming habits: a clean **List Card**, a dynamic CSS-animated **Slideshow Card**, a **Weekly Activity Card** stacked by player or by game, a platform **Platforms Card**, a **Leaderboard Card**, a **Recent Activity Card** covering both play sessions and achievement/trophy unlocks (as a table or an icon grid), a **Game Management Card** for cleaning up mislabeled or unwanted history, a **PlayStation Trophies Card**, a **Completion Tracker Card** for 100%-complete or near-complete games, a **Stats Card**, a **Library Card**, and an Exophase-style **Gamercard**.

**Best of all: Zero YAML required.** All cards feature a complete visual UI editor right inside Home Assistant!

---

## Installation

**Method 1: Marketplace (Recommended)**
Installation is easiest via the Marketplace (Settings > Marketplace). 

Select the button below (requires My Home Assistant configured) to open the download page directly, or search for "Gaming Status Cards" in Marketplace.

[![Open Repository](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=adamjthompson&repository=Gaming-Status-Cards&category=dashboard)

**Method 2: Manual**
1. Open Marketplace in your Home Assistant instance.
2. Select the three dots in the top right corner, then select **Custom repositories**.
3. Paste the URL of this repository.
4. Select **Dashboard** as the category, then select **Add**.
5. Select the new **Gaming Status Cards** integration, then select **Download**.
6. When prompted, reload your browser cache.

---

## The Cards

When you edit a dashboard and select **Add Card**, you will now see thirteen new options at the bottom of your card picker.

### 1. Gaming Status - List
A clean, native-feeling list of your tracked gamers. It dynamically tints the card backgrounds based on the active platform and gracefully handles offline states.

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the list.
* **Mode:** Choose who to show. Show everyone, strictly online players, or filter by a specific platform (PC, GSA (Gaming Status Agent), Custom, Discord, Steam, Xbox, PlayStation, Nintendo, Playnite).
* **Color Mode:** Select border and background fade colors based on the game's dominant color or the platform color. The "Game Artwork (Dynamic)" option is hidden (and the platform color is used automatically) if **Enable Game Color Extraction** is turned off in the integration's Global Settings, since no game color would ever be available.
* **Offline Image Style:** Choose whether offline players display their last played game's artwork or their player avatar.
* **Sort By:** Automatically sorts players chronologically by who was `Last Online`. Actively online players are always pinned to the top. Can also be sorted alphabetically by Name or Game Title.
* **Visibility:** Toggle the platform icon badges and text shadows to fit your dashboard theme.
* **Maximum Visible Players:** Limit how many players will be shown at once before a scrollbar is displayed.
* **Display Gamertags:** Show each player's real account name for the displayed platform (Steam persona name, Xbox gamertag, PSN online ID, Nintendo nickname, Discord display name, or GSA Profile Name — for an Epic, GOG, or Ubisoft game, that platform's library account name when Gaming Status has one) next to their player name. Off by default; has no effect for a platform with no gamertag concept (Playnite, Custom).
* **Show Friends' Names:** Shows the friend's name after the friends icon on a friend's player. Off by default. See [Friends' Players](#friends-players).

**Online Now**
![Currently Playing Card Screenshot](images/playing.png)

**Recent Players**
![Recent Players Card Screenshot](images/recent.png)

**Platform-Specific**
![Platform-Specific Card Screenshot](images/steam.png)

---

### 2. Gaming Status - Slideshow
A dynamic, CSS-animated slideshow that cycles through the high-resolution cover art of currently active games and media.

**UI Configuration Options:**
* **Artwork Type:** Choose which art style to display: Hero (Horizontal Landscape) or Cover/Grid (Vertical Portrait). Logo and Icon aren't offered here — their transparent backgrounds can look broken crossfading over whatever's behind them.
* **Aspect Ratio Override:** Manually define the card's dimensions (e.g., `3840/1240`, `16/9`, `1/1`). Leave blank to automatically use the default ratio for the selected artwork style.
* **Timing Controls:** Set the exact number of seconds each slide displays, and how long the crossfade transition takes.
* **Player Avatars:** Automatically superimposes the avatar of the person playing the game into the bottom right corner.
* **Auto-Hide:** Automatically hides the entire card from your dashboard if no one is currently playing a game, saving valuable screen real estate.
* **Plex Integration:** Optionally pull in active media sessions from your Plex server. Choose **None**, **Plex (media_player)** for the [native Plex integration](https://www.home-assistant.io/integrations/plex/), or **Tautulli (sensor)** for Tautulli session sensors. *(The Tautulli option requires the [Tautulli Active Streams integration](https://github.com/Richardvaio/Tautulli_Active_Streams) to be installed and configured).*
* **Avatar Name Map:** *(Only shown when Player Avatars is enabled and Plex Integration is set to Plex or Tautulli.)* Override the letter shown on a Plex account's avatar badge — useful when a Plex username doesn't start with a letter that identifies who it belongs to. Comma-separated `username = letter` pairs, e.g. `someusername = M, anotherusername = J`, the same format as Gaming Status's own Title/Rating Overrides. Leave blank to keep showing each account's first letter.

**Slideshow with Player Avatars**
![Large Slideshow Card Screenshot](images/wide.png)

---

### 3. Gaming Status - Weekly Activity
A native SVG stacked bar chart showing gaming hours by day over the past week, or by week, month, or year over a [longer window](#time-windows), stacked by player, game, or platform. It can also count achievements instead of hours.

**UI Configuration Options:**
* **Chart Title:** Optional title displayed above the chart.
* **Show:** **Playtime** (default) or **Achievements**, which counts unlocks instead of hours. *Achievements need Gaming Status 2026.12.14 or later.* See [Showing Achievements](#showing-achievements).
* **Stack By:** **Player** (each player's own hours, stacked) or **Game** (hours aggregated across all selected players, broken down by individual game title). With **Show** set to **Achievements**, also **Platform** and **Trophy Tier (PlayStation Only)**.
* **Time Window:** Choose the time period to display, for everyone who views the dashboard: **Week**, **Month**, **Year**, or **All Time**. See [Time Windows](#time-windows).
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
* **Show Friends' Names** *(Stack By: Player only)*: Labels a friend's player as "Sam (Alex)" in the legend. Off by default. See [Friends' Players](#friends-players).

**Weekly Activity (Stack By: Player)**
![Weekly Hours Chart Screenshot](images/week-hours.png)

**Weekly Activity (Stack By: Game)**
![Weekly Games Chart Card Screenshot](images/week-games.png)

---

### 4. Gaming Status - Platforms
A native SVG stacked bar chart for visualizing platform usage across your squad: Xbox, PlayStation, PC, and Nintendo. Nintendo only appears when there's Nintendo playtime in the time window.

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the chart.
* **Time Window:** Choose the time period to display, for everyone who views the dashboard: **Week**, **Month**, **Year**, or **All Time**. See [Time Windows](#time-windows).
* **Rolling:** On for the past 7 days, 4 weeks, or 12 months. Off to start on Sunday, the 1st of the month, or January 1. On by default.
* **Range Picker:** Show **Week**, **Month**, **Year**, and **All** buttons on the card, so anyone can switch without editing the dashboard. Off by default.
* **Period Arrows:** Show arrows for going back to earlier weeks, months, or years. Off by default.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players.
* **Color Palette:** **Platform Colors (Default)** (native Xbox green, PlayStation blue, PC teal, Nintendo red), one of the named presets (Vivid, Material, Muted, Soft), or **Custom Colors** for a manually entered comma-separated list.
* **Custom Colors** *(Color Palette: Custom only)*: A comma-separated list of CSS colors, in order: Xbox, PlayStation, PC, and optionally Nintendo. Without a fourth color, Nintendo uses Nintendo red.
* **Legend:** Toggle the platform legend below the bar on or off. The legend automatically wraps to multiple rows on narrow screens. Defaults to on.
* **Total:** Toggle the grand total playtime line below the legend on or off. Defaults to on.

**Platform Split**
![PLatform Split Card Screenshot](images/platforms.png)

---

### 5. Gaming Status - Leaderboard
A dependency-free native CSS bar chart that ranks your squad across a variety of gaming metrics.

**UI Configuration Options:**
* **Leaderboard Metric:** Choose what stat to rank players by:
  * **Most Played Hours (Weekly)** - who logged the most time this week.
  * **Longest Gaming Session** - who had the single longest unbroken session.
  * **Most Different Games Played** - who has the broadest taste.
  * **Top Games: Hours Per Game (Aggregate)** - ranks games instead of players, showing which titles consumed the most time across your whole squad this week.
  * **All-Time Total Hours** — ranks players by their entire lifetime tracked playtime, not just the current window.
  * **All-Time Session Count** - ranks players by how many completed sessions they've logged, ever.
  * **Top Games: All-Time Hours Per Game (Aggregate)** - like the weekly version, but ranks games by lifetime hours across your whole squad.
  * **Steam Games: Total Playtime** - a per-game breakdown of lifetime Steam playtime, sourced from Steam's own official playtime data (requires **Full Game Library Scan** to be enabled for Steam). Works with all three Player Filter modes just like the other Top Games metrics — a game more than one selected player has played combines into one total bar. A player without Full Game Library Scan enabled for Steam simply contributes nothing; if none of the selected players have any data, the card shows "No playtime totals available" instead of a chart.
* **Time Window:** Choose the time period to display, for everyone who views the dashboard: **Week**, **Month**, **Year**, or **All Time**. See [Time Windows](#time-windows). Automatically hidden when an All-Time metric or **Steam Games: Total Playtime** is selected, since neither is scoped to a window.
* **Rolling:** On for the past 7 days, 4 weeks, or 12 months. Off to start on Sunday, the 1st of the month, or January 1. On by default.
* **Range Picker:** Show **Week**, **Month**, **Year**, and **All** buttons on the card, so anyone can switch without editing the dashboard. Off by default.
* **Period Arrows:** Show arrows for going back to earlier weeks, months, or years. Off by default.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players.
* **Items to Display (Rows):** Set how many ranked entries are shown (default: 3, max: 20).
* **Color Palette:** **Vivid** (default), **Material**, **Muted**, **Soft**, or **Custom Colors**. Colors are assigned to rows in order and cycle if there are more than the palette's 10 colors.
* **Custom Colors** *(Color Palette: Custom only)*: A comma-separated list of CSS colors (e.g., `#ffbe0b, rgb(251, 86, 7), blue`). Older configs that set `custom_colors` without a `color_palette` are treated as Custom automatically.
* **Display Gamertags** *(player-ranking metrics only)*: Appends each player's real account name (gamertag) next to their name. Off by default; has no effect on the Top Games metrics, which rank games rather than players.
* **Show Friends' Names:** Shows the friend's name after the friends icon on a friend's player. Off by default; has no effect on the Top Games metrics. See [Friends' Players](#friends-players).

**Leaderboard Cards**
![Most Hours Screenshot](images/leaderboard-most-hours.png)

![Longest Session Screenshot](images/leaderboard-longest.png)

![Most Variety Screenshot](images/leaderboard-variety.png)

![Top Games Screenshot](images/leaderboard-hours-game.png)
---

### 6. Gaming Status - Recent Activity
A configurable table (or icon grid) of recently completed play sessions or recently unlocked achievements/trophies, newest first, with optional blurred artwork behind each row. Event Type picks the data source; when Achievements is selected, Display Mode further picks Table or Icon Grid. *Achievements requires **Enable Achievement/Trophy Tracking** under the integration's Achievements & Ratings menu — the card shows a friendly notice instead of an empty table/grid if it's off. Sessions has no such requirement.*

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the card.
* **Event Type:** **Sessions** (play sessions) or **Achievements/Trophies** (unlock history).
* **Display Mode** *(Achievements only)*: **Table** (one row per unlock) or **Icon Grid** (a compact grid of icons with hover detail). Sessions is always a table.
* **Platforms:** Sessions offers Steam, Xbox, PlayStation, Nintendo, Playnite, GSA (Gaming Status Agent), Custom, and Discord; Achievements offers only Steam, Xbox, and PlayStation — the three platforms that ever produce achievement/trophy data. Select only the platforms to include.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players. In **Single Player** mode, the Player column/hover field is automatically hidden since it would be redundant. **Display Gamertags** and **Show Friends' Names** are hidden too.
* **Display Gamertags:** Appends each row's own platform-specific real account name (gamertag) next to the player's name, in both table and icon-grid hover modes. Off by default; has no effect for a row from a platform with no gamertag concept (Playnite, Custom). Epic, GOG, and Ubisoft rows use the account name from that platform's library scan (Epic display name, GOG username, or the Ubisoft name set in Gaming Status Agent) when the row has none of its own. GSA sessions are shown under the launcher they came from (e.g. "Epic") and filtered by the GSA checkbox, except Steam and Xbox games from GSA's optional Steam/Xbox detection, which show and filter as Steam and Xbox. Custom sensor sessions show and filter as Custom.
* **Show Friends' Names:** In Table mode, shows the friend's name after the friends icon on a friend's player. Off by default. The Icon Grid hover always shows a friend's player as "Sam (Alex)", with or without this option, so two players with the same name can be told apart. See [Friends' Players](#friends-players).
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

**Recent Activity (Sessions)**
![Recent Sessions Card Screenshot](images/recent-sessions.png)

An icon without its own captured artwork (Icon Grid mode) falls back to that unlock's game artwork, then a generic trophy glyph — recency order is always preserved regardless of which unlocks have art.

---

### 7. Gaming Status - Game Management
A utility card for cleaning up mislabeled or unwanted play history. Rename a game across a player's stored history — including its recorded achievement/trophy unlocks, not just play sessions — (merging it into an existing name if one matches), permanently purge every trace of a game (sessions, daily/weekly totals, and archived per-day breakdowns), delete or reassign an individual session, or manually backfill a session that was never tracked.

Unlike the other cards, Action/Player/Platform/Game are chosen live on the card itself rather than configured in YAML. The editor only controls which player(s) the card can act on.

Pick an **Action** first — **Add**, **Delete**, **Reassign**, or **Rename** — and only the fields relevant to that action appear below it.

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the card.
* **Player Filter:** **All Players** shows a player picker directly on the card; **Single Player** pins the card to one player and hides the picker.
* **Action (on the card):** Choose what you're doing first — **Add**, **Delete**, **Reassign**, or **Rename** — before any of the fields below appear.
* **Player / Platform (on the card):** Shown for every action. Platform defaults to **All Platforms** (acts across every platform this player has data on); pick a specific platform to scope the action to just that platform's history. **Add** requires a specific platform, since a new session must go to exactly one sensor.
* **Game (on the card):** Shown for Delete/Reassign/Rename only — a dropdown of every game found in the selected player/platform's history, labeled with total recorded playtime. A game with achievements/trophies but no tracked playtime (discovered via the Full Game Library Scan rather than actually being played through this integration) is labeled with its unlock count instead, and is only offered under Rename — Delete excludes it, since it has no playtime/session history to purge and would simply reappear at its next scheduled scan anyway. Not shown for Add, which names a new game via free text instead.
* **Rename:** Type a new name and select **Rename**. Only enabled once a game is selected and the new name is non-empty and different from the current name. Renames the game across every kind of stored history at once — sessions, daily/weekly/lifetime totals, and any recorded achievement/trophy unlocks — merging into an existing name's history if one already matches.
* **Delete:** Select **Delete** to permanently remove all history for the selected game, after confirming in a "Completely remove *Game* from *Player*'s profile?" prompt (no quotes around the title, since it's a plain sentence, not a literal value to retype) — cannot be undone. If the selected game has any individually-listed sessions, a session picker and **Delete Session** button also appear above it, to remove just one session (correcting only its contribution to daily/weekly/lifetime totals) without touching any other session of the same game. *Only sessions still present in the platform's recent-session history can be targeted this way; once a session ages out into the archived daily totals, only the whole-game **Delete** remains available for it.*
* **Reassign:** Pick a session from the picker, then choose a destination **player** and **platform** (the platform list is scoped to whatever that player actually has configured) and select **Reassign** to move the selected session to them instead (corrects totals on both ends). Useful when a session was tracked under the wrong person's profile, e.g. the wrong account signed into a shared Xbox/Steam app or console.
* **Add:** Enter a game title and a start/end time (a live duration preview appears once both are set) and select **Add Session** to manually backfill history that was never tracked — e.g. play that happened while the integration was offline, or a title that wasn't detected.

![Game Management Card Screenshot](images/management.png)

---

### 8. Gaming Status - PlayStation Trophies

A single player's lifetime Bronze/Silver/Gold/Platinum trophy totals, shown as four columns of large trophy icons with each tier's count below it. *Requires **Full Game Library Scan** to be enabled for PlayStation — the card shows a friendly notice instead if that data source isn't available for the selected player.*

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the row.
* **Player:** A single player dropdown (this card always shows exactly one player at a time).
* **Background:** A backdrop behind the row of four columns — **None (Transparent)**, **Black**, or **White**.
* **Show Tier Labels:** Toggle the "Bronze"/"Silver"/"Gold"/"Platinum" text under each icon.
* **Show Total Available:** Toggle the "of Y" total-possible line under each earned count.
* **Show Active Game Trophies:** When selected, shows trophy counts for whatever PlayStation game this player is *currently* playing instead of their full library totals. Falls back to the full-library totals whenever no PlayStation game is currently active, or the active game hasn't been resolved by a library scan yet. Off by default.
* **Show Game Title** *(only shown when Show Active Game Trophies is selected)*: Adds a centered line below the trophies naming the active game — its specific console too, if known (e.g. "Ratchet & Clank (PS3)"). On by default.
* **Show Active Game Artwork** *(only shown when Show Active Game Trophies is selected)*: Displays the active game's hero art as a blurred, slightly darkened background behind the whole card. Off by default.
* **Trophy Images:** **Official Trophy Images** (default — tries PSN's own official trophy image per tier, falling back to a `mdi:trophy` icon tinted to approximate that tier's real-world color if the image fails to load) or **Icons Only** (always use the tinted icon, never attempt to load an image).

![PlayStation Trophies Card Screenshot](images/trophies.png)

---

### 9. Gaming Status - Completion Tracker

A single player's 100%-complete or near-complete games, shown as a slideshow, a scrollable grid, or a ranked bar list. Filter picks which set of games; Display Mode picks how they're shown. *Requires **Full Game Library Scan** to be enabled for at least one platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the card.
* **Player:** A single player dropdown.
* **Filter:** **100% Complete** (100% of achievements/trophies earned) or **Near Completion** (highest percentage first, excluding anything already at 100%).
* **Platforms:** Select Steam, Xbox, PlayStation, or any mix of them. Only games from the selected platforms are included.
* **Exclude PlayStation Games Without Platinum Trophies** *(Filter: 100% Complete only, shown when PlayStation is selected above):* Some PlayStation titles (e.g. Journey) have no platinum trophy at all, so 100% completion is achievable without earning one. Select this to only show 100%-complete PlayStation games that actually have a platinum trophy. Off by default.
* **Exclude Games Inactive For** *(Filter: Near Completion only):* **Never (Show All)** (default) or 1–12 months. Based on each game's last recorded activity: Xbox uses its last-played timestamp, while PlayStation and Steam use their last-achievement/trophy-earned timestamp instead (neither API exposes a separate "last played" signal). *(Note: for PlayStation and Steam specifically, this means a game you're actively stuck on without earning anything new could still get excluded.)* A game with no recorded activity at all is never excluded.
* **Max Games to Display:** How many games to show at most (1–50). Select **Apply** to confirm the value.
* **Display Mode:** **Grid** (a responsive grid of artwork), **Slideshow** (one game crossfading into the next, using the same CSS-animated crossfade as the Slideshow card), or **Ranked List** *(Filter: Near Completion only — Ranked List isn't offered under 100% Complete, since sorting by percentage is meaningless when everything shown is already at 100%)*.
* **Artwork** *(Grid/Slideshow only):* Which image to show per game — **Cover/Grid (Vertical Portrait)** (default), **Hero (Horizontal Landscape)**, **Logo (Transparent Title)**, or **Icon (Small Square)**. Falls back to Cover, then Hero, if the selected type wasn't captured for a given game. **Logo and Icon aren't offered when Display Mode is Slideshow** — their transparent backgrounds can look broken crossfading over whatever's behind them — the field resets to Cover if you switch a saved Logo/Icon config to Slideshow.
* **Grid Columns** / **Rows Before Scrolling** *(Grid mode only):* 1–4 images per row; how many rows show before the grid scrolls instead of growing taller (default: 3, max: 20).
* **Time Per Slide** / **Transition Fade Time** *(Slideshow mode only):* Seconds each game's artwork is shown, and seconds spent crossfading into the next one.
* **Scroll After (Entries)** *(Ranked List only):* How many rows show before the list scrolls instead of growing taller (default: 10, max: 50).
* **Bar Color** *(Ranked List only):* **Platform Colors** (default — each bar tinted by that game's own platform: Steam blue, Xbox green, PlayStation blue), or the same named palettes (Vivid, Material, Muted, Soft) and Custom Colors option available on the Leaderboard/Weekly Activity/Platforms cards.

In Grid mode, hovering an image shows a tooltip with the game's title (and platform, if more than one platform is selected) — matching the same tooltip style used elsewhere in this bundle. Slideshow mode shows artwork only, with no title or tooltip — a hover tooltip isn't technically possible there, since every slide occupies the same on-screen position and only differs by which one is currently faded in.

![Completion Card Screenshot](images/completion.png)

---

### 10. Gaming Status - Stats

A configurable, two-column summary of a single player's completion/trophy/achievement stats. *Requires **Full Game Library Scan** to be enabled for at least one platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

**UI Configuration Options:**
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

![Stats Card Screenshot](images/stats.png)

---

### 11. Gaming Status - Library

A scrollable, artwork-and-stats browser of a single player's full game library for one platform at a time. *Requires **Full Game Library Scan** to be enabled for the selected platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

**UI Configuration Options:**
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

![Library Card Screenshot](images/libraries.png)

---

### 12. Gaming Status - Gamercard

An Exophase-style summary card for a single player on a single platform: avatar, a blurred/darkened hero-art background of their most recently played game, and rows for their most-recently-played games each showing that game's own artwork alongside up to four of its most recently unlocked achievement/trophy icons — plus a set of individually toggleable stats. *Requires **Full Game Library Scan** to be enabled for the selected platform — the card shows a friendly notice instead if that data source isn't available for the selected player.*

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the card.
* **Player:** A single player dropdown.
* **Platform:** Steam, Xbox, PlayStation, Epic Games, Ubisoft, or GOG — a single platform at a time. Epic Games, Ubisoft, and GOG are offered once a player has that platform's library sensor, same as the Library card. Epic and GOG libraries come from the player's public profile and work without Gaming Status Agent, but each game row's achievement icons, and Epic's recently-played order, need the Agent, since those unlocks and sessions are recorded on the player's Agent sensor. (GOG's library has its own last-played time, so its rows are in order either way.) Ubisoft needs the Agent for everything, because the Agent sends the Ubisoft library.
* **Recent Games to Show:** How many of the player's most-recently-played games get their own row (1–10).
* **Stats to Display:** Total Games in Library, Total Completion Percentage, and Game Completion Percentage (all three always offered — the last one shows each game row's own completion % next to its icons, distinct from the library-wide average above), plus whichever of these apply to the selected platform — **Total Gamerscore** (Xbox), **Total Trophies**/**Total Achievements** (every platform except Xbox), **Total XP** (Epic), **Total Playtime** (Steam and GOG — automatically hidden whenever it's 0, even if selected), and **Trophy Breakdown** (PlayStation — a compact Bronze/Silver/Gold/Platinum count row).
* **Exclude Games With Zero Completion:** Keeps a game out of the recently-played rows above if it has no real completion data (off by default — shows everything). Useful if this platform's sensor sometimes mis-tracks a game actually played through a different platform (e.g. a PC game launched via a different launcher that an Xbox sensor picks up anyway) — it'll always show 0% since it was never really played here, so hiding it avoids a misleading row. Only affects which games are eligible for these rows, not the Total Games/Completion Percentage stats above, which still reflect the whole library.
* **Trophy Images** *(PlayStation only, shown when Trophy Breakdown is selected)*: **Official Trophy Images** or **Icons Only**, same option as the PlayStation Trophies card.
* **Show Achievement Hover:** Toggle the tooltip that appears when hovering an achievement/trophy icon (on by default). Turn off to disable hovering entirely.
* **Show Achievement Description** *(shown while Show Achievement Hover is selected)*: Include the achievement/trophy's description text in that tooltip, when the platform provided one — some entries (especially "secret" Steam achievements) have none.
* **Display Gamertag:** Appends the player's real account name (persona name, gamertag, or online ID) for the selected platform next to their name. For Epic, Ubisoft, and GOG, it's the account name from that platform's library (Epic display name, GOG username, or the Ubisoft name set in Gaming Status Agent's Gamertags menu), falling back to the account on the player's latest Gaming Status Agent session from that launcher. Off by default.
* **Show Friend's Name:** For a friend's player, shows the friend's name after the friends icon. Off by default. See [Friends' Players](#friends-players).

Hovering an achievement/trophy icon (when enabled) shows a tooltip with its name, description (if available and enabled), and the date/time it was earned. A game row with no captured logo/icon/cover art falls back to its plain title text instead; a game with fewer than four recorded recent unlocks (or none at all) just shows fewer icons rather than a placeholder.

![Gamercard Card Screenshot](images/gamercard.png)

---

### 13. Gaming Status - Year Calendar
A year of days, shaded by hours played or achievements unlocked. Point at a day for its hours and top game, or select it to list its sessions below. On narrow cards, the year splits into rows of months so the squares stay big enough to tap. *Requires Gaming Status 2026.12.14 or later, which reads it from its permanent [play history](https://adamjthompson.github.io/Gaming-Status/reference/play-history/).*

**UI Configuration Options:**
* **Card Title:** Optional title displayed above the calendar.
* **Show:** **Playtime** (default) or **Achievements**. With achievements, days are shaded by the number of unlocks (1, 3, 6, or 10 and up), and selecting a day lists them. *Achievements need Gaming Status 2026.12.14 or later.* See [Showing Achievements](#showing-achievements).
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

---

### Older card types
Some cards were merged into the ones above in earlier releases. Their old types still work, so existing dashboards don't break, but they're hidden from the **Add Card** picker. Each one is the newer card with one option preset. Use the newer card in new dashboards.

| Old type | Same as |
| --- | --- |
| `gaming-status-chart-card` | Weekly Activity, Stack By: Player |
| `gaming-status-game-chart-card` | Weekly Activity, Stack By: Game (single player) |
| `gaming-status-recent-sessions-card` | Recent Activity, Event Type: Sessions |
| `gaming-status-recent-achievements-card` | Recent Activity, Event Type: Achievements, Display Mode: Table |
| `gaming-status-achievement-icons-card` | Recent Activity, Event Type: Achievements, Display Mode: Icon Grid |
| `gaming-status-completion-card` | Completion Tracker, Filter: 100% Complete |
| `gaming-status-near-completion-card` | Completion Tracker, Filter: Near Completion, Display Mode: Ranked List |

---

## Time Windows
The **Weekly Activity**, **Platforms**, and **Leaderboard** cards share these settings. **Month**, **Year**, and **All Time** need Gaming Status 2026.12.13 or later, which reads them from its permanent [play history](https://adamjthompson.github.io/Gaming-Status/reference/play-history/).

| Time Window | Rolling on | Rolling off | Weekly Activity's bars |
| --- | --- | --- | --- |
| **Week** | Past 7 days | Since Sunday | One per day |
| **Month** | Past 4 weeks | Since the 1st | One per week |
| **Year** | Past 12 months, including this one | Since January 1 | One per month |
| **All Time** | Everything | Everything | One per month, or one per year after 36 months |

* **Range Picker:** a viewer's choice changes only their own screen, and the card goes back to its **Time Window** when the page is reloaded. **Rolling** applies to every button except **All**. The Leaderboard's All-Time metrics and **Steam Games: Total Playtime** have no time window, so they don't show the buttons.
* **Period Arrows:** each arrow moves by one week, month, or year, or by 4 weeks or 12 months with **Rolling** on. Select the dates between the arrows to return to the current period. Earlier periods come from the play history, so they don't include friends' players. The arrows aren't shown on **All Time** or on the public page, and need Gaming Status 2026.12.13 or later.
* **Weeks in a rolling month** are 7-day blocks that end today, so they don't start on Sunday. In a calendar month, the first and last weeks can be shorter than 7 days.
* **Older cards keep what they show.** In YAML, `window: rolling` and `window: calendar` still work, and mean a week with **Rolling** on or off. Without a `rolling` line, `window: month` and `window: year` are calendar ones.
* **Older play may be missing:** the play history starts when you first install a Gaming Status version that has it. On **All Time**, the Platforms card and the Leaderboard's hours use the sensors' lifetime totals, which go back further.
* **Friends' players** have no play history on your Home Assistant, so the longer windows leave them out. The Leaderboard's hours on **All Time** still include them.

## Showing Achievements
The **Weekly Activity** and **Year Calendar** cards can count achievements and trophies instead of playtime. Set **Show** to **Achievements** in the card's editor. The time settings work the same way as for playtime.

* **Older achievements fill in by themselves.** Platforms remember unlock dates, so the charts can go back years. It happens a few games at a time, and can take several days for a large library. See [Older Achievements](https://adamjthompson.github.io/Gaming-Status/reference/play-history/#older-achievements) for what each platform allows.
* **Totals can be lower than on other cards**, because an unlock with no date can't be placed on a chart.
* **Trophy Tier** counts only PlayStation trophies, because other platforms have no tiers.
* **Stacked by game**, the games past **Max Games to Display** are grouped as "Other".
* **Icons:** an achievement without artwork shows a trophy on its platform's color. A PlayStation trophy shows the official trophy for its tier.
* **Friends' players** have no play history on your Home Assistant, so they aren't included.
* **On the public page**, selecting a day shows how many achievements were unlocked in each game, but not which ones.

## Friends' Players

A friend can share their players with you through Gaming Status Server. Their players then show on your cards next to your own. This needs Gaming Status 2026.12.11 or later.

A friend's player has a small friends icon after their name. Hover over the icon to see which friend shared the player. To show the friend's name after the icon, turn on **Show Friends' Names** (**Show Friend's Name** on the Gamercard). It's off by default. These cards have the option: List, Weekly Activity, Leaderboard, Recent Activity, and Gamercard.

Where a card can only show text, a friend's player is written as the player's name followed by the friend's name, e.g. "Sam (Alex)":
* **Weekly Activity legend:** "Sam (Alex)" with **Show Friends' Names** on, otherwise "Sam".
* **Recent Activity Icon Grid hover:** always "Sam (Alex)". This way, a friend's Sam and your own Sam can be told apart.
* **Player dropdowns:** always "Sam (Alex)".

---

## Advanced Configuration (Manual Entities / Selected Players)

By default, all cards are entirely plug-and-play. They automatically scan your Home Assistant instance for any sensors generated by the Gaming Status integration (and Plex/Tautulli, if enabled) and populate the UI.

The **List** and **Slideshow** cards feature a **Manual Entities** override in their Advanced section. The **Weekly Activity**, **Platforms**, **Leaderboard**, and **Recent Activity** cards use a **Player Filter** setting instead, with a **Selected Players** option that reveals the same kind of field. (**PlayStation Trophies**, **Completion Tracker**, **Stats**, **Library**, and **Gamercard** are always scoped to a single player, so they use a plain player dropdown instead.)

In both cases, just enter a comma-separated list of **player names** — e.g. `player1, player2, player3` — no need to look up or type full entity IDs. Full entity IDs are still accepted too (handy for non-gamer entities like Plex sessions below, or in the rare case a name is ambiguous), and any entry that doesn't match a known player name or an existing entity is silently ignored rather than causing an error. For a friend's player, enter the player's name followed by the friend's name in parentheses, e.g. `Sam (Alex)`.

**How Manual Entities interact with Plex (Slideshow card):**
* **To restrict both gamers AND Plex sessions:** Set the Plex Integration to **None**, and manually type out only the gamers and Plex session sensors you want to see (e.g., `player1, sensor.plex_session_1_tautulli`). The card will automatically format the Tautulli text bubbles correctly.
* **To restrict gamers but show ALL Plex sessions:** Type your specific gamers into the Manual Entities box (e.g., `player1, player2`), and set Plex Integration to **Tautulli** or **Plex**. The card will restrict the gaming sensors to your list, but automatically sweep up every active Plex session on your network.

**Entity suffix (`entities_pattern`, YAML only):** The **List**, **Slideshow**, **Weekly Activity**, **Platforms**, **Leaderboard**, and **Recent Activity** cards auto-discover players by entity ID suffix, defaulting to `_master`. Set `entities_pattern` to override it, e.g. `entities_pattern: _master`. The single-player cards always use the default.

---

## YAML Reference
For advanced users who prefer to write YAML, here are the base configurations for each card:

**List Card:**
```yaml
type: custom:gaming-status-card
title: The Squad # Can be left blank to omit the title
mode: all # Options: all, online, pc, gsa, custom, discord, steam, xbox, playstation, nintendo, playnite
sort_by: last_online # Options: last_online, name, state
show_badges: true
show_text_shadow: true
color_mode: game # Options: game, platform
offline_image: game # Options: game, avatar
max_visible_players: " " # Limit visible rows before scrollbar appears
manual_entities: " " # Whitelist of comma-separated player names or entity IDs
show_gamertags: false # Show each player's real account name (gamertag) for the displayed platform next to their name
show_friend_names: false # A friend's player (shared through Gaming Status Server) always has a small friends icon after their name; true also shows the friend's name
```

**Slideshow Card:**
```yaml
type: custom:gaming-slideshow-card
artwork_type: hero # Options: hero, cover (logo/icon removed -- transparency issues when crossfading)
aspect_ratio: " " # Leave blank to use the default for your artwork type
time_per_slide: 5 # Display time for each slide (seconds)
transition_time: 1 # Transition time (seconds)
show_avatars: true
auto_hide: true
plex_source: none # Options: none, plex, tautulli
manual_entities: " " # Whitelist of comma-separated player names or entity IDs
avatar_name_map: " " # Only used when show_avatars is true and plex_source is plex/tautulli. "username = letter" pairs, e.g. "someusername = M, anotherusername = J"
```

**Weekly Activity Card:**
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

**Platforms Card:**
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
color_palette: platform # Options: platform, vivid, material, muted, soft, custom
custom_colors: " " # Override the default colors (Xbox, PlayStation, PC, optional Nintendo) -- only used when color_palette is 'custom'
show_legend: true # Set to false to hide the platform legend; legend wraps automatically on narrow screens when shown
show_total: true # Set to false to hide the grand total playtime line
```

**Leaderboard Card:**
```yaml
type: custom:gaming-status-leaderboard-card
title: Gaming Leaderboard
metric: hours # Options: hours, longest, games, game_hours, all_time_hours, all_time_sessions, all_time_top_games, steam_total_playtime
window: week # Options: week, month, year, all
rolling: true # true for the past 7 days, 4 weeks, or 12 months; false to start on Sunday, the 1st, or January 1
show_window_picker: false # Set to true to show Week, Month, Year, and All buttons on the card
show_period_arrows: false # Set to true to show arrows for earlier weeks, months, or years
mode: all # Options: all, single, selected
single_entity: " " # A single sensor ID (used when mode is 'single')
selected_entities: " " # Comma-separated player names or entity IDs (used when mode is 'selected')
max_players: 3 # Number of ranked rows to display
color_palette: vivid # Options: vivid (default), material, muted, soft, custom
custom_colors: " " # Comma-separated colors -- only used when color_palette is 'custom'
show_gamertags: false # Append each player's real account name (gamertag) next to their name -- player-ranking metrics only
show_friend_names: false # A friend's player (shared through Gaming Status Server) always has a small friends icon after their name; true also shows the friend's name
```

**Year Calendar Card:**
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

**Recent Activity Card:**
```yaml
type: custom:gaming-status-recent-activity-card
title: Recent Activity
event_type: sessions # Options: sessions, achievements
display_mode: table # Options: table, icons (achievements only -- sessions is always a table)
show_platform_steam: true # Sessions: steam/xbox/playstation/nintendo/playnite/gsa/custom/discord; Achievements: steam/xbox/playstation only
show_platform_xbox: true
show_platform_playstation: true
show_platform_nintendo: true # Sessions only
show_platform_playnite: true # Sessions only
show_platform_gsa: true # Sessions only
show_platform_custom: true # Sessions only
show_platform_discord: true # Sessions only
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
```

**Game Management Card:**
```yaml
type: custom:gaming-status-game-management-card
title: Game Management
mode: all # Options: all, single
single_entity: " " # A single player's master sensor ID (used when mode is 'single')
```

**PlayStation Trophies Card:**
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

**Completion Tracker Card:**
```yaml
type: custom:gaming-status-completion-tracker-card
title: Completion Tracker
single_entity: " " # A single player's master sensor ID
filter: complete # Options: complete (100% Complete), near (Near Completion)
show_platform_steam: true # Set any of these to false to exclude that platform's games
show_platform_xbox: true
show_platform_playstation: true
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
```

**Stats Card:**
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

**Library Card:**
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
```

**Gamercard:**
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

**Legacy card types:** These older types are hidden from the card picker but still work, mapping onto the current cards with a fixed setting:
* `gaming-status-chart-card` → Weekly Activity (`stack_by: player`)
* `gaming-status-game-chart-card` → Weekly Activity (`stack_by: game`; a legacy `entity` is read as `single_entity`)
* `gaming-status-recent-sessions-card` → Recent Activity (`event_type: sessions`)
* `gaming-status-recent-achievements-card` → Recent Activity (`event_type: achievements`, `display_mode: table`)
* `gaming-status-achievement-icons-card` → Recent Activity (`event_type: achievements`, `display_mode: icons`)
* `gaming-status-completion-card` → Completion Tracker (`filter: complete`)
* `gaming-status-near-completion-card` → Completion Tracker (`filter: near`, `display_mode: list`)

---

## Security

To report a security problem, see [SECURITY.md](https://github.com/adamjthompson/Gaming-Status-Cards/blob/main/SECURITY.md). Please don't open a public issue for it.
