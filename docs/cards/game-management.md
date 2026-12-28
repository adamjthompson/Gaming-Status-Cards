# Game Management

A utility card for cleaning up mislabeled or unwanted play history. Rename a game across a player's stored history — including its recorded achievement/trophy unlocks, not just play sessions — (merging it into an existing name if one matches), permanently purge every trace of a game (sessions, daily/weekly totals, and archived per-day breakdowns), delete or reassign an individual session, or manually backfill a session that was never tracked.

Unlike the other cards, Action/Player/Platform/Game are chosen live on the card itself rather than configured in YAML. The editor only controls which player(s) the card can act on.

Players that [a friend shares with you](../features/friends-players.md) aren't listed, because their history is kept in the friend's Home Assistant.

Pick an **Action** first — **Add**, **Delete**, **Reassign**, or **Rename** — and only the fields relevant to that action appear below it.

![Game Management card showing the Rename action with a player and a game chosen](../images/management.png)

## Options

**Card Title** and **Player Filter** are in the card's visual editor. The rest are on the card itself.

* **Card Title:** Optional title displayed above the card.
* **Player Filter:** **All Players** shows a player picker directly on the card; **Single Player** pins the card to one player and hides the picker.
* **Action (on the card):** Choose what you're doing first — **Add**, **Delete**, **Reassign**, or **Rename** — before any of the fields below appear.
* **Player / Platform (on the card):** Shown for every action. Platform defaults to **All Platforms** (acts across every platform this player has data on); pick a specific platform to scope the action to just that platform's history. **Add** requires a specific platform, since a new session must go to exactly one sensor.
* **Game (on the card):** Shown for Delete/Reassign/Rename only — a dropdown of every game found in the selected player/platform's history, labeled with total recorded playtime. A game with achievements/trophies but no tracked playtime (discovered via the Full Game Library Scan rather than actually being played through this integration) is labeled with its unlock count instead, and is only offered under Rename — Delete excludes it, since it has no playtime/session history to purge and would simply reappear at its next scheduled scan anyway. Not shown for Add, which names a new game via free text instead.
* **Rename:** Type a new name and select **Rename**. Only enabled once a game is selected and the new name is non-empty and different from the current name. Renames the game across every kind of stored history at once — sessions, daily/weekly/lifetime totals, and any recorded achievement/trophy unlocks — merging into an existing name's history if one already matches.
* **Delete:** Select **Delete** to permanently remove all history for the selected game, after confirming in a "Completely remove *Game* from *Player*'s profile?" prompt (no quotes around the title, since it's a plain sentence, not a literal value to retype) — cannot be undone. If the selected game has any individually-listed sessions, a session picker and **Delete Session** button also appear above it, to remove just one session (correcting only its contribution to daily/weekly/lifetime totals) without touching any other session of the same game. *Only sessions still present in the platform's recent-session history can be targeted this way; once a session ages out into the archived daily totals, only the whole-game **Delete** remains available for it here. To remove or reassign an older session, use the [`delete_session` or `reassign_session` action](https://adamjthompson.github.io/Gaming-Status/reference/services/).*
* **Reassign:** Pick a session from the picker, then choose a destination **player** and **platform** (the platform list is scoped to whatever that player actually has configured) and select **Reassign** to move the selected session to them instead (corrects totals on both ends). Useful when a session was tracked under the wrong person's profile, e.g. the wrong account signed into a shared Xbox/Steam app or console.
* **Add:** Enter a game title and a start/end time (a live duration preview appears once both are set) and select **Add Session** to manually backfill history that was never tracked — e.g. play that happened while the integration was offline, or a title that wasn't detected.

![The Game Management card's visual editor](../images/editor-game-management.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-game-management-card
title: Game Management
mode: all # Options: all, single
single_entity: " " # A single player's master sensor ID (used when mode is 'single')
```
