# Older Card Types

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

In YAML, each one sets these options:

* `gaming-status-chart-card` → Weekly Activity (`stack_by: player`)
* `gaming-status-game-chart-card` → Weekly Activity (`stack_by: game`; a legacy `entity` is read as `single_entity`)
* `gaming-status-recent-sessions-card` → Recent Activity (`event_type: sessions`)
* `gaming-status-recent-achievements-card` → Recent Activity (`event_type: achievements`, `display_mode: table`)
* `gaming-status-achievement-icons-card` → Recent Activity (`event_type: achievements`, `display_mode: icons`)
* `gaming-status-completion-card` → Completion Tracker (`filter: complete`)
* `gaming-status-near-completion-card` → Completion Tracker (`filter: near`, `display_mode: list`)
