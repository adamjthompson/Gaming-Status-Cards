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
    assert page.evaluate("calls.filter(([type]) => type === 'rename_game')") == [
        ["rename_game", {"player": "Maya", "old_name": "Hades", "new_name": "Hades II"}]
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


# Maya's play history, as a Gaming Status that can list it answers. The sensor
# only has the newest session. The clock is fixed, so "this year" stays 2026.
SAVED_HISTORY = """() => {
  const now = Date.parse("2026-12-20T17:00:00Z");
  Date.now = () => now;
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
  };
  const session = (platform, label, start_time, minutes, game = "Hades") =>
    ({ game, platform, label, start_time, seconds: minutes * 60 });
  window.saved = [
    session("xbox", "Xbox", "2026-12-19T01:00:00+00:00", 90),
    session("steam", "Steam", "2026-12-18T01:00:00+00:00", 30),
    session("xbox", "Xbox", "2026-12-18T01:00:00+00:00", 45),
    // The evening of November 30 where Home Assistant is.
    session("xbox", "Xbox", "2026-12-01T02:00:00+00:00", 60),
    session("xbox", "Xbox", "2025-12-10T18:00:00+00:00", 20, "Celeste"),
    session("xbox", "Xbox", "2025-11-30T18:00:00+00:00", 50, "Stray"),
  ];
  window.late = {};
  window.fail = {};
  hass.callWS = async (msg) => {
    calls.push([msg.type, msg]);
    if (msg.type === "get_states") return Object.values(hass.states);
    if (late[msg.game]) await late[msg.game];
    if (msg.type === "gaming_status/game_sessions") {
      return { sessions: saved.filter((s) => s.game === msg.game) };
    }
    const games = {};
    for (const { game, platform, seconds } of saved) {
      const found = (games[game + platform] ??= { game, platform, seconds: 0, sessions: 0 });
      found.seconds += seconds;
      found.sessions++;
    }
    return { games: Object.values(games) };
  };
  hass.callService = async (domain, action, data) => {
    calls.push([action, data]);
    if (fail[data.platform]) throw new Error(fail[data.platform]);
    if (action === "delete_session") {
      window.saved = saved.filter((s) =>
        !(s.platform === data.platform && data.start_time.includes(s.start_time)));
    }
  };
  window.play = (seconds) => {
    const recent = { play_history: { "2026-12-18": { Hades: seconds } }, recent_sessions: [
      { game: "Hades", platform: "Xbox", platform_key: "xbox", date: "2026-12-18",
        start_time: "2026-12-19T01:00:00+00:00", duration_seconds: 5400 }] };
    player("Maya", recent);
    setState("sensor.gaming_status_maya_xbox", { secondary: "", ...recent });
    setState("sensor.gaming_status_maya_steam", { secondary: "" });
  };
  play(5400);
  window.card = addCard("gaming-status-game-management-card", {});
}"""


@pytest.fixture
def manage(page):
    """A Game Management card about to delete, with a long play history."""
    page.evaluate(SAVED_HISTORY)
    page.evaluate("settle()")
    page.locator("#gm-action").select_option("delete")
    return page


def pick(page, game):
    page.locator("#gm-game").select_option(game)
    page.evaluate("settle()")


def texts(page, selector):
    return [
        " ".join(text.replace("\u202f", " ").split())
        for text in page.locator(selector).all_text_contents()
    ]


def deletes(page):
    return page.evaluate(
        "calls.filter(([type]) => type === 'delete_session').map(([, data]) => data)"
    )


SESSION_ROWS = ".gm-sessions .gm-check"


def test_every_saved_game_is_listed(manage):
    assert texts(manage, "#gm-game option") == [
        "Select a game…",
        "Celeste — 20m",
        "Hades — 3h 45m",
        "Stray — 50m",
    ]
    manage.locator("#gm-platform").select_option("steam")
    assert texts(manage, "#gm-game option") == ["Select a game…", "Hades — 30m"]
    # One session in one month needs no month picker, but does say the year.
    manage.locator("#gm-platform").select_option("")
    pick(manage, "Celeste")
    assert manage.locator("#gm-month").count() == 0
    assert texts(manage, SESSION_ROWS) == ["Wed, Dec 10, 2025, 1:00 PM · 20m · Xbox"]


def test_sessions_go_back_a_year(manage):
    pick(manage, "Stray")
    assert texts(manage, ".gm-message") == [
        "No saved sessions of this game in the last year."
    ]
    # The whole game can still be deleted.
    assert manage.locator("#gm-delete-session-btn").count() == 0
    assert manage.locator("#gm-delete-btn").is_enabled()


def test_sessions_are_picked_by_month(manage):
    pick(manage, "Hades")
    # Home Assistant's months, not UTC's.
    assert texts(manage, "#gm-month option") == [
        "December 2026 (3)",
        "November 2026 (1)",
    ]
    assert texts(manage, SESSION_ROWS) == [
        "Fri, Dec 18, 8:00 PM · 1h 30m · Xbox",
        "Thu, Dec 17, 8:00 PM · 30m · Steam",
        "Thu, Dec 17, 8:00 PM · 45m · Xbox",
    ]
    button = manage.locator("#gm-delete-session-btn")
    assert button.is_disabled()
    manage.locator("#gm-select-all").check()
    assert button.text_content() == "Delete 3 Sessions"
    manage.locator("#gm-month").select_option("2026-11")
    assert texts(manage, SESSION_ROWS) == ["Mon, Nov 30, 9:00 PM · 1h · Xbox"]
    assert button.is_disabled()
    manage.locator("#gm-month").select_option("2026-12")
    assert manage.locator(".gm-sessions input:checked").count() == 0
    # A platform picked above narrows the sessions, which needn't name it.
    manage.locator("#gm-platform").select_option("steam")
    pick(manage, "Hades")
    assert texts(manage, SESSION_ROWS) == ["Thu, Dec 17, 8:00 PM · 30m"]


def test_several_sessions_are_deleted_together(manage):
    pick(manage, "Hades")
    manage.locator("#gm-select-all").check()
    manage.locator("#gm-delete-session-btn").click()
    assert texts(manage, ".gm-confirm-title") == [
        "Are you sure you want to delete these 3 sessions?"
    ]
    assert texts(manage, ".gm-confirm-line")[:4] == [
        "Profile: Maya",
        "Game: Hades",
        "Total: 2h 45m",
        "Fri, Dec 18, 8:00 PM · 1h 30m · Xbox",
    ]
    manage.locator(".gm-confirm-cancel").click()
    assert deletes(manage) == []
    assert manage.locator(".gm-sessions input:checked").count() == 3
    manage.locator("#gm-delete-session-btn").click()
    manage.locator(".gm-confirm-yes").click()
    manage.evaluate("settle(50)")
    same_moment = "2026-12-18T01:00:00+00:00"
    game = {"player": "Maya", "game": "Hades"}
    assert deletes(manage) == [
        {
            **game,
            "platform": "xbox",
            "start_time": ["2026-12-19T01:00:00+00:00", same_moment],
        },
        {**game, "platform": "steam", "start_time": [same_moment]},
    ]
    assert "Deleted 3 sessions of Hades." in texts(manage, "#gm-status")[0]
    assert texts(manage, SESSION_ROWS) == ["Mon, Nov 30, 9:00 PM · 1h · Xbox"]


def test_a_long_list_is_shortened_in_the_question(manage):
    manage.evaluate(
        """() => { for (let day = 1; day < 9; day++) saved.push({ game: "Tunic", platform: "xbox",
          label: "Xbox", start_time: `2026-10-0${day}T18:00:00+00:00`, seconds: 600 });
          card._loadSaved(true); return settle(); }"""
    )
    pick(manage, "Tunic")
    manage.locator("#gm-select-all").check()
    manage.locator("#gm-delete-session-btn").click()
    lines = texts(manage, ".gm-confirm-line")
    assert (len(lines), lines[2], lines[-1]) == (9, "Total: 1h 20m", "and 3 more")


def test_a_platform_that_couldnt_be_changed_is_explained(manage):
    manage.evaluate("fail.steam = 'Steam <b>said</b> no'")
    pick(manage, "Hades")
    manage.locator("#gm-select-all").check()
    manage.locator("#gm-delete-session-btn").click()
    manage.locator(".gm-confirm-yes").click()
    manage.evaluate("settle(50)")
    status = texts(manage, "#gm-status")[0]
    assert "Not every session was deleted: Steam <b>said</b> no" in status
    assert texts(manage, SESSION_ROWS) == ["Thu, Dec 17, 8:00 PM · 30m · Steam"]


def test_a_late_answer_for_another_game_is_ignored(manage):
    manage.evaluate(
        "() => { late.Hades = new Promise((resolve) => { window.arrive = resolve; }); }"
    )
    pick(manage, "Hades")
    assert texts(manage, ".gm-message") == ["Loading…"]
    pick(manage, "Celeste")
    manage.evaluate("arrive(); settle()")
    assert texts(manage, SESSION_ROWS) == ["Wed, Dec 10, 2025, 1:00 PM · 20m · Xbox"]


def test_chosen_sessions_stay_chosen_while_someone_plays(manage):
    manage.evaluate(
        """() => { for (let hour = 10; hour < 24; hour++) saved.push({ game: "Hades",
          platform: "xbox", label: "Xbox", start_time: `2026-12-10T${hour}:00:00+00:00`,
          seconds: 600 }); }"""
    )
    pick(manage, "Hades")
    manage.locator(".gm-sessions input").nth(12).check()
    manage.evaluate(
        """async () => {
          card.shadowRoot.activeElement?.blur();
          window.list = card.shadowRoot.querySelector(".gm-sessions");
          list.scrollTop = 150;
          play(999999);
          card.hass = hass;
          await settle(600);
        }"""
    )
    assert manage.evaluate("list.isConnected") is False
    assert (
        manage.evaluate("card.shadowRoot.querySelector('.gm-sessions').scrollTop")
        == 150
    )
    assert manage.locator(".gm-sessions input").nth(12).is_checked()
    assert manage.locator("#gm-delete-session-btn").text_content() == "Delete Session"


def test_an_older_session_is_reassigned(manage):
    manage.locator("#gm-action").select_option("reassign")
    pick(manage, "Hades")
    manage.locator("#gm-month").select_option("2026-11")
    manage.locator("#gm-session").select_option(index=1)
    manage.locator("#gm-reassign-player").select_option(
        "sensor.gaming_status_maya_master"
    )
    manage.locator("#gm-reassign-platform").select_option("steam")
    manage.locator("#gm-reassign-btn").click()
    manage.evaluate("settle()")
    assert manage.evaluate(
        "calls.find(([type]) => type === 'reassign_session')[1]"
    ) == {
        "from_player": "Maya",
        "from_platform": "xbox",
        "game": "Hades",
        "start_time": "2026-12-01T02:00:00+00:00",
        "to_player": "Maya",
        "to_platform": "steam",
    }


def test_an_older_integration_lists_recent_sessions(page):
    page.evaluate(SAVED_HISTORY)
    page.evaluate(
        """async () => {
          hass.callWS = async (msg) => {
            if (msg.type === "get_states") return Object.values(hass.states);
            throw { code: "unknown_command" };
          };
          card.remove();
          window.card = addCard("gaming-status-game-management-card", {});
          await settle();
        }"""
    )
    page.locator("#gm-action").select_option("delete")
    assert texts(page, "#gm-game option") == ["Select a game…", "Hades — 1h 30m"]
    pick(page, "Hades")
    assert page.locator(".gm-sessions, #gm-month").count() == 0
    page.locator("#gm-session").select_option(index=1)
    page.locator("#gm-delete-session-btn").click()
    page.locator(".gm-confirm-yes").click()
    page.evaluate("settle()")
    assert deletes(page) == [
        {"player": "Maya", "game": "Hades", "start_time": "2026-12-19T01:00:00+00:00"}
    ]


# Two players whose names differ only by a platform's name, and one whose
# sensor was renamed in Home Assistant.
FAMILY = """() => {
  const day = gamingStatusTodayKey(hass);
  window.member = (id, friendly_name, extra) => {
    for (const platform of ["master", "xbox", "steam"]) {
      setState(`sensor.gaming_status_${id}_${platform}`,
        { friendly_name, secondary: "", recent_sessions: [], ...extra });
    }
  };
  const played = { play_history: { [day]: { Hades: 3600, Celeste: 60 } } };
  member("dad", "Dad Gaming Status", played);
  member("dad_pc", "Dad PC Gaming Status Master", { ...played, recent_sessions: [
    { game: "Hades", platform: "Xbox", platform_key: "xbox", date: day,
      start_time: "2026-12-01T18:00:00+00:00", duration_seconds: 3600 }] });
  member("zoe", "Zoe Xbox", {});
  // Holds each change until it's let through, or refused.
  window.sent = [];
  hass.callService = (domain, action, data) => new Promise((resolve, reject) => {
    sent.push([action, data]);
    window.allow = resolve;
    window.refuse = () => reject(new Error("Not today"));
  });
  window.card = addCard("gaming-status-game-management-card", {});
}"""


@pytest.fixture
def family(page):
    page.evaluate(FAMILY)
    page.locator("#gm-player").select_option("sensor.gaming_status_dad_pc_master")
    return page


def test_a_player_named_after_a_platform_is_their_own_player(family):
    assert texts(family, "#gm-player option") == ["Dad", "Dad PC", "Zoe"]
    family.locator("#gm-game").select_option("Hades")
    family.locator("#gm-new-name").fill("Hades II")
    family.locator("#gm-rename-btn").click()
    family.evaluate("allow()")
    family.locator("#gm-action").select_option("delete")
    family.locator("#gm-game").select_option("Hades")
    family.locator("#gm-delete-btn").click()
    assert texts(family, ".gm-confirm-line")[0] == "Profile: Dad PC"
    family.locator(".gm-confirm-yes").click()
    family.evaluate("allow()")
    assert family.evaluate("sent.map(([action, data]) => [action, data.player])") == [
        ["rename_game", "Dad PC"],
        ["delete_game", "Dad PC"],
    ]
    # Everyone else is called what they were.
    names = family.evaluate("Object.keys(hass.states).map((id) => card._resolvePlayerName(id))")
    assert sorted(set(names)) == ["", "Dad", "Dad PC", "Zoe"]


def test_a_session_is_reassigned_to_the_right_player(family):
    family.locator("#gm-action").select_option("reassign")
    family.locator("#gm-player").select_option("sensor.gaming_status_dad_pc_master")
    family.locator("#gm-game").select_option("Hades")
    family.locator("#gm-session").select_option(index=1)
    family.locator("#gm-reassign-player").select_option("sensor.gaming_status_dad_master")
    family.locator("#gm-reassign-platform").select_option("steam")
    family.locator("#gm-reassign-btn").dblclick(force=True)
    [[action, data]] = family.evaluate("sent")
    assert (action, data["from_player"], data["to_player"]) == (
        "reassign_session",
        "Dad PC",
        "Dad",
    )


def add_session(page):
    page.locator("#gm-action").select_option("add")
    page.locator("#gm-platform").select_option("xbox")
    page.locator("#gm-add-game").fill("Tunic")
    page.locator("#gm-add-start").fill("2025-12-01T18:00")
    page.locator("#gm-add-end").fill("2025-12-01T19:00")


def test_two_taps_add_one_session(family):
    add_session(family)
    button = family.locator("#gm-add-session-btn")
    button.click()
    assert button.is_disabled()
    # Neither typing nor a second tap can send it again meanwhile.
    family.locator("#gm-add-game").fill("Tunic!")
    assert button.is_disabled()
    family.evaluate("card._handleAddSession()")
    assert family.evaluate("sent.map(([action, data]) => [action, data.player])") == [
        ["add_session", "Dad PC"]
    ]
    family.evaluate("allow()")
    family.evaluate("settle()")
    assert "Added a session of Tunic." in texts(family, "#gm-status")
    add_session(family)
    button.click()
    assert family.evaluate("sent.length") == 2


def test_a_refused_change_can_be_tried_again(family):
    add_session(family)
    button = family.locator("#gm-add-session-btn")
    button.click()
    family.evaluate("refuse()")
    family.evaluate("settle()")
    assert texts(family, "#gm-status") == ["Add session failed: Not today"]
    assert family.locator("#gm-add-game").input_value() == "Tunic"
    assert button.is_enabled()
    button.click()
    assert family.evaluate("sent.length") == 2


@pytest.mark.parametrize("name", ["rename", "delete"])
def test_every_change_is_sent_once(family, name):
    family.locator("#gm-action").select_option(name)
    family.locator("#gm-game").select_option("Hades")
    if name == "rename":
        family.locator("#gm-new-name").fill("Hades II")
    button = family.locator(f"#gm-{name}-btn")
    button.click()
    if name == "delete":
        family.locator(".gm-confirm-yes").click()
        family.evaluate("settle()")
    assert button.is_disabled()
    family.evaluate("(n) => { card[n](); }", f"_handle{name.capitalize()}")
    assert family.locator(".gm-confirm-box").count() == 0
    assert family.evaluate("sent.length") == 1
    family.evaluate("refuse()")
    family.evaluate("settle()")
    assert button.is_enabled()


def test_the_game_in_the_question_is_the_one_deleted(family):
    family.locator("#gm-action").select_option("delete")
    family.locator("#gm-game").select_option("Hades")
    family.locator("#gm-delete-btn").click()
    assert texts(family, ".gm-confirm-line")[1] == "Game: Hades (All Platforms)"
    # The sensors change while the question is open, and drop the selection.
    family.evaluate(
        """() => {
          card.shadowRoot.activeElement?.blur();
          member("dad_pc", "Dad PC Gaming Status Master", { play_history: {} });
          card.hass = hass;
        }"""
    )
    assert family.evaluate("card._selectedGame") == ""
    family.locator(".gm-confirm-yes").click()
    assert family.evaluate("sent") == [["delete_game", {"player": "Dad PC", "game": "Hades"}]]


def test_enter_cancels_a_question(family):
    family.locator("#gm-action").select_option("delete")
    family.locator("#gm-game").select_option("Hades")
    family.locator("#gm-delete-btn").focus()
    family.keyboard.press("Enter")
    assert family.evaluate("card.shadowRoot.activeElement.className") == "gm-confirm-cancel"
    family.keyboard.press("Enter")
    assert family.locator(".gm-confirm-box").count() == 0
    assert family.evaluate("sent") == []
    assert family.evaluate("card.shadowRoot.activeElement.id") == "gm-delete-btn"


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


def idle_requests(page, card, config, minutes=60):
    """How often a card asks for its history while nothing changes."""
    page.clock.install()
    page.evaluate(
        """([type, config]) => {
          player("Maya", {});
          const day = { start: "2026-01-01", end: "2026-01-01" };
          window.answer = { start: day.start, bars: [day], players: {
            "sensor.gaming_status_maya_master": { bars: [{ Hades: 3600 }] } } };
          window.asked = () => calls.filter((c) => c[0] === "gaming_status/play_history").length;
          window.card = addCard(type, config);
        }""",
        [card, config],
    )
    for _ in range(minutes):
        page.clock.run_for(60_000)
    return page.evaluate("asked()")


def test_an_idle_history_card_asks_every_five_minutes(page):
    config = {"metric": "hours", "window": "month"}
    assert idle_requests(page, "gaming-status-leaderboard-card", config) <= 13


def test_an_idle_year_calendar_asks_every_fifteen_minutes(page):
    assert idle_requests(page, "gaming-status-calendar-card", {}) <= 5


def test_an_idle_public_page_card_rarely_redraws(page):
    page.evaluate("hass.readOnly = true")
    config = {"metric": "hours", "window": "month"}
    assert idle_requests(page, "gaming-status-leaderboard-card", config, 10) <= 11


@pytest.mark.parametrize("seconds", [5, 59, 61, 200, 299])
def test_a_change_is_still_asked_about_within_a_minute(page, seconds):
    config = {"metric": "hours", "window": "month"}
    assert idle_requests(page, "gaming-status-leaderboard-card", config, 0) == 1
    page.clock.run_for(seconds * 1000)
    page.evaluate("player('Maya', { state: 1 }); card.hass = hass")
    page.clock.run_for(60_000)
    assert page.evaluate("asked()") == 2


def test_history_that_failed_is_asked_for_again_in_a_minute(page):
    page.evaluate(
        """() => {
          const ask = hass.callWS;
          hass.callWS = async (msg) => { await ask(msg); throw new Error("down"); };
        }"""
    )
    config = {"metric": "hours", "window": "month"}
    assert idle_requests(page, "gaming-status-leaderboard-card", config, 5) >= 5


# A slideshow of either card with games A, B, C... each with its own artwork.
# shown() lists every slide's artwork and how visible it is, topmost last.
SLIDES = """
window.art = (name) => `https://art.example.com/${name}.png`;
window.slideshow = (type, names, config = {}) => {
  if (type === "gaming-slideshow-card") {
    for (const id of Object.keys(hass.states)) delete hass.states[id];
    names.forEach((name) => player("P" + name, { current_game: name, game_hero_art: art(name),
      entity_picture: art("face") }));
    for (const id of Object.keys(hass.states)) hass.states[id].state = "online";
  } else {
    player("Maya", {});
    setState("sensor.gaming_status_maya_library_summary", { games: names.map((name) => (
      { title: name, platform: "steam", percent: 100, game_cover_art: art(name) })) });
    config = { display_mode: "slideshow", max_games: 50, ...config };
  }
  return addCard(type, { time_per_slide: 5, transition_time: 1, ...config });
};
window.slidesOf = (card) => [...card.shadowRoot.querySelectorAll(".slide, .ct-slide")];
window.artOf = (slide) => {
  const el = slide.classList.contains("ct-slide") ? slide : slide.firstElementChild;
  return (/com\\/(.*)\\.png/.exec(el.style.backgroundImage) || [])[1] || "";
};
window.shown = (card) => slidesOf(card)
  .map((slide) => { const css = getComputedStyle(slide);
    return [artOf(slide), Number(css.opacity), Number(css.zIndex)]; })
  .filter(([, opacity]) => opacity > 0)
  .sort((a, b) => a[2] - b[2]);
window.current = (card) => artOf(slidesOf(card).find((slide) => slide.style.zIndex === "2"));
window.fades = (card) => slidesOf(card).flatMap((slide) => slide.getAnimations());
true;
"""

SLIDESHOWS = ["gaming-slideshow-card", "gaming-status-completion-tracker-card"]


@pytest.fixture
def slides(page):
    page.clock.install()
    page.evaluate(SLIDES)
    return page


@pytest.mark.parametrize("card", SLIDESHOWS)
def test_slides_take_turns_and_start_over(slides, card):
    slides.evaluate("(type) => { window.card = slideshow(type, ['A', 'B', 'C']); }", card)
    seen = []
    for _ in range(7):
        slides.clock.run_for(2_500)
        slides.evaluate("fades(card).forEach((fade) => fade.finish())")
        slides.wait_for_function("shown(card).length === 1")
        seen.append(slides.evaluate("shown(card)"))
        slides.clock.run_for(2_500)
    # One whole slide each time, and nothing left running until the next.
    assert [[one[0] for one in now] for now in seen] == [[n] for n in "ABCABCA"]
    assert all(now[0][1] == 1 for now in seen)


@pytest.mark.parametrize("card", SLIDESHOWS)
def test_nothing_runs_between_slides(slides, card):
    slides.evaluate("(type) => { window.card = slideshow(type, ['A', 'B', 'C']); }", card)
    slides.clock.run_for(5_000)
    fade = slides.evaluate(
        """() => {
          const [fade, ...more] = fades(card);
          const { duration, easing } = fade.effect.getTiming();
          fade.pause();
          fade.currentTime = 500;
          const during = shown(card);
          fade.finish();
          return { more: more.length, duration, easing, during };
        }"""
    )
    assert (fade["more"], fade["duration"], fade["easing"]) == (0, 1000, "ease")
    # The next one fades in on top of the whole one before it.
    (before, solid, _), (after, partly, _) = fade["during"]
    assert (before, solid, after) == ("A", 1, "B")
    assert 0.5 < partly < 1
    slides.wait_for_function("shown(card).length === 1")
    assert slides.evaluate("[current(card), fades(card).length]") == ["B", 0]
    styles = slides.evaluate("card.shadowRoot.innerHTML")
    assert "@keyframes" not in styles


@pytest.mark.parametrize("card", SLIDESHOWS)
def test_a_slideshow_stops_with_its_card(slides, card):
    slides.evaluate("(type) => { window.card = slideshow(type, ['A', 'B', 'C']); }", card)
    slides.clock.run_for(5_100)
    assert slides.evaluate("current(card)") == "B"
    slides.evaluate(
        """() => {
          window.watcher = { count: 0 };
          new MutationObserver((all) => { watcher.count += all.length; })
            .observe(card.shadowRoot, { attributes: true, subtree: true });
          card.remove();
        }"""
    )
    slides.clock.run_for(60_000)
    assert slides.evaluate("watcher.count") == 0
    # Put back, it starts from the first slide, as an animation does.
    slides.evaluate("document.body.append(card)")
    slides.clock.run_for(100)
    assert slides.evaluate("current(card)") == "A"
    slides.clock.run_for(5_000)
    assert slides.evaluate("current(card)") == "B"


def test_a_changed_slideshow_starts_over_and_an_unchanged_one_doesnt(slides):
    slides.evaluate("() => { window.card = slideshow('gaming-slideshow-card', ['A', 'B', 'C']); }")
    slides.clock.run_for(5_100)
    slides.evaluate(
        """() => {
          const [id] = Object.keys(hass.states);
          setState(id, { ...hass.states[id].attributes }, "online");
          card.hass = hass;
        }"""
    )
    assert slides.evaluate("current(card)") == "B"
    slides.evaluate(
        """() => {
          player("PD", { current_game: "D", game_hero_art: art("D") });
          setState("sensor.gaming_status_pd_master",
            hass.states["sensor.gaming_status_pd_master"].attributes, "online");
          card.hass = hass;
        }"""
    )
    assert slides.evaluate("[current(card), slidesOf(card).length]") == ["A", 4]
    # Down to one game: it stays put.
    slides.evaluate(
        """() => {
          for (const name of ["pa", "pb", "pc"]) {
            const id = `sensor.gaming_status_${name}_master`;
            setState(id, hass.states[id].attributes, "offline");
          }
          card.hass = hass;
        }"""
    )
    slides.clock.run_for(20_000)
    assert slides.evaluate("slidesOf(card).length") == 0
    assert "D.png" in slides.evaluate("card.shadowRoot.innerHTML")


@pytest.mark.parametrize(
    ("config", "duration"),
    [
        ({"time_per_slide": 2, "transition_time": 5}, 2000),
        ({"time_per_slide": "", "transition_time": ""}, 1000),
        ({"time_per_slide": 3, "transition_time": 0}, None),
    ],
)
def test_odd_slideshow_times(slides, config, duration):
    slides.evaluate(
        "(config) => { window.card = slideshow('gaming-slideshow-card', ['A', 'B'], config); }",
        config,
    )
    slides.clock.run_for(5_000)
    fades = slides.evaluate("fades(card).map((fade) => fade.effect.getTiming().duration)")
    assert fades in ([[]] if duration is None else [[], [duration]])
    if duration is None:
        assert slides.evaluate("shown(card)") == [["B", 1, 2]]


def test_a_slideshow_in_the_background_waits_and_catches_up(slides):
    slides.evaluate(
        """() => {
          window.card = slideshow("gaming-slideshow-card", ["A", "B", "C"]);
          Object.defineProperty(document, "hidden", { configurable: true, get: () => window.away });
          window.away = true;
        }"""
    )
    slides.clock.run_for(5_000)
    slides.evaluate("window.now = current(card)")
    slides.clock.run_for(8_000)
    assert slides.evaluate("current(card) === now")
    slides.evaluate("away = false; document.dispatchEvent(new Event('visibilitychange'))")
    # 13 seconds in: the third slide, well past its fade.
    assert slides.evaluate("shown(card)") == [["C", 1, 2]]
    slides.clock.run_for(2_000)
    assert slides.evaluate("current(card)") == "A"


def test_the_completion_tracker_loads_artwork_as_its_needed(slides):
    slides.evaluate(
        """() => {
          const names = Array.from({ length: 30 }, (_, i) => `G${String(i).padStart(2, "0")}`);
          window.card = slideshow("gaming-status-completion-tracker-card", names);
          window.loaded = () => slidesOf(card).filter((slide) => artOf(slide)).length;
        }"""
    )
    assert slides.evaluate("loaded()") == 3
    slides.clock.run_for(5_100)
    assert slides.evaluate("[loaded(), current(card)]") == [4, "G01"]
    slides.clock.run_for(150_000)
    assert slides.evaluate("[loaded(), current(card)]") == [30, "G01"]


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


@pytest.mark.parametrize(
    ("config", "asked", "rows"),
    [
        # The sensors keep only the last 20 sessions.
        ({"metric": "sessions"}, ["week"], "Theo 1,204 Maya 31"),
        ({"metric": "sessions", "window": "year"}, ["year"], "Theo 1,204 Maya 31"),
        # Their lifetime totals go back further than the play history.
        ({"metric": "sessions", "window": "all"}, [], "Maya 5,000 Theo 40"),
        # Saved before All Time was a time window.
        ({"metric": "all_time_sessions"}, [], "Maya 5,000 Theo 40"),
        ({"metric": "all_time_hours", "window": "month"}, [], "Maya 90h Theo 7h"),
        ({"metric": "all_time_top_games"}, [], "Hades 80h"),
    ],
)
def test_the_leaderboard_over_time(page, config, asked, rows):
    found = page.evaluate(
        """async (config) => {
          player("Maya", { all_time_session_count: 5000, all_time_total_hours: 90,
            all_time_top_games: [{ game: "Hades", hours: 80 }] });
          player("Theo", { all_time_session_count: 40, all_time_total_hours: 7 });
          answer = { unit: "day", bars: [{ start: "2026-01-01", end: "2026-01-01" }], players: {
            "sensor.gaming_status_maya_master": { bars: [{}], sessions: 31 },
            "sensor.gaming_status_theo_master": { bars: [{}], sessions: 1204 },
          } };
          const card = addCard("gaming-status-leaderboard-card",
            { show_window_picker: !config.metric.startsWith("all_time"), ...config });
          await settle();
          return { asked: calls.map(([, msg]) => msg.range), picker: !!card._pickerEl,
            text: card.shadowRoot.getElementById("chart-container")
              .textContent.replace(/\\s+/g, " ").trim() };
        }""",
        config,
    )
    assert found["text"] == rows
    assert found["asked"] == asked
    assert found["picker"] is not config["metric"].startswith("all_time")


@pytest.mark.parametrize(
    ("count", "days_ago", "reply", "asked", "row"),
    [
        # The list goes back to the start of the week, or isn't full.
        (20, 9, 5, 0, "Maya - Celeste 10m"),
        (19, 0, 5, 0, "Maya - Celeste 10m"),
        # Something longer can be missing from a full list.
        (20, 0, 5, 1, "Maya - Hades 5h"),
        # The newest session isn't in the last answer yet.
        (20, 0, 0.1, 1, "Maya - Celeste 10m"),
        # A friend's player, or an older Gaming Status.
        (20, 0, None, 1, "Maya - Celeste 10m"),
        (20, 0, "error", 1, "Maya - Celeste 10m"),
    ],
)
def test_the_longest_session_of_a_busy_week(page, count, days_ago, reply, asked, row):
    found = page.evaluate(
        """async ([count, daysAgo, reply]) => {
          const session = (days) => ({ game: "Celeste", duration_seconds: 600,
            start_time: new Date(Date.now() - days * 86400000).toISOString() });
          player("Maya", { recent_sessions: [
            ...Array.from({ length: count - 1 }, () => session(0)), session(daysAgo)] });
          player("Theo", { recent_sessions: [] });
          answer = { bars: [], players: reply === null ? {} : {
            "sensor.gaming_status_maya_master":
              { longest: { game: "Hades", seconds: reply * 3600 } } } };
          if (reply === "error") answer = Promise.reject({ code: "unknown_command" });
          const card = addCard("gaming-status-leaderboard-card", { metric: "longest", max_players: 1 });
          const text = () => card.shadowRoot.getElementById("chart-container")
            .textContent.replace(/\\s+/g, " ").trim();
          const first = text();
          await settle();
          return { first, row: text(), asked: calls.map(([, msg]) => [msg.range, msg.entity_ids]) };
        }""",
        [count, days_ago, reply],
    )
    # There's no wait for the answer.
    assert found["first"] == "Maya - Celeste 10m"
    assert found["row"] == row
    assert found["asked"] == [["week", ["sensor.gaming_status_maya_master"]]] * asked


def test_an_old_all_time_metric_in_the_editor(page):
    found = page.evaluate(
        """() => {
          player("Maya");
          const editor = document.createElement("gaming-status-leaderboard-editor");
          let saved;
          editor.addEventListener("config-changed", (ev) => { saved = ev.detail.config; });
          editor.setConfig(Object.freeze({ metric: "all_time_sessions", window: "calendar" }));
          editor.hass = hass;
          document.body.append(editor);
          const get = (id) => editor.shadowRoot.getElementById(id);
          const shown = [get("metric").value, get("window").value,
            get("window-selector").style.display, get("metric").options.length];
          get("window").value = "month";
          get("window").dispatchEvent(new Event("change", { bubbles: true }));
          return [shown, saved.metric, saved.window, saved.rolling];
        }"""
    )
    assert found == [["sessions", "all", "block", 7], "sessions", "month", False]


LAUNCHER_SESSIONS = """() => {
  const start_time = new Date().toISOString();
  const session = (platform, hours) =>
    ({ game: "Hades", platform, start_time, duration_seconds: hours * 3600 });
  player("Maya", { recent_sessions: [session("Epic", 2), session("Steam", 3),
    session("Battle.net", 1), session("Xbox", 4), session("<i>Odd</i>", 1)] });
  answer = { unit: "week", bars: [], players: { "sensor.gaming_status_maya_master": {
    platforms: { PC: 36000, Xbox: 3600 },
    launchers: { Steam: 18000, Epic: 14400, gsa: 3600 } } } };
  window.split = async (config) => {
    const card = addCard("gaming-status-donut-card", config);
    // It draws once the browser has given it a width.
    for (let i = 0; i < 100 && !card.shadowRoot.querySelector("svg"); i++) await settle();
    return Object.fromEntries([...card.shadowRoot.querySelectorAll("rect[data-platform]")]
      .filter((el) => +el.dataset.hours).map((el) => [el.dataset.platform, +el.dataset.hours]));
  };
}"""


@pytest.mark.parametrize(
    ("config", "hours"),
    [
        ({}, {"Xbox": 4, "PC": 7}),
        (
            {"launchers": ["Epic Games", "Steam"]},
            {"Xbox": 4, "Epic Games": 2, "Steam": 3, "Other PC": 2},
        ),
        ({"launchers": "epic, GOG"}, {"Xbox": 4, "Epic Games": 2, "Other PC": 5}),
        # Nothing on GOG, so PC keeps its name. Consoles aren't launchers.
        ({"launchers": ["GOG", "Xbox", "constructor"]}, {"Xbox": 4, "PC": 7}),
        # Nothing's left for Other PC.
        (
            {"launchers": ["Steam", "Epic", "Battle.net", "<i>Odd</i>"]},
            {"Xbox": 4, "Steam": 3, "Epic Games": 2, "Battle.net": 1, "<i>Odd</i>": 1},
        ),
        (
            {"window": "month", "launchers": ["Epic Games"]},
            {"Xbox": 1, "Epic Games": 4, "Other PC": 6},
        ),
    ],
)
def test_platforms_split_by_launcher(page, config, hours):
    page.evaluate(LAUNCHER_SESSIONS)
    assert page.evaluate("(config) => split(config)", config) == hours


def test_an_older_integration_keeps_pc_together(page):
    page.evaluate(LAUNCHER_SESSIONS)
    page.evaluate("delete answer.players['sensor.gaming_status_maya_master'].launchers")
    shown = page.evaluate("split({ window: 'month', launchers: ['Steam'] })")
    assert shown == {"Xbox": 1, "PC": 10}


@pytest.mark.parametrize(
    ("count", "config", "change", "hours"),
    [
        # 20 sessions of 6 minutes, and the play history has more.
        (20, {}, "", {"Xbox": 1, "PC": 10}),
        (
            20,
            {"launchers": ["Steam"]},
            "",
            {"Xbox": 1, "Steam": 5, "Other PC": 5},
        ),
        # A list that isn't full has everything.
        (19, {}, "", {"PC": 1.9}),
        # A friend's player.
        (20, {}, "answer.players = {}", {"PC": 2}),
        # An older Gaming Status doesn't know the launchers.
        (20, {}, "delete maya.launchers", {"Xbox": 1, "PC": 10}),
        (20, {"launchers": ["Steam"]}, "delete maya.launchers", {"Steam": 2}),
    ],
)
def test_platforms_in_a_busy_week(page, count, config, change, hours):
    page.evaluate(LAUNCHER_SESSIONS)
    page.evaluate(
        """([count, change]) => {
          const maya = answer.players["sensor.gaming_status_maya_master"];
          eval(change);
          player("Maya", { recent_sessions: Array.from({ length: count }, () => ({ game: "Hades",
            platform: "Steam", start_time: new Date().toISOString(), duration_seconds: 360 })) });
        }""",
        [count, change],
    )
    found = page.evaluate("(config) => split(config)", config)
    assert found == pytest.approx(hours)
    asked = page.evaluate("calls.map(([, msg]) => msg.range)")
    assert asked == (["week"] if count == 20 else [])


BUSY_ON_PC = """() => {
  // 20 newer sessions on PC push the PlayStation ones off the player's list.
  const at = (day) => new Date(Date.UTC(2026, 0, day)).toISOString();
  const session = (game, platform, day) => ({ game, platform, date: at(day).slice(0, 10),
    platform_key: platform.toLowerCase(), start_time: at(day), end_time: at(day), duration_seconds: 600 });
  const pc = Array.from({ length: 20 }, (_, i) => session("Celeste", "Steam", 31 - i));
  const ps = [session("Astro Bot", "PlayStation", 11), session("Returnal", "PlayStation", 5)];
  window.busy = (recent) => {
    player("Maya", { recent_sessions: recent });
    setState("sensor.gaming_status_maya_steam", { secondary: "", recent_sessions: pc });
    setState("sensor.gaming_status_maya_playstation", { secondary: "", recent_sessions: ps });
  };
  busy([...pc.slice(0, 19), ps[0]]);
  setState("sensor.gaming_status_maya_library_playstation", { games: [
    ["Returnal", 5], ["Astro Bot", 11], ["Bloodborne", 2], ["Not Maya's", 20], ["Never Played"]]
    .map(([title, day]) => ({ title, percent: 10, _activity_ts: day ? at(day) : null })) });
  window.short = () => busy([ps[0]]);
}"""


def test_recent_activity_finds_older_sessions_on_a_platform(page):
    page.evaluate(BUSY_ON_PC)
    games = """(config) => [...addCard("gaming-status-recent-activity-card", config)
      .shadowRoot.querySelectorAll("[data-details]")].map((el) => el.dataset.details)"""
    only = {"show_platform_steam": False}
    assert page.evaluate(games, only) == ["Astro Bot", "Returnal"]
    # Every session once, though two sensors list most of them.
    everything = page.evaluate(games, {"max_sessions": 20})
    assert everything == ["Celeste"] * 20
    # A list that isn't full has all there is.
    page.evaluate("short()")
    assert page.evaluate(games, only) == ["Astro Bot"]


@pytest.mark.parametrize(
    ("count", "games"),
    [
        (1, ["Astro Bot"]),
        (2, ["Astro Bot", "Returnal"]),
        # The library fills the rest, without games that aren't in the sessions
        # but should be, or that were never played.
        (5, ["Astro Bot", "Returnal", "Bloodborne"]),
    ],
)
def test_the_gamercard_fills_its_rows(page, count, games):
    page.evaluate(BUSY_ON_PC)
    text = page.evaluate(
        """(count) => addCard("gaming-status-gamercard-card", { platform: "playstation",
          single_entity: "sensor.gaming_status_maya_master", recent_games_count: count })
          .shadowRoot.getElementById("gc-content").textContent""",
        count,
    )
    every = ["Astro Bot", "Returnal", "Bloodborne", "Not Maya's", "Never Played"]
    shown = sorted((g for g in every if g in text), key=text.index)
    assert shown == games


def test_the_platforms_editor_lists_the_launchers_players_have(page):
    page.evaluate(LAUNCHER_SESSIONS)
    page.evaluate(
        """() => {
          answer.players["sensor.gaming_status_maya_master"].launchers.GOG = 60;
          window.editor = document.createElement("gaming-status-donut-editor");
          editor.addEventListener("config-changed", (ev) => {
            window.saved = ev.detail.config;
            editor.setConfig(saved);
          });
          editor.setConfig(Object.freeze({ launchers: ["Epic"] }));
          editor.hass = hass;
          document.body.append(editor);
          return settle();
        }"""
    )
    group = page.get_by_role("group", name="PC Launchers to Show Separately")
    # GOG's session is only in the play history.
    names = ["<i>Odd</i>", "Battle.net", "Epic Games", "GOG", "Steam"]
    assert group.locator("label").all_inner_texts() == names
    assert group.get_by_label("Epic Games").is_checked()
    group.get_by_label("Steam").check()
    assert page.evaluate("saved.launchers") == ["Epic Games", "Steam"]
    group.get_by_label("Epic Games").uncheck()
    assert page.evaluate("saved.launchers") == ["Steam"]
    # The other settings still save.
    page.get_by_label("Color Palette").select_option("soft")
    assert page.evaluate("[saved.color_palette, saved.launchers]") == [
        "soft",
        ["Steam"],
    ]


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


def test_the_year_calendar_writes_its_dates_quickly(page):
    wrong, written, days = page.evaluate(
        """async () => {
          player("Maya", {});
          const bars = Array.from({ length: 365 }, (_, i) => {
            const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
            return { start: day, end: day };
          });
          window.answer = { start: "2026-01-01", bars, players: {
            "sensor.gaming_status_maya_master": { bars: bars.map(() => ({ Hades: 3600 })) } } };
          const write = Date.prototype.toLocaleDateString;
          let written = 0;
          Date.prototype.toLocaleDateString = function (...args) {
            written++;
            return write.apply(this, args);
          };
          const card = addCard("gaming-status-calendar-card", {});
          await settle(100);
          Date.prototype.toLocaleDateString = write;
          const squares = [...card.shadowRoot.querySelectorAll("rect[data-day]")];
          const wrong = squares.filter((square) => {
            const [y, m, d] = square.dataset.day.split("-").map(Number);
            const date = new Date(y, m - 1, d).toLocaleDateString(undefined,
              { weekday: "short", month: "short", day: "numeric" });
            return square.getAttribute("aria-label") !== `${date}: 1h`;
          });
          return [wrong.length, written, squares.length];
        }"""
    )
    assert (wrong, days) == (0, 365)
    # The months, weekdays, and summary, but not each day.
    assert written < 50


# Text that tries to become part of the page, in every field a card reads.
HOSTILE = """
window.pwned = () => { window.hit = true; };
const plant = "<img data-planted src=x onerror=pwned()>";
window.text = `HOSTILE"'>${plant}</style></script><script>pwned()</script>' onmouseover='pwned()' data-planted='`;
const art = `https://art.example.com/HOSTILE.png?a='"&quot;);--planted:1;}</style>${plant}`;
const color = `red;--planted:1"'>${plant}`;
const day = gamingStatusTodayKey(hass);
const now = new Date().toISOString();
const session = { game: text, platform: text, platform_key: "steam", label: text, date: day,
  start_time: now, end_time: now, duration_seconds: 3600, game_cover_art: art, game_hero_art: art,
  game_icon_art: art, game_logo_art: art, game_dominant_color: color, launcher: text };
const unlock = { ...session, name: text, description: text, icon_url: art, unlocked_at: now,
  timestamp: now, tier: "gold", rarity: text };
const game = (platform, percent) => ({ title: text, name: text, platform, console: text, percent,
  game_cover_art: art, game_hero_art: art, game_icon_art: art, game_logo_art: art,
  achievements_earned: 5, achievements_total: 10, playtime_hours: 3, _activity_ts: now,
  trophies_earned: { platinum: 1, gold: 1 }, trophies_total: { platinum: 1, gold: 2 } });
const shared = { friendly_name: text + " Gaming Status Master", secondary: text, gamertag: text,
  entity_picture: art, current_game: text, active_platform: text, active_platform_key: "steam",
  game_cover_art: art, game_hero_art: art, game_icon_art: art, game_logo_art: art,
  game_dominant_color: color, color_extraction_enabled: true, play_start_time: now,
  last_played_game: text, current_game_rating: text, achievement_tracking_enabled: true,
  play_history: { [day]: { [text]: 7200 } }, platform_split: { [text]: 3600, Steam: 3600 },
  recent_sessions: [session], recent_achievements: [unlock], total_daily_hours: 1,
  rolling_weekly_hours: 2, calendar_weekly_hours: 2, all_time_total_hours: 9, all_time_session_count: 3,
  all_time_top_games: [{ game: text, hours: 9, seconds: 32400 }, { game: "Hades", hours: 1, seconds: 3600 }],
  rolling_weekly_breakdown: { [text]: 2 }, calendar_weekly_breakdown: { [text]: 2 },
  total_weekly_breakdown: { [text]: 2 }, longest_session: { ...session }, username: text };
setState("sensor.gaming_status_maya_master", shared, "online");
setState("sensor.gaming_status_theo_master", { ...shared, shared_from: text }, "online");
setState("sensor.gaming_status_maya_steam", shared, text);
setState("sensor.gaming_status_maya_xbox", shared, "online");
for (const platform of ["summary", "steam", "playstation", "xbox"]) {
  setState(`sensor.gaming_status_maya_library_${platform}`, { friendly_name: text, gamertag: text,
    game_count: 2, games: [game(platform, 100), { ...game(platform, 50), title: "x" + text }] }, "2");
}
const bar = { start: day, end: day };
const answers = {
  "gaming_status/play_history": { start: day.slice(0, 4) + "-01-01", unit: "day", bars: [bar],
    game_colors: { [text]: color }, players: Object.fromEntries(["maya", "theo"].map((name) => [
      `sensor.gaming_status_${name}_master`, { bars: [{ [text]: 7200 }],
        platform_bars: [{ [text]: 3600, PC: 3600 }], platforms: { [text]: 3600 }, tier_bars: [{ gold: 1 }],
        longest: { ...session, seconds: 3600 }, sessions: 1 }])) },
  "gaming_status/play_sessions": { sessions: [{ ...session, entity_id: "sensor.gaming_status_maya_master",
    seconds: 3600, start: now, end: now }] },
  "gaming_status/play_achievements": { achievements: [
    { ...unlock, entity_id: "sensor.gaming_status_maya_master" }] },
  "gaming_status/saved_games": { games: [{ game: text, platform: "steam", seconds: 3600, sessions: 1 }] },
  "gaming_status/game_sessions": { sessions: [{ ...session, seconds: 3600 }] },
  "gaming_status/game_details": { entity_id: "sensor.gaming_status_maya_master", game: text,
    saved_since: day, total_seconds: 3600, session_count: 1, platforms: { [text]: 3600 },
    first_session: { start: now, platform: text }, last_session: { start: now, seconds: 60, platform: text },
    longest_session: { start: now, seconds: 60 }, unit: "day", bars: [{ ...bar, seconds: 3600 }],
    achievement_count: 1, achievements: [{ ...unlock, platform: text }], cover_art: art, logo_art: art,
    library: [{ platform: text, achievements_earned: 1, achievements_total: 2, percent: 50,
      playtime_hours: 1 }] },
};
hass.callWS = async (msg) => msg.type === "get_states" ? Object.values(hass.states) : answers[msg.type];
window.hass = { ...hass, user: { is_admin: true }, locale: { language: "en-US", time_format: "12" } };
window.deep = (root) => [...root.querySelectorAll("*")]
  .flatMap((el) => [el, ...(el.shadowRoot ? deep(el.shadowRoot) : [])]);
window.planted = (card) => deep(card.shadowRoot).filter((el) => el.hasAttribute("data-planted")
  || [...el.attributes].some((a) => a.name.startsWith("on") && a.value.includes("pwned"))
  || (el.localName === "script")
  || (el.style && el.style.getPropertyValue("--planted"))).map((el) => el.outerHTML.slice(0, 200));
window.hostileCard = async (type, config) => {
  const card = addCard(type, { title: text, ...config });
  await settle();
  // Hovering fills the tooltips, and selecting opens a game's details.
  for (const el of deep(card.shadowRoot)) {
    for (const name of ["mouseover", "mouseenter", "mousemove", "focusin"]) {
      el.dispatchEvent(new MouseEvent(name, { bubbles: true, composed: true }));
    }
    if (planted(card).length) break;
  }
  const opens = card.shadowRoot.querySelector("[data-game], rect[data-day]");
  if (opens) opens.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  await settle();
  const all = deep(card.shadowRoot);
  return { planted: planted(card), hit: Boolean(window.hit),
    reached: all.some((el) => el.localName !== "style" && ([...el.childNodes].some((n) =>
      n.nodeType === 3 && n.data.includes("HOSTILE"))
      || [...el.attributes].some((a) => a.value.includes("HOSTILE")))) };
};
true;
"""

HOSTILE_CONFIGS = {
    "gaming-status-card": [{}, {"show_gamertags": True, "show_friend_names": True}],
    "gaming-slideshow-card": [{}, {"artwork_type": "cover"}],
    "gaming-status-weekly-activity-card": [{}, {"window": "month"}],
    "gaming-status-donut-card": [{}, {"window": "month"}],
    "gaming-status-leaderboard-card": [
        {"metric": metric, "window": window}
        for metric in ("hours", "game_hours", "longest", "achievements")
        for window in ("week", "month")
    ],
    "gaming-status-calendar-card": [
        {"color_by": color, "show_player_picker": True}
        for color in ("hours", "platform", "game", "player")
    ]
    + [{"metric": "achievements"}],
    "gaming-status-parental-controls-card": [{}],
    "gaming-status-recent-activity-card": [{}, {"show_achievements": True}],
    "gaming-status-game-management-card": [{}],
    "gaming-status-playstation-trophies-card": [{}],
    "gaming-status-completion-tracker-card": [
        {"display_mode": "slideshow"},
        {"display_mode": "grid"},
        {"display_mode": "list", "filter": "near"},
    ],
    "gaming-status-stats-card": [{}],
    "gaming-status-library-card": [{}],
    "gaming-status-gamercard-card": [{}],
}


def test_hostile_text_covers_every_card(page):
    types = page.evaluate("customCards.map(({ type }) => type)")
    assert sorted(types) == sorted(HOSTILE_CONFIGS)


@pytest.mark.parametrize("card", HOSTILE_CONFIGS)
def test_text_never_becomes_part_of_the_page(page, card):
    page.evaluate(HOSTILE)
    if card == "gaming-status-parental-controls-card":
        page.evaluate("setState('switch.gaming_status_enable_parental', {}, 'on')")
        for rule in ("screen_time", "curfew", "ratings"):
            page.evaluate(
                "(id) => setState(id, { friendly_name: text }, 'on')",
                f"switch.gaming_status_maya_parental_{rule}",
            )
    for config in HOSTILE_CONFIGS[card]:
        for extra in ({}, {"single_entity": "sensor.gaming_status_maya_master"}):
            result = page.evaluate(
                "([type, config]) => hostileCard(type, config)", [card, {**config, **extra}]
            )
            assert result == {"planted": [], "hit": False, "reached": True}, config


@pytest.mark.parametrize("card", HOSTILE_CONFIGS)
def test_a_cards_settings_never_become_part_of_its_editor(page, card):
    page.evaluate(HOSTILE)
    planted, hit = page.evaluate(
        """async (type) => {
          const editor = await customElements.get(type).getConfigElement();
          const { grid_options, ...stub } = customElements.get(type).getStubConfig() || {};
          const config = Object.fromEntries(Object.entries(stub)
            .map(([key, value]) => [key, typeof value === "string" ? text : value]));
          editor.setConfig({ ...config, type: "custom:" + type, title: text, manual_entities: text,
            custom_colors: text, avatar_name_map: text, selected_entities: text });
          editor.hass = hass;
          document.body.append(editor);
          await settle();
          return [planted(editor), Boolean(window.hit)];
        }""",
        card,
    )
    assert (planted, hit) == ([], False)
