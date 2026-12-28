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
