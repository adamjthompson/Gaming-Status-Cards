# Slideshow

A dynamic, CSS-animated slideshow that cycles through the high-resolution cover art of currently active games and media.

![Slideshow card showing hero artwork of a game being played, with the player's avatar in the corner](../images/slideshow.png)

## Options

All of these are in the card's visual editor.

* **Artwork Type:** Choose which art style to display: Hero (Horizontal Landscape) or Cover/Grid (Vertical Portrait). Logo and Icon aren't offered here — their transparent backgrounds can look broken crossfading over whatever's behind them.
* **Aspect Ratio Override:** Manually define the card's dimensions (e.g., `3840/1240`, `16/9`, `1/1`). Leave blank to automatically use the default ratio for the selected artwork style.
* **Timing Controls:** Set the exact number of seconds each slide displays, and how long the crossfade transition takes.
* **Player Avatars:** Automatically superimposes the avatar of the person playing the game into the bottom right corner.
* **Auto-Hide:** Automatically hides the entire card from your dashboard if no one is currently playing a game, saving valuable screen real estate.
* **Plex Integration:** Optionally pull in active media sessions from your Plex server. Choose **None**, **Plex (media_player)** for the [native Plex integration](https://www.home-assistant.io/integrations/plex/), or **Tautulli (sensor)** for Tautulli session sensors. *(The Tautulli option requires the [Tautulli Active Streams integration](https://github.com/Richardvaio/Tautulli_Active_Streams) to be installed and configured).*
* **Avatar Name Map:** *(Only shown when Player Avatars is enabled and Plex Integration is set to Plex or Tautulli.)* Override the letter shown on a Plex account's avatar badge — useful when a Plex username doesn't start with a letter that identifies who it belongs to. Comma-separated `username = letter` pairs, e.g. `someusername = M, anotherusername = J`, the same format as Gaming Status's own Title/Rating Overrides. Leave blank to keep showing each account's first letter.

![The Slideshow card's visual editor](../images/editor-slideshow.png)

## YAML

The visual editor writes this for you. To write it yourself, start from:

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
