"""Loads the real card file in a browser, with a made-up Home Assistant."""

import json
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

CARDS = (Path(__file__).parent.parent / "gaming-status-cards.js").read_text()

# A stand-in for Home Assistant's `hass`. As in the real one, a state is a new
# object only when it changes.
SETUP = """
window.calls = [];
window.answer = { players: {} };
window.hass = {
  states: {},
  config: { time_zone: "America/New_York" },
  callService: async (domain, action, data) => { calls.push([action, data]); },
  callWS: async (msg) => {
    calls.push([msg.type, msg]);
    return msg.type === "get_states" ? Object.values(hass.states) : answer;
  },
};
let clock = 0;
window.setState = (id, attributes, state = "offline") => {
  const states = { ...hass.states };
  states[id] = { entity_id: id, state, attributes, last_updated: String(++clock) };
  window.hass = { ...hass, states };
};
window.addCard = (type, config) => {
  const card = document.createElement(type);
  card.setConfig({ type: "custom:" + type, ...config });
  card.hass = hass;
  document.body.append(card);
  return card;
};
window.player = (name, extra = {}) => {
  setState(`sensor.gaming_status_${name.toLowerCase()}_master`,
    { friendly_name: `${name} Gaming Status Master`, secondary: "", ...extra });
};
window.redraws = (node) => {
  const seen = { count: 0 };
  new MutationObserver(() => { seen.count++; })
    .observe(node, { childList: true, subtree: true });
  return seen;
};
window.settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
"""


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        yield browser
        browser.close()


@pytest.fixture
def page(browser):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route(
        "**/*",
        lambda route: route.fulfill(
            content_type="text/html", body="<!doctype html><body></body>"
        ),
    )
    page.goto("http://homeassistant.example.com:8123/lovelace")
    page.add_script_tag(content=CARDS)
    page.evaluate(SETUP)
    yield page
    page.close()
    assert errors == []


@pytest.mark.parametrize(
    ("url", "safe"),
    [
        ("https://cdn2.steamgriddb.com/hero/a.png", True),
        ("/local/gaming_status_cache/hades_hero.png", True),
        ("http://homeassistant.example.com:8123/api/image", True),
        ("data:image/png;base64,AAAA", True),
        ("http://192.168.1.1/reboot", False),
        ("http://192.168.1.1./reboot", False),
        ("http://router.local./reboot", False),
        ("http://localhost.:8080/", False),
        ("http://nas../", False),
        ("//192.168.1.1/reboot", False),
        ("/\\192.168.1.1/reboot", False),
        ("\\\\192.168.1.1/reboot", False),
        ("/\t/192.168.1.1/reboot", False),
        ("/\n/router.local/reboot", False),
        ("http://3232235777/", False),
        ("javascript:alert(1)", False),
    ],
)
def test_art_cant_point_at_the_local_network(page, url, safe):
    assert page.evaluate("(url) => gamingStatusIsSafeArtUrl(url)", url) is safe


ODD_NAMES = ["constructor", "toString", "__proto__", "Hades"]


def test_games_named_like_javascript_properties(page):
    text = page.evaluate(
        """(names) => {
          const day = gamingStatusTodayKey(hass);
          const games = JSON.parse(`{${names.map((n) => `"${n}": 7200`).join()}}`);
          player("Maya", { play_history: { [day]: games }, recent_sessions: [
            { game: "constructor", start_time: new Date().toISOString(), date: day,
              duration_seconds: 7200 }],
            recent_achievements: names.map((game) => ({ game, name: "Win" })) });
          const board = addCard("gaming-status-leaderboard-card",
            { metric: "game_hours", max_players: 10 });
          const manage = addCard("gaming-status-game-management-card", {});
          return [board.shadowRoot.textContent, manage.shadowRoot.textContent]
            .map((t) => t.replace(/\\s+/g, " "));
        }""",
        ODD_NAMES,
    )
    for name in ODD_NAMES:
        assert f"{name} 2h" in text[0]
        assert f"{name} — 2h" in text[1]


def rename_card(page):
    """A Game Management card with a game picked and a new name half typed."""
    page.evaluate(
        """() => {
          window.play = (seconds) => player("Maya", { play_history: { "2026-12-01":
            { Hades: seconds, Celeste: 60 } }, recent_sessions: [] });
          play(3600);
          window.card = addCard("gaming-status-game-management-card", {});
        }"""
    )
    page.locator("#gm-game").select_option("Hades")
    page.locator("#gm-new-name").click()
    page.keyboard.type("Hades I")


def test_typing_isnt_interrupted_while_someone_plays(page):
    rename_card(page)
    page.evaluate("play(3630); card.hass = hass")
    page.keyboard.type("I")
    assert page.locator("#gm-new-name").input_value() == "Hades II"
    # The first press on a button still works after leaving the field.
    page.locator("#gm-rename-btn").click()
    page.evaluate("settle()")
    assert page.evaluate("calls[0]") == [
        "rename_game",
        {"player": "Maya", "old_name": "Hades", "new_name": "Hades II"},
    ]


def test_the_card_catches_up_once_the_field_is_left(page):
    rename_card(page)
    page.evaluate("play(7200); card.hass = hass")
    assert "Hades — 1h" in page.locator("#gm-game").text_content()
    page.mouse.click(5, 700)
    page.wait_for_function(
        "card.shadowRoot.getElementById('gm-game').textContent.includes('Hades — 2h')"
    )
    assert page.locator("#gm-new-name").input_value() == "Hades I"


def test_friends_players_cant_be_managed(page):
    page.evaluate(
        """() => {
          player("Alex", { shared_from: "Alex's house", play_history: {} });
          player("Maya", { play_history: {} });
          player("Theo", { play_history: {} });
          window.card = addCard("gaming-status-game-management-card", {});
          window.pinned = addCard("gaming-status-game-management-card",
            { mode: "single", single_entity: "sensor.gaming_status_alex_master" });
          window.editor = document.createElement("gaming-status-game-management-editor");
          editor.setConfig({ mode: "single" });
          editor.hass = hass;
        }"""
    )
    options = "(root, id) => [...root.shadowRoot.getElementById(id).options].map((o) => o.text.trim()).filter((t) => !t.startsWith('Select'))"
    assert page.evaluate(f"({options})(card, 'gm-player')") == ["Maya", "Theo"]
    assert page.evaluate(f"({options})(editor, 'single_entity')") == ["Maya", "Theo"]
    pinned = page.evaluate("pinned.shadowRoot.getElementById('gm-body').textContent")
    assert "friend's Home Assistant" in pinned
    assert page.evaluate("pinned.shadowRoot.querySelectorAll('button').length") == 0


def test_an_unrelated_change_costs_nothing(page):
    counts = page.evaluate(
        """async () => {
          player("Maya", { rolling_weekly_hours: 3, recent_sessions: [], play_history: {} });
          let reads = 0;
          const list = [{ title: "Hades", platform: "xbox", percent: 40 }];
          const library = (platform) => setState(`sensor.gaming_status_maya_library_${platform}`,
            Object.defineProperty({}, "games", { enumerable: true, get() { reads++; return list; } }));
          library("summary"); library("xbox");
          const config = { single_entity: "sensor.gaming_status_maya_master", platform: "xbox" };
          const cards = ["stats", "gamercard", "leaderboard"].map((name) =>
            addCard(`gaming-status-${name}-card`, { ...config, mode: "all" }));
          const seen = cards.map((card) => redraws(card.content || card.shadowRoot));
          const push = () => cards.forEach((card) => { card.hass = hass; });
          const start = reads;
          setState("light.kitchen", {}, "on"); push(); await settle();
          const unrelated = [reads - start, ...seen.map((s) => s.count)];
          // A sensor that changed, but nothing the Leaderboard shows.
          player("Maya", { rolling_weekly_hours: 3, recent_sessions: [], play_history: {}, now: 1 });
          push(); await settle();
          const same = seen[2].count;
          player("Maya", { rolling_weekly_hours: 4, recent_sessions: [], play_history: {} });
          push(); await settle();
          return { unrelated, same, changed: seen[2].count,
            text: cards[2].shadowRoot.textContent.replace(/\\s+/g, " ") };
        }"""
    )
    assert counts["unrelated"] == [0, 0, 0, 0]
    assert counts["same"] == 0
    assert counts["changed"] > 0
    assert "Maya 4h" in counts["text"]


def test_history_that_went_stale_while_closed_is_asked_for_again(page):
    page.clock.install()
    asked = page.evaluate(
        """() => {
          player("Maya", {});
          window.asked = () => calls.filter((c) => c[0] === "gaming_status/play_history").length;
          window.card = addCard("gaming-status-leaderboard-card", { metric: "hours", window: "month" });
          return asked();
        }"""
    )
    assert asked == 1
    # A session ends just before the view is closed, so a refresh is due.
    page.clock.run_for(5_000)
    page.evaluate("player('Maya', { state: 1 }); card.hass = hass; card.remove()")
    page.clock.run_for(3_600_000)
    assert page.evaluate("asked()") == 1
    page.evaluate("document.body.append(card); card.hass = hass")
    assert page.evaluate("asked()") == 2


HOUR = 3600
DETAILS = {
    "entity_id": "sensor.gaming_status_maya_master",
    "game": "Hades",
    "saved_since": "2025-11-02",
    "playing_now": False,
    "total_seconds": 30 * HOUR,
    "session_count": 12,
    "platforms": {"Steam": 20 * HOUR, "Xbox": 10 * HOUR},
    "first_session": {"start": "2025-11-02T18:00:00+00:00", "platform": "Steam"},
    "last_session": {
        "start": "2026-01-09T18:00:00+00:00",
        "seconds": 2 * HOUR,
        "platform": "Xbox",
    },
    "longest_session": {"start": "2025-12-05T18:00:00+00:00", "seconds": 5 * HOUR},
    "unit": "month",
    "bars": [
        {"start": "2025-11-01", "end": "2025-11-30", "seconds": 10 * HOUR},
        {"start": "2025-12-01", "end": "2025-12-31", "seconds": 18 * HOUR},
        {"start": "2026-01-01", "end": "2026-01-31", "seconds": 2 * HOUR},
    ],
    "achievement_count": 12,
    "achievements": [
        {
            "name": f"Win {n}",
            "description": "<b>Escape</b>",
            "platform": "Steam",
            "tier": None,
            "icon_url": None,
            "unlocked_at": "2025-12-05T18:00:00+00:00",
        }
        for n in range(12)
    ],
    "library": [
        {
            "platform": "steam",
            "achievements_earned": 12,
            "achievements_total": 49,
            "percent": 24.5,
            "playtime_hours": 61.2,
        }
    ],
    "cover_art": "/local/gaming_status_cache/hades_grid.png",
    "logo_art": "/local/gaming_status_cache/hades_logo.png",
}

SESSIONS = """
window.playing = (name, extra = {}) => player(name, { recent_sessions: [
  { game: "Hades", platform: "Steam", platform_key: "steam", duration_seconds: 3600,
    start_time: new Date().toISOString(), date: gamingStatusTodayKey(hass) }], ...extra });
window.details = (card) => {
  const host = [...card.shadowRoot.children].find((el) => el.shadowRoot);
  return host ? host.shadowRoot : null;
};
true;
"""


@pytest.fixture
def pop_up(page):
    """A Recent Activity card with one of Maya's sessions of Hades."""
    # Only the cover loads.
    page.route(
        "**/hades_grid.png",
        lambda route: route.fulfill(
            content_type="image/svg+xml",
            body='<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30"/>',
        ),
    )
    page.evaluate(SESSIONS)
    page.evaluate(
        """(answer) => {
          window.answer = answer;
          playing("Maya");
          window.show = (config = {}) => {
            document.body.replaceChildren();
            window.card = addCard("gaming-status-recent-activity-card", config);
          };
          show();
        }""",
        DETAILS,
    )
    return page


def test_details_have_the_corners_of_a_card(pop_up):
    page = pop_up
    page.get_by_role("button", name="Hades").click()
    dialog = page.get_by_role("dialog", name="Hades")
    dialog.get_by_text("Longest session").wait_for()
    corner = "e => getComputedStyle(e).borderRadius"
    assert dialog.evaluate(corner) == "12px"
    # A theme changes both.
    page.evaluate("document.documentElement.style.setProperty('--ha-card-border-radius', '3px')")
    assert dialog.evaluate(corner) == "3px"


def test_a_game_opens_its_details(pop_up):
    page = pop_up
    page.get_by_role("button", name="Hades").click()
    dialog = page.get_by_role("dialog", name="Hades")
    dialog.get_by_text("Longest session").wait_for()
    text = " ".join(dialog.inner_text().split())
    assert "Playing now" not in text
    assert page.evaluate("calls") == [
        [
            "gaming_status/game_details",
            {
                "type": "gaming_status/game_details",
                "entity_id": "sensor.gaming_status_maya_master",
                "game": "Hades",
            },
        ]
    ]
    for part in (
        "Maya",
        "Time played 30h",
        "Sessions 12",
        "Longest session 5h Dec 5, 2025",
        "Steam 20h",
        "Xbox 10h",
        "12 of 49 (24.5%)",
        "Steam lifetime playtime 61.2h",
        "Playtime by Month",
        "<b>Escape</b>",
        "starts on Nov 2, 2025",
    ):
        assert part in text
    assert dialog.get_by_role("listitem", name="Dec 2025: 18h").count() == 1
    assert page.evaluate("details(card).querySelectorAll('.unlocks li').length") == 10
    # The label above the tallest bar mustn't make it any shorter.
    heights = page.evaluate(
        "[...details(card).querySelectorAll('.bar')].map((el) => el.offsetHeight)"
    )
    assert heights == pytest.approx([h * heights[1] / 18 for h in (10, 18, 2)], abs=1)
    dialog.get_by_role("button", name="Show All").click()
    assert page.evaluate("details(card).querySelectorAll('.unlocks li').length") == 12

    page.keyboard.press("Escape")
    page.wait_for_function("!details(card)")


def test_details_work_from_the_keyboard(pop_up):
    page = pop_up
    page.get_by_role("button", name="Hades").press("Enter")
    page.get_by_role("dialog").get_by_role("button", name="Close").press("Enter")
    page.wait_for_function("!details(card)")
    assert page.evaluate("card.shadowRoot.activeElement?.dataset.details") == "Hades"


@pytest.mark.parametrize(
    ("config", "cover", "shown"),
    [
        ({}, "/local/gaming_status_cache/hades_grid.png", 1),
        # A choice saved by an earlier version makes no difference.
        ({"details_artwork": "logo"}, "/local/gaming_status_cache/hades_grid.png", 1),
        ({"details_artwork": "none"}, "/local/gaming_status_cache/hades_grid.png", 1),
        # Without a cover there's no picture, even with a logo.
        ({}, "/local/gaming_status_cache/missing.png", 0),
        ({}, None, 0),
    ],
)
def test_details_show_only_the_cover(pop_up, config, cover, shown):
    page = pop_up
    page.evaluate(
        "([config, cover]) => { show(config); answer.cover_art = cover; }",
        [config, cover],
    )
    page.get_by_role("button", name="Hades").click()
    page.get_by_text("Longest session").wait_for()
    page.evaluate("settle(150)")
    pictures = page.evaluate(
        """[...details(card).querySelectorAll('img')]
          .filter((img) => !img.closest('.unlocks') && img.getClientRects().length)
          .map((img) => img.getAttribute('src'))"""
    )
    assert pictures == [cover] * shown


@pytest.mark.parametrize(
    "card", ["leaderboard", "recent-activity", "completion-tracker", "library"]
)
def test_editors_have_no_details_artwork(page, card):
    text = page.evaluate(
        """(card) => {
          player("Maya");
          const editor = document.createElement(`gaming-status-${card}-editor`);
          editor.setConfig({ type: `custom:gaming-status-${card}-card`, metric: "game_hours" });
          editor.hass = hass;
          document.body.append(editor);
          return editor.shadowRoot.textContent;
        }""",
        card,
    )
    assert "Title" in text
    assert "Game Details" not in text


def test_leaderboard_editor_changes_the_metric(page):
    metric = page.evaluate(
        """() => {
          player("Maya");
          const editor = document.createElement("gaming-status-leaderboard-editor");
          let saved;
          editor.addEventListener("config-changed", (ev) => { saved = ev.detail.config; });
          editor.setConfig({ type: "custom:gaming-status-leaderboard-card", metric: "hours" });
          editor.hass = hass;
          document.body.append(editor);
          const metric = editor.shadowRoot.getElementById("metric");
          metric.value = "game_hours";
          metric.dispatchEvent(new Event("change", { bubbles: true }));
          metric.dispatchEvent(new Event("input", { bubbles: true }));
          return saved.metric;
        }"""
    )
    assert metric == "game_hours"


@pytest.mark.parametrize(
    ("code", "message"),
    [
        ("unknown_command", "Update Gaming Status"),
        ("not_found", "isn't saved in this Home Assistant"),
        ("", "Couldn't load"),
    ],
)
def test_details_say_what_went_wrong(pop_up, code, message):
    page = pop_up
    page.evaluate("(code) => { hass.callWS = async () => { throw { code }; }; }", code)
    page.get_by_role("button", name="Hades").click()
    page.get_by_text(message).wait_for()


def test_no_details_for_friends_or_the_public_page(page):
    page.evaluate(SESSIONS)
    counts = page.evaluate(
        """() => {
          const count = () => addCard("gaming-status-recent-activity-card", {})
            .shadowRoot.querySelectorAll("[data-details]").length;
          playing("Sam", { shared_from: "Alex" });
          const friends = count();
          playing("Maya");
          const both = count();
          window.hass = { ...hass, readOnly: true };
          return [friends, both, count()];
        }"""
    )
    assert counts == [0, 1, 0]


def test_a_leaderboard_game_lets_you_pick_the_player(page):
    page.evaluate(SESSIONS)
    page.evaluate(
        """(answer) => {
          window.answer = answer;
          const day = gamingStatusTodayKey(hass);
          player("Maya", { play_history: { [day]: { Hades: 3600 } } });
          player("Theo", { play_history: { [day]: { Hades: 7200 } } });
          player("Sam", { play_history: { [day]: { Hades: 9000 } }, shared_from: "Alex" });
          window.card = addCard("gaming-status-leaderboard-card", { metric: "game_hours" });
        }""",
        DETAILS,
    )
    page.get_by_role("button", name="Hades").click()
    page.get_by_label("Player").select_option("Maya")
    page.evaluate("settle()")
    # Theo played it most. Sam's history is in Alex's Home Assistant.
    assert page.get_by_label("Player").inner_text().split() == ["Theo", "Maya"]
    assert page.evaluate("calls.map(([, msg]) => msg.entity_id)") == [
        "sensor.gaming_status_theo_master",
        "sensor.gaming_status_maya_master",
    ]


STORE_SESSIONS = """() => {
  const start_time = new Date().toISOString(), date = gamingStatusTodayKey(hass);
  const session = (game, platform, platform_key) =>
    ({ game, platform, platform_key, start_time, date, duration_seconds: 600 });
  player("Maya", {
    recent_sessions: [session("Alan Wake 2", "Epic", "gsa"), session("Roblox", "Roblox", "gsa"),
      session("Celeste", "Steam", "steam")],
    recent_achievements: [{ game: "Alan Wake 2", name: "Win", platform: "Epic" },
      { game: "Celeste", name: "Win", platform: "Steam" }],
  });
  window.games = (config) => {
    const card = addCard("gaming-status-recent-activity-card", config);
    return [...card.shadowRoot.querySelectorAll("[data-details]")]
      .map((el) => el.dataset.details).sort();
  };
}"""


@pytest.mark.parametrize(
    ("config", "games"),
    [
        ({}, ["Alan Wake 2", "Celeste", "Roblox"]),
        ({"show_platform_epic": False}, ["Celeste", "Roblox"]),
        # Saved before Epic had a checkbox.
        ({"show_platform_gsa": False}, ["Celeste"]),
        (
            {"show_platform_gsa": False, "show_platform_epic": True},
            ["Alan Wake 2", "Celeste"],
        ),
        (
            {"event_type": "achievements", "show_platform_gsa": False},
            ["Alan Wake 2", "Celeste"],
        ),
        ({"event_type": "achievements", "show_platform_epic": False}, ["Celeste"]),
    ],
)
def test_store_filters_on_recent_activity(page, config, games):
    page.evaluate(STORE_SESSIONS)
    assert page.evaluate("(config) => games(config)", config) == games


def test_the_editor_shows_only_stores_a_player_has(page):
    page.evaluate(STORE_SESSIONS)
    page.evaluate(
        """() => {
          setState("sensor.gaming_status_maya_gsa", { secondary: "" });
          window.editor = document.createElement("gaming-status-recent-activity-editor");
          editor.addEventListener("config-changed", (ev) => { window.saved = ev.detail.config; });
          editor.setConfig({ show_platform_gsa: false });
          editor.hass = hass;
          document.body.append(editor);
        }"""
    )
    epic = page.get_by_label("Epic Games")
    assert not epic.is_checked()
    assert page.get_by_label("Ubisoft").count() == 0
    # Selecting GSA doesn't quietly change what Epic's own checkbox says.
    page.get_by_label("GSA (Gaming Status Agent)").check()
    assert page.evaluate("saved.show_platform_epic") is False
    epic.check()
    assert page.evaluate("[saved.show_platform_epic, saved.show_platform_gsa]") == [
        True,
        True,
    ]


def test_store_filters_on_the_completion_tracker(page):
    shown = page.evaluate(
        """() => {
          player("Maya");
          const game = (title, platform) =>
            ({ title, platform, percent: 100, game_cover_art: "/local/a.png" });
          setState("sensor.gaming_status_maya_library_summary",
            { games: [game("Alan Wake 2", "epic"), game("Celeste", "steam")] });
          return [{}, { show_platform_epic: false }].map((config) =>
            [...addCard("gaming-status-completion-tracker-card", config)
              .shadowRoot.querySelectorAll(".ct-cell")].map((el) => el.ariaLabel));
        }"""
    )
    assert shown == [["Alan Wake 2", "Celeste"], ["Celeste"]]


@pytest.mark.parametrize(
    ("config", "rows"),
    [
        ({}, ["Theo 1,204", "Maya 3"]),
        ({"trophy_tier": "platinum"}, ["Maya 1", "Theo 0"]),
    ],
)
def test_the_achievement_leaderboard(page, config, rows):
    text = page.evaluate(
        """async (config) => {
          player("Maya");
          player("Theo");
          answer = { unit: "day", bars: [], players: {
            "sensor.gaming_status_maya_master":
              { bars: [{ Hades: 1 }, { Celeste: 2 }], tier_bars: [{}, { platinum: 1, gold: 1 }] },
            "sensor.gaming_status_theo_master":
              { bars: [{ Hades: 1204 }, {}], tier_bars: [{}, {}] },
          } };
          const card = addCard("gaming-status-leaderboard-card",
            { metric: "achievements", ...config });
          await settle();
          return card.shadowRoot.getElementById("chart-container")
            .textContent.replace(/\\s+/g, " ").trim();
        }""",
        config,
    )
    assert text == " ".join(rows)
    [[_type, message]] = page.evaluate("calls")
    assert message["achievements"] is True
    assert message["range"] == "week"


def test_every_card_has_a_size_for_sections_dashboards(page):
    sizes = page.evaluate(
        """() => customCards.map(({ type }) =>
          [type, document.createElement(type).getGridOptions()])"""
    )
    assert len(sizes) == 14
    for _type, size in sizes:
        assert size["rows"] == "auto"
        assert size["min_columns"] <= size["columns"] == 12


def test_a_card_with_a_fixed_height_stays_inside_it(page):
    heights = page.evaluate(
        """() => {
          const day = gamingStatusTodayKey(hass);
          player("Maya", { play_history: { [day]: { Hades: 3600, Celeste: 7200, Tunic: 60 } } });
          return ["auto", 2].map((rows) => {
            const cell = document.createElement("div");
            if (rows !== "auto") cell.style.height = "120px";
            document.body.append(cell);
            cell.append(addCard("gaming-status-leaderboard-card",
              { metric: "game_hours", grid_options: { rows } }));
            const card = cell.firstChild;
            return [cell.offsetHeight >= card.shadowRoot.querySelector("ha-card").offsetHeight,
              card.offsetHeight === cell.offsetHeight, card.scrollHeight > 120];
          });
        }"""
    )
    # Only the second is shorter than what's in it, so it scrolls.
    assert heights[1] == [False, True, True]


def test_an_emulator_has_its_own_badge(page):
    icons = page.evaluate(
        """() => ["Dolphin", "PCSX2", "RetroArch", "HoYoverse"].map((active_platform) => {
          player("Maya", { active_platform, active_platform_key: "gsa", secondary: "Hades" });
          const card = addCard("gaming-status-card", {});
          const icons = [...card.shadowRoot.querySelectorAll("ha-icon")]
            .map((el) => el.getAttribute("icon"));
          card.remove();
          // Without an avatar, there's a controller in its place.
          return icons.find((icon) => icon !== "mdi:controller");
        })"""
    )
    assert icons == [
        "gaming-status:dolphin",
        "mdi:controller-classic",
        "gaming-status:retroarch",
        "mdi:gamepad-square",
    ]


# A made-up player's parental settings, as the integration's own entities.
PARENTAL = """
window.rules = (name, options = {}) => {
  const slug = name.toLowerCase();
  const set = (id, state, extra = {}) =>
    setState(id, { friendly_name: `${name} ${id}`, ...extra }, state);
  const on = { screen_time: true, curfew: true, ratings: true, ...options.on };
  for (const [rule, value] of Object.entries(on)) {
    set(`switch.gaming_status_${slug}_parental_${rule}`, value ? "on" : "off");
  }
  const base = `gaming_status_${slug}_parental_`;
  if (on.screen_time) {
    const time = `number.${base}screen_time_`;
    set(time + "weekday", String(options.limit ?? 120));
    set(time + "weekend", String(options.limit ?? 120));
    set(time + "extra", String(options.extra ?? 0));
    set(time + "warning", "15");
  }
  if (on.curfew) {
    set(`time.${base}curfew_weekday`, options.curfew ?? "21:00:00");
    set(`time.${base}curfew_weekend`, options.curfew ?? "21:00:00");
  }
  if (on.ratings) {
    set(`select.${base}max_age`, "Ages 13+ (Teen)",
      { options: ["Ages 10+ (Everyone 10+)", "Ages 13+ (Teen)"] });
  }
};
window.hass = { ...hass, user: { is_admin: true }, locale: { language: "en-US", time_format: "12" } };
setState("switch.gaming_status_enable_parental", {}, "on");
window.sent = [];
hass.callService = async (domain, action, data) => { sent.push([domain, action, data]); };
window.parental = (config) => addCard("gaming-status-parental-controls-card", config);
window.shown = (card) => card.shadowRoot.getElementById("content").innerText;
window.pick = (card, label) => {
  const el = [...card.shadowRoot.querySelectorAll("button")]
    .find((b) => b.getAttribute("aria-label") === label || b.innerText.trim() === label);
  el.click();
};
0;
"""


@pytest.fixture
def parental(page):
    page.evaluate(PARENTAL)
    return page


@pytest.mark.parametrize(
    ("hours", "extra", "text"),
    [
        (0.5, 0, ["1h 30m", "left today", "30m of 2h played"]),
        (0.5, 30, ["2h", "30m of 2h 30m played", "30m extra today"]),
        (2.5, 0, ["30m", "over today", "2h 30m of 2h played"]),
    ],
)
def test_parental_screen_time(parental, hours, extra, text):
    shown = parental.evaluate(
        """([hours, extra]) => {
          player("Juno", { total_daily_hours: hours });
          rules("Juno", { extra });
          return shown(parental({}));
        }""",
        [hours, extra],
    )
    for part in text:
        assert part in shown


def test_parental_adding_time_shows_at_once_and_sends_one_change(parental):
    result = parental.evaluate(
        """async () => {
          player("Juno", { total_daily_hours: 1 });
          rules("Juno");
          const card = parental({});
          pick(card, "+15m");
          pick(card, "+30m");
          const text = shown(card);
          await settle(500);
          return { text, sent };
        }"""
    )
    assert "1h 45m" in result["text"]
    assert result["sent"] == [
        [
            "number",
            "set_value",
            {
                "entity_id": "number.gaming_status_juno_parental_screen_time_extra",
                "value": 45,
            },
        ]
    ]


@pytest.mark.parametrize(
    ("error", "explained"),
    [
        # What Home Assistant sends when the integration refuses someone.
        (
            {"code": "unauthorized", "message": "Unauthorized"},
            "Only an administrator can change this.",
        ),
        ({"message": "The limit is off."}, "The limit is off."),
        ({}, "Home Assistant didn't accept the change."),
    ],
)
def test_parental_refused_change_is_undone_and_explained(parental, error, explained):
    text = parental.evaluate(
        """async (error) => {
          player("Juno", { total_daily_hours: 1 });
          rules("Juno");
          hass.callService = async () => { throw error; };
          const card = parental({});
          pick(card, "+30m");
          await settle(500);
          return shown(card);
        }""",
        error,
    )
    assert explained in text
    assert "1h of 2h played" in text


@pytest.mark.parametrize(
    ("admin", "controls", "expected"),
    [
        (True, "admins", True),
        (False, "admins", False),
        (False, "everyone", True),
        (True, "none", False),
    ],
)
def test_parental_who_sees_the_controls(parental, admin, controls, expected):
    result = parental.evaluate(
        """([admin, controls]) => {
          player("Juno", { total_daily_hours: 1 });
          rules("Juno");
          window.hass = { ...hass, user: { is_admin: admin } };
          const card = parental({ controls });
          return [card.shadowRoot.querySelectorAll("button").length > 0, shown(card)];
        }""",
        [admin, controls],
    )
    assert result[0] is expected
    assert "1h of 2h played" in result[1]


@pytest.mark.parametrize(
    ("weekday", "minute", "expected"),
    [
        # Friday at 8 PM: the weekday curfew is still to come.
        (5, 20 * 60, {"active": False, "start": 21 * 60}),
        # Friday at 10 PM, and Saturday at 1 AM: still Friday's curfew.
        (5, 22 * 60, {"active": True, "start": 21 * 60}),
        (6, 60, {"active": True, "start": 21 * 60 - 1440}),
        # It ends at 6 AM, and Saturday's is an after-midnight one.
        (6, 6 * 60, {"active": False, "start": 1440 + 30}),
        (0, 15, {"active": False, "start": 30}),
        (0, 45, {"active": True, "start": 30}),
    ],
)
def test_parental_curfew_follows_the_evening(parental, weekday, minute, expected):
    result = parental.evaluate(
        "([weekday, minute]) => gamingStatusCurfew('21:00', '00:30', { weekday, minute })",
        [weekday, minute],
    )
    assert result == expected


def test_parental_game_above_the_rating_limit(parental):
    text = parental.evaluate(
        """() => {
          player("Juno", { current_game: "Doom <b>", rating_exceeded: true, current_game_rating: "M" });
          rules("Juno");
          return shown(parental({}));
        }"""
    )
    assert "Doom <b> is above the rating limit (rated M)" in text


def test_parental_settings_are_saved_to_their_entities(parental):
    sent = parental.evaluate(
        """async () => {
          player("Juno");
          rules("Juno", { limit: 100 });
          const card = parental({ settings: "expanded" });
          const root = card.shadowRoot;
          const change = (selector, value) => {
            const el = root.querySelector(selector);
            el.focus();
            el.value = value;
            el.dispatchEvent(new Event("change", { bubbles: true }));
            el.blur();
          };
          pick(card, "More: Weekdays for Juno");
          change('input[data-key="curfew_weekend"]', "22:30");
          change('select[data-key="max_age"]', "Ages 10+ (Everyone 10+)");
          pick(card, "Curfew for Juno");
          await settle(800);
          return sent.map(([domain, action, { entity_id, ...data }]) => [action, data]);
        }"""
    )
    assert sorted(sent, key=str) == sorted(
        [
            ["set_value", {"value": 105}],
            ["set_value", {"time": "22:30:00"}],
            ["select_option", {"option": "Ages 10+ (Everyone 10+)"}],
            ["turn_off", {}],
        ],
        key=str,
    )


def test_parental_list_stays_open_while_a_player_is_in_a_game(parental):
    result = parental.evaluate(
        """async () => {
          player("Juno", { total_daily_hours: 1 });
          rules("Juno");
          const card = parental({ settings: "expanded" });
          const list = card.shadowRoot.querySelector('select[data-key="max_age"]');
          list.focus();
          player("Juno", { total_daily_hours: 1.5 });
          card.hass = hass;
          const kept = list.isConnected;
          list.blur();
          await settle(600);
          return [kept, shown(card).includes("1h 30m of 2h played")];
        }"""
    )
    assert result == [True, True]


def test_parental_typing_a_curfew(parental):
    parental.evaluate(
        """() => {
          player("Juno");
          rules("Juno");
          window.card = parental({ settings: "expanded" });
          0;
        }"""
    )
    field = parental.locator('input[data-key="curfew_weekday"]')
    field.click(position={"x": 14, "y": 18})
    for key in "1045PM":
        parental.keyboard.press(key)
    assert field.input_value() == "22:45"
    field.blur()
    assert parental.evaluate("sent.map(([, , data]) => data.time)") == ["22:45:00"]


def test_parental_keeps_the_keyboards_place(parental):
    label = parental.evaluate(
        """() => {
          player("Juno");
          rules("Juno");
          const card = parental({});
          const add = [...card.shadowRoot.querySelectorAll("button")].find((b) => b.innerText === "+30m");
          add.focus();
          add.click();
          return [add.isConnected, card.shadowRoot.activeElement.innerText];
        }"""
    )
    assert label == [False, "+30m"]


def test_parental_shows_only_players_with_rules(parental):
    result = parental.evaluate(
        """() => {
          const none = { on: { screen_time: false, curfew: false, ratings: false } };
          player("Juno"); rules("Juno");
          player("Maya"); rules("Maya", none);
          player("Sam", { shared_from: "Alex" });
          const card = parental({});
          const names = () => [...card.shadowRoot.querySelectorAll(".name")].map((n) => n.innerText);
          const before = names();
          rules("Juno", none);
          card.hass = hass;
          const after = names();
          return [before, after, shown(parental({ show_all_players: true })).includes("Maya")];
        }"""
    )
    assert result == [["Juno"], ["Juno"], True]


def test_parental_finds_renamed_entities_on_the_device(parental):
    text = parental.evaluate(
        """() => {
          player("Juno", { total_daily_hours: 1 });
          setState("switch.kid_limit", { friendly_name: "Juno Screen time limit" }, "on");
          setState("number.kid_weekday", { friendly_name: "Juno Weekday screen time" }, "180");
          setState("number.kid_weekend", { friendly_name: "Juno Weekend screen time" }, "180");
          const ids = ["sensor.gaming_status_juno_master", "switch.kid_limit", "number.kid_weekday", "number.kid_weekend"];
          window.hass = { ...hass, entities: Object.fromEntries(ids.map((id) => [id, { device_id: "juno" }])) };
          return shown(parental({}));
        }"""
    )
    assert "1h of 3h played" in text


def test_parental_turned_off_and_public_page(parental):
    result = parental.evaluate(
        """async () => {
          setState("switch.gaming_status_enable_parental", {}, "off");
          player("Juno");
          const card = parental({});
          const text = shown(card);
          pick(card, "Turn On");
          await settle();
          window.hass = { ...hass, readOnly: true };
          return [text, sent[0][1], getComputedStyle(parental({})).display];
        }"""
    )
    assert "turned off for everyone" in result[0]
    assert result[1:] == ["turn_on", "none"]


@pytest.mark.parametrize(
    ("text", "minutes"),
    [
        ("15, 30, 60", [15, 30, 60]),
        ("10,10, 12, 500000, -5, x", [10]),
        ("", [15, 30, 60]),
        (45, [45]),
    ],
)
def test_parental_add_buttons(parental, text, minutes):
    assert (
        parental.evaluate("(text) => gamingStatusParentalMinutes(text)", text)
        == minutes
    )


def test_parental_editor(parental):
    result = parental.evaluate(
        """() => {
          player("Juno");
          const editor = document.createElement("gaming-status-parental-controls-editor");
          const saved = [];
          editor.addEventListener("config-changed", (ev) => saved.push(ev.detail.config));
          editor.setConfig(Object.freeze({ type: "custom:gaming-status-parental-controls-card" }));
          editor.hass = hass;
          document.body.append(editor);
          for (const [field, value] of [["mode", "single"], ["controls", "none"]]) {
            const el = editor.shadowRoot.querySelector(`[data-field="${field}"]`);
            el.value = value;
            el.dispatchEvent(new Event("change"));
          }
          return [saved.at(-1), Boolean(editor.shadowRoot.querySelector('[data-field="settings"]'))];
        }"""
    )
    assert result[0]["single_entity"] == "sensor.gaming_status_juno_master"
    assert result[0]["controls"] == "none"
    assert result[1] is False
