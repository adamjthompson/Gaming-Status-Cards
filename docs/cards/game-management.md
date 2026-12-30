# Game Management

A utility card for cleaning up mislabeled or unwanted play history. Rename a game across a player's stored history — including its recorded achievement/trophy unlocks, not just play sessions — (merging it into an existing name if one matches), permanently purge every trace of a game (sessions, daily/weekly totals, and archived per-day breakdowns), delete or reassign individual sessions, or manually backfill a session that was never tracked.

Unlike the other cards, Action/Player/Platform/Game are chosen live on the card itself rather than configured in YAML. The editor only controls which player(s) the card can act on.

Players that [a friend shares with you](../features/friends-players.md) aren't listed, because their history is kept in the friend's Home Assistant.

Pick an **Action** first — **Add**, **Delete**, **Reassign**, or **Rename** — and only the fields relevant to that action appear below it.

![Game Management card showing the Rename action with a player and a game chosen](../images/management.png)

## Deleting sessions

1. Set **Action** to **Delete**, then choose the player and the game.
2. If the game was played in more than one month, choose a **Month**. The number beside each one is how many sessions it has. The list goes back to the same month last year.
3. Select the sessions to delete, or use **Select All** for every session in that month.
4. Select **Delete Sessions**, check the list, and select **Yes**. This can't be undone.

Changing the month, game, platform, or player clears your selection, so only sessions you can see are ever deleted. Each deleted session is taken out of the daily, weekly, and lifetime totals, and other sessions of the game aren't touched.

To delete or reassign a session from longer ago, use the [`delete_session` or `reassign_session` action](https://adamjthompson.github.io/Gaming-Status/reference/services/).

![Game Management card with a month of Hades sessions listed and three of them selected to delete](../images/management-sessions.png)

!!! note "Needs Gaming Status 2026.12.17 or later"
    With an earlier version, the card lists only recently played games and a player's last 20 sessions, and deletes one session at a time.

## Options

**Card Title** and **Player Filter** are in the card's visual editor. The rest are on the card itself.

* **Card Title:** Optional title displayed above the card.
* **Player Filter:** **All Players** shows a player picker directly on the card; **Single Player** pins the card to one player and hides the picker.
* **Action (on the card):** Choose what you're doing first — **Add**, **Delete**, **Reassign**, or **Rename** — before any of the fields below appear.
* **Player / Platform (on the card):** Shown for every action. Platform defaults to **All Platforms** (acts across every platform this player has data on); pick a specific platform to scope the action to just that platform's history. **Add** requires a specific platform, since a new session must go to exactly one sensor.
* **Game (on the card):** Shown for Delete/Reassign/Rename only — a dropdown of every game in the selected player/platform's play history, however long ago it was played, labeled with total recorded playtime. A game with achievements/trophies but no tracked playtime (discovered via the Full Game Library Scan rather than actually being played through this integration) is labeled with its unlock count instead, and is only offered under Rename — Delete excludes it, since it has no playtime/session history to purge and would simply reappear at its next scheduled scan anyway. Not shown for Add, which names a new game via free text instead.
* **Rename:** Type a new name and select **Rename**. Only enabled once a game is selected and the new name is non-empty and different from the current name. Renames the game across every kind of stored history at once — sessions, daily/weekly/lifetime totals, and any recorded achievement/trophy unlocks — merging into an existing name's history if one already matches.
* **Delete:** Select **Delete** to permanently remove all history for the selected game, after confirming in a "Completely remove *Game* from *Player*'s profile?" prompt (no quotes around the title, since it's a plain sentence, not a literal value to retype) — cannot be undone. To remove only some of its sessions, see [Deleting sessions](#deleting-sessions).
* **Reassign:** Pick a month and a session, then choose a destination **player** and **platform** (the platform list is scoped to whatever that player actually has configured) and select **Reassign** to move the selected session to them instead (corrects totals on both ends). Useful when a session was tracked under the wrong person's profile, e.g. the wrong account signed into a shared Xbox/Steam app or console.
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
