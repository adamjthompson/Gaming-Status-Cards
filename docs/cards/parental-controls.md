# Parental Controls

Today's screen time, curfew, and rating limit for each player, with buttons for giving more time and a section for changing the rules.

![Parental Controls card with three players: one over their limit, one with extra time today, and one with a few minutes left](../images/parental-controls.png)

The card uses the rules in Gaming Status, so turn on [Parental Controls](https://adamjthompson.github.io/Gaming-Status/configuration/parental-controls/) there first. *The add time buttons need Gaming Status 2026.12.15 or later.*

Gaming Status keeps track and sends alerts. Neither it nor this card closes a game or blocks a console.

## What it shows

* **Time left:** how much of today's limit remains, or how far over it the player is. The bar turns orange at the player's warning time (or with 5 minutes left, if no warning is set), and red when the time is used up. A player without a screen time limit shows only how long they've played today.
* **Extra time:** select **+15m**, **+30m**, or **+1h** to give a player more time today. A line on the bar marks their usual limit. Select the × to take the extra time back. It ends at midnight, and the usual limit doesn't change.
* **Curfew:** when tonight's curfew starts, or that it's in force. It ends at 6:00 the next morning.
* **Rating limit:** the highest rating allowed, or a warning while the player is in a game above it.

Players are side by side where there's room, and stacked in a narrow column or on a phone.

![The Parental Controls card in a narrow column, with the players stacked](../images/parental-controls-stacked.png){ width="396" }

## Changing the rules

Select **Edit Rules** under a player to turn each rule on or off and change its settings. Screen time goes up or down in steps of 15 minutes. For other amounts, use the [settings on the player's device](https://adamjthompson.github.io/Gaming-Status/reference/device-settings/).

After you turn a rule on, its settings take about 30 seconds to appear. The rating limit is offered only when native content ratings are turned on in Gaming Status.

![The Parental Controls card for one player, with Edit Rules open](../images/parental-controls-rules.png){ width="500" }

## Options

These are in the card's visual editor.

* **Card Title:** Optional title displayed above the card.
* **Player Filter:** Show all tracked players, a single selected player, or a custom subset of players. [Friends' players](../features/friends-players.md) aren't included, because their rules are in their own Home Assistant.
* **Players Without Rules** *(Player Filter: All Tracked Players only)*: Also show players who have no rules turned on. Off by default. If no one has any, everyone is shown.
* **Who Can Use the Controls:**
    * **Administrators** (default) - everyone else sees the time and rules, without the controls.
    * **Everyone** - for a household that lets people who aren't administrators change the rules. Gaming Status refuses their changes unless its own settings allow them too.
    * **No One (Display Only)** - for example, for a tablet that children use.

    ![The Parental Controls card without its controls, as someone who isn't an administrator sees it](../images/parental-controls-view-only.png)

* **Add Time Buttons:** Up to five amounts in minutes, in steps of 5 (default: 15, 30, 60).
* **Edit Rules Section:** **Collapsed** (default), **Expanded**, or **Hidden**.

The card isn't shown on the [public page](https://adamjthompson.github.io/Gaming-Status/configuration/public-page/).

![The Parental Controls card's visual editor](../images/editor-parental-controls.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

```yaml
type: custom:gaming-status-parental-controls-card
title: Parental Controls
mode: all # Options: all, single, selected
single_entity: " " # A single player's master sensor ID (used when mode is 'single')
selected_entities: " " # Comma-separated player names or entity IDs (used when mode is 'selected')
show_all_players: false # Set to true to include players without any rules -- only used when mode is 'all'
controls: admins # Options: admins, everyone, none
add_minutes: "15, 30, 60" # Up to five amounts, in minutes
settings: collapsed # Options: collapsed, expanded, hidden
```
