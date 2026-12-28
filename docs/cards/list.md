# List

A clean, native-feeling list of your tracked gamers. It dynamically tints the card backgrounds based on the active platform and gracefully handles offline states.

**Everyone**

![List card showing every player, with offline players showing what they last played](../images/list-all.png)

**Online Now**

![List card showing only the players who are online](../images/list-online.png)

**One Platform, with Gamertags**

![List card showing players on Steam with their gamertags](../images/list-gamertags.png)

## Options

All of these are in the card's visual editor.

* **Card Title:** Optional title displayed above the list.
* **Mode:** Choose who to show. Show everyone, strictly online players, or filter by a specific platform (PC, GSA (Gaming Status Agent), Custom, Discord, Steam, Xbox, PlayStation, Nintendo, Playnite).
* **Color Mode:** Select border and background fade colors based on the game's dominant color or the platform color. The "Game Artwork (Dynamic)" option is hidden (and the platform color is used automatically) if **Enable Game Color Extraction** is turned off in the integration's Global Settings, since no game color would ever be available.
* **Offline Image Style:** Choose whether offline players display their last played game's artwork or their player avatar.
* **Sort By:** Automatically sorts players chronologically by who was `Last Online`. Actively online players are always pinned to the top. Can also be sorted alphabetically by Name or Game Title.
* **Visibility:** Toggle the platform icon badges and text shadows to fit your dashboard theme.
* **Maximum Visible Players:** Limit how many players will be shown at once before a scrollbar is displayed.
* **Display Gamertags:** Show each player's real account name for the displayed platform (Steam persona name, Xbox gamertag, PSN online ID, Nintendo nickname, Discord display name, or GSA Profile Name — for an Epic, GOG, or Ubisoft game, that platform's library account name when Gaming Status has one) next to their player name. Off by default; has no effect for a platform with no gamertag concept (Playnite, Custom).
* **Show Friends' Names:** Shows the friend's name after the friends icon on a friend's player. Off by default. See [Friends' Players](../features/friends-players.md).

![The List card's visual editor](../images/editor-list.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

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
