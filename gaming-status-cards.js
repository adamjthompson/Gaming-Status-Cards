// ====================================================================
// SHARED: NAMED COLOR PALETTES
// ====================================================================

const GAMING_STATUS_PALETTES = {
  vivid: {
    label: "Vivid (Default)",
    colors: ["#FFBE0B", "#FB5607", "#FF006E", "#8338EC", "#3A86FF", "#38B000", "#AF0E8E", "#A428BD", "#B71A2A", "#5329FA"],
  },
  material: {
    label: "Material",
    colors: ["#BB1B1B", "#1453FF", "#AA0E95", "#04A45F", "#A467E9", "#C91D78", "#D16B05", "#57A117", "#9C0FB8", "#8161FF"],
  },
  muted: {
    label: "Muted",
    colors: ["#A55050", "#575BDB", "#8B8B1D", "#7F4186", "#8A6BC7", "#D63D80", "#417722", "#236CA4", "#B14F25", "#3B9B6B"],
  },
  soft: {
    label: "Soft",
    colors: ["#C63939", "#613EEF", "#D05DC4", "#9045C9", "#CD517E", "#2180ED", "#D2742D", "#EF3E67", "#E12D9F", "#3B5CE3"],
  },
};

// Normalizes a card's persisted config into an explicit color_palette value.
// Preserves pre-existing custom_colors setups for users upgrading from before this feature.
function gamingStatusNormalizePalette(config) {
  if (config.color_palette) return config.color_palette;
  return config.custom_colors && String(config.custom_colors).trim() ? "custom" : "vivid";
}

// Splits on commas outside parentheses, so "rgb(255,190,11), #3a86ff" (the
// format the editors' placeholders show) stays two colors, and keeps only
// entries the browser accepts as a color -- these are written straight into
// SVG fill and style attributes. They must also use only the characters a
// color needs (hex, names, rgb()/hsl()/var() with numbers, %, /, -):
// CSS.supports() alone also accepts e.g. var(--x,"...") or url(), whose
// quotes and brackets could break out of those attributes.
const GAMING_STATUS_COLOR_CHARS_RE = /^[#\w\s.,%()\/-]+$/;
function gamingStatusParseCustomColors(raw) {
  const canCheck = typeof CSS !== "undefined" && typeof CSS.supports === "function";
  return String(raw || "")
    .split(/,(?![^(]*\))/)
    .map(c => c.trim())
    .filter(c => c
      && GAMING_STATUS_COLOR_CHARS_RE.test(c)
      && !/url\(/i.test(c)
      && (!canCheck || CSS.supports("color", c)));
}

function gamingStatusResolvePalette(config) {
  if (config.color_palette === "custom") {
    const custom = gamingStatusParseCustomColors(config.custom_colors);
    return custom.length ? custom : GAMING_STATUS_PALETTES.vivid.colors;
  }
  const preset = GAMING_STATUS_PALETTES[config.color_palette];
  return preset ? preset.colors : GAMING_STATUS_PALETTES.vivid.colors;
}

// ====================================================================
// SHARED: DAYS IN HOME ASSISTANT'S TIME ZONE
// ====================================================================
// play_history and the weekly totals are keyed by Home Assistant's own
// local dates, so the charts bucket days by its time zone (hass.config
// .time_zone) rather than the viewer's browser clock -- otherwise a viewer
// in another time zone (a public-page visitor, or travelling) saw every bar
// shifted by a day. Falls back to the browser's zone when the time zone is
// unknown (e.g. an older integration's public page) or not recognized.
const GAMING_STATUS_ZONE_FORMATS = new Map();
function gamingStatusZoneFormat(timeZone) {
  let fmt = GAMING_STATUS_ZONE_FORMATS.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23",
      year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric",
    });
    GAMING_STATUS_ZONE_FORMATS.set(timeZone, fmt);
  }
  return fmt;
}

function gamingStatusZoneParts(timeZone, ms) {
  const out = {};
  for (const p of gamingStatusZoneFormat(timeZone).formatToParts(new Date(ms))) out[p.type] = p.value;
  return {
    y: +out.year, m: +out.month, d: +out.day,
    h: (+out.hour) % 24, min: +out.minute, s: +out.second,
  };
}

function gamingStatusTimeZone(hass) {
  return (hass && hass.config && hass.config.time_zone) || null;
}

// {y, m, d, weekday} of today, in Home Assistant's time zone.
function gamingStatusToday(hass, now) {
  const ref = now || new Date();
  const tz = gamingStatusTimeZone(hass);
  if (tz) {
    try {
      const p = gamingStatusZoneParts(tz, ref.getTime());
      if (p.y && p.m && p.d) {
        return { y: p.y, m: p.m, d: p.d, weekday: new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() };
      }
    } catch (e) { /* unrecognized time zone -- use the browser's */ }
  }
  return { y: ref.getFullYear(), m: ref.getMonth() + 1, d: ref.getDate(), weekday: ref.getDay() };
}

// "YYYY-MM-DD" keys of the reporting window, oldest first. Rolling = past 7
// days (today + 6 prior days); Calendar = since the most recent Sunday.
// Steps whole calendar days (not 24-hour blocks), so a daylight-saving
// change inside the window can't skip or repeat a day.
function gamingStatusWindowDays(hass, isCalendar, now) {
  const t = gamingStatusToday(hass, now);
  const daysBack = isCalendar ? t.weekday : 6;
  const days = [];
  for (let i = daysBack; i >= 0; i--) {
    const d = new Date(Date.UTC(t.y, t.m - 1, t.d - i));
    days.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`);
  }
  return days;
}

// Timestamp (ms) of midnight starting the given "YYYY-MM-DD" day, in Home
// Assistant's time zone.
function gamingStatusDayStart(hass, dayKey) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const tz = gamingStatusTimeZone(hass);
  if (tz) {
    try {
      // Midnight UTC, shifted by the zone's offset; re-checked once in case
      // the first shift lands on the other side of a daylight-saving change.
      const utcMidnight = Date.UTC(y, m - 1, d);
      let ts = utcMidnight;
      for (let k = 0; k < 2; k++) {
        const p = gamingStatusZoneParts(tz, ts);
        const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ts / 1000) * 1000;
        ts = utcMidnight - offset;
      }
      if (!isNaN(ts)) return ts;
    } catch (e) { /* unrecognized time zone -- use the browser's */ }
  }
  return new Date(y, m - 1, d).getTime();
}

// Start-of-window timestamp (ms) for the selected reporting window: midnight,
// in Home Assistant's time zone, at the start of its first day.
function gamingStatusWindowStart(isCalendar, hass, now) {
  return gamingStatusDayStart(hass, gamingStatusWindowDays(hass, isCalendar, now)[0]);
}

// Today's "YYYY-MM-DD" in Home Assistant's time zone. Part of the charts'
// change hashes, so they move on to the new day at midnight even when no
// tracked entity has changed since.
// Several cards build this on every update; the date can only change at a
// minute boundary, so it's worked out once per minute (and time zone).
const GAMING_STATUS_TODAY_KEY_CACHE = { stamp: null, key: "" };
function gamingStatusTodayKey(hass) {
  const stamp = `${gamingStatusTimeZone(hass) || ""}|${Math.floor(Date.now() / 60000)}`;
  if (GAMING_STATUS_TODAY_KEY_CACHE.stamp === stamp) return GAMING_STATUS_TODAY_KEY_CACHE.key;
  const t = gamingStatusToday(hass);
  const key = `${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`;
  GAMING_STATUS_TODAY_KEY_CACHE.stamp = stamp;
  GAMING_STATUS_TODAY_KEY_CACHE.key = key;
  return key;
}

// ====================================================================
// SHARED: LONGER TIME WINDOWS (MONTH, YEAR, ALL TIME)
// ====================================================================
// The weekly windows read the sensors. The longer ones ask the integration's
// play history, because the sensors keep only about 8 days.

const GAMING_STATUS_LONG_WINDOWS = ["month", "year", "all"];
const GAMING_STATUS_WINDOW_LABELS = { week: "Week", month: "Month", year: "Year", all: "All Time" };
// How long an answer is used before asking again.
const GAMING_STATUS_HISTORY_TTL = 60000;

// A card's Time Window. Cards saved before the Rolling setting existed have
// "rolling" or "calendar" here, which both mean a week.
function gamingStatusConfigWindow(config) {
  return GAMING_STATUS_WINDOW_LABELS[config.window] ? config.window : "week";
}

// Whether weeks, months, and years run up to today, rather than from Sunday,
// the 1st, or January 1. Cards saved before the setting existed keep what
// they showed, so theirs comes from the window's old name.
function gamingStatusRolling(config) {
  if (config.rolling !== undefined && config.rolling !== null && config.rolling !== "") {
    return config.rolling === true || config.rolling === "true";
  }
  return !["calendar", "month", "year"].includes(config.window);
}

// The window a card shows now: the viewer's pick, or the card's own setting.
function gamingStatusWindow(card) {
  return card._pickedWindow || gamingStatusConfigWindow(card.config);
}

// A week from Sunday, for the data the sensors hold.
function gamingStatusIsCalendarWeek(card) {
  return !gamingStatusRolling(card.config);
}

// The config after an editor changes Time Window or Rolling. Both are saved,
// so changing one on an older card doesn't change what the other means.
function gamingStatusWithWindow(config, field, value) {
  const next = { ...config, window: gamingStatusConfigWindow(config), rolling: gamingStatusRolling(config) };
  next[field] = field === "rolling" ? value === "true" || value === true : value;
  return next;
}

function gamingStatusRollingOptionsHTML(config) {
  const on = gamingStatusRolling(config);
  return `<option value="true" ${on ? "selected" : ""}>On</option><option value="false" ${on ? "" : "selected"}>Off</option>`;
}

// Whether a card shows achievements and trophies instead of playtime. On the
// Leaderboard, that's one of its metrics.
function gamingStatusShowsAchievements(config) {
  return config.show === "achievements" || config.metric === "achievements";
}

function gamingStatusShowOptionsHTML(config) {
  const on = gamingStatusShowsAchievements(config);
  return `<option value="playtime" ${on ? "" : "selected"}>Playtime</option><option value="achievements" ${on ? "selected" : ""}>Achievements</option>`;
}

const GAMING_STATUS_SHOW_HELP = "Achievements counts the achievements and trophies unlocked. Unlocks without a date aren't included.";

function gamingStatusAchievementCount(n) {
  return `${n.toLocaleString()} ${n === 1 ? "achievement" : "achievements"}`;
}

// PlayStation's trophy tiers: label, color, and official image. Other platforms' achievements have none, so a
// chart stacked by tier leaves them out.
const GAMING_STATUS_TIERS = {
  bronze: ["Bronze", "rgb(205, 127, 50)", "https://static.wikia.nocookie.net/playstation/images/6/65/Bronze_trophy.png"],
  silver: ["Silver", "rgb(192, 192, 192)", "https://static.wikia.nocookie.net/playstation/images/c/c8/Silver_trophy.png"],
  gold: ["Gold", "rgb(255, 215, 0)", "https://static.wikia.nocookie.net/playstation/images/f/fd/Gold_trophy.png"],
  platinum: ["Platinum", "rgb(159, 216, 232)", "https://static.wikia.nocookie.net/playstation/images/2/2d/Platinum_trophy.png"],
};

// Whether a window comes from the play history: everything but this week.
// Achievements always do, and so does the number of sessions: the sensors
// keep only the last 20, which can be less than a week's.
function gamingStatusNeedsHistory(card, win) {
  return gamingStatusShowsAchievements(card.config) || card.config.metric === "sessions" || GAMING_STATUS_LONG_WINDOWS.includes(win) || gamingStatusBack(card) > 0;
}

function gamingStatusArrowsOn(card) {
  const on = card.config.show_period_arrows;
  // The public page has only the current periods.
  return (on === true || on === "true") && !(card._hass && card._hass.readOnly);
}

// How many periods before the current one the viewer has gone.
function gamingStatusBack(card) {
  return gamingStatusArrowsOn(card) && gamingStatusWindow(card) !== "all" ? card._periodsBack || 0 : 0;
}

// Forgets what the viewer picked, when the card's settings change.
function gamingStatusResetView(card) {
  card._pickedWindow = null;
  card._periodsBack = 0;
}

// The part of a card's change hash for its time window.
function gamingStatusWindowHash(card) {
  return [gamingStatusWindow(card), gamingStatusRolling(card.config), gamingStatusPickerOn(card.config),
    gamingStatusArrowsOn(card), gamingStatusBack(card)].join("|");
}

function gamingStatusWindowOptionsHTML(config) {
  const current = gamingStatusConfigWindow(config);
  return Object.entries(GAMING_STATUS_WINDOW_LABELS)
    .map(([key, label]) => `<option value="${key}" ${current === key ? "selected" : ""}>${label}</option>`)
    .join("");
}

const GAMING_STATUS_WINDOW_HELP = "Month, Year, and All Time need Gaming Status 2026.12.13 or later.";
const GAMING_STATUS_ROLLING_HELP = "On: the past 7 days, 4 weeks, or 12 months. Off: since Sunday, the 1st of the month, or January 1. All Time is the same either way.";
const GAMING_STATUS_ARROWS_HELP = "Show arrows for going back to earlier weeks, months, or years. They change only the viewer's own screen, and aren't shown on All Time or the public page.";
const GAMING_STATUS_PICKER_HELP = "Show Week, Month, Year, and All buttons on the card. Each viewer's choice affects only their own screen, and resets when the page is reloaded.";

function gamingStatusPickerOn(config) {
  return config.show_window_picker === true || config.show_window_picker === "true";
}

function gamingStatusPickerOptionsHTML(config, field = "show_window_picker") {
  const on = config[field] === true || config[field] === "true";
  return `<option value="false" ${on ? "" : "selected"}>Off</option><option value="true" ${on ? "selected" : ""}>On</option>`;
}

const GAMING_STATUS_PICKER_CHOICES = [["week", "Week"], ["month", "Month"], ["year", "Year"], ["all", "All"]];

// 100% in a card narrower than 400px (as on a phone), otherwise 0: puts the
// title and the buttons on a line each there, and side by side elsewhere.
const GAMING_STATUS_PICKER_MIN_WIDTH = "clamp(0px, calc((400px - 100%) * 999), 100%)";

// Adds, updates or removes the card's range buttons, beside or below its
// title.
function gamingStatusSyncPicker(card, titleEl, show) {
  let el = card._pickerEl;
  if (!show) {
    if (el) {
      el.parentElement.replaceWith(titleEl);
      titleEl.style.flex = titleEl.style.minWidth = "";
    }
    card._pickerEl = null;
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "Time window");
    el.style.cssText = `display:flex;box-sizing:border-box;min-width:${GAMING_STATUS_PICKER_MIN_WIDTH};margin:2px 0 12px;border:1px solid var(--divider-color,rgba(128,128,128,0.4));border-radius:6px;overflow:hidden;`;
    for (const [value, label] of GAMING_STATUS_PICKER_CHOICES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = label;
      btn.dataset.window = value;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        card._pickedWindow = value;
        card._periodsBack = 0;
        card.hass = card._hass;
      });
      el.append(btn);
    }
    const header = document.createElement("div");
    header.style.cssText = "display:flex;flex-wrap:wrap;justify-content:flex-end;column-gap:12px;";
    titleEl.replaceWith(header);
    titleEl.style.flex = "1 1 0";
    titleEl.style.minWidth = GAMING_STATUS_PICKER_MIN_WIDTH;
    header.append(titleEl, el);
    card._pickerEl = el;
  }
  const current = gamingStatusWindow(card);
  for (const btn of el.children) {
    const on = btn.dataset.window === current;
    btn.setAttribute("aria-pressed", String(on));
    btn.style.cssText = "flex:1 0 auto;border:0;padding:0 10px;height:28px;font:inherit;font-size:13px;line-height:28px;cursor:pointer;outline-offset:-2px;"
      + (on ? "background:var(--primary-color,#03a9f4);color:var(--text-primary-color,#fff);" : "background:transparent;color:var(--primary-text-color);");
  }
}

// Requests in progress, so cards that ask the same thing share one.
const GAMING_STATUS_HISTORY_REQUESTS = new Map();
function gamingStatusRequestHistory(hass, range, rolling, back, entityIds, daily, achievements) {
  const key = `${range}|${daily}|${achievements}|${rolling}|${back}|${entityIds.join()}`;
  let request = GAMING_STATUS_HISTORY_REQUESTS.get(key);
  if (!request) {
    request = hass.callWS({
      type: "gaming_status/play_history", range, entity_ids: entityIds, ...(rolling ? { rolling } : {}), ...(back ? { back } : {}),
      ...(daily ? { daily } : {}), ...(achievements ? { achievements } : {}),
    });
    GAMING_STATUS_HISTORY_REQUESTS.set(key, request);
    const done = () => GAMING_STATUS_HISTORY_REQUESTS.delete(key);
    request.then(done, done);
  }
  return request;
}

// The play history for a card's window: {data}, {error}, or {} while the
// first answer is on its way. The card is updated again when one arrives.
// An answer older than the time limit stays up until its replacement comes.
function gamingStatusCardHistory(card, range, entityIds) {
  const rolling = range !== "all" && gamingStatusRolling(card.config);
  const back = gamingStatusBack(card);
  const key = `${range}|${rolling}|${back}|${entityIds.join()}|${gamingStatusTodayKey(card._hass)}`;
  let store = card._history;
  if (!store || store.key !== key) {
    if (store) clearTimeout(store.timer);
    store = card._history = { key, at: 0 };
  }
  const refresh = () => {
    if (card._history !== store) return;
    card._lastHash = null;
    card.hass = card._hass;
  };
  // The public page's own snapshot is the answer there, so it's never old.
  // A year of days is a larger answer, so it's asked for less often.
  const ttl = card._hass.readOnly ? 1000 : GAMING_STATUS_HISTORY_TTL * (card._daily ? 5 : 1);
  const age = Date.now() - store.at;
  if (store.loading) return store;
  if (age >= ttl) {
    store.loading = true;
    clearTimeout(store.timer);
    store.timer = null;
    const settle = (result) => {
      store.loading = false;
      store.at = Date.now();
      store.error = result.error;
      if (result.data) store.data = result.data;
      store.answered = !result.error;
      refresh();
      store.answered = false;
    };
    gamingStatusRequestHistory(card._hass, range, rolling, back, entityIds, !!card._daily, gamingStatusShowsAchievements(card.config)).then(
      data => settle({ data }), error => settle({ error: error || {} }));
  } else {
    // Something changed since the answer, such as a session ending. Ask
    // again once it's old enough, even if nothing else changes by then.
    // Right after an answer nothing has, so that can wait longer: only a
    // change to the saved history alone needs it.
    const slow = card._hass.readOnly ? 60000 : card._daily ? 900000 : 300000;
    const due = store.at + (store.answered ? Math.max(ttl, slow) : ttl);
    if (store.timer && due >= store.due) return store;
    clearTimeout(store.timer);
    store.due = due;
    store.timer = setTimeout(() => {
      store.timer = null;
      if (card.isConnected) refresh();
      // Its view is closed, so it asks again when that's next opened.
      else card._lastHash = null;
    }, due - Date.now());
  }
  return store;
}

// How many sessions the integration keeps in a sensor's recent_sessions.
const GAMING_STATUS_MAX_RECENT_SESSIONS = 20;

// A player's latest sessions, given their master sensor's ID. When its list is
// full, each platform's own list can go back further, so a card that shows
// only some platforms isn't left with too few.
function gamingStatusPlayerSessions(hass, masterId) {
  const listOf = (id) => hass.states[id]?.attributes.recent_sessions || [];
  const sessions = listOf(masterId);
  if (sessions.length < GAMING_STATUS_MAX_RECENT_SESSIONS || !masterId.endsWith("_master")) return sessions;
  const found = new Map();
  const siblings = Object.keys(GAMING_STATUS_PLATFORM_LABELS).map(p => masterId.replace(/_master$/, `_${p}`));
  for (const s of [...sessions, ...siblings.flatMap(listOf)]) {
    const key = `${s.start_time || `${s.date}|${s.game}`}|${s.platform}`;
    if (!found.has(key)) found.set(key, s);
  }
  return [...found.values()];
}

// This week's play history for the players whose sensors can't list all of
// this week's sessions, because their list is full and doesn't go back to the
// start of the week. {} until the answer comes, or if there isn't one: cards
// show what the list has.
function gamingStatusFullWeek(card, entityIds, windowStart) {
  const ids = entityIds.filter(id => {
    const sessions = card._hass.states[id]?.attributes.recent_sessions;
    return Array.isArray(sessions) && sessions.length >= GAMING_STATUS_MAX_RECENT_SESSIONS
      && sessions.every(s => !(Date.parse(s.start_time || s.date || "") < windowStart));
  }).sort();
  return ids.length ? gamingStatusCardHistory(card, "week", ids).data?.players || {} : {};
}

// What to show instead of a chart while there's nothing to draw, or "".
function gamingStatusHistoryMessage(store, daily, achievements) {
  if (store.data) return "";
  if (!store.error) return "Loading\u2026";
  if (achievements && ["unknown_command", "invalid_format"].includes(store.error.code)) {
    return "Update Gaming Status to 2026.12.14 or later to see achievements here.";
  }
  // Older versions don't know the command, or refuse a year of days.
  if (daily && ["unknown_command", "invalid_format"].includes(store.error.code)) {
    return "Update Gaming Status to 2026.12.14 or later to see this card.";
  }
  if (store.error.code === "unknown_command") {
    return "Update Gaming Status to 2026.12.13 or later to see this time window.";
  }
  // The first 2026.12.13 builds answer, but refuse a rolling window or an
  // earlier period. They have the same version number, so naming one wouldn't help.
  return store.error.code === "invalid_format"
    ? "Install the newest Gaming Status release to see this time window."
    : "Couldn't load the play history.";
}

function gamingStatusShowMessage(card, contentEl, text) {
  contentEl.innerHTML = `<div style="padding:20px;color:var(--secondary-text-color);font-style:italic;">${gamingStatusEscapeHTML(text)}</div>`;
  card._lastDataHash = null;
  card._lastRenderArgs = null;
}

// The play history to draw, or null when the card has nothing new to draw
// yet. While another period loads, the last one stays up, faded, so the card
// doesn't change size twice.
function gamingStatusHistoryToDraw(card, win, entityIds, contentEl) {
  const store = gamingStatusCardHistory(card, win, entityIds);
  if (!store.data && !store.error && contentEl.hasChildNodes()) {
    contentEl.style.opacity = "0.5";
    return null;
  }
  const message = gamingStatusHistoryMessage(store, card._daily, gamingStatusShowsAchievements(card.config));
  if (message) gamingStatusShowMessage(card, contentEl, message);
  gamingStatusSyncArrows(card, contentEl, store.data);
  return message ? null : store.data;
}

// The dates between the arrows, such as "Dec 13 \u2013 Dec 19", "December 2026",
// or "2026".
function gamingStatusPeriodLabel(card, win, start, end) {
  const parse = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
  const from = parse(start), to = parse(end);
  if (!gamingStatusRolling(card.config)) {
    if (win === "year") return String(from.getFullYear());
    if (win === "month") return from.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }
  const thisYear = gamingStatusToday(card._hass).y;
  const options = win === "year" ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" };
  if (from.getFullYear() !== thisYear || to.getFullYear() !== thisYear) options.year = "numeric";
  return `${from.toLocaleDateString(undefined, options)} \u2013 ${to.toLocaleDateString(undefined, options)}`;
}

// Adds, updates or removes the arrows above the chart. `data` is the play
// history shown, if any: this week comes from the sensors instead.
function gamingStatusSyncArrows(card, contentEl, data, show = true) {
  if (contentEl.style.opacity) contentEl.style.opacity = "";
  const win = gamingStatusWindow(card);
  let el = card._arrowsEl;
  if (!show || win === "all" || !gamingStatusArrowsOn(card)) {
    if (el) el.remove();
    card._arrowsEl = null;
    return;
  }
  const go = (back) => {
    card._periodsBack = back;
    card.hass = card._hass;
  };
  if (!el) {
    el = card._arrowsEl = document.createElement("div");
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "Time period");
    el.style.cssText = "display:flex;justify-content:center;align-items:center;margin-bottom:8px;";
    const add = (text, css, target) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = text;
      btn.style.cssText = `border:0;background:transparent;color:var(--primary-text-color);font:inherit;${css}`;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        go(target());
      });
      el.append(btn);
    };
    const arrow = "font-size:24px;line-height:32px;width:44px;height:32px;padding:0;";
    add("\u2039", arrow, () => gamingStatusBack(card) + 1);
    // Wide enough that the arrows stay put for most dates.
    add("", "font-size:14px;line-height:32px;min-width:150px;padding:0 4px;", () => 0);
    add("\u203a", arrow, () => Math.max(0, gamingStatusBack(card) - 1));
    contentEl.before(el);
  }
  const back = gamingStatusBack(card);
  const [prev, label, next] = el.children;
  const enable = (btn, on) => {
    btn.disabled = !on;
    btn.style.cursor = on ? "pointer" : "default";
  };
  if (data) {
    label.textContent = gamingStatusPeriodLabel(card, win, data.start, data.bars[data.bars.length - 1].end);
  } else if (!gamingStatusNeedsHistory(card, win)) {
    const days = gamingStatusWindowDays(card._hass, gamingStatusIsCalendarWeek(card));
    label.textContent = gamingStatusPeriodLabel(card, win, days[0], days[days.length - 1]);
  } else {
    label.textContent = "";
  }
  prev.setAttribute("aria-label", `Previous ${win}`);
  next.setAttribute("aria-label", `Next ${win}`);
  label.title = back ? `Back to the current ${win}` : "";
  // Without an answer there's no telling what's earlier, except from this
  // week, which doesn't ask.
  enable(prev, data ? data.has_earlier !== false : !gamingStatusNeedsHistory(card, win));
  enable(label, back > 0);
  enable(next, back > 0);
  prev.style.opacity = prev.disabled ? "0.3" : "";
  next.style.opacity = next.disabled ? "0.3" : "";
}

// The two label lines under a longer window's bar. The chart leaves out a
// second line that only repeats the one before it.
function gamingStatusBarLabels(data, index) {
  const { start, end } = data.bars[index];
  const [y, m, d] = start.split("-").map(Number);
  const [, em, ed] = end.split("-").map(Number);
  if (data.unit === "week") return [`${m}/${d}`, start === end ? "" : `to ${em}/${ed}`];
  if (data.unit === "year") return [String(y), ""];
  const month = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
  return [month, String(y)];
}

// Buckets a session's platform string into the groups the Platforms card
// charts. Anything that isn't Xbox, PlayStation or Nintendo (Steam, Playnite,
// Discord, GSA, bare PC, …) rolls up into PC, matching the integration's own
// split (its platform_split groups).
function gamingStatusPlatformBucket(platform) {
  const p = String(platform || "").toLowerCase();
  if (p.includes("xbox")) return "Xbox";
  if (p.includes("playstation") || p.includes("ps4") || p.includes("ps5")) return "PlayStation";
  if (p.includes("nintendo")) return "Nintendo";
  return "PC";
}

function gamingStatusPaletteOptionsHTML(selected) {
  const presetOpts = Object.entries(GAMING_STATUS_PALETTES)
    .map(([key, p]) => `<option value="${key}" ${selected === key ? "selected" : ""}>${p.label}</option>`)
    .join("");
  return `${presetOpts}<option value="custom" ${selected === "custom" ? "selected" : ""}>Custom Colors</option>`;
}

// ====================================================================
// SHARED: GENERAL-PURPOSE HELPERS
// ====================================================================

const GAMING_STATUS_DEFAULT_ENTITIES_PATTERN = "_master";

// Strips the trailing "Gaming Status"/"Master"/platform-name suffixes HA
// tacks onto a gaming_status entity's friendly_name, leaving just the
// player's name (e.g. "Player1 Gaming Status Master" -> "Player1"). Includes the
// platform words (Steam/Xbox/...) too, not just "Master", so this stays
// correct for any entities_pattern, not only the default "_master" suffix.
// Only words at the END are stripped: matching them anywhere also cut them
// out of the middle of a name ("Joe Steamer" -> "Joeer", "Al Masterson" ->
// "Alson"), and Game Management sends this name to the history services.
const GAMING_STATUS_NAME_SUFFIX_RE = /(?:\s+(?:Gaming Status Agent|Gaming Status|Master|GSA|Chart|Steam|Xbox|PlayStation|Nintendo|PC|Custom|Discord|Playnite))+\s*$/i;
function gamingStatusCleanPlayerName(rawName) {
  return String(rawName).replace(GAMING_STATUS_NAME_SUFFIX_RE, "").trim();
}

// The name exactly as it's set up in Gaming Status, for changing a player's
// history: "Dad PC" can be a player of their own, next to "Dad". Their sensor
// is called "<name> Gaming Status". One that isn't was renamed in Home
// Assistant, so its name is only cleaned up as usual.
function gamingStatusFullPlayerName(rawName) {
  const name = String(rawName);
  const full = name.replace(/\s+Gaming Status(?:\s+Master)?\s*$/i, "");
  return full === name ? gamingStatusCleanPlayerName(name) : full.trim();
}

// A friend's player (shared through Gaming Status Server) carries the
// friend's name in `shared_from`; "" for the household's own players.
function gamingStatusSharedFrom(stateObj) {
  const from = stateObj && stateObj.attributes ? stateObj.attributes.shared_from : "";
  return typeof from === "string" ? from.trim() : "";
}

// A small mdi:account-multiple after a friend's player's name, in the
// secondary text color and a little larger than the text. Its margins make
// it take up exactly one line (1lh), aligned to the line's top, so it sits
// centered on the line and never moves the text or adds height (browsers
// without the lh unit use the plain margin before it); hovering
// it says whose player it is. With show_friend_names, the friend's name
// follows it. "" for the household's own players.
function gamingStatusFriendBadge(sharedFrom, showName) {
  if (!sharedFrom) return "";
  showName = showName === true || showName === "true";
  const safe = gamingStatusEscapeHTML(sharedFrom);
  return `<ha-icon icon="mdi:account-multiple" title="Shared by ${safe}" aria-label="Shared by ${safe}"`
    + ` style="--mdc-icon-size:1.2em;width:1.2em;height:1.2em;vertical-align:top;`
    + `margin:0 0 0 0.3em;margin:calc((1lh - 1.2em) / 2) 0 calc((1lh - 1.2em) / 2) 0.3em;`
    + `color:var(--secondary-text-color);opacity:0.85;flex-shrink:0;"></ha-icon>`
    + (showName ? `<span style="margin-left:0.25em;color:var(--secondary-text-color);font-weight:normal;">${safe}</span>` : "");
}

// A friend's player's name where only text fits (chart legends, hover
// text, pickers): "Sam (Alex)" with show_friend_names, otherwise "Sam".
function gamingStatusFriendText(name, sharedFrom, showName) {
  return sharedFrom && (showName === true || showName === "true") ? `${name} (${sharedFrom})` : name;
}

function gamingStatusEscapeHTML(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Older integration versions baked the external (e.g. Nabu Casa)
// base URL into locally-cached artwork. Loading that cross-origin from a LAN
// dashboard can fail or hit a stale browser cache, leaving art black, so
// rewrite it to the same-origin /local/ path the dashboard is served from.
//
// Also refuses addresses an image should never come from (see
// gamingStatusIsSafeArtUrl), returning "" so nothing is requested.
function gamingStatusArtUrl(url) {
  if (!url || typeof url !== "string") return url;
  if (!gamingStatusIsSafeArtUrl(url)) return "";
  const idx = url.indexOf("/local/gaming_status_cache/");
  if (idx <= 0) return url;
  try {
    if (new URL(url, location.href).origin === location.origin) return url;
  } catch (e) {
    return url;
  }
  return url.slice(idx);
}

// Artwork and avatar URLs come from entity data, some of it sent over MQTT by
// other programs, and every dashboard viewer's browser requests them. Only
// images are allowed (http/https, a path on this Home Assistant, or an inline
// data:image), and an absolute address on the viewer's own network (a private
// or loopback IP, localhost, a .local/.lan/.home/.internal or dotless name)
// is refused unless it's this Home Assistant itself: otherwise a crafted
// "artwork" URL could make every viewer's browser poke at their router or
// other devices.
const GAMING_STATUS_LAN_SUFFIXES = [".local", ".lan", ".home", ".internal", ".localdomain", ".home.arpa"];
function gamingStatusIsLanHost(host) {
  // "router.local." is the same name as "router.local".
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (GAMING_STATUS_LAN_SUFFIXES.some(sfx => h.endsWith(sfx))) return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) {
    return h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith("::ffff:");
  }
  return !h.includes(".");
}
function gamingStatusIsSafeArtUrl(url) {
  const trimmed = url.trim();
  if (/^data:image\//i.test(trimmed)) return true;
  // Always parsed the way the browser will: it reads "/\host" and a "/" and
  // "/host" with a tab between them as another computer's address, not a path.
  let parsed;
  try {
    parsed = new URL(trimmed, location.href);
  } catch (e) {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  if (parsed.origin === location.origin) return true;
  return !gamingStatusIsLanHost(parsed.hostname);
}

// Hero art used as a blurred row or card background is drawn from a small
// copy: SteamGridDB publishes an 850 px JPEG of every hero (/hero_thumb/),
// and the integration saves <name>_hero_thumb.jpg next to each locally
// cached hero. A 4K hero can be several MB, which a blurred background never
// shows. The small copy is tried first; if it fails to load (an older
// integration, or a hero cached before thumbnails existed) the background
// switches to the original and that thumbnail isn't tried again.
const GAMING_STATUS_THUMB_STATE = new Map(); // thumb URL -> true | false | Promise<boolean>
function gamingStatusHeroThumbUrl(url) {
  if (!url || typeof url !== "string") return null;
  let m = url.match(/^(https:\/\/cdn2\.steamgriddb\.com\/)hero\/([0-9a-f]+)\.(?:png|jpe?g|webp)(?:\?.*)?$/i);
  if (m) return `${m[1]}hero_thumb/${m[2]}.jpg`;
  m = url.match(/^(.*\/local\/gaming_status_cache\/[^/?#]+_hero)\.(?:png|jpe?g|webp|gif)(\?.*)?$/i);
  if (m) return `${m[1]}_thumb.jpg${m[2] || ""}`;
  return null;
}
// The URL to draw a blurred background from right now.
function gamingStatusBackgroundArt(url) {
  const thumb = gamingStatusHeroThumbUrl(url);
  if (!thumb || GAMING_STATUS_THUMB_STATE.get(thumb) === false) return url;
  return thumb;
}
// Resolves true once the thumbnail has loaded, false if it can't.
function gamingStatusProbeThumb(thumb) {
  const known = GAMING_STATUS_THUMB_STATE.get(thumb);
  if (known === true || known === false) return Promise.resolve(known);
  if (known) return known;
  const probe = new Promise(resolve => {
    const img = new Image();
    img.onload = () => { GAMING_STATUS_THUMB_STATE.set(thumb, true); resolve(true); };
    img.onerror = () => { GAMING_STATUS_THUMB_STATE.set(thumb, false); resolve(false); };
    img.src = gamingStatusArtUrl(thumb);
  });
  GAMING_STATUS_THUMB_STATE.set(thumb, probe);
  return probe;
}
// Sets a CSS property (background-image or a custom property) to a
// background drawn from `url`, falling back to the original image if its
// small copy is missing. `extra` is appended after the url() (more layers).
function gamingStatusSetBackground(el, prop, url, extra = "") {
  const shown = gamingStatusBackgroundArt(url);
  const value = gamingStatusCssUrl(shown) + extra;
  el.style.setProperty(prop, value);
  if (shown === url) return;
  gamingStatusProbeThumb(shown).then(ok => {
    if (!ok && el.style.getPropertyValue(prop) === value) {
      el.style.setProperty(prop, gamingStatusCssUrl(url) + extra);
    }
  });
}
// For backgrounds written into HTML strings: the value to put in the style
// attribute now, plus data attributes that gamingStatusWatchBackgrounds()
// uses to switch to the original if the small copy fails. Both are already
// HTML-escaped.
function gamingStatusBackgroundHTML(prop, url, extra = "") {
  const esc = gamingStatusEscapeHTML;
  const shown = gamingStatusBackgroundArt(url);
  const value = esc(gamingStatusCssUrl(shown) + extra);
  if (shown === url) return { value, attrs: "" };
  return {
    value,
    attrs: ` data-gs-bg-prop="${esc(prop)}" data-gs-bg-thumb="${esc(shown)}" data-gs-bg-full="${esc(gamingStatusCssUrl(url) + extra)}"`,
  };
}
function gamingStatusWatchBackgrounds(root) {
  root.querySelectorAll("[data-gs-bg-thumb]").forEach(el => {
    gamingStatusProbeThumb(el.dataset.gsBgThumb).then(ok => {
      if (!ok && el.isConnected) el.style.setProperty(el.dataset.gsBgProp, el.dataset.gsBgFull);
    });
  });
}

// A CSS `url("...")` value for an image URL from entity data (artwork,
// avatars), with gamingStatusArtUrl's same-origin rewrite applied.
// Characters that could close the string or the url() and smuggle in more
// CSS (quotes, backslash, parentheses, control characters) are written as
// CSS hex escapes, which the browser decodes back to exactly the original
// characters -- so every real URL loads just as before. HTML escaping alone
// isn't enough inside style="...": the HTML parser decodes &#39; back to '
// before CSS ever sees it.
//
// Assign the result to element.style directly; inside an HTML attribute,
// also pass it through gamingStatusEscapeHTML (its double quotes become
// &quot;, which the HTML parser turns back into ").
function gamingStatusCssUrl(url) {
  if (!url || typeof url !== "string") return "none";
  const safe = gamingStatusArtUrl(url);
  if (!safe) return "none";
  const escaped = safe.replace(
    /[\\"'()\u0000-\u001f\u007f]/g,
    (c) => `\\${c.charCodeAt(0).toString(16)} `
  );
  return `url("${escaped}")`;
}

// ====================================================================
// SHARED: SLIDESHOW
// ====================================================================

// Shows slides stacked in the same place one after another, each fading in
// over the one before, and then the first again. The browser only has work to
// do while one fades in: a CSS animation that also swaps their z-index keeps
// it busy the whole time, even between changes.
//
// The slide to show depends only on the time since start(), so a page that was
// in the background shows the right one when it's looked at again. onShow is
// given the place of each slide as its turn starts.
class GamingStatusSlides {
  constructor(slides, slideSecs, fadeSecs, onShow) {
    this._slides = slides;
    this._slideMs = slideSecs * 1000;
    this._fadeMs = Math.min(fadeSecs, slideSecs) * 1000;
    this._onShow = onShow;
    this._onVisible = () => { if (!document.hidden) this._next(); };
  }

  // Starts from the first slide.
  start() {
    this.stop();
    for (const slide of this._slides) slide.style.opacity = "0";
    this._turn = -1;
    this._began = performance.now();
    this._next();
  }

  stop() {
    clearTimeout(this._timer);
    document.removeEventListener("visibilitychange", this._onVisible);
    if (this._fade) this._fade.cancel();
    this._fade = null;
  }

  _next() {
    document.removeEventListener("visibilitychange", this._onVisible);
    const elapsed = performance.now() - this._began;
    const turn = Math.floor(elapsed / this._slideMs);
    const into = elapsed - turn * this._slideMs;
    if (turn !== this._turn) {
      this._turn = turn;
      this._show(turn, into);
    }
    if (document.hidden) {
      document.addEventListener("visibilitychange", this._onVisible);
      return;
    }
    // A longer delay than setTimeout can hold would run at once.
    this._timer = setTimeout(() => this._next(), Math.min(Math.ceil(this._slideMs - into), 2 ** 31 - 1));
  }

  _show(turn, into) {
    const index = turn % this._slides.length;
    if (this._onShow) this._onShow(index);
    const slide = this._slides[index];
    // Nothing comes before the very first slide.
    const before = turn ? this._slides[(turn - 1) % this._slides.length] : null;
    if (this._fade) this._fade.cancel();
    this._fade = null;
    const fading = into < this._fadeMs;
    for (const other of this._slides) {
      if (other === slide) continue;
      other.style.zIndex = "1";
      // The one before stays whole underneath until the fade is over.
      other.style.opacity = other === before && fading ? "1" : "0";
    }
    slide.style.zIndex = "2";
    slide.style.opacity = "1";
    if (!fading) return;
    this._fade = slide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: this._fadeMs, easing: "ease" });
    this._fade.currentTime = into;
    this._fade.onfinish = () => { if (before) before.style.opacity = "0"; };
  }
}

// Replaces a card's slideshow, or only ends it if there are no slides. Like a
// CSS animation, it runs while the card is on the page, and starts over when
// the card is put back (see the cards' connectedCallback).
function gamingStatusSetSlides(card, slides, ...options) {
  if (card._slides) card._slides.stop();
  card._slides = slides ? new GamingStatusSlides(slides, ...options) : null;
  if (card._slides && card.isConnected) card._slides.start();
}

// ====================================================================
// SHARED: PER-UPDATE SCAN CACHE
// ====================================================================
// Home Assistant hands every card the same hass.states object for one
// update (and a new object for the next), so scans over all of hass.states
// are cached against that object: a dashboard of many cards does each scan
// once per update instead of once or more per card. A new update means a
// new object, so a cached result is never stale.
const GAMING_STATUS_SCAN_CACHE = new WeakMap();
function gamingStatusMemoScan(hass, key, compute) {
  const states = hass && hass.states;
  if (!states || typeof states !== "object") return compute();
  let cache = GAMING_STATUS_SCAN_CACHE.get(states);
  if (!cache) {
    cache = new Map();
    GAMING_STATUS_SCAN_CACHE.set(states, cache);
  }
  if (!cache.has(key)) cache.set(key, compute());
  return cache.get(key);
}

// A player's whole game library, given their library_summary entity id. The
// summary's own `games` list was every platform sensor's list joined
// together, so newer integrations publish games only on the per-platform
// sensors (sending the same list twice made every dashboard download it
// twice); they're joined here instead. An older integration's summary list
// is used only when the player has no platform sensors at all.
const GAMING_STATUS_LIBRARY_PLATFORMS = ["steam", "xbox", "playstation", "epic", "ubisoft", "gog"];

function gamingStatusLibraryPlatformIds(summaryEntityId) {
  const base = summaryEntityId.replace(/_summary$/, "_");
  return GAMING_STATUS_LIBRARY_PLATFORMS.map(p => base + p);
}

// Changes whenever the summary or any of the player's platform library
// sensors changes -- a platform list can change (late artwork) without the
// summary's totals moving.
function gamingStatusLibraryFingerprint(hass, summaryEntityId) {
  if (!summaryEntityId) return "none";
  return [summaryEntityId, ...gamingStatusLibraryPlatformIds(summaryEntityId)]
    .map(id => (hass.states[id] ? hass.states[id].last_updated : "-"))
    .join(",");
}

// The joined list (shared by every card on the dashboard for this hass
// update), or null when the summary sensor doesn't exist.
function gamingStatusLibraryGames(hass, summaryEntityId) {
  const summary = summaryEntityId ? hass.states[summaryEntityId] : null;
  if (!summary) return null;
  return gamingStatusMemoScan(hass, `library-games|${summaryEntityId}`, () => {
    const games = [];
    let found = false;
    for (const id of gamingStatusLibraryPlatformIds(summaryEntityId)) {
      const st = hass.states[id];
      if (!st) continue;
      found = true;
      const list = st.attributes.games;
      if (Array.isArray(list)) games.push(...list);
    }
    return found ? games : (summary.attributes.games || []);
  });
}

// Every gaming_status player entity whose id ends with `suffix` (the "All
// Tracked Players" set), in hass.states order -- plus the "anyone gaming"
// hub entity when withHub is set (the player list and slideshow show it).
// A fresh array each call, so callers may sort or extend it.
function gamingStatusTrackedEntityIds(hass, suffix, withHub) {
  return gamingStatusMemoScan(hass, `tracked|${suffix}|${withHub ? 1 : 0}`, () => {
    const ids = [];
    for (const key in hass.states) {
      if ((key.startsWith("sensor.gaming_status_") || key.startsWith("binary_sensor.gaming_status_")) &&
          (key.endsWith(suffix) || (withHub && key.includes("anyone_gaming"))) &&
          hass.states[key].attributes.secondary !== undefined) {
        ids.push(key);
      }
    }
    return ids;
  }).slice();
}

// ====================================================================
// SHARED: PLAYER ENTITY DROPDOWNS (Single Player mode)
// ====================================================================

// Returns [{id, name}] of gaming_status player entities matching the given
// suffix, sorted alphabetically by display name so "first in the list" is
// deterministic and matches what the dropdown actually shows.
function gamingStatusGetPlayerEntities(hass, targetSuffix) {
  if (!hass) return [];
  return gamingStatusMemoScan(hass, `players|${targetSuffix}`, () => Object.keys(hass.states)
    .filter(k => k.endsWith(targetSuffix) && hass.states[k].attributes.secondary !== undefined)
    .map(k => ({
      id: k,
      name: gamingStatusFriendText(
        gamingStatusCleanPlayerName(hass.states[k].attributes.friendly_name || k),
        gamingStatusSharedFrom(hass.states[k]), true),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))).slice();
}

// Without the players a friend shares, whose history this Home Assistant
// doesn't keep and can't change.
function gamingStatusGetOwnPlayerEntities(hass) {
  return gamingStatusGetPlayerEntities(hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN)
    .filter(p => !gamingStatusSharedFrom(hass.states[p.id]))
    .map(p => ({ ...p, name: gamingStatusFullPlayerName(hass.states[p.id].attributes.friendly_name || p.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Resolves a "Selected Entities" config string into real entity IDs. Each
// comma-separated token can be either a full entity_id (kept as-is, so
// existing configs pasted before this helper existed keep working
// unchanged) or a bare player name like "player1" (matched case-insensitively
// against gamingStatusGetPlayerEntities' cleaned display names for the
// given suffix). Tokens that match neither are silently dropped, same as
// the previous "only accept entity IDs that actually exist" behavior.
function gamingStatusResolveSelectedEntities(hass, rawText, targetSuffix) {
  if (!hass || !rawText) return [];
  const playerEntities = gamingStatusGetPlayerEntities(hass, targetSuffix || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
  const idByLowerName = new Map(playerEntities.map(e => [e.name.toLowerCase(), e.id]));
  const result = [];
  for (const token of rawText.split(',').map(t => t.trim()).filter(Boolean)) {
    if (hass.states[token]) {
      result.push(token);
    } else {
      const matchedId = idByLowerName.get(token.toLowerCase());
      if (matchedId) result.push(matchedId);
    }
  }
  return result;
}

// Parses an "avatar_name_map" config string into a raw-username -> display
// label lookup. Same "key = value, key = value" shape as Gaming Status's
// own Title Overrides / Rating Overrides fields on the backend, so it reads
// the same way. Keys are matched case-insensitively (Plex usernames are
// easy to mistype the casing of); values are used verbatim. A malformed
// entry (no "=") is silently skipped rather than breaking the whole map.
function gamingStatusParseNameMap(rawText) {
  const map = new Map();
  if (!rawText) return map;
  for (const pair of rawText.split(",")) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim().toLowerCase();
    const value = pair.slice(idx + 1).trim();
    if (key && value) map.set(key, value);
  }
  return map;
}

// Resolves the exact entity IDs a single/all/selected mode config should
// process. Single source of truth for GamingStatusLeaderboardCard, which
// previously had this "all" mode filter implemented twice (once in set
// hass() to compute its change-hash, once in updateLeaderboard() to build
// the actual displayed data) with two different, inconsistent domain/prefix
// checks -- so the hash could in theory diverge from what actually renders.
function gamingStatusLeaderboardEntityIds(hass, config) {
  if (config.mode === "single" && config.single_entity) {
    return hass.states[config.single_entity] ? [config.single_entity] : [];
  }
  if (config.mode === "selected" && config.selected_entities) {
    return gamingStatusResolveSelectedEntities(hass, config.selected_entities, config.entities_pattern);
  }
  const targetSuffix = config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN;
  return gamingStatusTrackedEntityIds(hass, targetSuffix);
}

function gamingStatusPlayerOptionsHTML(entities, selected, escapeFn) {
  const esc = escapeFn || ((s) => s);
  return entities.map(e => `<option value="${e.id}" ${selected === e.id ? "selected" : ""}>${esc(e.name)}</option>`).join("");
}

// If "Single Player" mode has no selection yet, defaults to the first
// available player (alphabetically) instead of leaving the dropdown on the
// dead-end "Select a player…" placeholder. Returns a NEW config with the
// default applied, for the caller to adopt and persist, or null if none is
// needed. Never modifies `config`: an editor's config is Home Assistant's own
// object, which its card editor dialog deep-freezes, and writing to a frozen
// object throws in this (module, so strict-mode) script -- that broke the
// visual editor when switching to Single Player.
function gamingStatusDefaultSingleEntity(config, entities, field) {
  const key = field || "single_entity";
  if (config.mode === "single" && !config[key] && entities.length) {
    return { ...config, [key]: entities[0].id };
  }
  return null;
}

// For always-single-player cards/editors (Game Management, PlayStation
// Trophies, 100% Completion, Near Completion, Stats, Library): there's a
// window where gamingStatusDefaultSingleEntity's default hasn't actually
// been persisted back through Home Assistant's own editor lifecycle yet
// (e.g. the very first render, before `hass` -- and therefore the real
// player list -- is available at all), during which the CARD itself
// already falls back to the first available player for actually fetching
// data (see each card's own _resolveTarget*/_resolveTargetEntityId), but
// the EDITOR's dropdown would still show the dead-end "Select a player…"
// placeholder since config[key] is still genuinely empty. This computes
// the same effective fallback purely for display, independent of whether
// persistence has caught up yet, so the dropdown never contradicts what
// the card is actually showing.
function gamingStatusEffectiveSingleEntity(config, entities, field) {
  const key = field || "single_entity";
  if (config[key] && entities.some(e => e.id === config[key])) return config[key];
  return entities.length ? entities[0].id : "";
}

// ====================================================================
// SHARED: SVG CHART RENDERING (Weekly Hours / Platforms / Weekly Games)
// ====================================================================

// Returns a stable "re-render from last known args" callback for a chart
// card, used both by its ResizeObserver and its zero-width retry guard so
// every chart card wires the exact same recovery behavior.
function gamingStatusRerenderer(card) {
  return () => { if (card._lastRenderArgs) card._renderChart(...card._lastRenderArgs); };
}

// Creates (and starts observing) a debounced ResizeObserver that re-renders
// via requestAnimationFrame on resize. Returns null (instead of throwing)
// on runtimes without ResizeObserver. Callers are responsible for only
// calling this once per card instance (typically guarded by `if (!this._ro)`
// in _ensureShell()), since observing the same element twice would double
// up the resize callback.
function gamingStatusWireResize(contentEl, rerender) {
  if (typeof ResizeObserver === "undefined") return null;
  let rafId;
  const ro = new ResizeObserver(() => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(rerender);
  });
  ro.observe(contentEl);
  return ro;
}

// Returns the card's chart container width, or 0 if it hasn't been laid out
// yet (e.g. a card added to a not-yet-visible tab, a view you've navigated
// away from, or a hidden conditional card). Callers should bail out of
// rendering whenever this returns a falsy value.
//
// The card's ResizeObserver (wired in _ensureShell() before the first
// render) re-renders as soon as the container gets a real width, so nothing
// needs to poll. Only without one does this retry on the next frame, and
// only a few times: Home Assistant keeps views you've left in memory, so a
// card that stays hidden would otherwise re-render every frame forever.
const GAMING_STATUS_CHART_WIDTH_RETRIES = 10;
function gamingStatusChartWidth(card) {
  const VW = card._contentEl.clientWidth;
  if (VW) {
    card._widthRetries = 0;
  } else if (!card._ro && (card._widthRetries || 0) < GAMING_STATUS_CHART_WIDTH_RETRIES) {
    card._widthRetries = (card._widthRetries || 0) + 1;
    requestAnimationFrame(gamingStatusRerenderer(card));
  }
  return VW;
}

// Shared "did the relevant entities actually change" hash fragment used by
// the Weekly Hours/Platforms/Weekly Games cards' set hass(). Callers append
// their own config-specific fields (window, palette, custom colors, etc.)
// since those legitimately differ per card.
function gamingStatusEntityHash(hass, entityIds) {
  return entityIds.map(id => `${id}:${hass.states[id]?.last_updated}`).join(",");
}

// On touch screens a tap opens a tooltip through the browser's synthesized
// mouseenter, but the matching mouseleave only arrives once another
// *clickable* element is tapped. Inside a Home Assistant dashboard nearly
// everything is clickable so that happens naturally; on a plain page (the
// integration's public page) tapping blank space or scrolling never fires
// it, and the tooltip stuck on screen. So the tooltip a touch opened is
// tracked here and closed on scroll or on a touch outside its element.
// Mouse input is left alone: it already gets a real mouseleave.
const gamingStatusTouchTip = { el: null, tooltipEl: null, touch: false };
let gamingStatusTouchTipWired = false;
function gamingStatusHideTouchTip() {
  const t = gamingStatusTouchTip;
  if (t.tooltipEl) t.tooltipEl.style.display = "none";
  t.el = null;
  t.tooltipEl = null;
}
function gamingStatusWireTouchTipDismiss() {
  if (gamingStatusTouchTipWired) return;
  gamingStatusTouchTipWired = true;
  const opts = { capture: true, passive: true };
  document.addEventListener("pointerdown", (ev) => {
    const t = gamingStatusTouchTip;
    t.touch = ev.pointerType !== "mouse";
    // composedPath() reaches into the cards' open shadow roots.
    if (t.touch && t.el && !ev.composedPath().includes(t.el)) gamingStatusHideTouchTip();
  }, opts);
  window.addEventListener("scroll", () => {
    if (gamingStatusTouchTip.touch && gamingStatusTouchTip.el) gamingStatusHideTouchTip();
  }, opts);
}

// Shared body of the two tooltip helpers below; `fill(el)` puts that
// element's content into the tooltip.
function gamingStatusWireFloatingTooltip(contentEl, tooltipEl, selector, fill) {
  if (!tooltipEl) return;
  gamingStatusWireTouchTipDismiss();
  contentEl.querySelectorAll(selector).forEach(el => {
    const show = () => {
      fill(el);
      tooltipEl.style.display = "block";
      if (gamingStatusTouchTip.touch) {
        gamingStatusTouchTip.el = el;
        gamingStatusTouchTip.tooltipEl = tooltipEl;
      }
    };
    el.addEventListener("mouseenter", show);
    el.addEventListener("mousemove", (ev) => {
      // A touch dismissal above leaves the browser thinking the "mouse" is
      // still over this element, so tapping it again sends no new
      // mouseenter -- only a mousemove. Reopen from that.
      if (gamingStatusTouchTip.touch && tooltipEl.style.display === "none") show();
      tooltipEl.style.left = `${ev.clientX + 14}px`;
      tooltipEl.style.top = `${ev.clientY - 38}px`;
    });
    el.addEventListener("mouseleave", () => {
      tooltipEl.style.display = "none";
      if (gamingStatusTouchTip.el === el) {
        gamingStatusTouchTip.el = null;
        gamingStatusTouchTip.tooltipEl = null;
      }
    });
  });
}

// Wires a floating tooltip to every element matching `selector` inside
// contentEl. `formatText(rect)` returns the tooltip's text for that
// element; cursor-following position math is identical across every chart
// card, so only the text formatting varies per caller.
function gamingStatusWireTooltip(contentEl, tooltipEl, selector, formatText) {
  gamingStatusWireFloatingTooltip(contentEl, tooltipEl, selector, (el) => {
    tooltipEl.textContent = formatText(el);
  });
}

// Same cursor-following wiring as gamingStatusWireTooltip, but for content
// that needs more than one line (e.g. player/platform/game/achievement/date
// all at once) -- formatHTML(el) returns pre-escaped HTML rather than plain
// text. Kept separate from gamingStatusWireTooltip (rather than adding an
// options param to it) since every existing caller is single-line/nowrap and
// has no reason to change.
function gamingStatusWireHtmlTooltip(contentEl, tooltipEl, selector, formatHTML) {
  gamingStatusWireFloatingTooltip(contentEl, tooltipEl, selector, (el) => {
    tooltipEl.innerHTML = formatHTML(el);
  });
}

// Wires click-to-pin / hover-to-preview "focus" behavior between a chart's
// bars and its legend swatches: hovering (or clicking to pin) a legend
// entry dims every other bar/swatch so the selected one stands out.
// `dataKey` is the dataset property shared by the main bars
// (`data-<dataKey>`), their legend swatches (`data-swatch-<dataKey>`), and
// the legend hit-targets (`data-legend-<dataKey>`) -- e.g. "player" or
// "game". Not every chart card wants this (the Platforms donut doesn't),
// so it's opt-in per card rather than folded into gamingStatusWireTooltip.
function gamingStatusWireLegendFocus(contentEl, dataKey) {
  const cap = dataKey[0].toUpperCase() + dataKey.slice(1);
  const swatchKey = "swatch" + cap;
  const legendKey = "legend" + cap;
  let focused = null;
  // Queried once here, at wiring time, instead of on every mouseenter/
  // mouseleave/click below -- these two rect sets don't change until the
  // chart itself is rebuilt (which re-wires from scratch anyway).
  const dataRects = contentEl.querySelectorAll(`rect[data-${dataKey}]`);
  const swatchRects = contentEl.querySelectorAll(`rect[data-swatch-${dataKey}]`);
  const applyFocus = (name) => {
    dataRects.forEach(r => {
      r.style.opacity = r.dataset[dataKey] === name ? "1" : "0.15";
    });
    swatchRects.forEach(r => {
      r.style.opacity = r.dataset[swatchKey] === name ? "1" : "0.15";
    });
  };
  const clearFocus = () => {
    dataRects.forEach(r => { r.style.opacity = "1"; });
    swatchRects.forEach(r => { r.style.opacity = "1"; });
  };
  contentEl.querySelectorAll(`rect[data-legend-${dataKey}]`).forEach(hitRect => {
    const name = hitRect.dataset[legendKey];
    hitRect.addEventListener("click", () => {
      if (focused === name) { focused = null; clearFocus(); }
      else { focused = name; applyFocus(name); }
    });
    hitRect.addEventListener("mouseenter", () => { if (!focused) applyFocus(name); });
    hitRect.addEventListener("mouseleave", () => { if (!focused) clearFocus(); });
  });
}

// Same platform brand colors used by the List card's "Platform Native" color mode.
const GAMING_STATUS_PLATFORM_TINTS = {
  steam: "2, 173, 239",
  xbox: "11, 124, 16",
  playstation: "0, 48, 135",
  nintendo: "230, 0, 18",
  playnite: "255, 88, 51",
  gsa: "100, 50, 100",
  custom: "100, 50, 100",
  discord: "88, 101, 242",
};

// The Library card's tab colors: Epic #0f4840, Ubisoft #0070FF, GOG #86328A.
const GAMING_STATUS_LIBRARY_TINTS = { ...GAMING_STATUS_PLATFORM_TINTS, epic: "15, 72, 64", ubisoft: "0, 112, 255", gog: "134, 50, 138" };

// The platforms that have achievements, in the same colors as their icons.
const GAMING_STATUS_ACHIEVEMENT_PLATFORMS = Object.fromEntries([
  ["Xbox", "xbox"], ["PlayStation", "playstation"], ["Steam", "steam"], ["Epic Games", "epic"], ["Ubisoft", "ubisoft"], ["GOG", "gog"],
].map(([label, key]) => [label, `rgb(${GAMING_STATUS_LIBRARY_TINTS[key]})`]));

// An achievement's icon: its own artwork, or a trophy on its platform's color
// if it has none. For PlayStation that's the official trophy of its tier. Each
// part shows only while the ones before it are missing, so removing an image
// that won't load brings up the next.
const GAMING_STATUS_TROPHY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 2C17.1 2 16 3 16 4H8C8 3 6.9 2 6 2H2V11C2 12 3 13 4 13H6.2C6.6 15 7.9 16.7 11 17V19.08C8 19.54 8 22 8 22H16C16 22 16 19.54 13 19.08V17C16.1 16.7 17.4 15 17.8 13H20C21 13 22 12 22 11V2H18M6 11H4V4H6V11M20 11H18V4H20V11Z"/></svg>';
function gamingStatusTierImageHTML(tier) {
  const [label, , url] = GAMING_STATUS_TIERS[tier];
  return `<img class="official" src="${url}" title="${label}" alt="${label}" referrerpolicy="no-referrer">${GAMING_STATUS_TROPHY_SVG}`;
}
function gamingStatusUnlockIconHTML(unlock) {
  const key = gamingStatusLibraryLauncherKey(unlock.platform) || gamingStatusResolvePlatformKey(unlock.platform);
  const color = key ? `rgb(${GAMING_STATUS_LIBRARY_TINTS[key]})` : GAMING_STATUS_CALENDAR_OTHER;
  const art = gamingStatusArtUrl(unlock.icon_url);
  const tier = GAMING_STATUS_TIERS[unlock.tier];
  return `<div class="art" style="background:${color};fill:${tier ? tier[1] : "#fff"}">${art ? `<img class="own" src="${gamingStatusEscapeHTML(art)}" alt="" loading="lazy">` : ""}${tier ? gamingStatusTierImageHTML(unlock.tier) : GAMING_STATUS_TROPHY_SVG}</div>`;
}

// Epic Games, Ubisoft, Discord and Playnite logos come from the Gaming Status
// integration's "gaming-status:" icon set (registered on every Home Assistant
// page, and on its public page), used through <ha-icon> exactly like MDI
// icons, so they follow the theme's colors. Epic, Ubisoft and GOG are
// library-only platforms (their live status comes from Gaming Status Agent),
// so they're kept out of the shared platform maps above -- adding them there
// would make the label fallback in gamingStatusResolvePlatformKey classify old
// Agent sessions labelled "Epic"/"Ubisoft"/"GOG" as their own platform.
const GAMING_STATUS_LIBRARY_ONLY_LABELS = { epic: "Epic Games", ubisoft: "Ubisoft", gog: "GOG" };

// Whether a Gaming Status Agent session's or unlock's platform label (its
// launcher, e.g. "Epic") belongs to a library-only platform key ("epic").
// Same rule as gamingStatusLauncherBadge.
function gamingStatusLabelMatchesLauncher(label, key) {
  const lower = String(label || "").trim().toLowerCase();
  return lower === key || lower.startsWith(key + " ");
}

// The library-only platform key ("epic"/"ubisoft"/"gog") an Agent session's
// or unlock's launcher label belongs to, or null for any other label.
function gamingStatusLibraryLauncherKey(label) {
  return Object.keys(GAMING_STATUS_LIBRARY_ONLY_LABELS).find(key => gamingStatusLabelMatchesLauncher(label, key)) || null;
}

// Maps a platform key to the master sensor's per-platform gamertag
// attribute name (see sensor.py's MasterGamingSensor -- steam_gamertag/
// xbox_gamertag/psn_gamertag). Only platforms that have a real gamertag
// concept; playnite intentionally has no entry. Epic, GOG and Ubisoft are
// looked up by launcher label (gamingStatusLibraryLauncherKey), since their
// sessions and unlocks come from the Agent; their names come from the
// player's library scan.
const GAMING_STATUS_GAMERTAG_ATTR_BY_PLATFORM = {
  steam: "steam_gamertag",
  xbox: "xbox_gamertag",
  playstation: "psn_gamertag",
  nintendo: "nintendo_gamertag",
  discord: "discord_gamertag",
  gsa: "gsa_gamertag",
  epic: "epic_gamertag",
  gog: "gog_gamertag",
  ubisoft: "ubisoft_gamertag",
};

const GAMING_STATUS_PLATFORM_LABELS = {
  steam: "Steam",
  xbox: "Xbox",
  playstation: "PlayStation",
  nintendo: "Nintendo",
  playnite: "Playnite",
  gsa: "GSA",
  custom: "Custom",
  discord: "Discord",
};

function gamingStatusHasLibrary(hass, key) {
  return !hass || Object.keys(hass.states).some(k => k.startsWith("sensor.gaming_status_") && k.endsWith(`_library_${key}`));
}

// The library-only stores a player has: in a library scan, or in a session or
// an unlock from the Gaming Status Agent.
function gamingStatusGetStores(hass) {
  const stores = Object.keys(GAMING_STATUS_LIBRARY_ONLY_LABELS);
  if (!hass) return stores;
  const seen = new Set();
  for (const [id, state] of Object.entries(hass.states)) {
    if (!id.startsWith("sensor.gaming_status_") || !id.endsWith("_master")) continue;
    for (const entry of [...(state.attributes.recent_sessions || []), ...(state.attributes.recent_achievements || [])]) {
      seen.add(gamingStatusLibraryLauncherKey(entry.platform));
    }
  }
  return stores.filter(key => seen.has(key) || gamingStatusHasLibrary(hass, key));
}

// Whether Recent Activity shows a library-only store. Their sessions were
// part of GSA before they had a checkbox, so until theirs is changed, a card
// without GSA doesn't show them.
function gamingStatusShowsStore(config, key) {
  const on = config[`show_platform_${key}`];
  if (on !== undefined) return on !== false;
  return config.event_type === "achievements" || config.show_platform_gsa !== false;
}

// Longer names used only in card editors, where a bare acronym would be
// unclear. Falls back to the short display label.
const GAMING_STATUS_PLATFORM_EDITOR_LABELS = {
  gsa: "GSA (Gaming Status Agent)",
};

function gamingStatusPlatformEditorLabel(key) {
  return GAMING_STATUS_PLATFORM_EDITOR_LABELS[key] || GAMING_STATUS_PLATFORM_LABELS[key] || key;
}

// Label words that belong to Gaming Status Agent rather than a native
// platform. A bare "Custom" label is the Custom platform: GSA's own "Custom"
// launcher sessions always carry platform_key "gsa", so they never reach
// the label fallback.
const GAMING_STATUS_GSA_LABEL_ALIASES = ["gaming status agent", "gsa"];

// Resolves the platform key (steam/xbox/.../gsa) for a session or sensor.
// Prefers the integration's raw key, because the display label for a GSA
// session is its launcher ("Epic", or even "Steam"), then falls back to
// matching the label for entries recorded before the key existed.
function gamingStatusResolvePlatformKey(label, rawKey) {
  const key = String(rawKey || "").toLowerCase();
  if (GAMING_STATUS_PLATFORM_LABELS[key]) return key;
  const lower = String(label || "").toLowerCase();
  if (GAMING_STATUS_GSA_LABEL_ALIASES.some(a => lower.includes(a))) return "gsa";
  return Object.keys(GAMING_STATUS_PLATFORM_TINTS).find(k => lower.includes(k)) || null;
}

// Icon and color for each platform and launcher.
const GAMING_STATUS_BADGES = {
  "steam": { icon: "mdi:steam", color: "2, 173, 239" },
  "xbox": { icon: "mdi:microsoft-xbox", color: "11, 124, 16" },
  "playstation": { icon: "mdi:sony-playstation", color: "0, 48, 135" },
  "nintendo": { icon: "mdi:nintendo-switch", color: "230, 0, 18" },
  "playnite": { icon: "gaming-status:playnite", color: "255, 88, 51" },
  "gsa": { icon: "mdi:gamepad-square", color: "100, 50, 100" },
  "custom": { icon: "mdi:gamepad-square", color: "100, 50, 100" },
  "discord": { icon: "gaming-status:discord", color: "88, 101, 242" },
  // Gaming Status Agent launchers with a logo of their own. `fg` is the
  // logo color where white wouldn't show on the badge color.
  "epic": { icon: "gaming-status:epic", color: "15, 72, 64" },
  "ubisoft": { icon: "gaming-status:ubisoft", color: "0, 112, 255" },
  "battlenet": { icon: "gaming-status:battlenet", color: "20, 142, 255" },
  "gog": { icon: "gaming-status:gog", color: "134, 50, 138" },
  "riot": { icon: "gaming-status:riot", color: "235, 0, 41" },
  "ea": { icon: "gaming-status:ea", color: "255, 71, 71" },
  "amazongames": { icon: "gaming-status:amazongames", color: "255, 153, 0", fg: "black" },
  "roblox": { icon: "gaming-status:roblox", color: "51, 95, 255" },
  "rockstar": { icon: "gaming-status:rockstar", color: "252, 175, 23", fg: "black" },
  "lutris": { icon: "gaming-status:lutris", color: "255, 153, 0", fg: "black" },
  "retroarch": { icon: "gaming-status:retroarch", color: "45, 45, 45" },
  "dolphin": { icon: "gaming-status:dolphin", color: "0, 130, 200" },
  // Emulators with no logo that's free to use share a classic controller.
  "pcsx2": { icon: "mdi:controller-classic", color: "40, 78, 161" },
  "rpcs3": { icon: "mdi:controller-classic", color: "0, 104, 189" },
  "duckstation": { icon: "mdi:controller-classic", color: "255, 200, 30", fg: "black" },
  "ppsspp": { icon: "mdi:controller-classic", color: "22, 96, 165" },
  "cemu": { icon: "mdi:controller-classic", color: "0, 150, 200" },
  "xemu": { icon: "mdi:controller-classic", color: "60, 140, 50" },
  "xenia": { icon: "mdi:controller-classic", color: "80, 130, 30" },
  "melonds": { icon: "mdi:controller-classic", color: "190, 60, 60" },
  "mgba": { icon: "mdi:controller-classic", color: "95, 70, 165" },
  "azahar": { icon: "mdi:controller-classic", color: "200, 90, 30" },
  "flycast": { icon: "mdi:controller-classic", color: "225, 105, 20" },
  "vita3k": { icon: "mdi:controller-classic", color: "50, 90, 130" },
  "shadps4": { icon: "mdi:controller-classic", color: "70, 70, 90" },
  "minecraft": { icon: "mdi:minecraft", color: "91, 135, 49" }
};
// An Agent session's active_platform is its launcher label (lowercased
// here); these launchers have a badge of their own.
const GAMING_STATUS_LAUNCHER_BADGES = {
  "epic": "epic",
  "ubisoft": "ubisoft",
  "battle.net": "battlenet",
  "gog": "gog",
  "riot games": "riot",
  "ea": "ea",
  "amazon games": "amazongames",
  "roblox": "roblox",
  "rockstar games": "rockstar",
  "lutris": "lutris",
  "retroarch": "retroarch",
  "minecraft": "minecraft",
  ...Object.fromEntries(["dolphin", "pcsx2", "rpcs3", "duckstation", "ppsspp", "cemu", "xemu", "xenia",
    "melonds", "mgba", "azahar", "flycast", "vita3k", "shadps4"].map(name => [name, name])),
};
const GAMING_STATUS_LAUNCHER_KEYS = Object.values(GAMING_STATUS_LAUNCHER_BADGES);

// The launcher an Agent label belongs to, as a GAMING_STATUS_LAUNCHER_BADGES
// name, or undefined if it has no badge of its own.
function gamingStatusLauncherBadge(label) {
  return Object.keys(GAMING_STATUS_LAUNCHER_BADGES).find(name => gamingStatusLabelMatchesLauncher(label, name));
}

// One key for a PC launcher, however it's written: "Epic" and "Epic Games"
// are the same one.
function gamingStatusLauncherKey(label) {
  const name = String(label || "").trim().toLowerCase();
  if (GAMING_STATUS_GSA_LABEL_ALIASES.includes(name)) return "gsa";
  return GAMING_STATUS_LAUNCHER_BADGES[gamingStatusLauncherBadge(name)] || name;
}

function gamingStatusLauncherName(label) {
  const key = gamingStatusLauncherKey(label);
  return GAMING_STATUS_LIBRARY_ONLY_LABELS[key] || GAMING_STATUS_PLATFORM_LABELS[key] || String(label).trim();
}

// Map of {key: name} for launcher labels, without the consoles, which the
// Platforms card always shows on their own.
function gamingStatusLauncherMap(labels) {
  const found = new Map();
  for (const label of labels) {
    const key = gamingStatusLauncherKey(label);
    if (key && !found.has(key) && gamingStatusPlatformBucket(label) === "PC") found.set(key, gamingStatusLauncherName(label));
  }
  return found;
}

// The launchers a Platforms card shows apart from the rest of PC. In YAML,
// they can be a list or comma-separated.
function gamingStatusCardLaunchers(config) {
  const raw = config.launchers;
  return gamingStatusLauncherMap(Array.isArray(raw) ? raw : String(raw || "").split(","));
}

// The PC launchers these players have, from their sensors. Time from an
// unknown launcher ("GSA") isn't one.
function gamingStatusSeenLaunchers(hass) {
  const labels = [...(gamingStatusGetAvailablePlatforms(hass) || []), ...gamingStatusGetStores(hass)];
  for (const [id, state] of Object.entries(hass.states)) {
    if (!id.startsWith("sensor.gaming_status_") || !Array.isArray(state.attributes.recent_sessions)) continue;
    for (const session of state.attributes.recent_sessions) labels.push(session.platform);
  }
  return labels;
}

// Returns the Set of platform keys that currently have at least one real
// gaming_status entity, so editors can hide platform-specific options that
// would otherwise always be dead/empty. Returns null when hass isn't
// available yet - callers must treat null as "show everything" (fail open).
function gamingStatusGetAvailablePlatforms(hass) {
  if (!hass) return null;
  const keys = Object.keys(hass.states);
  const available = new Set();
  Object.keys(GAMING_STATUS_PLATFORM_LABELS).forEach(platform => {
    const suffix = `_${platform}`;
    const hasEntity = keys.some(k =>
      k.startsWith("sensor.gaming_status_") &&
      k.endsWith(suffix) &&
      hass.states[k].attributes.secondary !== undefined
    );
    if (hasEntity) available.add(platform);
  });
  return available;
}

// Like gamingStatusGetAvailablePlatforms, plus Steam/Xbox when only Gaming
// Status Agent reports them: the Agent's optional Steam/Xbox detection
// records those sessions as steam/xbox, so a player with no native Steam or
// Xbox sensor can still have Steam/Xbox sessions to filter.
function gamingStatusGetSessionPlatforms(hass) {
  const available = gamingStatusGetAvailablePlatforms(hass);
  if (!available) return null;
  Object.keys(hass.states).forEach(k => {
    if (!k.startsWith("sensor.gaming_status_") || !k.endsWith("_gsa")) return;
    (hass.states[k].attributes.recent_sessions || []).forEach(s => {
      if (s.platform_key && GAMING_STATUS_PLATFORM_LABELS[s.platform_key]) available.add(s.platform_key);
    });
  });
  return available;
}

// Global integration setting (Global Settings > Enable Game Color
// Extraction), exposed on every gaming_status entity's attributes. Used to
// hide "dynamic game color" options entirely when the backend never
// populates game_dominant_color at all. Fails open (true) until we find an
// entity that actually reports the attribute, matching this file's existing
// convention of not hiding options before hass data has loaded.
function gamingStatusIsColorExtractionEnabled(hass) {
  if (!hass) return true;
  return gamingStatusMemoScan(hass, "colorExtraction", () => {
    for (const key of Object.keys(hass.states)) {
      if (!key.startsWith("sensor.gaming_status_")) continue;
      const attrs = hass.states[key].attributes;
      if (attrs && attrs.color_extraction_enabled !== undefined) {
        return attrs.color_extraction_enabled !== false;
      }
    }
    return true;
  });
}

// Same hex/rgb parsing the List card's "Game Artwork" color mode uses,
// shared by every card with a "game" (dynamic) color_mode option --
// Recent Sessions and Recent Achievements both tint a row from a
// game_dominant_color value using this.
function gamingStatusParseGameColor(rawColor) {
  if (!rawColor || String(rawColor).toLowerCase() === "null" || String(rawColor).toLowerCase() === "none") return null;
  const str = String(rawColor).trim().toLowerCase();
  if (str.startsWith('#')) {
    let h = str.replace('#', '');
    if (h.length === 3) h = [...h].map(x => x + x).join('');
    if (h.length === 6) {
      const r = parseInt(h.substring(0, 2), 16);
      const g = parseInt(h.substring(2, 4), 16);
      const b = parseInt(h.substring(4, 6), 16);
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return `rgb(${r}, ${g}, ${b})`;
    }
    return null;
  }
  // Integration colors are always #rrggbb; an rgb()/rgba() value (manual or
  // legacy) is only passed through if it's digits and separators, since it
  // lands in style attributes.
  if (/^rgba?\([\d\s.,%\/]+\)$/.test(str)) return str;
  return null;
}

// A count or percentage from entity data as a plain number (0 if missing or
// not numeric), for values written straight into card HTML.
function gamingStatusNum(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

// Same pattern as gamingStatusIsColorExtractionEnabled, for the global
// "Enable Achievement/Trophy Tracking" setting -- used by the Recent
// Achievements card to show a friendly "not enabled" empty state instead
// of a permanently-empty table when no player has this turned on. Fails
// open (true) until hass data has actually loaded, same reasoning as
// above: don't flash the "disabled" message before we've had a chance to
// check the real value.
function gamingStatusIsAchievementTrackingEnabled(hass) {
  if (!hass) return true;
  return gamingStatusMemoScan(hass, "achievementTracking", () => {
    for (const key of Object.keys(hass.states)) {
      if (!key.startsWith("sensor.gaming_status_")) continue;
      const attrs = hass.states[key].attributes;
      if (attrs && attrs.achievement_tracking_enabled !== undefined) {
        return attrs.achievement_tracking_enabled !== false;
      }
    }
    return true;
  });
}

// Joins display labels the way natural English lists read: "A", "A & B",
// "A, B, & C". Used to build the "PC" mode option's label dynamically from
// whichever of its constituent platforms actually have entities.
function gamingStatusJoinLabels(labels) {
  if (labels.length <= 1) return labels.join("");
  if (labels.length === 2) return labels.join(" & ");
  return `${labels.slice(0, -1).join(", ")}, & ${labels[labels.length - 1]}`;
}

// ====================================================================
// CARD 1: GAMING STATUS - LIST
// ====================================================================

class GamingStatusCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-card-editor");
  }

  static getStubConfig() {
    return {
      title: "",
      mode: "all",
      color_mode: "game",
      offline_image: "game",
      sort_by: "last_online",
      show_badges: true,
      show_text_shadow: true,
      show_gamertags: false,
      max_visible_players: "",
      manual_entities: "",
    };
  }

  setConfig(config) {
    this.config = {
      ...config,
      title: config.title || "",
      entities_pattern: config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
      mode: config.mode || "all",
      color_mode: config.color_mode || "game",
      offline_image: config.offline_image || "game",
      sort_by: config.sort_by || config.sort || "last_online",
      show_badges: config.show_badges !== false,
      show_text_shadow: config.show_text_shadow !== false,
      // Opt-in, unlike show_badges/show_text_shadow -- existing dashboards
      // shouldn't suddenly grow a "(gamertag)" suffix they never asked for.
      show_gamertags: config.show_gamertags === true,
      max_visible_players: config.max_visible_players || "",
      manual_entities: config.manual_entities || "",
    };
    this._lastHash = null;
    this._lastDataHash = null;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    let targetSuffix = GAMING_STATUS_DEFAULT_ENTITIES_PATTERN;
    if (["steam", "xbox", "playstation", "nintendo", "pc", "gsa", "custom", "discord", "playnite"].includes(this.config.mode)) {
      targetSuffix = `_${this.config.mode}`;
    }

    let currentHash = "";
    let rawEntities = [];

    if (this.config.manual_entities && this.config.manual_entities.trim() !== "") {
      const entityIds = gamingStatusResolveSelectedEntities(hass, this.config.manual_entities, targetSuffix);
      for (const id of entityIds) {
        if (hass.states[id]) {
          rawEntities.push(hass.states[id]);
          currentHash += hass.states[id].state + hass.states[id].last_updated;
        }
      }
    } else {
      // Only entities with the integration's own "secondary" attribute count
      // (see gamingStatusTrackedEntityIds).
      for (const entityId of gamingStatusTrackedEntityIds(hass, targetSuffix, true)) {
        rawEntities.push(hass.states[entityId]);
        currentHash += hass.states[entityId].state + hass.states[entityId].last_updated;
      }
    }

    if (this._lastHash === currentHash) return;
    this._lastHash = currentHash;

    const processedData = this.processData(rawEntities);
    // A player's last_updated changes with ANY attribute (play history,
    // weekly hours, every 30 s during a session), but only these rows are
    // drawn: skip rebuilding every row when none of them changed.
    const dataHash = JSON.stringify(processedData);
    if (this._lastDataHash === dataHash) return;
    this._lastDataHash = dataHash;
    this.render(processedData);
  }

  processData(entities) {
    const colorExtractionEnabled = gamingStatusIsColorExtractionEnabled(this._hass);
    let filtered = entities.filter((entity) => {
      const state = entity.state.toLowerCase();
      const isOffline = ["offline", "unavailable", "unknown", "idle"].includes(state);
      if (this.config.mode === "online" && isOffline) return false;
      return true;
    });

    filtered.sort((a, b) => {
      const stateA = a.state.toLowerCase();
      const stateB = b.state.toLowerCase();
      const isOfflineA = ["offline", "unavailable", "unknown", "idle"].includes(stateA);
      const isOfflineB = ["offline", "unavailable", "unknown", "idle"].includes(stateB);

      // 1. Primary Sort: Online players always float to the top
      if (isOfflineA !== isOfflineB) return isOfflineA ? 1 : -1;

      const sortBy = this.config.sort_by;
      const nameA = (a.attributes.friendly_name || a.entity_id).toLowerCase();
      const nameB = (b.attributes.friendly_name || b.entity_id).toLowerCase();

      // --- ALPHABETICAL SORT ---
      if (sortBy === "name") {
        return nameA.localeCompare(nameB);
      }
      
      // --- GAME TITLE SORT ---
      else if (sortBy === "state") {
        const getGame = (ent, isOff, st) => {
            if (!isOff) return st;
            if (ent.attributes.last_played_game) return String(ent.attributes.last_played_game);
            if (ent.attributes.secondary && String(ent.attributes.secondary).includes(":")) {
                let sec = String(ent.attributes.secondary);
                return sec.substring(sec.indexOf(":") + 1).replace(/\(.*?\)/g, "").trim();
            }
            return "";
        };

        let gameA = String(getGame(a, isOfflineA, stateA)).toLowerCase().trim();
        let gameB = String(getGame(b, isOfflineB, stateB)).toLowerCase().trim();

        // Push empty or unknown games to the absolute bottom 
        const emptyStates = ["none", "unknown", "null", "offline", "idle", ""];
        if (emptyStates.includes(gameA)) gameA = "zzzzzz";
        if (emptyStates.includes(gameB)) gameB = "zzzzzz";

        if (gameA === gameB) return nameA.localeCompare(nameB);
        return gameA.localeCompare(gameB);
      }
      
      // --- LAST ONLINE SORT (Default) ---
      else { 
        const getSafeTime = (ent, isOff) => {
          let ts = null;
          if (!isOff && ent.attributes.play_start_time) ts = ent.attributes.play_start_time;
          else if (isOff && ent.attributes.last_online_valid_timestamp) ts = ent.attributes.last_online_valid_timestamp;

          if (ts) {
            // A: Standard parse
            const t = Date.parse(ts);
            if (!isNaN(t)) return t;
            
            // B: Manual Regex Parse (Indestructible fallback for WebKit/Safari timezone rejections)
            const match = String(ts).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
            if (match) return Date.UTC(match[1], match[2]-1, match[3], match[4], match[5], match[6]);
          }

          // C: Legacy string parsing fallback (for profiles without timestamps)
          if (isOff && ent.attributes.secondary) {
              const sec = String(ent.attributes.secondary).toLowerCase();
              const match = sec.match(/(\d+)\s*(mo|m|h|d|w|y)/);
              if (match) {
                  const val = parseInt(match[1]);
                  const unit = match[2];
                  let s = val * 60;
                  if (unit === 'h') s = val * 3600;
                  if (unit === 'd') s = val * 86400;
                  if (unit === 'w') s = val * 604800;
                  if (unit === 'mo') s = val * 2592000;
                  if (unit === 'y') s = val * 31536000;
                  return Date.now() - (s * 1000);
              }
          }
          
          // D: They are completely "Offline". 
          // By returning 0, they plummet to the bottom of the list instead of reading the database reboot time!
          return 0;
        };

        const timeA = getSafeTime(a, isOfflineA);
        const timeB = getSafeTime(b, isOfflineB);
        
        // Break exact time ties alphabetically so pure "Offline" players sort by name at the bottom
        if (timeA === timeB) return nameA.localeCompare(nameB);
        return timeB - timeA;
      }
    });

    return filtered.map((entity) => {
      const isPlatformMode = ["steam", "xbox", "playstation", "nintendo", "pc", "gsa", "custom", "discord", "playnite"].includes(this.config.mode);
      
      // Look at the active_platform attribute FIRST.
      // If missing (because it's a direct platform sensor), scan the entity_id itself!
      const platform = (entity.attributes.active_platform || entity.entity_id || this.config.mode || "").toLowerCase();

      let badgeIcon = "mdi:controller";
      let platformColor = "100, 50, 100";
      let badgeFgCSS = "white";

      // Find the first key that matches the platform string. A GSA game gets
      // its launcher's badge when that launcher has one (Epic, GOG, ...), and
      // the GSA badge otherwise (HoYoverse, Custom, ...). A raw "gsa" key
      // otherwise wins outright, since a GSA "Custom" launcher game is
      // labelled "Custom" (GSA Steam/Xbox games carry "steam"/"xbox" keys).
      const rawKey = entity.attributes.active_platform_key;
      const gsaLabel = rawKey === "gsa"
        ? gamingStatusLauncherBadge(platform)
        : null;
      const matchedKey = (gsaLabel ? GAMING_STATUS_LAUNCHER_BADGES[gsaLabel] : null)
        || (rawKey === "gsa" ? "gsa" : null)
        // Agent launchers only ever match through an Agent session (above):
        // matching them by substring could catch a player named e.g.
        // "epicfan" -- or, for "ea", almost anything ("steam").
        || Object.keys(GAMING_STATUS_BADGES).find(key => !GAMING_STATUS_LAUNCHER_KEYS.includes(key) && platform.includes(key))
        || (GAMING_STATUS_GSA_LABEL_ALIASES.some(a => platform.includes(a)) ? "gsa" : null)
        || (GAMING_STATUS_BADGES[rawKey] ? rawKey : null);
      
      if (matchedKey) {
        badgeIcon = GAMING_STATUS_BADGES[matchedKey].icon;
        platformColor = GAMING_STATUS_BADGES[matchedKey].color;
        badgeFgCSS = GAMING_STATUS_BADGES[matchedKey].fg || "white";
      }

      let platformColorCSS = `rgb(${platformColor})`;
      let accentColorCSS = platformColorCSS; 
      let gradientColorCSS = "rgba(0, 0, 0, 1)";
      let filterCSS = "blur(5px)";
      
      const useGameColor = colorExtractionEnabled && this.config.color_mode !== "platform";
      const rawColor = entity.attributes.game_dominant_color;

      // Same parsing (and rgb() validation) as every other card.
      const parsedGameColor = gamingStatusParseGameColor(rawColor);

      const isOffline = ["offline", "unavailable", "unknown", "idle"].includes(entity.state.toLowerCase());

      if (isPlatformMode) {
          gradientColorCSS = platformColorCSS; 
          filterCSS = "blur(5px)"; 
          if (useGameColor && parsedGameColor && !isOffline) {
              accentColorCSS = parsedGameColor; 
          }
      } else {
          if (isOffline) {
              gradientColorCSS = "rgba(0, 0, 0, 0)"; 
              filterCSS = "blur(5px) grayscale(100%) brightness(0.5)"; 
          } else {
              filterCSS = "blur(5px) brightness(0.8)";
              if (useGameColor && parsedGameColor) {
                  gradientColorCSS = parsedGameColor;
                  accentColorCSS = parsedGameColor;
              }
          }
      }

      const friendlyName = gamingStatusCleanPlayerName(entity.attributes.friendly_name || entity.entity_id)

      const isStrValid = (val) => val && String(val).toLowerCase() !== "null" && String(val).toLowerCase() !== "none" && val !== "unknown";
      let heroArt = isStrValid(entity.attributes.game_hero_art) ? entity.attributes.game_hero_art : "";
      let pictureArt = isStrValid(entity.attributes.entity_picture) ? entity.attributes.entity_picture : "";
      
      // Removed the hardcoded fallback strings so empty values evaluate to false in the render function
      let coverArt = heroArt || pictureArt || "";
      if (isOffline && this.config.offline_image === "avatar") {
          coverArt = pictureArt || "";
      }

      return {
        entity_id: entity.entity_id,
        name: friendlyName,
        shared_from: gamingStatusSharedFrom(entity),
        gamertag: entity.attributes.gamertag || "",
        state: entity.state,
        secondary: entity.attributes.secondary || "",
        picture: pictureArt, // Now correctly passes an empty string if there's no picture
        cover: coverArt,        
        accentColorCSS,
        gradientColorCSS,
        filterCSS,
        platformColorCSS,
        badgeIcon,
        badgeFgCSS,
        isOffline,
      };
    });
  }

  render(data) {
    const escapeHTML = gamingStatusEscapeHTML;
    // Set by the integration's public page, which has no more-info dialog.
    const readOnly = Boolean(this._hass && this._hass.readOnly);

    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <style>
          :host { display: block; }
          #list-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }
          .card-stack { display: flex; flex-direction: column; gap: 8px; width: 100%; box-sizing: border-box; }
          .card-stack.scrollable { overflow-y: auto; overflow-x: hidden; padding-right: 4px; }
          
          .card-stack::-webkit-scrollbar { width: 6px; }
          .card-stack::-webkit-scrollbar-track { background: transparent; }
          .card-stack::-webkit-scrollbar-thumb { background: rgba(120, 120, 120, 0.4); border-radius: 4px; }
          .card-stack::-webkit-scrollbar-thumb:hover { background: rgba(120, 120, 120, 0.8); }

          .player-card {
            position: relative; overflow: hidden; border-radius: var(--ha-card-border-radius, 12px);
            background: var(--ha-card-background, var(--card-background-color, #1e1e1e));
            display: flex; align-items: center; padding: 10px 10px; cursor: pointer; box-sizing: border-box;
            width: 100%; transition: transform 0.2s;
            flex-shrink: 0;
          }
          .player-card:active { transform: scale(0.98); }
          /* Read-only hosts (the integration's public page) have no more-info dialog to open. */
          .player-card.read-only { cursor: default; }
          .player-card.read-only:active { transform: none; }
          .player-card::before { content: ''; position: absolute; top: -10px; left: -10px; right: -10px; bottom: -10px; background-size: cover; background-position: center; z-index: 0; pointer-events: none;background-image: linear-gradient(to right, var(--card-gradient-color) 0%, rgba(0, 0, 0, 0.5) 100%), var(--bg-url); filter: var(--card-filter); }
          
          .player-card.online { border-right: 8px solid var(--card-accent-color); }
          .player-card.offline { border-right: none; }
          
          .content-wrapper { position: relative; z-index: 1; display: flex; align-items: center; width: 100%; gap: 12px; pointer-events: none; }
          .avatar-container { position: relative; width: 36px; height: 36px; flex-shrink: 0; }
          .avatar { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
          
          .badge { position: absolute; top: -3px; right: -3px; width: 16px; height: 16px; background: var(--platform-color); border-radius: 50%; display: flex; align-items: center; justify-content: center; border: none; }
          .player-card.offline .badge { background: grey; }
          .badge ha-icon { --mdc-icon-size: 12px; margin-top: -2px; color: var(--badge-fg, white); }
          .player-card.offline .badge ha-icon { color: white; }
          .badge img.custom-badge { width: 14px; height: 14px; object-fit: contain; }

          .text-content { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
          .primary { font-weight: 600; font-size: 14px; color: white; text-shadow: ${
            this.config.show_text_shadow ? "1px 1px 2px rgba(0,0,0,0.8)" : "none"
          }; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2; margin-bottom: 2px; }
          .secondary { font-size: 12px; color: #ffffff; text-shadow: ${
            this.config.show_text_shadow ? "1px 1px 2px rgba(0,0,0,0.8)" : "none"
          }; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2; }
          
          .placeholder-avatar { background: rgba(255,255,255,0.1); border-radius: 50%; display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; }

          .avatar.playnite { background: black; padding: 4px; box-sizing: border-box; }
        </style>
        <div id="list-title"></div>
        <div id="players-container" class="card-stack"></div>
      `;
      this.content = this.shadowRoot.getElementById("players-container");
      this._titleEl = this.shadowRoot.getElementById("list-title");
    }

    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    if (this.config.max_visible_players && parseInt(this.config.max_visible_players) > 0) {
      const maxPlayers = parseInt(this.config.max_visible_players);
      const maxHeight = (56 * maxPlayers) + (8 * (maxPlayers - 1));
      this.content.style.maxHeight = `${maxHeight}px`;
      this.content.classList.add("scrollable");
    } else {
      this.content.style.maxHeight = "";
      this.content.classList.remove("scrollable");
    }

    if (data.length === 0) {
      this.content.innerHTML = `
        <div class="player-card offline" style="--bg-url: none; --card-accent-color: rgb(128, 128, 128); --card-gradient-color: rgba(0, 0, 0, 1); --card-filter: blur(5px) grayscale(100%) brightness(0.5); cursor: default;" data-entity-id="">
          <div class="content-wrapper">
            <div class="avatar-container">
              <div class="placeholder-avatar">
                <ha-icon icon="mdi:gamepad-variant-outline" style="color: #aaa; --mdc-icon-size: 24px; margin-top: 0; margin-left: 0;"></ha-icon>
              </div>
            </div>
            <div class="text-content">
              <div class="primary" style="color: #aaa;">Nobody is playing</div>
              <div class="secondary" style="color: #888;">All tracked gamers are offline</div>
            </div>
          </div>
        </div>`;
      return;
    }

    this.content.innerHTML = data
      .map((player) => {
        const statusClass = player.isOffline ? "offline" : "online";
        const safeName = escapeHTML(player.name)
          + (this.config.show_gamertags && player.gamertag ? ` (${escapeHTML(player.gamertag)})` : "")
          + gamingStatusFriendBadge(player.shared_from, this.config.show_friend_names);
        const safeState = escapeHTML(player.state);
        const safeSecondary = escapeHTML(player.secondary);
        
        // The avatar layer sits under the game art, showing while it loads.
        const avatarLayer = player.picture && player.picture !== player.cover ? `, ${gamingStatusCssUrl(player.picture)}` : '';
        const bg = player.cover
          ? gamingStatusBackgroundHTML("--bg-url", player.cover, avatarLayer)
          : { value: escapeHTML(`none${avatarLayer}`), attrs: "" };
        
        return `
        <div class="player-card ${statusClass}${readOnly ? " read-only" : ""}" style="--bg-url: ${bg.value}; --card-accent-color: ${player.accentColorCSS}; --card-gradient-color: ${player.gradientColorCSS}; --card-filter: ${player.filterCSS}; --platform-color: ${player.platformColorCSS}; --badge-fg: ${player.badgeFgCSS};"${bg.attrs} data-entity-id="${player.entity_id}">
          <div class="content-wrapper">
            <div class="avatar-container">
              ${player.picture
                ? `<img class="avatar ${player.picture.includes('playnite.link') ? 'playnite' : ''}" src="${escapeHTML(gamingStatusArtUrl(player.picture))}" />`
                : `<div class="placeholder-avatar"><ha-icon icon="mdi:controller" style="color: #888; --mdc-icon-size: 24px;"></ha-icon></div>`
              }
              ${this.config.show_badges ? `
              <div class="badge">
                ${/^[a-z0-9-]+:/.test(player.badgeIcon) && !/^https?:/.test(player.badgeIcon)
                  ? `<ha-icon icon="${escapeHTML(player.badgeIcon)}"></ha-icon>`
                  : `<img class="custom-badge" src="${escapeHTML(gamingStatusArtUrl(player.badgeIcon))}" />`
                }
              </div>` : ""}
            </div>
            <div class="text-content">
              <div class="primary">${safeName}</div>
              <div class="secondary">${player.state !== "Offline" ? safeState + " " : ""}${safeSecondary}</div>
            </div>
          </div>
        </div>`;
      })
      .join("");
    gamingStatusWatchBackgrounds(this.content);

    if (readOnly) return;
    this.shadowRoot.querySelectorAll(".player-card").forEach((row) => {
      row.addEventListener("click", (e) => {
        const entityId = e.currentTarget.getAttribute("data-entity-id");
        if (entityId) {
          this.fireEvent("hass-more-info", { entityId });
        }
      });
    });
  }

  fireEvent(type, detail = {}, options = {}) {
    const event = new Event(type, {
      bubbles: options.bubbles === undefined ? true : options.bubbles,
      cancelable: Boolean(options.cancelable),
      composed: options.composed === undefined ? true : options.composed,
    });
    event.detail = detail;
    this.dispatchEvent(event);
    return event;
  }
  
  getCardSize() {
    // 3 once any entity is loaded, else 1 -- without listing every entity
    // id, and without throwing if called before hass is set.
    const states = this._hass && this._hass.states;
    if (states) {
      for (const _ in states) return 3;
    }
    return 1;
  }
}

const GAMING_STATUS_MODE_OPTIONS = [
  { value: "all", label: "All Players" },
  { value: "online", label: "Online Only" },
  { value: "steam", label: "Steam", platforms: ["steam"] },
  { value: "xbox", label: "Xbox", platforms: ["xbox"] },
  { value: "playstation", label: "PlayStation", platforms: ["playstation"] },
  { value: "nintendo", label: "Nintendo", platforms: ["nintendo"] },
  { value: "pc", label: "PC (Steam, Discord, Playnite, GSA (Gaming Status Agent), & Custom)", platforms: ["steam", "discord", "playnite", "gsa", "custom"] },
  { value: "discord", label: "Discord", platforms: ["discord"] },
  { value: "playnite", label: "Playnite", platforms: ["playnite"] },
  { value: "gsa", label: "GSA (Gaming Status Agent)", platforms: ["gsa"] },
  { value: "custom", label: "Custom", platforms: ["custom"] },
];

class GamingStatusCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }
  setConfig(config) {
    this._config = config;
    this.render();
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }
  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
  render() {
    if (!this._config) return;

    const availablePlatforms = gamingStatusGetAvailablePlatforms(this._hass);
    const colorExtractionEnabled = gamingStatusIsColorExtractionEnabled(this._hass);
    const modeOptions = GAMING_STATUS_MODE_OPTIONS
      .filter(opt => !opt.platforms || !availablePlatforms || opt.platforms.some(p => availablePlatforms.has(p)))
      .map(opt => {
        if (opt.value !== "pc" || !availablePlatforms) return opt;
        const activeLabels = opt.platforms.filter(p => availablePlatforms.has(p)).map(p => gamingStatusPlatformEditorLabel(p));
        return { ...opt, label: `PC (${gamingStatusJoinLabels(activeLabels)})` };
      });

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], input[type="number"] { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input[type="text"]:focus, input[type="number"]:focus { outline: none; border-color: var(--primary-color); }
        .radio-group { display: flex; flex-direction: column; gap: 10px; }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" data-field="title" value="${this._esc(this._config.title || "")}" placeholder="e.g. The Squad">
        </div><hr>
        <div><div class="section-title">Mode</div><div class="radio-group">
            ${modeOptions.map(opt => `<label><input type="radio" name="mode" data-field="mode" value="${opt.value}" ${
              this._config.mode === opt.value || (opt.value === "all" && !this._config.mode) ? "checked" : ""
            }> ${opt.label}</label>`).join("")}
        </div></div><hr>
        ${colorExtractionEnabled ? `
        <div><div class="section-title">Color Mode</div><div class="radio-group">
            <label><input type="radio" name="color_mode" data-field="color_mode" value="game" ${
              this._config.color_mode !== "platform" ? "checked" : ""
            }> Game Artwork (Dynamic)</label>
            <label><input type="radio" name="color_mode" data-field="color_mode" value="platform" ${
              this._config.color_mode === "platform" ? "checked" : ""
            }> Platform Native (Pre-Defined)</label>
        </div></div><hr>` : ""}
        <div><div class="section-title">Offline Image Style</div><div class="radio-group">
            <label><input type="radio" name="offline_image" data-field="offline_image" value="game" ${
              this._config.offline_image !== "avatar" ? "checked" : ""
            }> Last Played Game Artwork</label>
            <label><input type="radio" name="offline_image" data-field="offline_image" value="avatar" ${
              this._config.offline_image === "avatar" ? "checked" : ""
            }> Player Avatar</label>
        </div></div><hr>
        <div><div class="section-title">Sort By</div><div class="radio-group">
            <label><input type="radio" name="sort" data-field="sort_by" value="last_online" ${
              this._config.sort_by === "last_online" || !this._config.sort_by
                ? "checked"
                : ""
            }> Last Online</label>
            <label><input type="radio" name="sort" data-field="sort_by" value="name" ${
              this._config.sort_by === "name" ? "checked" : ""
            }> Name</label>
            <label><input type="radio" name="sort" data-field="sort_by" value="state" ${
              this._config.sort_by === "state" ? "checked" : ""
            }> Game Title</label>
        </div></div><hr>
        <div><div class="section-title">Visibility Options</div>
          <label><input type="checkbox" data-field="show_badges" ${
            this._config.show_badges !== false ? "checked" : ""
          }> Show Platform Badges</label>
          <label style="margin-top: 10px;"><input type="checkbox" data-field="show_text_shadow" ${
            this._config.show_text_shadow !== false ? "checked" : ""
          }> Show Text Shadow</label>
          <label style="margin-top: 10px;"><input type="checkbox" data-field="show_gamertags" ${
            this._config.show_gamertags === true ? "checked" : ""
          }> Display Gamertags</label>
          <label style="margin-top: 10px;"><input type="checkbox" data-field="show_friend_names" ${
            this._config.show_friend_names === true ? "checked" : ""
          }> Show Friends' Names</label>
          <div class="helper-text">Friends' players (shared through Gaming Status Server) always show a small friends icon after their name. Turn this on to show the friend's name too.</div>
        </div><hr>
        <div>
          <div class="section-title">Maximum Visible Players</div>
          <div class="helper-text">Leave blank to show all players. Enter a number to restrict the visible height and enable a dynamic scrollbar.</div>
          <input type="number" id="max-players-input" data-field="max_visible_players" value="${
            this._esc(this._config.max_visible_players || "")
          }" placeholder="e.g. 3" min="1">
        </div><hr>
        <div>
          <div class="section-title">Manual Entities (Advanced)</div>
          <div class="helper-text">Leave blank to automatically grab all sensors. To restrict this card to specific people, enter a comma-separated list of player names (e.g. <code>player1, player2, player3</code>) or full entity IDs.</div>
          <input type="text" id="manual-entities-input" data-field="manual_entities" value="${
            this._esc(this._config.manual_entities || "")
          }" placeholder="player1, player2, player3">
        </div>
      </div>
    `;

    this.shadowRoot.querySelectorAll('input').forEach((input) => {
      input.addEventListener("change", (ev) => {
        if (!this._config) return;
        const target = ev.target;
        let value = target.type === "checkbox" ? target.checked : target.value;
        this._config = {
          ...this._config,
          [target.dataset.field]: value,
        };
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            detail: { config: this._config },
            bubbles: true,
            composed: true,
          })
        );
      });
    });
  }
}

// ====================================================================
// CARD 2: GAMING STATUS - SLIDESHOW
// ====================================================================

class GamingSlideshowCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    if (this._slides) this._slides.start();
  }

  disconnectedCallback() {
    if (this._slides) this._slides.stop();
  }

  static getConfigElement() {
    return document.createElement("gaming-slideshow-card-editor");
  }

  static getStubConfig() {
    return {
      aspect_ratio: "",
      artwork_type: "hero",
      time_per_slide: 5,
      transition_time: 1,
      show_avatars: true,
      auto_hide: true,
      plex_source: "none",
      manual_entities: "",
      entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
    };
  }

  setConfig(config) {
    this.config = {
      aspect_ratio: config.aspect_ratio !== undefined ? config.aspect_ratio : "",
      artwork_type: config.artwork_type || "hero",
      time_per_slide:
        config.time_per_slide !== undefined ? config.time_per_slide : 5,
      transition_time:
        config.transition_time !== undefined ? config.transition_time : 1,
      show_avatars: config.show_avatars !== false,
      auto_hide: config.auto_hide !== false,
      plex_source: config.plex_source || (config.include_plex ? "tautulli" : "none"),
      manual_entities: config.manual_entities || "",
      entities_pattern: config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
      avatar_name_map: config.avatar_name_map || "",
      ...config,
      // Logo/Icon are no longer offered as options on this card -- their
      // transparent backgrounds can look broken crossfading over whatever
      // the previous/next slide's own background is. Re-clamped here
      // (after the ...config spread above, which would otherwise let a
      // previously-saved logo/icon value silently keep being used) rather
      // than removed from the option list alone.
      artwork_type: ["logo", "icon"].includes(config.artwork_type) ? "hero" : (config.artwork_type || "hero"),
    };
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    let rawEntities = [];

    if (
      this.config.manual_entities &&
      this.config.manual_entities.trim() !== ""
    ) {
      const entityIds = gamingStatusResolveSelectedEntities(hass, this.config.manual_entities, this.config.entities_pattern);
      for (const id of entityIds) {
        if (hass.states[id]) {
          rawEntities.push(hass.states[id]);
        }
      }
    } else {
      for (const entityId of gamingStatusTrackedEntityIds(hass, this.config.entities_pattern, true)) {
        rawEntities.push(hass.states[entityId]);
      }
    }

    // The Plex entities come from a scan of every entity in Home Assistant,
    // shared by every slideshow on the dashboard for this update.
    if (this.config.plex_source === "tautulli") {
      const ids = gamingStatusMemoScan(hass, "slideshow-plex-tautulli", () =>
        Object.keys(hass.states).filter(id => id.startsWith("sensor.plex_session_") && id.includes("_tautulli")));
      for (const entityId of ids) {
        if (!rawEntities.some((e) => e.entity_id === entityId)) {
          rawEntities.push(hass.states[entityId]);
        }
      }
    } else if (this.config.plex_source === "plex") {
      const ids = gamingStatusMemoScan(hass, "slideshow-plex-active", () =>
        Object.keys(hass.states).filter(id => id.startsWith("media_player.plex_")
          && ["playing", "paused"].includes(hass.states[id].state)));
      for (const entityId of ids) {
        if (!rawEntities.some((e) => e.entity_id === entityId)) {
          rawEntities.push(hass.states[entityId]);
        }
      }
    }

    // Cheap pre-check before ever calling processData()/JSON.stringify()
    // below -- skips both entirely when none of the currently-matched
    // entities (or the config) changed at all, the common case for a
    // push triggered by some unrelated entity elsewhere in Home
    // Assistant. Deliberately NOT a replacement for the output hash
    // below -- a relevant entity's last_updated can tick without the
    // actual displayed content changing, and that check is what avoids
    // starting the slideshow over in that case.
    const cheapFingerprint =
      JSON.stringify(this.config) +
      "|" +
      rawEntities.map((e) => `${e.entity_id}:${e.last_updated}`).join(",");
    if (this._lastCheapFingerprint === cheapFingerprint) return;
    this._lastCheapFingerprint = cheapFingerprint;

    const processedData = this.processData(rawEntities);

    // Hash the actual visual output, so the slideshow doesn't start over when timestamps tick
    const dataHash = JSON.stringify(processedData);
    if (this._lastHash === dataHash) return;
    this._lastHash = dataHash;

    this.render(processedData);
  }

  getEffectiveAspectRatio() {
    if (this.config.aspect_ratio && String(this.config.aspect_ratio).trim() !== "") {
      return this.config.aspect_ratio;
    }
    switch(this.config.artwork_type) {
      case "cover": return "600/900";
      case "logo": return "16/9";
      case "icon": return "1/1";
      case "hero":
      default: return "3840/1240";
    }
  }

  processData(entities) {
    let active_items = [];
    const nameMap = gamingStatusParseNameMap(this.config.avatar_name_map);
    entities.forEach((entity) => {
      const state = entity.state.toLowerCase();
      const isPlexNative = entity.entity_id.startsWith("media_player.plex_");
      const isPlex =
        entity.entity_id.startsWith("sensor.plex_session_") &&
        entity.entity_id.includes("_tautulli");

      if (isPlexNative) {
        if (["playing", "paused"].includes(state)) {
          const attrs = entity.attributes;
          const gameName = attrs.media_series_title || attrs.media_title;
          const gameArt = attrs.entity_picture;
          const username = attrs.username || "Plex";
          const initial =
            nameMap.get(username.toLowerCase()) || username.charAt(0).toUpperCase();
          const badge = { isImage: false, content: initial };

          if (gameName && gameArt) {
            let existing = active_items.find((i) => i.name === gameName);
            if (existing) {
              if (!existing.players.find((p) => p.content === badge.content)) {
                existing.players.push(badge);
              }
            } else {
              active_items.push({ name: gameName, art: gameArt, players: [badge] });
            }
          }
        }
      } else if (isPlex) {
        if (["playing", "paused", "buffering"].includes(state)) {
          const gameName =
            entity.attributes.full_title || entity.attributes.friendly_name;
          const gameArt =
            entity.attributes.art_url || entity.attributes.image_url;
          const username =
            entity.attributes.username || entity.attributes.user || "Plex";
          const initial =
            nameMap.get(username.toLowerCase()) || username.charAt(0).toUpperCase();
          const badge = { isImage: false, content: initial };

          if (gameName && gameArt) {
            let existing = active_items.find((i) => i.name === gameName);
            if (existing) {
              if (!existing.players.find((p) => p.content === badge.content)) {
                existing.players.push(badge);
              }
            } else {
              active_items.push({
                name: gameName,
                art: gameArt,
                players: [badge],
              });
            }
          }
        }
      } else {
        const isOffline = ["offline", "unavailable", "unknown", "idle"].includes(state);
        const isHistory = state.includes("last seen") || state.includes("ago");

        if (!isOffline && !isHistory) {
          const gameName = entity.attributes.current_game;
          
          let gameArt = null;
          if (this.config.artwork_type === "cover") gameArt = entity.attributes.game_cover_art;
          else if (this.config.artwork_type === "logo") gameArt = entity.attributes.game_logo_art;
          else if (this.config.artwork_type === "icon") gameArt = entity.attributes.game_icon_art;
          else gameArt = entity.attributes.game_hero_art;

          if (!gameArt) {
            gameArt = entity.attributes.game_hero_art || entity.attributes.game_cover_art;
          }

          const pic = entity.attributes.entity_picture;
          const badge = pic ? { isImage: true, content: pic } : null;

          if (gameName && gameArt) {
            let existing = active_items.find((i) => i.name === gameName);
            if (existing) {
              if (
                badge &&
                !existing.players.find((p) => p.content === badge.content)
              ) {
                existing.players.push(badge);
              }
            } else {
              active_items.push({
                name: gameName,
                art: gameArt,
                players: badge ? [badge] : [],
              });
            }
          }
        }
      }
    });
    return active_items;
  }

  render(data) {
    gamingStatusSetSlides(this, null);
    const activeAspectRatio = this.getEffectiveAspectRatio();

    if (data.length === 0) {
      if (this.config.auto_hide) {
        this.style.display = "none";
        if (this.content) this.content.innerHTML = "";
        return;
      } else {
        this.style.display = "block";
        if (!this.content) {
          this.shadowRoot.innerHTML = `
            <ha-card id="slideshow-container" style="
              width: 100%; border-radius: var(--ha-card-border-radius, 12px); 
              position: relative; overflow: hidden; box-shadow: var(--ha-card-box-shadow, 0px 5px 15px rgba(0,0,0,0.5));
              background: var(--card-background-color, #1e1e1e);
            "></ha-card>`;
          this.content = this.shadowRoot.getElementById("slideshow-container");
        }
        // A card with a height of its own fills it.
        this.content.style.aspectRatio = gamingStatusHasFixedRows(this.config) ? "auto" : activeAspectRatio;
        this.content.style.height = gamingStatusHasFixedRows(this.config) ? "100%" : "";
        // The multi-game slideshow paints the first slide on the container
        // itself; clear it so the last game's art doesn't show through.
        this.content.style.backgroundImage = "none";
        this.content.innerHTML = `
          <div style="width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; background: rgba(0,0,0,0.2); color: var(--secondary-text-color, #888);">
            <ha-icon icon="mdi:gamepad-variant-outline" style="width: 48px; height: 48px; opacity: 0.5; margin-bottom: 8px;"></ha-icon>
            <div style="font-size: 16px; font-weight: 500; opacity: 0.7;">No active games</div>
          </div>`;
        return;
      }
    } else {
      this.style.display = "block";
    }

    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <ha-card id="slideshow-container" style="
          width: 100%; border-radius: var(--ha-card-border-radius, 12px); 
          position: relative; overflow: hidden; box-shadow: var(--ha-card-box-shadow, 0px 5px 15px rgba(0,0,0,0.5));
          background: #000;
        "></ha-card>`;
      this.content = this.shadowRoot.getElementById("slideshow-container");
    }
    
    // A card with a height of its own fills it.
    this.content.style.aspectRatio = gamingStatusHasFixedRows(this.config) ? "auto" : activeAspectRatio;
    this.content.style.height = gamingStatusHasFixedRows(this.config) ? "100%" : "";

    const bgSize = (this.config.artwork_type === "logo" || this.config.artwork_type === "icon") ? "contain" : "cover";
    const bgRepeat = "no-repeat";

    const getAvatarHtml = (players) => {
      if (!this.config.show_avatars || !players || players.length === 0)
        return "";
      let html = `<div style="position: absolute; bottom: 10px; right: 10px; display: flex; z-index: 2;">`;
      players.forEach((badge) => {
        if (badge && badge.isImage && badge.content) {
          html += `<div style="width: 40px; height: 40px; border-radius: 50%; background-image: ${gamingStatusEscapeHTML(gamingStatusCssUrl(badge.content))}; background-size: cover; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.5); margin-left: 5px;"></div>`;
        } else if (badge && !badge.isImage && badge.content) {
          html += `<div style="width: 40px; height: 40px; border-radius: 50%; background-color: rgba(30, 30, 30, 0.8); color: white; font-family: sans-serif; font-size: 22px; font-weight: bold; display: flex; align-items: center; justify-content: center; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.5); margin-left: 5px;">${gamingStatusEscapeHTML(badge.content)}</div>`;
        }
      });
      html += `</div>`;
      return html;
    };

    if (data.length === 1) {
      // This game's art is drawn by the inner div; clear any slide left on
      // the container (it showed around "contain"-fit logos and icons).
      this.content.style.backgroundImage = "none";
      this.content.innerHTML = `
        <div style="width: 100%; height: 100%; background-image: ${gamingStatusEscapeHTML(gamingStatusCssUrl(data[0].art))}; background-size: ${bgSize}; background-repeat: ${bgRepeat}; background-position: center;"></div>
        ${getAvatarHtml(data[0].players)}
      `;
      return;
    }

    // Saved configs can hold a blank, zero or negative value (the editor
    // used to save a cleared field as NaN): fall back to the defaults (5s per
    // slide, 1s fade). An explicit 0s fade is kept.
    const slideSecs = parseFloat(this.config.time_per_slide);
    const fadeSecs = parseFloat(this.config.transition_time);

    // Eliminate first-load flash by setting the first slide as the static container background
    this.content.style.backgroundImage = gamingStatusCssUrl(data[0].art);
    this.content.style.backgroundSize = bgSize;
    this.content.style.backgroundPosition = "center";
    this.content.style.backgroundRepeat = bgRepeat;

    this.content.innerHTML = data.map((g) => `
        <div class="slide" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; opacity: 0; z-index: 1;">
          <div style="width: 100%; height: 100%; background-image: ${gamingStatusEscapeHTML(gamingStatusCssUrl(g.art))}; background-size: ${bgSize}; background-repeat: ${bgRepeat}; background-position: center;"></div>
          ${getAvatarHtml(g.players)}
        </div>`).join("");
    gamingStatusSetSlides(this, [...this.content.querySelectorAll(".slide")],
      slideSecs > 0 ? slideSecs : 5, fadeSecs >= 0 ? fadeSecs : 1);
  }
  getCardSize() {
    return 4;
  }
}

class GamingSlideshowCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }
  setConfig(config) {
    this._config = config;
    this.render();
  }
  set hass(hass) {
    this._hass = hass;
  }
  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }

  render() {
    if (!this._config) return;
    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], input[type="number"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        
        <div>
          <div class="section-title">Artwork Type</div>
          <select id="artwork-type-input" .configValue="artwork_type">
            <option value="hero" ${this._config.artwork_type === "hero" || !this._config.artwork_type ? "selected" : ""}>Hero (Horizontal Landscape)</option>
            <option value="cover" ${this._config.artwork_type === "cover" ? "selected" : ""}>Cover/Grid (Vertical Portrait)</option>
          </select>
          <div class="helper-text">Logo and Icon aren't offered here -- their transparent backgrounds can look broken crossfading over whatever's behind them.</div>
        </div>

        <div>
          <div class="section-title">Aspect Ratio Override</div>
          <div class="helper-text">Leave blank to automatically use the default ratio for your selected artwork style.</div>
          <input type="text" id="aspect-input" .configValue="aspect_ratio" value="${
            this._esc(this._config.aspect_ratio || "")
          }" placeholder="e.g. 16/9">
        </div>

        <div><div class="section-title">Time Per Slide (Seconds)</div><input type="number" id="time-input" .configValue="time_per_slide" value="${
          this._esc(this._config.time_per_slide ?? 5)
        }" min="1"></div>
        <div><div class="section-title">Transition Fade Time (Seconds)</div><input type="number" id="transition-input" .configValue="transition_time" value="${
          this._esc(this._config.transition_time ?? 1)
        }" min="0"></div>
        <hr>
        <div>
          <label><input type="checkbox" .configValue="show_avatars" ${
            this._config.show_avatars !== false ? "checked" : ""
          }> Show Player Avatars</label>
          <label style="margin-top: 10px;"><input type="checkbox" .configValue="auto_hide" ${
            this._config.auto_hide !== false ? "checked" : ""
          }> Auto-hide card when empty</label>
          <div style="margin-top: 12px;">
            <div style="font-size: 13px; font-weight: 600; margin-bottom: 6px;">Plex Integration</div>
            <label style="margin-bottom: 4px;"><input type="radio" name="plex_source" value="none" ${this._config.plex_source !== "tautulli" && this._config.plex_source !== "plex" ? "checked" : ""}> None</label>
            <label style="margin-bottom: 4px;"><input type="radio" name="plex_source" value="plex" ${this._config.plex_source === "plex" ? "checked" : ""}> Plex (media_player)</label>
            <label><input type="radio" name="plex_source" value="tautulli" ${this._config.plex_source === "tautulli" ? "checked" : ""}> Tautulli (sensor)</label>
          </div>
        </div><hr>
        <div>
          <div class="section-title">Manual Entities (Advanced)</div>
          <div class="helper-text">Leave blank to automatically grab all sensors, or restrict by entering comma-separated player names (e.g. player1, player2, player3) or full entity IDs.</div>
          <input type="text" id="manual-entities-input-slide" .configValue="manual_entities" value="${
            this._esc(this._config.manual_entities || "")
          }" placeholder="player1, player2, player3">
        </div>
        ${
          this._config.show_avatars !== false &&
          (this._config.plex_source === "plex" ||
            this._config.plex_source === "tautulli")
            ? `<hr>
        <div>
          <div class="section-title">Avatar Name Map (Advanced)</div>
          <div class="helper-text">Override the letter shown for a Plex account's avatar badge. Comma-separated "username = letter" pairs, same format as Gaming Status's own Title/Rating Overrides. Leave blank to keep showing each account's first letter.</div>
          <input type="text" id="avatar-name-map-input" .configValue="avatar_name_map" value="${
            this._esc(this._config.avatar_name_map || "")
          }" placeholder="someusername = M, anotherusername = J">
        </div>`
            : ""
        }
      </div>
    `;

    const typeInput = this.shadowRoot.getElementById("artwork-type-input");
    typeInput.addEventListener("change", (ev) => {
      this._config = { ...this._config, artwork_type: ev.target.value };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        })
      );
    });

    const aspectInput = this.shadowRoot.getElementById("aspect-input");
    aspectInput.addEventListener("change", (ev) => {
      this._config = { ...this._config, aspect_ratio: ev.target.value };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        })
      );
    });

    const timeInput = this.shadowRoot.getElementById("time-input");
    // A cleared field is saved as "not set" (so the default applies), not NaN.
    const numberOrUnset = (value) => {
      const n = parseFloat(value);
      return Number.isFinite(n) ? n : undefined;
    };
    timeInput.addEventListener("change", (ev) => {
      this._config = {
        ...this._config,
        time_per_slide: numberOrUnset(ev.target.value),
      };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        })
      );
    });

    const transInput = this.shadowRoot.getElementById("transition-input");
    transInput.addEventListener("change", (ev) => {
      this._config = {
        ...this._config,
        transition_time: numberOrUnset(ev.target.value),
      };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        })
      );
    });

    const manualInput = this.shadowRoot.getElementById(
      "manual-entities-input-slide"
    );
    manualInput.addEventListener("change", (ev) => {
      this._config = { ...this._config, manual_entities: ev.target.value };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        })
      );
    });

    const avatarNameMapInput = this.shadowRoot.getElementById(
      "avatar-name-map-input"
    );
    // Only rendered when Plex Integration is "Plex" or "Tautulli" -- absent
    // (null) when set to "None", since the map only affects Plex badges.
    if (avatarNameMapInput) {
      avatarNameMapInput.addEventListener("change", (ev) => {
        this._config = { ...this._config, avatar_name_map: ev.target.value };
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            detail: { config: this._config },
            bubbles: true,
            composed: true,
          })
        );
      });
    }

    this.shadowRoot
      .querySelectorAll('input[type="checkbox"]')
      .forEach((input) => {
        input.addEventListener("change", (ev) => {
          if (!this._config) return;
          this._config = {
            ...this._config,
            [ev.target.getAttribute(".configValue")]: ev.target.checked,
          };
          this.dispatchEvent(
            new CustomEvent("config-changed", {
              detail: { config: this._config },
              bubbles: true,
              composed: true,
            })
          );
        });
      });

    this.shadowRoot
      .querySelectorAll('input[name="plex_source"]')
      .forEach((radio) => {
        radio.addEventListener("change", (ev) => {
          if (!this._config) return;
          this._config = { ...this._config, plex_source: ev.target.value };
          this.dispatchEvent(
            new CustomEvent("config-changed", {
              detail: { config: this._config },
              bubbles: true,
              composed: true,
            })
          );
        });
      });
  }
}

// ====================================================================
// CARD 3: GAMING STATUS - WEEKLY ACTIVITY
// ====================================================================
// Merges the former Weekly Hours and Weekly Games cards into one -- both
// read the identical play_history attribute and build the identical
// rolling-7-day/calendar-since-Sunday day bucketing, differing only in
// what gets stacked (player totals vs per-game totals). Stack By picks
// which; every other field keeps its original name.

// Platform and trophy tier are only for achievements.
function gamingStatusStackBy(config) {
  const choices = gamingStatusShowsAchievements(config) ? ["game", "platform", "tier"] : ["game"];
  return choices.includes(config.stack_by) ? config.stack_by : "player";
}

class GamingStatusWeeklyActivityCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-weekly-activity-editor");
  }

  static getStubConfig() {
    return {
      title: "",
      mode: "all",
      single_entity: "",
      selected_entities: "",
      stack_by: "player",
      window: "week",
      hide_empty: false,
      max_games: 6,
      color_palette: "vivid",
      custom_colors: "",
      show_gamertags: false,
      entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
    };
  }

  setConfig(config) {
    // Backward compat: manual_entities without mode -> selected mode
    // (Weekly Hours' legacy); entity without mode -> single (Weekly Games').
    const mode = config.mode || (config.manual_entities ? "selected" : (config.entity ? "single" : "all"));
    this.config = {
      ...config,
      title: config.title || "",
      mode,
      single_entity: config.single_entity || config.entity || "",
      selected_entities: config.selected_entities || (mode === "selected" ? config.manual_entities || "" : ""),
      manual_entities: config.manual_entities || "",
      color_palette: gamingStatusNormalizePalette(config),
      custom_colors: config.custom_colors || "",
      // Opt-in -- existing dashboards shouldn't suddenly grow a
      // "(gamertag)" suffix in the legend they never asked for.
      show_gamertags: config.show_gamertags === true,
      entities_pattern: config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
      window: config.window || "week",
      stack_by: gamingStatusStackBy(config),
      hide_empty: config.hide_empty === true || config.hide_empty === "true",
      max_games: parseInt(config.max_games) || 6,
    };
    this._lastHash = null;
    this._lastDataHash = null;
    gamingStatusResetView(this);
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    let entityIds = [];
    if (this.config.mode === "single" && this.config.single_entity) {
      if (hass.states[this.config.single_entity]) entityIds.push(this.config.single_entity);
    } else if (this.config.mode === "selected" && this.config.selected_entities) {
      entityIds = gamingStatusResolveSelectedEntities(hass, this.config.selected_entities, this.config.entities_pattern);
    } else {
      entityIds = gamingStatusTrackedEntityIds(hass, this.config.entities_pattern);
    }
    entityIds.sort();

    const hash = gamingStatusEntityHash(hass, entityIds)
      + "|" + this.config.stack_by + "|" + this.config.show
      + "|" + gamingStatusWindowHash(this)
      + "|" + this.config.max_games
      + "|" + this.config.hide_empty
      + "|" + this.config.color_palette
      + "|" + this.config.custom_colors
      + "|" + this.config.show_legend
      + "|" + gamingStatusTodayKey(hass);

    if (this._lastHash === hash) return;
    this._lastHash = hash;
    this._update(entityIds);
  }

  _ensureShell() {
    if (!this.shadowRoot.querySelector("ha-card")) {
      this.shadowRoot.innerHTML = `
        <ha-card style="padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e));">
          <div id="wact-title" style="font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none;"></div>
          <div id="wact-content"></div>
        </ha-card>
        <div id="wact-tooltip" style="position:fixed;pointer-events:none;background:rgba(20,20,20,0.92);color:#fff;padding:5px 9px;border-radius:4px;font-size:12px;white-space:nowrap;display:none;z-index:9999;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`;
      this._titleEl = this.shadowRoot.getElementById("wact-title");
      this._contentEl = this.shadowRoot.getElementById("wact-content");
      this._tooltipEl = this.shadowRoot.getElementById("wact-tooltip");
      if (!this._ro) {
        this._ro = gamingStatusWireResize(this._contentEl, gamingStatusRerenderer(this));
      }
    }
    if (this._titleEl) {
      this._titleEl.textContent = this.config.title || "";
      this._titleEl.style.display = this.config.title ? "block" : "none";
    }
  }

  _update(entityIds) {
    this._ensureShell();

    const win = gamingStatusWindow(this);
    gamingStatusSyncPicker(this, this._titleEl, gamingStatusPickerOn(this.config));

    // The longer windows give the same shape as the sensors' play_history,
    // with a bar's first day in place of a day.
    let history = null;
    if (gamingStatusNeedsHistory(this, win)) {
      history = gamingStatusHistoryToDraw(this, win, entityIds, this._contentEl);
      if (!history) return;
      entityIds = entityIds.filter(id => history.players[id]);
    } else {
      gamingStatusSyncArrows(this, this._contentEl);
    }

    const isCal = gamingStatusIsCalendarWeek(this);
    const days = history ? history.bars.map(b => b.start) : gamingStatusWindowDays(this._hass, isCal);
    const achievements = gamingStatusShowsAchievements(this.config);
    // Seconds in an hour, or achievements as they are.
    const unit = achievements ? 1 : 3600;
    const barsKey = { platform: "platform_bars", tier: "tier_bars" }[this.config.stack_by] || "bars";
    const playHistoryOf = (id) => history
      ? Object.fromEntries(days.map((day, i) => [day, (history.players[id][barsKey] || [])[i]]))
      : this._hass.states[id]?.attributes?.play_history || {};
    // A past week's bars are days, labeled like this week's.
    const withLabels = (d, i) => history && history.unit !== "day" ? { ...d, labels: gamingStatusBarLabels(history, i) } : d;

    if (this.config.stack_by !== "player") {
      // Aggregate play_history (seconds -> hours) across all entities, keyed by game.
      const aggregated = Object.create(null);
      for (const entityId of entityIds) {
        const playHistory = playHistoryOf(entityId);
        for (const day of days) {
          for (const [game, seconds] of Object.entries(playHistory[day] || {})) {
            const hours = (parseFloat(seconds) || 0) / unit;
            if (hours > 0) {
              if (!aggregated[day]) aggregated[day] = Object.create(null);
              aggregated[day][game] = (aggregated[day][game] || 0) + hours;
            }
          }
        }
      }

      const dailyData = days.map((day, i) => withLabels({ day, groups: aggregated[day] || {} }, i));
      const totals = Object.create(null);
      for (const d of dailyData) {
        for (const [g, h] of Object.entries(d.groups)) {
          totals[g] = (totals[g] || 0) + h;
        }
      }
      let groups;
      const fixed = { platform: GAMING_STATUS_ACHIEVEMENT_PLATFORMS, tier: GAMING_STATUS_TIERS }[this.config.stack_by];
      if (fixed) {
        // Always in the same order and colors, no matter which has the most.
        groups = Object.keys(this.config.stack_by === "tier" ? fixed : { ...fixed, ...totals }).filter(name => totals[name] > 0).map(name => {
          const [label, color] = Array.isArray(fixed[name]) ? fixed[name] : [name, fixed[name] || GAMING_STATUS_CALENDAR_OTHER];
          return { name, label, color, totalHours: totals[name] };
        });
      } else {
        const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]);
        groups = ranked.slice(0, this.config.max_games).map(([name, totalHours]) => ({ name, totalHours }));
        const rest = ranked.slice(this.config.max_games);
        if (achievements && rest.length) {
          // Years of achievements cover many games, so the bars would come
          // out far too short without the rest.
          const other = "\u0000other";
          for (const d of dailyData) {
            const sum = rest.reduce((n, [name]) => n + (d.groups[name] || 0), 0);
            if (sum) d.groups[other] = sum;
          }
          groups.push({ name: other, label: `Other (${rest.length} ${rest.length === 1 ? "game" : "games"})`, color: GAMING_STATUS_CALENDAR_OTHER, totalHours: rest.reduce((n, [, h]) => n + h, 0) });
        }
      }

      this._renderIfChanged(dailyData, groups);
    } else {
      const weeklyAttr = isCal ? "total_weekly_hours" : "rolling_weekly_hours";
      const playerMap = Object.create(null);

      for (const entityId of entityIds) {
        const stateObj = this._hass.states[entityId];
        if (!stateObj) continue;
        const cleanName = gamingStatusCleanPlayerName(stateObj.attributes.friendly_name || entityId);
        const sharedFrom = gamingStatusSharedFrom(stateObj);
        // Keyed with the friend's name, so a friend's Sam and the
        // household's Sam stay separate; labeled as show_friend_names says.
        const name = gamingStatusFriendText(cleanName, sharedFrom, true);
        const label = gamingStatusFriendText(cleanName, sharedFrom, this.config.show_friend_names);
        const gamertag = stateObj.attributes.gamertag || "";
        const playHistory = playHistoryOf(entityId);
        const weeklyHours = history ? 0 : parseFloat(stateObj.attributes[weeklyAttr]) || 0;

        if (!playerMap[name]) playerMap[name] = { name, label, gamertag, weeklyHours, daily: {} };

        for (const day of days) {
          const totalSecs = Object.values(playHistory[day] || {}).reduce((s, v) => s + (parseFloat(v) || 0), 0);
          const h = totalSecs / unit;
          if (h > 0) playerMap[name].daily[day] = (playerMap[name].daily[day] || 0) + h;
        }
        if (history) {
          playerMap[name].weeklyHours = Object.values(playerMap[name].daily).reduce((s, h) => s + h, 0);
        }
      }

      const hideEmpty = this.config.hide_empty === true;
      const players = Object.values(playerMap)
        .sort((a, b) => b.weeklyHours - a.weeklyHours)
        .filter(p => !hideEmpty || Object.values(p.daily).some(h => h > 0));
      const dailyData = days.map((day, i) => {
        const entry = withLabels({ day, groups: {} }, i);
        for (const p of players) {
          if (p.daily[day]) entry.groups[p.name] = p.daily[day];
        }
        return entry;
      });
      const groups = players.map(p => ({ name: p.name, label: p.label, gamertag: p.gamertag, totalHours: p.weeklyHours }));

      this._renderIfChanged(dailyData, groups);
    }
  }

  // last_updated changes with ANY attribute of a tracked sensor (every 30 s
  // while someone plays), so the hash in `set hass` lets plenty of updates
  // through whose chart would come out identical. Compare the processed
  // chart data and skip rebuilding the SVG when it hasn't changed.
  _renderIfChanged(...args) {
    const key = JSON.stringify(args);
    if (this._lastDataHash === key && this._contentEl && this._contentEl.hasChildNodes()) return;
    this._lastDataHash = key;
    this._renderChart(...args);
  }

  // `groups` is [{name, totalHours}], player- or game-shaped depending on
  // stack_by; `dailyData` is [{day, groups: {name: hours}}]. Legend-hours
  // suffix and the single-item "Total: Xh" tooltip-name omission both stay
  // player-only, matching each source card's own original behavior exactly
  // -- the single-item "Total" LINE itself (vs a normal 1-item legend) is
  // the one piece generalized to apply for either stack_by, per plan.
  _renderChart(dailyData, groups) {
    if (!this._contentEl) return;
    this._lastRenderArgs = [dailyData, groups];
    const VW = gamingStatusChartWidth(this);
    if (!VW) return;

    if (!groups.length || dailyData.every(d => !Object.keys(d.groups).length)) {
      this._contentEl.innerHTML = `<div style="padding:20px;color:var(--secondary-text-color);font-style:italic;">${gamingStatusShowsAchievements(this.config) ? "No achievements" : "No game activity"} found for this period.</div>`;
      return;
    }

    const isPlayerMode = this.config.stack_by === "player";
    const achievements = gamingStatusShowsAchievements(this.config);
    const showTotals = isPlayerMode || achievements;
    const amount = (h) => achievements ? h.toLocaleString() : `${h.toFixed(2)}h`;
    const dataKey = isPlayerMode ? "player" : "game";
    const palette = gamingStatusResolvePalette(this.config);
    const colorOf = (i) => groups[i].color || palette[i % palette.length];

    const padL = 42, padR = 12, padT = 8, padB = 50, areaH = 220;
    const areaW = VW - padL - padR;

    const isSingleGroup = groups.length === 1;
    // The player's name is only redundant when the card is set to one
    // player. In all/selected mode a week where just one player logged time
    // still has to say whose time it is.
    const omitPlayerName = isPlayerMode && this.config.mode === "single";
    const showLegend = this.config.show_legend !== false;
    const legendRowH = 22;
    let legendCols, legendH;
    if (!showLegend) {
      legendCols = 1;
      legendH = 0;
    } else if (isSingleGroup) {
      legendCols = 1;
      legendH = 28;
    } else {
      const longestCh = groups.length > 0 ? Math.max(...groups.map(g => {
        const h = showTotals && g.totalHours > 0 ? ` (${amount(g.totalHours)})` : "";
        return ((g.label || g.name) + h).length;
      })) : 10;
      const estItemW = Math.max(80, 17 + longestCh * 7);
      legendCols = Math.max(1, Math.min(groups.length, isPlayerMode ? 4 : 3, Math.floor(areaW / estItemW)));
      legendH = Math.ceil(groups.length / legendCols) * legendRowH + 12;
    }
    const totalH = padT + areaH + padB + legendH;

    const maxDaily = Math.max(
      ...dailyData.map(d => groups.reduce((s, g) => s + (d.groups[g.name] || 0), 0)),
      0.25
    );
    let niceMax = this._niceMax(maxDaily);
    let yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => +(f * niceMax).toFixed(4));
    if (achievements) {
      // Whole numbers only.
      const step = Math.max(1, this._niceMax(maxDaily / 4));
      yTicks = Array.from({ length: Math.max(2, Math.ceil(maxDaily / step)) + 1 }, (_, i) => i * step);
      niceMax = yTicks[yTicks.length - 1];
    }

    const n = dailyData.length || 1;
    const slotW = areaW / n;
    // Wide only as far as a week's bars get, for a window with few bars.
    const barW = Math.min(slotW * 0.65, 90);
    // With many bars, only every few get a label.
    const labelEvery = dailyData[0]?.labels ? Math.max(1, Math.ceil(46 / slotW)) : 1;
    const barOff = (slotW - barW) / 2;
    const fy = (h) => padT + areaH - (h / niceMax) * areaH;

    let svg = `<svg width="${VW}" height="${totalH}" style="display:block;" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<style>text{font-family:var(--primary-font-family,sans-serif)}</style>`;

    for (const tick of yTicks) {
      const y = fy(tick).toFixed(1);
      svg += `<line x1="${padL}" y1="${y}" x2="${VW - padR}" y2="${y}" stroke="rgba(128,128,128,0.15)" stroke-width="1"/>`;
      const label = achievements ? tick.toLocaleString() : tick === 0 ? "0" : tick >= 1 ? `${Math.round(tick)}h` : `${Math.round(tick * 60)}m`;
      svg += `<text x="${padL - 5}" y="${(+y + 4).toFixed(1)}" text-anchor="end" font-size="13" fill="var(--primary-text-color,#ddd)">${label}</text>`;
    }

    svg += `<line x1="${padL}" y1="${(padT + areaH).toFixed(1)}" x2="${VW - padR}" y2="${(padT + areaH).toFixed(1)}" stroke="rgba(128,128,128,0.3)" stroke-width="1"/>`;

    let lastSubLabel = "";
    dailyData.forEach((d, i) => {
      const slotX = padL + i * slotW;
      const bx = (slotX + barOff).toFixed(1);
      const bw = barW.toFixed(1);
      let yBase = padT + areaH;

      for (let gi = groups.length - 1; gi >= 0; gi--) {
        const h = d.groups[groups[gi].name] || 0;
        if (h <= 0) continue;
        const bh = (h / niceMax) * areaH;
        svg += `<rect x="${bx}" y="${(yBase - bh).toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" fill="${gamingStatusEscapeHTML(colorOf(gi))}" data-${dataKey}="${this._esc(groups[gi].name)}" ${achievements ? `data-label="${this._esc(groups[gi].label || groups[gi].name)}" ` : ""}data-hours="${h.toFixed(4)}" style="transition:opacity 0.2s ease"/>`;
        yBase -= bh;
      }

      const cx = (slotX + slotW / 2).toFixed(1);
      if (d.labels) {
        if (i % labelEvery) return;
        svg += `<text x="${cx}" y="${(padT + areaH + 16).toFixed(1)}" text-anchor="middle" font-size="13" fill="var(--primary-text-color,#ddd)">${this._esc(d.labels[0])}</text>`;
        svg += `<text x="${cx}" y="${(padT + areaH + 30).toFixed(1)}" text-anchor="middle" font-size="12" fill="var(--primary-text-color,#ddd)">${this._esc(d.labels[1] === lastSubLabel ? "" : d.labels[1])}</text>`;
        lastSubLabel = d.labels[1];
        return;
      }
      const dt = new Date(d.day + "T12:00:00");
      svg += `<text x="${cx}" y="${(padT + areaH + 16).toFixed(1)}" text-anchor="middle" font-size="13" fill="var(--primary-text-color,#ddd)">${dt.toLocaleDateString(undefined, { weekday: "short" })}</text>`;
      svg += `<text x="${cx}" y="${(padT + areaH + 30).toFixed(1)}" text-anchor="middle" font-size="12" fill="var(--primary-text-color,#ddd)">${dt.getMonth() + 1}/${dt.getDate()}</text>`;
    });

    const legY0 = padT + areaH + padB + 2;
    if (showLegend) {
      if (isSingleGroup) {
        const g = groups[0];
        if (g.totalHours > 0) {
          const label = showTotals && !omitPlayerName
            ? `${g.label || g.name} (${amount(g.totalHours)})`
            : `Total: ${amount(g.totalHours)}`;
          svg += `<text x="${(padL + areaW / 2).toFixed(1)}" y="${legY0 + 18}" text-anchor="middle" font-size="14" fill="var(--primary-text-color,#ddd)">${this._esc(label)}</text>`;
        }
      } else {
        const colW = areaW / legendCols;
        groups.forEach((g, i) => {
          const col = i % legendCols;
          const row = Math.floor(i / legendCols);
          const lx = padL + col * colW;
          const ly = legY0 + row * legendRowH;
          svg += `<rect x="${lx}" y="${ly}" width="12" height="12" fill="${gamingStatusEscapeHTML(colorOf(i))}" rx="2" style="transition:opacity 0.2s ease" data-swatch-${dataKey}="${this._esc(g.name)}"/>`;
          const hoursStr = showTotals && g.totalHours > 0 ? ` (${amount(g.totalHours)})` : "";
          const gamertagStr = isPlayerMode && this.config.show_gamertags && g.gamertag ? ` (${g.gamertag})` : "";
          const fullLabel = (g.label || g.name) + gamertagStr + hoursStr;
          const maxCh = Math.floor(colW / 7) - 2;
          const label = fullLabel.length > maxCh ? fullLabel.slice(0, maxCh - 1) + "…" : fullLabel;
          svg += `<text x="${lx + 17}" y="${ly + 11}" font-size="14" fill="var(--primary-text-color,#ddd)">${this._esc(label)}</text>`;
          svg += `<rect x="${lx}" y="${ly - 2}" width="${colW - 4}" height="${legendRowH}" fill="transparent" style="cursor:pointer" data-legend-${dataKey}="${this._esc(g.name)}"/>`;
        });
      }
    }

    svg += "</svg>";
    this._contentEl.innerHTML = svg;

    gamingStatusWireTooltip(this._contentEl, this._tooltipEl, `rect[data-${dataKey}]`, (rect) => {
      if (achievements) {
        const text = gamingStatusAchievementCount(Math.round(parseFloat(rect.dataset.hours)));
        return omitPlayerName ? text : `${rect.dataset.label}: ${text}`;
      }
      const totalMins = Math.round(parseFloat(rect.dataset.hours) * 60);
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      const display = h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
      return omitPlayerName ? display : `${rect.dataset[dataKey]}: ${display}`;
    });
    gamingStatusWireLegendFocus(this._contentEl, dataKey);
  }

  _niceMax(v) {
    if (v <= 0) return 1;
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    return [1, 2, 3, 4, 5, 6, 8, 10].map(m => m * mag).find(c => c >= v) || v * 1.25;
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }

  getCardSize() { return 5; }
}

class GamingStatusWeeklyActivityEditor extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); }

  setConfig(config) { this._config = config; this.render(); }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const mode = this._config.mode || "all";
    const achievements = gamingStatusShowsAchievements(this._config);
    const stackBy = gamingStatusStackBy(this._config);
    const ownColors = stackBy === "platform" || stackBy === "tier";
    const colorPalette = gamingStatusNormalizePalette(this._config);
    const targetSuffix = this._config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, targetSuffix);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, this._config.single_entity, (s) => this._esc(s));

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], input[type="number"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Chart Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Show</div>
          <select id="show">${gamingStatusShowOptionsHTML(this._config)}</select>
          <div class="helper-text">${GAMING_STATUS_SHOW_HELP}</div>
        </div>
        <div>
          <div class="section-title">Stack By</div>
          <select id="stack_by">
            ${[["player", "Player"], ["game", "Game"], ...(achievements ? [["platform", "Platform"], ["tier", "Trophy Tier (PlayStation Only)"]] : [])]
              .map(([v, t]) => `<option value="${v}" ${stackBy === v ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Time Window</div>
          <select id="window">
            ${gamingStatusWindowOptionsHTML(this._config)}
          </select>
          <div class="helper-text">${GAMING_STATUS_WINDOW_HELP}</div>
        </div>
        <div>
          <div class="section-title">Rolling</div>
          <select id="rolling">${gamingStatusRollingOptionsHTML(this._config)}</select>
          <div class="helper-text">${GAMING_STATUS_ROLLING_HELP}</div>
        </div>
        <div>
          <div class="section-title">Range Picker</div>
          <select id="show_window_picker">${gamingStatusPickerOptionsHTML(this._config)}</select>
          <div class="helper-text">${GAMING_STATUS_PICKER_HELP}</div>
        </div>
        <div>
          <div class="section-title">Period Arrows</div>
          <select id="show_period_arrows">${gamingStatusPickerOptionsHTML(this._config, "show_period_arrows")}</select>
          <div class="helper-text">${GAMING_STATUS_ARROWS_HELP}</div>
        </div>
        <hr>
        <div>
          <div class="section-title">Player Filter</div>
          <select id="mode">
            <option value="all" ${mode === "all" ? "selected" : ""}>All Tracked Players</option>
            <option value="single" ${mode === "single" ? "selected" : ""}>Single Player</option>
            <option value="selected" ${mode === "selected" ? "selected" : ""}>Selected Players</option>
          </select>
        </div>
        ${mode === "single" ? `
        <div>
          <div class="section-title">Select Player</div>
          <select id="single_entity">
            <option value="" disabled ${!this._config.single_entity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>` : ""}
        ${mode === "selected" ? `
        <div>
          <div class="section-title">Selected Entities</div>
          <div class="helper-text">Comma-separated player names (or full entity IDs) to include in the chart.</div>
          <input type="text" id="selected_entities" value="${this._esc(this._config.selected_entities || "")}" placeholder="player1, player2, player3">
        </div>` : ""}
        ${stackBy === "game" ? `
        <hr>
        <div>
          <div class="section-title">Max Games to Display</div>
          <input type="number" id="max_games" value="${parseInt(this._config.max_games) || 6}" min="1" max="20">
          <div class="helper-text">Ranks by ${achievements ? "achievements" : "total hours"} across all selected players and shows the top N. Default: 6.</div>
        </div>` : ""}
        ${ownColors ? "" : `<hr>
        <div>
          <div class="section-title">Color Palette</div>
          <div class="helper-text">Colors are assigned to ${stackBy === "game" ? "games" : "players"} in order and cycle if there are more ${stackBy === "game" ? "games" : "players"} than colors.</div>
          <select id="color_palette">${gamingStatusPaletteOptionsHTML(colorPalette)}</select>
        </div>`}
        ${colorPalette === "custom" && !ownColors ? `
        <div>
          <div class="section-title">Custom Colors (Advanced)</div>
          <div class="helper-text">Comma-separated colors (hex, RGB, or names like <code>red, #00FF00, rgb(0,0,255)</code>). A 10-color palette is recommended so colors don't repeat.</div>
          <input type="text" id="custom_colors" value="${this._esc(this._config.custom_colors || "")}" placeholder="rgb(255,190,11), rgb(58,134,255), ...">
        </div>` : ""}
        <hr>
        <div>
          <div class="section-title">Legend</div>
          <div class="helper-text">Hide the legend to give more vertical space to the chart.</div>
          <select id="show_legend">
            <option value="true" ${this._config.show_legend !== false && this._config.show_legend !== "false" ? "selected" : ""}>Show Legend</option>
            <option value="false" ${this._config.show_legend === false || this._config.show_legend === "false" ? "selected" : ""}>Hide Legend</option>
          </select>
        </div>
        ${stackBy === "player" ? `
        <div>
          <div class="section-title">Exclusions</div>
          <div class="helper-text">Exclude players with no ${achievements ? "achievements" : "hours"} in the selected time window from the chart and legend.</div>
          <select id="hide_empty">
            <option value="false" ${this._config.hide_empty !== true && this._config.hide_empty !== "true" ? "selected" : ""}>Show All Players</option>
            <option value="true" ${this._config.hide_empty === true || this._config.hide_empty === "true" ? "selected" : ""}>Hide Inactive Players</option>
          </select>
        </div>
        <div>
          <div class="section-title">Display Gamertags</div>
          <div class="helper-text">Show each player's platform gamertag alongside their name in the legend.</div>
          <select id="show_gamertags">
            <option value="false" ${this._config.show_gamertags !== true && this._config.show_gamertags !== "true" ? "selected" : ""}>Off</option>
            <option value="true" ${this._config.show_gamertags === true || this._config.show_gamertags === "true" ? "selected" : ""}>On</option>
          </select>
        </div>
        <div>
          <div class="section-title">Show Friends' Names</div>
          <div class="helper-text">Show the friend's name after a friend's player (shared through Gaming Status Server) in the legend, e.g. "Sam (Alex)".</div>
          <select id="show_friend_names">
            <option value="false" ${this._config.show_friend_names !== true && this._config.show_friend_names !== "true" ? "selected" : ""}>Off</option>
            <option value="true" ${this._config.show_friend_names === true || this._config.show_friend_names === "true" ? "selected" : ""}>On</option>
          </select>
        </div>` : ""}
      </div>`;

    const BOOL_FIELDS_WACT = ["show_window_picker", "show_period_arrows", "show_legend", "hide_empty", "show_gamertags", "show_friend_names"];
    ["title", "show", "stack_by", "window", "rolling", "show_window_picker", "show_period_arrows", "mode", "single_entity", "selected_entities", "max_games", "color_palette", "custom_colors", "show_legend", "hide_empty", "show_gamertags", "show_friend_names"].forEach(id => {
      const el = this.shadowRoot.getElementById(id);
      if (!el) return;
      el.addEventListener("change", ev => {
        const value = BOOL_FIELDS_WACT.includes(id) ? ev.target.value !== "false" : ev.target.value;
        this._config = id === "window" || id === "rolling"
          ? gamingStatusWithWindow(this._config, id, value) : { ...this._config, [id]: value };
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
        this.render();
      });
    });
  }

  _esc(s) { return gamingStatusEscapeHTML(s); }
}

// ---- Backward-compatible wrappers for the pre-merge card types ----
// Same rationale as the Recent Activity wrappers above: existing dashboards
// keep working under the old tags, hidden from the "Add Card" picker.

class GamingStatusChartCard extends GamingStatusWeeklyActivityCard {
  static getConfigElement() {
    return document.createElement("gaming-status-chart-editor");
  }
  setConfig(config) {
    super.setConfig({ ...config, stack_by: "player" });
  }
}

class GamingStatusChartEditor extends GamingStatusWeeklyActivityEditor {
  setConfig(config) {
    super.setConfig({ ...config, stack_by: "player" });
  }
}

class GamingStatusGameChartCard extends GamingStatusWeeklyActivityCard {
  static getConfigElement() {
    return document.createElement("gaming-status-game-chart-editor");
  }
  setConfig(config) {
    const { entity, ...rest } = config;
    super.setConfig({ ...rest, single_entity: config.single_entity || entity, stack_by: "game" });
  }
}

class GamingStatusGameChartEditor extends GamingStatusWeeklyActivityEditor {
  setConfig(config) {
    const { entity, ...rest } = config;
    super.setConfig({ ...rest, single_entity: config.single_entity || entity, stack_by: "game" });
  }
}

// ====================================================================
// CARD 4: GAMING STATUS - PLATFORMS
// ====================================================================

class GamingStatusDonutCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() { return document.createElement("gaming-status-donut-editor"); }

  static getStubConfig() {
    return {
      title: "",
      window: "week",
      mode: "all",
      single_entity: "",
      selected_entities: "",
      manual_entities: "",
      launchers: [],
      color_palette: "platform",
      custom_colors: "",
      entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
    };
  }

  setConfig(config) {
    this.config = {
      title: config.title || "",
      window: config.window || "week",
      mode: config.mode || "all",
      single_entity: config.single_entity || config.entity || "",
      selected_entities: config.selected_entities || "",
      manual_entities: config.manual_entities || "",
      color_palette: config.color_palette || (config.custom_colors && String(config.custom_colors).trim() ? "custom" : "platform"),
      custom_colors: config.custom_colors || "",
      entities_pattern: config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
      ...config,
    };
    this._lastHash = null;
    this._lastDataHash = null;
    gamingStatusResetView(this);
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    let entityIds = [];
    if (this.config.mode === "single" && this.config.single_entity) {
      if (hass.states[this.config.single_entity]) entityIds.push(this.config.single_entity);
    } else if (this.config.mode === "selected" && this.config.selected_entities) {
      entityIds = gamingStatusResolveSelectedEntities(hass, this.config.selected_entities, this.config.entities_pattern);
    } else {
      const manualStr = this.config.manual_entities || "";
      if (manualStr) {
        entityIds = gamingStatusResolveSelectedEntities(hass, manualStr, this.config.entities_pattern);
      } else {
        entityIds = gamingStatusTrackedEntityIds(hass, this.config.entities_pattern);
      }
    }
    entityIds.sort();

    const hash = gamingStatusEntityHash(hass, entityIds)
      + "|" + gamingStatusWindowHash(this)
      + "|" + this.config.color_palette
      + "|" + this.config.custom_colors
      + "|" + gamingStatusTodayKey(hass);

    if (this._lastHash === hash) return;
    this._lastHash = hash;
    this._update(entityIds);
  }

  _ensureShell() {
    if (!this.shadowRoot.querySelector("ha-card")) {
      this.shadowRoot.innerHTML = `
        <ha-card style="padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e));">
          <div id="d-title" style="font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none;"></div>
          <div id="d-content"></div>
        </ha-card>
        <div id="d-tooltip" style="position:fixed;pointer-events:none;background:rgba(20,20,20,0.92);color:#fff;padding:5px 9px;border-radius:4px;font-size:12px;white-space:nowrap;display:none;z-index:9999;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`;
      this._titleEl = this.shadowRoot.getElementById("d-title");
      this._contentEl = this.shadowRoot.getElementById("d-content");
      this._tooltipEl = this.shadowRoot.getElementById("d-tooltip");
      if (!this._ro) {
        this._ro = gamingStatusWireResize(this._contentEl, gamingStatusRerenderer(this));
      }
    }
    if (this._titleEl) {
      this._titleEl.textContent = this.config.title || "";
      this._titleEl.style.display = this.config.title ? "block" : "none";
    }
  }

  _update(entityIds) {
    this._ensureShell();

    const win = gamingStatusWindow(this);
    gamingStatusSyncPicker(this, this._titleEl, gamingStatusPickerOn(this.config));
    let history = null;
    if (gamingStatusNeedsHistory(this, win)) {
      history = gamingStatusHistoryToDraw(this, win, entityIds, this._contentEl);
      if (!history) return;
    } else {
      gamingStatusSyncArrows(this, this._contentEl);
    }

    const isCal = gamingStatusIsCalendarWeek(this);
    const weeklyAttr = isCal ? "total_weekly_hours" : "rolling_weekly_hours";
    const windowStart = gamingStatusWindowStart(isCal, this._hass);
    const isPlatformPalette = this.config.color_palette === "platform" || !this.config.color_palette;
    const palette = isPlatformPalette ? null : gamingStatusResolvePalette(this.config);

    // Nintendo takes the palette's 4th color, so Xbox/PlayStation/PC keep
    // the colors they always had. A palette with only three colors (such as
    // an older three-color Custom Colors list) would wrap Nintendo onto
    // Xbox's color, so it keeps Nintendo red there instead.
    const separate = [...gamingStatusCardLaunchers(this.config)].map(([key, name], i) => ({
      name,
      key: `launcher:${key}`,
      launcher: key,
      color: palette && palette.length > 4 + i ? palette[4 + i]
        : Object.hasOwn(GAMING_STATUS_BADGES, key) && key !== "custom" ? `rgb(${GAMING_STATUS_BADGES[key].color})`
        : GAMING_STATUS_PALETTES.vivid.colors[i % GAMING_STATUS_PALETTES.vivid.colors.length],
    }));
    const platforms = [
      { name: "Xbox",        key: "Xbox",        color: palette ? palette[0 % palette.length] : "rgb(11, 124, 16)"  },
      { name: "PlayStation", key: "PlayStation", color: palette ? palette[1 % palette.length] : "rgb(0, 48, 135)"   },
      { name: "Nintendo",    key: "Nintendo",    color: palette && palette.length > 3 ? palette[3] : "rgb(230, 0, 18)" },
      ...separate,
      { name: "PC",          key: "PC",          color: palette ? palette[2 % palette.length] : "rgb(2, 173, 239)"  },
    ];

    const platformTotals = {};
    platforms.forEach(p => { platformTotals[p.key] = 0; });
    // PC's total has every launcher's time until the end.
    const addLauncher = (label, hours) => {
      const key = `launcher:${gamingStatusLauncherKey(label)}`;
      if (Object.hasOwn(platformTotals, key)) platformTotals[key] += hours;
    };

    const fullWeek = history ? {} : gamingStatusFullWeek(this, entityIds, windowStart);
    for (const entityId of entityIds) {
      const stateObj = this._hass.states[entityId];
      if (!stateObj) continue;
      const week = fullWeek[entityId];
      // An older Gaming Status doesn't say which launchers were used, but the
      // sensor's list does.
      if (history || (week && (week.launchers || !separate.length))) {
        const { platforms: split = {}, launchers = {} } = (history ? history.players[entityId] : week) || {};
        for (const p of platforms) platformTotals[p.key] += (split[p.key] || 0) / 3600;
        for (const [label, seconds] of Object.entries(launchers)) addLauncher(label, seconds / 3600);
        continue;
      }
      const attrs = stateObj.attributes;
      const sessions = attrs.recent_sessions;

      if (Array.isArray(sessions)) {
        // Derive per-platform hours from the session log, filtered to the selected
        // window. The platform_split attribute is scoped to the calendar week, so a
        // fresh week wiped out the chart even under Rolling (past 7 days); computing
        // from windowed sessions keeps Rolling populated across week boundaries.
        for (const s of sessions) {
          const ts = Date.parse(s.start_time || s.date || "");
          if (isNaN(ts) || ts < windowStart) continue;
          const hours = (parseInt(s.duration_seconds) || 0) / 3600;
          if (hours <= 0) continue;
          const bucket = gamingStatusPlatformBucket(s.platform);
          platformTotals[bucket] += hours;
          if (bucket === "PC") addLauncher(s.platform, hours);
        }
      } else {
        // Fallback for entities without a session log: split the weekly total.
        const totalHours = parseFloat(attrs[weeklyAttr]) || 0;
        if (totalHours <= 0) continue;
        const split = attrs.platform_split || {};
        for (const p of platforms) {
          platformTotals[p.key] += (parseFloat(split[p.key]) || 0) / 100 * totalHours;
        }
      }
    }

    // Nintendo only appears once there's Nintendo time in the window, so the
    // chart and legend of anyone not using Nintendo stay as they were.
    // The same goes for the launchers, and for what's left of PC beside them.
    const split = separate.filter(p => platformTotals[p.key] > 0);
    if (split.length) {
      const rest = platformTotals.PC - split.reduce((sum, p) => sum + platformTotals[p.key], 0);
      // Under a minute is only rounding.
      platformTotals.PC = rest * 60 >= 1 ? rest : 0;
      const pc = platforms.find(p => p.key === "PC");
      pc.name = "Other PC";
      // PC's usual color is Steam's.
      if (!palette && split.some(p => p.launcher === "steam")) pc.color = GAMING_STATUS_CALENDAR_OTHER;
    }
    const optional = new Set(["Nintendo", ...separate.map(p => p.key), ...(split.length ? ["PC"] : [])]);
    const shown = platforms.filter(p => !optional.has(p.key) || platformTotals[p.key] > 0);
    const grandTotal = shown.reduce((s, p) => s + platformTotals[p.key], 0);
    this._renderIfChanged(shown, platformTotals, grandTotal);
  }

  // last_updated changes with ANY attribute of a tracked sensor (every 30 s
  // while someone plays), so the hash in `set hass` lets plenty of updates
  // through whose chart would come out identical. Compare the processed
  // chart data and skip rebuilding the donut when it hasn't changed.
  _renderIfChanged(...args) {
    const key = JSON.stringify(args);
    if (this._lastDataHash === key && this._contentEl && this._contentEl.hasChildNodes()) return;
    this._lastDataHash = key;
    this._renderChart(...args);
  }

  _renderChart(platforms, platformTotals, grandTotal) {
    if (!this._contentEl) return;
    this._lastRenderArgs = [platforms, platformTotals, grandTotal];
    const VW = gamingStatusChartWidth(this);
    if (!VW) return;

    if (grandTotal <= 0) {
      this._contentEl.innerHTML = `<div style="padding:20px;color:var(--secondary-text-color);font-style:italic;">No activity found for this period.</div>`;
      return;
    }

    const padL = 20, padR = 20;
    const barAreaW = VW - padL - padR;
    const barH = 44, padT = 8;
    const barGap = 14;
    const legendRowH = 24, totalLineH = 24, padB = 2;
    const showLegend = this.config.show_legend !== false;
    const longestPlatCh = platforms.length > 0
      ? Math.max(...platforms.map(p => p.name.length + 8))
      : 10;
    const estPlatItemW = Math.max(80, 17 + longestPlatCh * 7);
    const platLegendCols = showLegend
      ? Math.max(1, Math.min(platforms.length, 3, Math.floor(barAreaW / estPlatItemW)))
      : 1;
    const platLegendRows = showLegend ? Math.ceil(platforms.length / platLegendCols) : 0;
    const showTotal = this.config.show_total !== false && this.config.show_total !== "false";
    const totalH = padT + barH + barGap + platLegendRows * legendRowH + (showTotal ? totalLineH : 0) + padB;
    const fmt = h => h >= 1 ? `${h.toFixed(1)}h` : `${Math.round(h * 60)}m`;

    let svg = `<svg width="${VW}" height="${totalH}" style="display:block;" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<style>text{font-family:var(--primary-font-family,sans-serif)}</style>`;

    // Single aggregate stacked bar
    let xCursor = padL;
    for (const p of platforms) {
      const segW = (platformTotals[p.key] / grandTotal) * barAreaW;
      if (segW < 0.5) continue;
      svg += `<rect x="${xCursor.toFixed(1)}" y="${padT}" width="${segW.toFixed(1)}" height="${barH}" fill="${gamingStatusEscapeHTML(p.color)}" data-platform="${this._esc(p.name)}" data-hours="${platformTotals[p.key].toFixed(4)}"/>`;
      xCursor += segW;
    }

    const legY = padT + barH + barGap;
    if (showLegend) {
      const platColW = barAreaW / platLegendCols;
      platforms.forEach((p, i) => {
        const col = i % platLegendCols;
        const row = Math.floor(i / platLegendCols);
        const lx = padL + col * platColW;
        const ly = legY + row * legendRowH;
        const maxCh = Math.floor(platColW / 7) - 2;
        const fullLabel = `${p.name} (${fmt(platformTotals[p.key])})`;
        const label = fullLabel.length > maxCh ? fullLabel.slice(0, maxCh - 1) + "…" : fullLabel;
        svg += `<rect x="${lx}" y="${ly + 1}" width="12" height="12" fill="${gamingStatusEscapeHTML(p.color)}" rx="2"/>`;
        svg += `<text x="${lx + 17}" y="${ly + 13}" font-size="14" fill="var(--primary-text-color,#ddd)">${this._esc(label)}</text>`;
      });
    }

    // Total line
    if (showTotal) {
      svg += `<text x="${(padL + barAreaW / 2).toFixed(1)}" y="${legY + platLegendRows * legendRowH + 14}" text-anchor="middle" font-size="14" fill="var(--secondary-text-color,#888)">Total: ${fmt(grandTotal)}</text>`;
    }

    svg += "</svg>";
    this._contentEl.innerHTML = svg;

    gamingStatusWireTooltip(this._contentEl, this._tooltipEl, "rect[data-platform]", (rect) => {
      const h = parseFloat(rect.dataset.hours);
      const pct = (h / grandTotal * 100).toFixed(1);
      return `${rect.dataset.platform}: ${fmt(h)} (${pct}%)`;
    });
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }

  getCardSize() { return 3; }
}

class GamingStatusDonutEditor extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); }

  setConfig(config) {
    this._config = { ...config };
    this.render();
  }

  set hass(hass) {
    const firstLoad = !this._hass;
    this._hass = hass;
    if (firstLoad) this.render();
  }
  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }

  // The play history knows every launcher, but the sensors only recent ones.
  async _loadLaunchers(playerEntities) {
    if (this._savedLaunchers) return;
    this._savedLaunchers = [];
    try {
      const { players } = await gamingStatusRequestHistory(this._hass, "all", false, 0, playerEntities.map(e => e.id), false, false);
      this._savedLaunchers = Object.values(players || {}).flatMap(p => Object.keys(p.launchers || {}));
    } catch (e) {
      return; // An older Gaming Status. The sensors' launchers are still listed.
    }
    this._renderLaunchers();
  }

  _renderLaunchers() {
    const el = this.shadowRoot.getElementById("launchers");
    if (!el) return;
    const chosen = gamingStatusCardLaunchers(this._config);
    const found = gamingStatusLauncherMap([...chosen.values(), ...gamingStatusSeenLaunchers(this._hass), ...this._savedLaunchers]);
    if (!chosen.has("gsa")) found.delete("gsa");
    const names = [...found].sort((a, b) => a[1].localeCompare(b[1]));
    el.innerHTML = names.length
      ? names.map(([key, name]) => `<label><input type="checkbox" value="${this._esc(name)}" ${chosen.has(key) ? "checked" : ""}> ${this._esc(name)}</label>`).join("")
      : `<span class="helper-text">No PC launchers found yet.</span>`;
  }

  render() {
    if (!this._hass || !this._config) return;

    const targetSuffix = this._config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, targetSuffix);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }

    this.shadowRoot.innerHTML = `
      <style>
        .container { display: flex; flex-direction: column; gap: 15px; color: var(--primary-text-color); }
        select, input { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        label { display: flex; flex-direction: column; gap: 5px; font-weight: 600; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; font-weight: normal; color: var(--secondary-text-color); margin-top: 2px; }
        .section-title { font-weight: 600; }
        #launchers { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 8px; }
        #launchers label { flex-direction: row; align-items: center; font-weight: normal; }
        #launchers input { width: auto; margin: 0; }
      </style>
      <div class="container">
        <label>Card Title (Optional)
          <input type="text" id="title" .configValue="title" value="${this._esc(this._config.title !== undefined ? this._config.title : "")}">
        </label>
        <label>Time Window
          <select id="window" .configValue="window">
            ${gamingStatusWindowOptionsHTML(this._config)}
          </select>
          <span class="helper-text">${GAMING_STATUS_WINDOW_HELP}</span>
        </label>
        <label>Rolling
          <select id="rolling" .configValue="rolling">${gamingStatusRollingOptionsHTML(this._config)}</select>
          <span class="helper-text">${GAMING_STATUS_ROLLING_HELP}</span>
        </label>
        <label>Range Picker
          <select id="show_window_picker" .configValue="show_window_picker">${gamingStatusPickerOptionsHTML(this._config)}</select>
          <span class="helper-text">${GAMING_STATUS_PICKER_HELP}</span>
        </label>
        <label>Period Arrows
          <select id="show_period_arrows" .configValue="show_period_arrows">${gamingStatusPickerOptionsHTML(this._config, "show_period_arrows")}</select>
          <span class="helper-text">${GAMING_STATUS_ARROWS_HELP}</span>
        </label>
        <label>Player Filter
          <select id="mode" .configValue="mode">
            <option value="all" ${this._config.mode === "all" || !this._config.mode ? "selected" : ""}>All Tracked Players</option>
            <option value="single" ${this._config.mode === "single" ? "selected" : ""}>Single Player</option>
            <option value="selected" ${this._config.mode === "selected" ? "selected" : ""}>Selected Players</option>
          </select>
        </label>
        <div id="single-selector" style="display: ${this._config.mode === "single" ? "block" : "none"}">
          <label>Select Player
            <select id="single_entity" .configValue="single_entity">
              <option value="" disabled ${!this._config.single_entity ? "selected" : ""}>Select a player...</option>
              ${gamingStatusPlayerOptionsHTML(playerEntities, this._config.single_entity, (s) => this._esc(s))}
            </select>
          </label>
        </div>
        <div id="selected-selector" style="display: ${this._config.mode === "selected" ? "block" : "none"}">
          <label>Selected Entities:
            <input type="text" id="selected_entities" .configValue="selected_entities" value="${this._esc(this._config.selected_entities || "")}" placeholder="player1, player2, player3">
            <span class="helper-text">Comma-separated player names (or full entity IDs) to include in the aggregate.</span>
          </label>
        </div>
        <hr>
        <div>
          <div class="section-title">PC Launchers to Show Separately</div>
          <div class="helper-text">Each selected launcher gets its own part of the bar. The rest stay together as Other PC. Past a week, this needs Gaming Status 2026.12.17 or later.</div>
          <div id="launchers" role="group" aria-label="PC Launchers to Show Separately"></div>
        </div>
        <hr>
        <label>Color Palette
          <select id="color_palette" .configValue="color_palette">
            <option value="platform" ${this._config.color_palette === "platform" || !this._config.color_palette ? "selected" : ""}>Platform Colors (Default)</option>
            ${gamingStatusPaletteOptionsHTML(this._config.color_palette)}
          </select>
        </label>
        <div id="donut-custom-colors-wrap" style="display: ${this._config.color_palette === "custom" ? "block" : "none"}">
          <label>Custom Colors
            <input type="text" id="custom_colors" .configValue="custom_colors" value="${this._esc(this._config.custom_colors || "")}" placeholder="rgb(11,124,16), rgb(0,48,135), rgb(2,173,239)">
            <span class="helper-text">Colors in order: Xbox, PlayStation, PC, and optionally Nintendo. Without a fourth color, Nintendo uses Nintendo red. More colors go to the launchers above, in the order you selected them.</span>
          </label>
        </div>
        <hr>
        <label>Legend
          <select id="show_legend" .configValue="show_legend">
            <option value="true" ${this._config.show_legend !== false && this._config.show_legend !== "false" ? "selected" : ""}>Show Legend</option>
            <option value="false" ${this._config.show_legend === false || this._config.show_legend === "false" ? "selected" : ""}>Hide Legend</option>
          </select>
          <span class="helper-text">Platform legend below the bar. Wraps to multiple rows on narrow screens.</span>
        </label>
        <label>Total
          <select id="show_total" .configValue="show_total">
            <option value="true" ${this._config.show_total !== false && this._config.show_total !== "false" ? "selected" : ""}>Show Total</option>
            <option value="false" ${this._config.show_total === false || this._config.show_total === "false" ? "selected" : ""}>Hide Total</option>
          </select>
          <span class="helper-text">Grand total playtime line below the legend.</span>
        </label>
      </div>`;

    this._loadLaunchers(playerEntities);
    this._renderLaunchers();
    this.shadowRoot.getElementById("launchers").addEventListener("change", e => {
      const key = gamingStatusLauncherKey(e.target.value);
      const launchers = [...gamingStatusCardLaunchers(this._config)].filter(([k]) => k !== key).map(([, name]) => name);
      if (e.target.checked) launchers.push(e.target.value);
      this._config = { ...this._config, launchers };
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    });

    const BOOL_FIELDS_DONUT = ["show_window_picker", "show_period_arrows", "show_legend", "show_total"];
    this.shadowRoot.querySelectorAll("input:not([type=checkbox]), select").forEach(el => {
      el.addEventListener("change", e => {
        const field = e.target.getAttribute(".configValue");
        const value = BOOL_FIELDS_DONUT.includes(field) ? e.target.value !== "false" : e.target.value;
        this._config = field === "window" || field === "rolling"
          ? gamingStatusWithWindow(this._config, field, value) : { ...this._config, [field]: value };
        this.dispatchEvent(new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        }));
        this.render();
      });
    });
  }
}

// ====================================================================
// CARD 5: GAMING STATUS - LEADERBOARD
// ====================================================================

// The metrics whose rows name a game, which opens its details.
const GAMING_STATUS_GAME_METRICS = ["game_hours", "steam_total_playtime", "longest"];
// Metrics from before All Time was a time window, and what replaced them.
const GAMING_STATUS_OLD_METRICS = { all_time_hours: "hours", all_time_sessions: "sessions", all_time_top_games: "game_hours" };

// A Leaderboard's settings, with an old All-Time metric as the new one on All
// Time. Those never had range buttons, so they still don't.
function gamingStatusLeaderboardConfig(config) {
  const metric = Object.hasOwn(GAMING_STATUS_OLD_METRICS, config.metric || "") ? GAMING_STATUS_OLD_METRICS[config.metric] : null;
  return metric ? { ...gamingStatusWithWindow(config, "window", "all"), metric, show_window_picker: false } : config;
}

class GamingStatusLeaderboardCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-leaderboard-editor");
  }

  static getStubConfig() {
    return {
      title: "Gaming Leaderboard",
      metric: "hours",
      mode: "all",
      single_entity: "",
      selected_entities: "",
      max_players: "3",
      color_palette: "vivid",
      custom_colors: "",
      show_gamertags: false,
      entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN
    };
  }

  setConfig(config) {
    if (!config) throw new Error("Invalid configuration");
    config = gamingStatusLeaderboardConfig(config);
    this.config = {
      title: config.title !== undefined ? config.title : "Gaming Leaderboard",
      metric: config.metric || "hours",
      mode: config.mode || "all",
      single_entity: config.single_entity || "",
      selected_entities: config.selected_entities || "",
      max_players: config.max_players || "3",
      custom_colors: config.custom_colors || "",
      entities_pattern: config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
      ...config,
      color_palette: gamingStatusNormalizePalette(config),
      // Opt-in -- existing dashboards shouldn't suddenly grow a
      // "(gamertag)" suffix they never asked for. Accepts a real boolean
      // or the editor's own select-based "true"/"false" string.
      show_gamertags: config.show_gamertags === true || config.show_gamertags === "true",
    };
    this._lastHash = null;
    gamingStatusResetView(this);
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;
    
    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <ha-card style="padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e));">
          <div id="card-title" style="font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none;"></div>
          <div id="chart-container" style="width: 100%;"></div>
        </ha-card>
      `;
      this.content = this.shadowRoot.getElementById("chart-container");
      this._titleEl = this.shadowRoot.getElementById("card-title");
      gamingStatusWireDetails(this, this.content);
    }
    // Set as text (never parsed as HTML) on every update, so editing the
    // title shows straight away like the other cards' titles.
    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    let entityIdsToProcess = gamingStatusLeaderboardEntityIds(hass, this.config);

    let currentHash = "";
    for (const id of entityIdsToProcess) {
      currentHash += hass.states[id].state + hass.states[id].last_updated;
    }
    if (this.config.metric === "steam_total_playtime") {
      // This metric's actual data lives on DIFFERENT entities
      // (sensor..._library_steam per resolved player) than whatever
      // entityIdsToProcess resolved above (each player's real-time
      // _master sensor) -- fold each one's last_updated in too, or a
      // Full Game Library Scan rescan for any resolved player wouldn't
      // otherwise trigger a re-render.
      for (const libId of this._steamLibraryEntityIdsFor(entityIdsToProcess)) {
        currentHash += "|steam_lib:" + hass.states[libId].last_updated;
      }
    }
    currentHash += "|" + gamingStatusTodayKey(hass) + "|" + gamingStatusWindowHash(this);

    if (this._lastHash === currentHash) return;
    this._lastHash = currentHash;

    this.updateLeaderboard();
  }

  _getPlayHistoryBreakdown(attrs, isCalendar) {
    const playHistory = attrs.play_history || {};
    const result = Object.create(null);
    for (const key of gamingStatusWindowDays(this._hass, isCalendar)) {
      for (const [game, seconds] of Object.entries(playHistory[key] || {})) {
        result[game] = (result[game] || 0) + (parseFloat(seconds) || 0);
      }
    }
    return result;
  }

  // Longest single session within the selected window, computed from the session
  // log. Returns { mins, game } for the longest session, or null when the entity
  // has no session log, so callers can fall back to the pre-aggregated
  // longest_session attributes.
  _windowLongestMinutes(attrs, windowStart) {
    const sessions = attrs.recent_sessions;
    if (!Array.isArray(sessions)) return null;
    let maxSecs = 0;
    let game = "";
    for (const s of sessions) {
      const ts = Date.parse(s.start_time || s.date || "");
      if (isNaN(ts) || ts < windowStart) continue;
      const secs = parseInt(s.duration_seconds) || 0;
      if (secs > maxSecs) {
        maxSecs = secs;
        game = s.game || "";
      }
    }
    return { mins: Math.floor(maxSecs / 60), game };
  }

  extractMinutes(timeVal) {
    if (timeVal === undefined || timeVal === null || timeVal === "None") return 0;
    if (typeof timeVal === "number") return Math.floor(timeVal / 60);
    
    const str = String(timeVal);
    let m = 0;
    const hMatch = str.match(/(\d+)\s*h/);
    const mMatch = str.match(/(\d+)\s*m/);
    if (hMatch) m += parseInt(hMatch[1]) * 60;
    if (mMatch) m += parseInt(mMatch[1]);
    return m;
  }

  formatMinutes(totalMins) {
    if (totalMins === 0) return "0m";
    const h = Math.floor(totalMins / 60);
    const m = Math.floor(totalMins % 60);
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  // Maps a list of resolved player _master entity ids (whatever mode --
  // all/single/selected -- gamingStatusLeaderboardEntityIds already
  // produced) to their sensor.gaming_status_<owner>_library_steam
  // counterparts, same suffix-replace technique GamingStatusStatsCard.
  // _resolveTargetEntityId uses. A player without Full Game Library Scan
  // enabled for Steam simply has no such entity and is filtered out here
  // -- not an error, just no contribution from that player.
  _steamLibraryEntityIdsFor(masterEntityIds) {
    return masterEntityIds
      .map(id => id.replace(/_master$/, "_library_steam"))
      .filter(id => this._hass.states[id]);
  }

  // Who played each game, for the details its row opens. The pop-up starts
  // with whoever played it most.
  _playersByGame() {
    const players = Object.create(null);
    return {
      add: (game, id, amount) => { (players[game] = players[game] || []).push([id, amount]); },
      attrs: (game) => gamingStatusDetailsAttrs(this, game, players[game].sort((a, b) => b[1] - a[1]).map(([id]) => id)),
    };
  }

  // During a session the sensors change every 30 seconds, usually without
  // changing what's shown. gamingStatusShowMessage clears _lastDataHash.
  _show(html) {
    if (this._lastDataHash === html && this.content.hasChildNodes()) return;
    this._lastDataHash = html;
    this.content.innerHTML = html;
  }

  // "Steam Games: Total Playtime" -- a per-game breakdown of lifetime
  // Steam playtime (Steam's own playtime_forever, captured as
  // playtime_hours per game by the Full Game Library Scan), summed across
  // every resolved player the same way game_hours/all_time_top_games
  // already aggregate their own per-game data -- a game more than one
  // selected player has played combines into one total bar. Kept as its
  // own method (not threaded through updateLeaderboard's shared
  // entityIdsToProcess loop body) since the data source and per-entity
  // resolution are genuinely different here.
  _renderSteamTotalPlaytime(masterEntityIds) {
    const escapeHTML = gamingStatusEscapeHTML;
    const libraryEntityIds = this._steamLibraryEntityIdsFor(masterEntityIds);

    let gamesMap = Object.create(null);
    const playersOf = this._playersByGame();
    for (const libId of libraryEntityIds) {
      const games = this._hass.states[libId].attributes.games || [];
      for (const g of games) {
        if ((g.platform || "").toLowerCase() !== "steam") continue;
        const hours = g.playtime_hours || 0;
        const title = g.title || "Unknown";
        if (hours > 0) {
          gamesMap[title] = (gamesMap[title] || 0) + hours;
          playersOf.add(title, libId.replace(/_library_steam$/, "_master"), hours);
        }
      }
    }

    const limit = parseInt(this.config.max_players) || 3;
    const finalData = Object.entries(gamesMap)
      .map(([name, value]) => ({ name, value, displayValue: `${Math.round(value * 10) / 10}h`, details: playersOf.attrs(name) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, limit);

    if (!finalData.length) {
      this._show(`<div style="padding: 10px; color: var(--secondary-text-color); font-style: italic;">No playtime totals available.</div>`);
      return;
    }

    const activePalette = gamingStatusResolvePalette(this.config);
    const maxValue = Math.max(...finalData.map(d => d.value));
    let html = `<div style="display: flex; flex-direction: column; gap: 14px; margin-top: 8px;">`;
    finalData.forEach((item, index) => {
      const color = activePalette[index % activePalette.length];
      const safeName = escapeHTML(item.name);
      const safeDisplay = escapeHTML(item.displayValue);
      const pct = maxValue > 0 ? Math.max((item.value / maxValue) * 100, 2) : 0;
      html += `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%;"${item.details}>
          <div style="width: 140px; flex-shrink: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 14px; font-weight: 500; color: var(--primary-text-color);">
            ${safeName}
          </div>
          <div style="flex-grow: 1; height: 24px; background: var(--secondary-background-color, rgba(120,120,120,0.2)); position: relative; overflow: hidden; border-radius: 0;">
            <div style="width: ${pct}%; height: 100%; background: ${gamingStatusEscapeHTML(color)}; border-radius: 0; transition: width 0.5s ease-out;">
            </div>
          </div>
          <div style="min-width: 40px; flex-shrink: 0; text-align: right; font-size: 14px; font-weight: 600; color: var(--primary-text-color); white-space: nowrap;">
            ${safeDisplay}
          </div>
        </div>
      `;
    });
    html += `</div>`;
    this._show(html);
  }

  updateLeaderboard() {
    if (!this._hass || !this.content) return;
    const escapeHTML = gamingStatusEscapeHTML;

    let entityIdsToProcess = gamingStatusLeaderboardEntityIds(this._hass, this.config);

    // Steam's own playtime has no time window to pick.
    const hasWindow = this.config.metric !== "steam_total_playtime";
    gamingStatusSyncPicker(this, this._titleEl, hasWindow && gamingStatusPickerOn(this.config));

    if (this.config.metric === "steam_total_playtime") {
      gamingStatusSyncArrows(this, this.content, null, false);
      this._renderSteamTotalPlaytime(entityIdsToProcess);
      return;
    }

    let finalData = [];

    const win = gamingStatusWindow(this);
    let metric = this.config.metric;
    let history = null;
    const lifetime = Object.keys(GAMING_STATUS_OLD_METRICS).find(key => GAMING_STATUS_OLD_METRICS[key] === metric);
    if (win === "all" && lifetime) {
      // The sensors' own lifetime totals go back further than the play
      // history, so these use them.
      metric = lifetime;
    } else if (gamingStatusNeedsHistory(this, win)) {
      history = gamingStatusHistoryToDraw(this, win, [...entityIdsToProcess].sort(), this.content);
      if (!history) return;
      entityIdsToProcess = entityIdsToProcess.filter(id => history.players[id]);
    }
    if (!history) gamingStatusSyncArrows(this, this.content);
    // {game: seconds} over the window.
    const breakdownOf = (entityId) => {
      if (!history) return this._getPlayHistoryBreakdown(this._hass.states[entityId].attributes, isCal);
      const total = Object.create(null);
      for (const bar of history.players[entityId].bars) {
        for (const [game, seconds] of Object.entries(bar)) total[game] = (total[game] || 0) + seconds;
      }
      return total;
    };

    const isCal = gamingStatusIsCalendarWeek(this);
    const windowStart = gamingStatusWindowStart(isCal, this._hass);

    const getBreakdown = (attrs) => isCal
      ? (attrs.calendar_weekly_breakdown || attrs.total_weekly_breakdown || attrs.weekly_breakdown || attrs.weekly_game_breakdown || {})
      : (attrs.rolling_weekly_breakdown || attrs.weekly_breakdown || attrs.weekly_game_breakdown || {});

    const getLongest = (attrs) => isCal
      ? (attrs.calendar_longest_session || attrs.total_longest_session || attrs.longest_session || "None")
      : (attrs.rolling_longest_session || attrs.longest_session || "None");

    const fullWeek = metric === "longest" && !history ? gamingStatusFullWeek(this, entityIdsToProcess, windowStart) : {};

    if (metric === "game_hours" || metric === "all_time_top_games") {
      // "Top Games" style metrics: aggregate across whatever entities the
      // player filter (single/all/selected) resolved to, keyed by game name.
      const isAllTime = metric === "all_time_top_games";
      let gamesMap = Object.create(null);
      const playersOf = this._playersByGame();
      for (const entityId of entityIdsToProcess) {
        const stateObj = this._hass.states[entityId];
        if (isAllTime) {
          // all_time_top_games is already a bounded, hours-valued list (see
          // top_n_games in the integration) -- merging multiple entities'
          // already-truncated lists means a game that never cracked any
          // single entity's own top slots could be under-ranked here, same
          // known tradeoff the integration's own Master-sensor merge makes.
          const topGames = stateObj.attributes.all_time_top_games;
          if (Array.isArray(topGames)) {
            for (const entry of topGames) {
              const game = entry.game;
              const hours = parseFloat(entry.hours) || 0;
              if (!game || !(hours > 0)) continue;
              gamesMap[game] = (gamesMap[game] || 0) + hours;
              playersOf.add(game, entityId, hours);
            }
          }
        } else {
          const phBreakdown = breakdownOf(entityId);
          for (const [game, seconds] of Object.entries(phBreakdown)) {
            const mins = Math.floor((parseFloat(seconds) || 0) / 60);
            if (!(mins > 0)) continue;
            gamesMap[game] = (gamesMap[game] || 0) + mins;
            playersOf.add(game, entityId, mins);
          }
        }
      }
      for (const [game, value] of Object.entries(gamesMap)) {
        finalData.push({
          name: game,
          value: value,
          displayValue: isAllTime ? `${Math.round(value * 10) / 10}h` : this.formatMinutes(value),
          details: playersOf.attrs(game)
        });
      }
    } else {
      for (const entityId of entityIdsToProcess) {
        const stateObj = this._hass.states[entityId];
        const friendlyName = gamingStatusCleanPlayerName(stateObj.attributes.friendly_name || entityId);
        const gamertag = stateObj.attributes.gamertag || "";
        const firstRow = finalData.length;

        if (metric === "hours") {
          const hours = history
            ? Math.round(Object.values(breakdownOf(entityId)).reduce((s, v) => s + v, 0) / 36) / 100
            : parseFloat(stateObj.attributes[isCal ? "total_weekly_hours" : "rolling_weekly_hours"]) || 0;
          finalData.push({ name: friendlyName, gamertag, value: hours, displayValue: `${hours}h` });
        }
        else if (metric === "games") {
          const phBreakdown = breakdownOf(entityId);
          const count = Object.keys(phBreakdown).length;
          finalData.push({ name: friendlyName, gamertag, value: count, displayValue: `${count}` });
        }
        else if (metric === "achievements") {
          const { bars, tier_bars } = history.players[entityId];
          const tier = GAMING_STATUS_TIERS[this.config.trophy_tier] ? this.config.trophy_tier : null;
          const count = ((tier ? tier_bars : bars) || []).reduce(
            (total, bar) => total + (tier ? bar[tier] || 0 : Object.values(bar).reduce((s, n) => s + n, 0)), 0);
          finalData.push({ name: friendlyName, gamertag, value: count, displayValue: count.toLocaleString() });
        }
        else if (metric === "longest") {
          const saved = (history ? history.players : fullWeek)[entityId]?.longest;
          const fromHistory = { mins: saved ? Math.floor(saved.seconds / 60) : 0, game: saved ? saved.game : "" };
          let longest = history ? fromHistory : this._windowLongestMinutes(stateObj.attributes, windowStart);
          if (longest && fromHistory.mins > longest.mins) longest = fromHistory;
          if (longest !== null) {
            // Session-log based: correctly reads 0 when nobody has played in the
            // window (e.g. Calendar on a Sunday morning) instead of surfacing a
            // stale all-time longest_session from the attribute fallback chain.
            // Append the game from that longest session, e.g. "Player1 - Marvel Rivals".
            const label = longest.game ? `${friendlyName} - ${longest.game}` : friendlyName;
            finalData.push({ name: label, gamertag, value: longest.mins, displayValue: this.formatMinutes(longest.mins), details: gamingStatusDetailsAttrs(this, longest.game, [entityId]) });
          } else {
            const longestStr = getLongest(stateObj.attributes);
            const mins = this.extractMinutes(longestStr);
            finalData.push({ name: friendlyName, gamertag, value: mins, displayValue: String(longestStr) });
          }
        }
        else if (metric === "all_time_hours") {
          const hours = parseFloat(stateObj.attributes.all_time_total_hours) || 0;
          finalData.push({ name: friendlyName, gamertag, value: hours, displayValue: `${hours}h` });
        }
        else if (metric === "sessions" || metric === "all_time_sessions") {
          const count = history ? history.players[entityId].sessions || 0 : parseInt(stateObj.attributes.all_time_session_count) || 0;
          finalData.push({ name: friendlyName, gamertag, value: count, displayValue: count.toLocaleString() });
        }
        const sharedFrom = gamingStatusSharedFrom(stateObj);
        for (let i = firstRow; i < finalData.length; i++) finalData[i].sharedFrom = sharedFrom;
      }
    }

    finalData.sort((a, b) => b.value - a.value);
    const limit = parseInt(this.config.max_players) || 3;
    finalData = finalData.slice(0, limit);

    if (finalData.length === 0 || finalData.every(d => d.value === 0)) {
      this._show(`<div style="padding: 10px; color: var(--secondary-text-color); font-style: italic;">No activity to display.</div>`);
      return;
    }

    const activePalette = gamingStatusResolvePalette(this.config);

    const maxValue = Math.max(...finalData.map(d => d.value));
    let html = `<div style="display: flex; flex-direction: column; gap: 14px; margin-top: 8px;">`;
    
    finalData.forEach((item, index) => {
      const color = activePalette[index % activePalette.length];
      const safeName = escapeHTML(item.name)
        + (this.config.show_gamertags && item.gamertag ? ` (${escapeHTML(item.gamertag)})` : "")
        + gamingStatusFriendBadge(item.sharedFrom, this.config.show_friend_names);
      const safeDisplay = escapeHTML(item.displayValue);

      if (metric === "longest") {
        html += `
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; border-left: 4px solid ${gamingStatusEscapeHTML(color)}; padding-left: 8px; box-sizing: border-box;"${item.details || ""}>
            <div style="flex-grow: 1; font-size: 14px; font-weight: 500; color: var(--primary-text-color); word-break: break-word;">
              ${safeName}
            </div>
            <div style="flex-shrink: 0; text-align: right; font-size: 14px; font-weight: 600; color: var(--primary-text-color);">
              ${safeDisplay}
            </div>
          </div>
        `;
      } else {
        const pct = maxValue > 0 ? Math.max((item.value / maxValue) * 100, 2) : 0;
        html += `
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%;"${item.details || ""}>
            <div style="width: 140px; flex-shrink: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 14px; font-weight: 500; color: var(--primary-text-color);">
              ${safeName}
            </div>
            <div style="flex-grow: 1; height: 24px; background: var(--secondary-background-color, rgba(120,120,120,0.2)); position: relative; overflow: hidden; border-radius: 0;">
              <div style="width: ${pct}%; height: 100%; background: ${gamingStatusEscapeHTML(color)}; border-radius: 0; transition: width 0.5s ease-out;">
              </div>
            </div>
            <div style="min-width: 40px; flex-shrink: 0; text-align: right; font-size: 14px; font-weight: 600; color: var(--primary-text-color); white-space: nowrap;">
              ${safeDisplay}
            </div>
          </div>
        `;
      }
    });
    
    html += `</div>`;
    this._show(html);
  }

  getCardSize() { return 4; }
}

class GamingStatusLeaderboardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }
  setConfig(config) { this._config = gamingStatusLeaderboardConfig(config); this.render(); }
  
  set hass(hass) {
    const firstLoad = !this._hass;
    this._hass = hass;
    if (firstLoad) this.render();
  }
  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }

  render() {
    if (!this._hass || !this._config) return;

    const targetSuffix = this._config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, targetSuffix);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, this._config.single_entity, (s) => this._esc(s));

    const colorPalette = gamingStatusNormalizePalette(this._config);
    const hasWindow = this._config.metric !== "steam_total_playtime";

    this.shadowRoot.innerHTML = `
      <style>
        .container { display: flex; flex-direction: column; gap: 15px; color: var(--primary-text-color); }
        select, input { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        label { display: flex; flex-direction: column; gap: 5px; font-weight: 600; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; font-weight: normal; color: var(--secondary-text-color); margin-top: 2px; }
        .info { background: rgba(0,150,255,0.1); padding: 10px; border-radius: 4px; border-left: 4px solid #0096ff; font-size: 13px; }
      </style>
      <div class="container">

        <label>Card Title (Optional)
          <input type="text" id="title" .configValue="title" value="${this._esc(this._config.title !== undefined ? this._config.title : '')}">
        </label>
        
        <label>Leaderboard Metric
          <select id="metric" .configValue="metric">
            <option value="hours" ${this._config.metric === 'hours' ? 'selected' : ''}>Top Players: Most Played Hours</option>
            <option value="longest" ${this._config.metric === 'longest' ? 'selected' : ''}>Top Players: Longest Gaming Session</option>
            <option value="games" ${this._config.metric === 'games' ? 'selected' : ''}>Top Players: Most Different Games Played</option>
            <option value="sessions" ${this._config.metric === 'sessions' ? 'selected' : ''}>Top Players: Most Gaming Sessions</option>
            <option value="achievements" ${this._config.metric === 'achievements' ? 'selected' : ''}>Top Players: Achievements</option>
            <option value="game_hours" ${this._config.metric === 'game_hours' ? 'selected' : ''}>Top Games: Hours Per Game</option>
            <option value="steam_total_playtime" ${this._config.metric === 'steam_total_playtime' ? 'selected' : ''}>Steam Games: Total Playtime</option>
          </select>
        </label>

        <div id="tier-selector" style="display: ${this._config.metric === 'achievements' ? 'block' : 'none'}">
          <label>Trophy Tier
            <select id="trophy_tier" .configValue="trophy_tier">
              <option value="">All Achievements and Trophies</option>
              ${Object.entries(GAMING_STATUS_TIERS).map(([key, [label]]) => `<option value="${key}" ${this._config.trophy_tier === key ? 'selected' : ''}>PlayStation: ${label} Only</option>`).join("")}
            </select>
            <span class="helper-text">Unlocks without a date aren't included.</span>
          </label>
        </div>

        <div id="window-selector" style="display: ${hasWindow ? 'block' : 'none'}">
          <label>Time Window
            <select id="window" .configValue="window">
              ${gamingStatusWindowOptionsHTML(this._config)}
            </select>
            <span class="helper-text">${GAMING_STATUS_WINDOW_HELP}</span>
          </label>
          <label style="margin-top: 15px;">Rolling
            <select id="rolling" .configValue="rolling">${gamingStatusRollingOptionsHTML(this._config)}</select>
            <span class="helper-text">${GAMING_STATUS_ROLLING_HELP}</span>
          </label>
          <label style="margin-top: 15px;">Range Picker
            <select id="show_window_picker" .configValue="show_window_picker">${gamingStatusPickerOptionsHTML(this._config)}</select>
            <span class="helper-text">${GAMING_STATUS_PICKER_HELP}</span>
          </label>
          <label style="margin-top: 15px;">Period Arrows
            <select id="show_period_arrows" .configValue="show_period_arrows">${gamingStatusPickerOptionsHTML(this._config, "show_period_arrows")}</select>
            <span class="helper-text">${GAMING_STATUS_ARROWS_HELP}</span>
          </label>
        </div>

        <label>Player Filter
          <select id="mode" .configValue="mode">
            <option value="all" ${this._config.mode === 'all' || !this._config.mode ? 'selected' : ''}>All Tracked Players</option>
            <option value="single" ${this._config.mode === 'single' ? 'selected' : ''}>Single Player</option>
            <option value="selected" ${this._config.mode === 'selected' ? 'selected' : ''}>Selected Players</option>
          </select>
        </label>

        <div id="single-selector" style="display: ${this._config.mode === 'single' ? 'block' : 'none'}">
          <label>Select Player 
            <select id="single_entity" .configValue="single_entity">
              <option value="" disabled ${!this._config.single_entity ? 'selected' : ''}>Select a player...</option>
              ${entityOptions}
            </select>
          </label>
        </div>

        <div id="selected-selector" style="display: ${this._config.mode === 'selected' ? 'block' : 'none'}">
          <label>Selected Entities:
            <input type="text" id="selected_entities" .configValue="selected_entities" value="${this._esc(this._config.selected_entities || '')}" placeholder="player1, player2, player3">
            <span class="helper-text">Enter a comma-separated list of player names (or full entity IDs).</span>
          </label>
        </div>

        <label>Items to Display (Rows)
          <input type="number" id="max_players" .configValue="max_players" value="${this._esc(this._config.max_players || '3')}" min="1" max="20">
        </label>

        <label>Display Gamertags
          <select id="show_gamertags" .configValue="show_gamertags">
            <option value="false" ${this._config.show_gamertags !== true && this._config.show_gamertags !== "true" ? "selected" : ""}>Off</option>
            <option value="true" ${this._config.show_gamertags === true || this._config.show_gamertags === "true" ? "selected" : ""}>On</option>
          </select>
          <span class="helper-text">Show each player's platform gamertag alongside their name.</span>
        </label>

        <label>Show Friends' Names
          <select id="show_friend_names" .configValue="show_friend_names">
            <option value="false" ${this._config.show_friend_names !== true && this._config.show_friend_names !== "true" ? "selected" : ""}>Off</option>
            <option value="true" ${this._config.show_friend_names === true || this._config.show_friend_names === "true" ? "selected" : ""}>On</option>
          </select>
          <span class="helper-text">Friends' players (shared through Gaming Status Server) always show a small friends icon after their name. Turn this on to show the friend's name too.</span>
        </label>

        <hr>

        <label>Color Palette
          <select id="color_palette" .configValue="color_palette">${gamingStatusPaletteOptionsHTML(colorPalette)}</select>
          <span class="helper-text">Colors are assigned to rows in order and cycle if there are more entries than colors.</span>
        </label>

        <div id="custom-colors-selector" style="display: ${colorPalette === 'custom' ? 'block' : 'none'}">
          <label>Custom Colors (Advanced)
            <input type="text" id="custom_colors" .configValue="custom_colors" value="${this._esc(this._config.custom_colors || '')}" placeholder="#ffbe0b, #fb5607, ...">
            <span class="helper-text">Comma-separated colors. A 10-color palette is recommended so colors don't repeat.</span>
          </label>
        </div>
      </div>
    `;

    const singleSelector = this.shadowRoot.getElementById('single-selector');
    const selectedSelector = this.shadowRoot.getElementById('selected-selector');
    const customColorsSelector = this.shadowRoot.getElementById('custom-colors-selector');
    const windowSelector = this.shadowRoot.getElementById('window-selector');

    this.shadowRoot.querySelectorAll('input, select').forEach(el => {
      el.addEventListener('change', e => {
        const field = e.target.getAttribute('.configValue');
        const value = e.target.value;

        this._config = field === "window" || field === "rolling"
          ? gamingStatusWithWindow(this._config, field, value) : { ...this._config, [field]: value };

        if (field === 'mode') {
            singleSelector.style.display = (value === 'single') ? 'block' : 'none';
            selectedSelector.style.display = (value === 'selected') ? 'block' : 'none';
        }

        if (field === 'color_palette') {
            customColorsSelector.style.display = (value === 'custom') ? 'block' : 'none';
        }

        if (field === 'metric') {
            windowSelector.style.display = value === 'steam_total_playtime' ? 'none' : 'block';
            this.shadowRoot.getElementById('tier-selector').style.display = value === 'achievements' ? 'block' : 'none';
        }

        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
      });
    });
  }
}

// ====================================================================
// CARD 7: GAMING STATUS - RECENT ACTIVITY
// ====================================================================
// Merges the former Recent Sessions, Recent Achievements, and Achievement
// Icons cards into one card -- they read either recent_sessions or
// recent_achievements from the exact same entities using near-identical
// union/filter/sort logic, and Achievement Icons was already built as a
// deliberate sibling of Recent Achievements (see _processAchievements
// below). Event Type picks the data source; Display Mode (achievements
// only) picks table vs icon-grid rendering. Every field keeps its
// original name from whichever source card it came from.

class GamingStatusRecentActivityCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-recent-activity-editor");
  }

  static getStubConfig() {
    return {
      title: "",
      mode: "all",
      single_entity: "",
      selected_entities: "",
      event_type: "sessions",
      display_mode: "table",
      max_sessions: 10,
      session_sort: "start_time",
      max_achievements: 10,
      achievements_per_game: "all",
      background: "art",
      color_mode: "game",
      show_platform_steam: true,
      show_platform_xbox: true,
      show_platform_playstation: true,
      show_platform_nintendo: true,
      show_platform_playnite: true,
      show_platform_gsa: true,
      show_platform_custom: true,
      show_platform_discord: true,
      show_header: true,
      show_column_avatar: false,
      show_column_player: true,
      show_column_game: true,
      show_column_platform: true,
      show_column_duration: true,
      show_column_date: true,
      show_column_start: true,
      show_column_end: true,
      show_column_achievement: true,
      show_column_time: true,
      icons_per_row: 4,
      rows: 1,
      icon_background: "none",
      artwork_size: "crop",
      show_hover_player: true,
      show_hover_platform: true,
      show_hover_game: true,
      show_hover_achievement: true,
      show_hover_description: true,
      show_hover_datetime: true,
      show_gamertags: false,
      entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
    };
  }

  setConfig(config) {
    // Backward compat carried from Recent Sessions: the original single
    // "Time" column (start time only) is now split into separate Start/End.
    const legacyTime = config.show_column_time !== false;
    this.config = {
      ...config,
      title: config.title || "",
      mode: config.mode || "all",
      single_entity: config.single_entity || "",
      selected_entities: config.selected_entities || "",
      entities_pattern: config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
      event_type: config.event_type === "achievements" ? "achievements" : "sessions",
      display_mode: config.display_mode === "icons" ? "icons" : "table",
      // Sessions fields
      max_sessions: config.max_sessions !== undefined ? Math.min(20, Math.max(1, parseInt(config.max_sessions) || 10)) : 10,
      session_sort: ["end_time", "player"].includes(config.session_sort) ? config.session_sort : "start_time",
      show_platform_nintendo: config.show_platform_nintendo !== false,
      show_platform_playnite: config.show_platform_playnite !== false,
      show_platform_gsa: config.show_platform_gsa !== false,
      show_platform_custom: config.show_platform_custom !== false,
      show_platform_discord: config.show_platform_discord !== false,
      show_platform_epic: gamingStatusShowsStore(config, "epic"),
      show_platform_ubisoft: gamingStatusShowsStore(config, "ubisoft"),
      show_platform_gog: gamingStatusShowsStore(config, "gog"),
      show_column_duration: config.show_column_duration !== false,
      show_column_start: config.show_column_start !== undefined ? config.show_column_start !== false : legacyTime,
      show_column_end: config.show_column_end !== undefined ? config.show_column_end !== false : legacyTime,
      // Achievements-table fields
      max_achievements: config.max_achievements !== undefined ? Math.min(20, Math.max(1, parseInt(config.max_achievements) || 10)) : 10,
      // Shared by both achievements display modes -- "all" (default,
      // today's behavior) or a per-game cap so one recently-played game
      // with a lot of unlocks can't crowd out every other game's entries.
      achievements_per_game: config.achievements_per_game === undefined || config.achievements_per_game === "all" || config.achievements_per_game === ""
        ? "all"
        : Math.min(30, Math.max(1, parseInt(config.achievements_per_game) || 30)),
      show_column_achievement: config.show_column_achievement !== false,
      show_column_time: config.show_column_time !== false,
      // Shared field names whose valid-value domain depends on event_type
      // (Sessions: art/avatar/none + game/platform; Achievements table:
      // art/icon/avatar/none + none/platform/game) -- each render method
      // below only interprets its own domain's values, so no cross-mode
      // coercion is needed here beyond a sensible shared default.
      background: config.background || "art",
      color_mode: config.color_mode || (config.event_type === "achievements" ? "platform" : "game"),
      // Shared across sessions and achievements-table
      show_platform_steam: config.show_platform_steam !== false,
      show_platform_xbox: config.show_platform_xbox !== false,
      show_platform_playstation: config.show_platform_playstation !== false,
      show_header: config.show_header !== false,
      // Opt-in (unlike its show_column_* siblings, which default on) so
      // existing dashboards don't suddenly grow a new avatar image they
      // never asked for -- only enabled when explicitly turned on.
      show_column_avatar: config.show_column_avatar === true,
      show_column_player: config.show_column_player !== false,
      show_column_game: config.show_column_game !== false,
      show_column_platform: config.show_column_platform !== false,
      show_column_date: config.show_column_date !== false,
      // Icon grid fields
      icons_per_row: [2, 3, 4, 5, 6].includes(parseInt(config.icons_per_row)) ? parseInt(config.icons_per_row) : 4,
      rows: Math.min(5, Math.max(1, parseInt(config.rows) || 1)),
      icon_background: ["black", "white"].includes(config.icon_background) ? config.icon_background : "none",
      artwork_size: config.artwork_size === "contain" ? "contain" : "crop",
      show_hover_player: config.show_hover_player !== false,
      show_hover_platform: config.show_hover_platform !== false,
      show_hover_game: config.show_hover_game !== false,
      show_hover_achievement: config.show_hover_achievement !== false,
      show_hover_description: config.show_hover_description !== false,
      show_hover_datetime: config.show_hover_datetime !== false,
      // Opt-in -- existing dashboards shouldn't suddenly grow a
      // "(gamertag)" suffix they never asked for.
      show_gamertags: config.show_gamertags === true,
    };
    this._lastWatchKey = "";
    this._lastHash = null;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    let entityIds = [];
    if (this.config.mode === "single" && this.config.single_entity) {
      if (hass.states[this.config.single_entity]) entityIds.push(this.config.single_entity);
    } else if (this.config.mode === "selected" && this.config.selected_entities) {
      entityIds = gamingStatusResolveSelectedEntities(hass, this.config.selected_entities, this.config.entities_pattern);
    } else {
      entityIds = gamingStatusTrackedEntityIds(hass, this.config.entities_pattern);
    }
    entityIds.sort();

    const isAchievements = this.config.event_type === "achievements";
    const trackingEnabled = isAchievements ? gamingStatusIsAchievementTrackingEnabled(hass) : true;
    const colorExtraction = gamingStatusIsColorExtractionEnabled(hass);

    const configKey = this.config.event_type
      + "|" + this.config.display_mode
      + "|" + trackingEnabled
      + "|" + this.config.max_sessions
      + "|" + this.config.session_sort
      + "|" + this.config.max_achievements
      + "|" + this.config.achievements_per_game
      + "|" + this.config.icons_per_row
      + "|" + this.config.rows
      + "|" + this.config.icon_background
      + "|" + this.config.artwork_size
      + "|" + this.config.background
      + "|" + this.config.color_mode
      + "|" + this.config.show_header
      + "|" + [this.config.show_column_avatar, this.config.show_column_player, this.config.show_column_game, this.config.show_column_platform, this.config.show_column_duration, this.config.show_column_date, this.config.show_column_start, this.config.show_column_end, this.config.show_column_achievement, this.config.show_column_time].join(",")
      + "|" + [this.config.show_hover_player, this.config.show_hover_platform, this.config.show_hover_game, this.config.show_hover_achievement, this.config.show_hover_description, this.config.show_hover_datetime].join(",")
      + "|" + [this.config.show_platform_steam, this.config.show_platform_xbox, this.config.show_platform_playstation, this.config.show_platform_nintendo, this.config.show_platform_playnite, this.config.show_platform_gsa, this.config.show_platform_custom, this.config.show_platform_discord, this.config.show_platform_epic, this.config.show_platform_ubisoft, this.config.show_platform_gog].join(",")
      + "|" + trackingEnabled
      + "|" + colorExtraction;

    // Two stages, so a Home Assistant update that doesn't touch this card
    // costs a few lookups, while any change to what it shows -- a renamed
    // game, late-arriving artwork, a new avatar or gamertag -- re-renders.
    // 1) Cheap: has anything this card reads been updated? That's each
    //    player's sensor plus its per-platform siblings (rows show the
    //    platform's own avatar from those).
    const watchKey = entityIds.map(id => {
      const base = id.replace(/_master$/, "");
      const siblings = Object.keys(GAMING_STATUS_PLATFORM_LABELS)
        .map(p => hass.states[`${base}_${p}`]?.last_updated || "").join(":");
      return `${id}@${hass.states[id]?.last_updated || ""}:${siblings}`;
    }).join(",") + "|" + configKey;
    if (this._lastWatchKey === watchKey) return;
    this._lastWatchKey = watchKey;

    // 2) Exact: rebuild the rows and render only if their content differs.
    const rows = isAchievements
      ? (trackingEnabled ? this._processAchievements(entityIds) : [])
      : this._processSessions(entityIds);
    const hash = JSON.stringify(rows) + "|" + configKey;
    if (this._lastHash === hash) return;
    this._lastHash = hash;

    this.render(rows, isAchievements ? trackingEnabled : true);
  }

  _processSessions(entityIds) {
    let rows = [];
    for (const entityId of entityIds) {
      const stateObj = this._hass.states[entityId];
      if (!stateObj) continue;
      const playerName = gamingStatusCleanPlayerName(stateObj.attributes.friendly_name || entityId);
      const avatar = stateObj.attributes.entity_picture || "";
      const sessions = gamingStatusPlayerSessions(this._hass, entityId);

      for (const s of sessions) {
        const platformKey = gamingStatusResolvePlatformKey(s.platform, s.platform_key);
        const launcherKey = !platformKey || platformKey === "gsa" ? gamingStatusLibraryLauncherKey(s.platform) : null;
        const filterKey = launcherKey || platformKey;
        if (filterKey && this.config[`show_platform_${filterKey}`] === false) continue;

        // This row's own platform's avatar/gamertag, not the player's
        // overall active-or-recent identity -- a Steam session shows their
        // Steam avatar/gamertag even if they're currently active on Xbox.
        // The session's own recorded gamertag wins: a Gaming Status Agent
        // sensor's gamertag changes with the launcher, so the current value
        // can belong to a different account than the one this session used.
        // Sessions recorded before Gaming Status stored it fall back.
        // An Agent session from Epic/GOG/Ubisoft falls back to that
        // launcher's library-scan account name rather than whatever the
        // Agent sensor is showing now.
        const gamertagAttr = GAMING_STATUS_GAMERTAG_ATTR_BY_PLATFORM[launcherKey || platformKey];
        const rowGamertag = s.gamertag
          || (gamertagAttr ? (stateObj.attributes[gamertagAttr] || "") : "");
        const platformEntityId = platformKey ? entityId.replace(/_master$/, `_${platformKey}`) : "";
        const platformStateObj = platformEntityId ? this._hass.states[platformEntityId] : null;
        // Only the player's overall picture when the row's platform is
        // unknown -- a platform with no picture of its own (e.g. a GSA/Epic
        // session) shows the placeholder instead of borrowing another
        // platform's gamerpic.
        const rowAvatar = platformKey
          ? ((platformStateObj && platformStateObj.attributes.entity_picture) || "")
          : avatar;

        rows.push({
          entity_id: entityId,
          player: playerName,
          shared_from: gamingStatusSharedFrom(stateObj),
          player_gamertag: rowGamertag,
          avatar: rowAvatar,
          game: s.game || "Unknown",
          // Sessions recorded before the GSA rename carry the long name.
          platform: s.platform === "Gaming Status Agent" ? "GSA" : (s.platform || ""),
          platform_key: platformKey || "",
          duration_seconds: parseInt(s.duration_seconds) || 0,
          date: s.date || "",
          start_time: s.start_time || "",
          end_time: s.end_time || "",
          hero_art_url: s.hero_art_url || "",
          game_dominant_color: s.game_dominant_color || "",
        });
      }
    }

    rows.sort((a, b) => (Date.parse(b.start_time) || 0) - (Date.parse(a.start_time) || 0));

    const limit = Math.min(20, Math.max(1, parseInt(this.config.max_sessions) || 10));
    rows = rows.slice(0, limit);

    // Sort only reorders the N most recent sessions picked above -- it never
    // changes which sessions make the cut. Single Player has no Sort option.
    if (this.config.mode !== "single") {
      if (this.config.session_sort === "end_time") {
        rows.sort((a, b) => (Date.parse(b.end_time) || 0) - (Date.parse(a.end_time) || 0));
      } else if (this.config.session_sort === "player") {
        // Stable sort keeps each player's sessions newest-first.
        rows.sort((a, b) => a.player.localeCompare(b.player, undefined, { sensitivity: "base" }));
      }
    }
    return rows;
  }

  // Same union-and-sort shape whether Display Mode ends up Table or Icon
  // Grid -- only the slice limit differs (a flat count vs icons_per_row *
  // rows), matching how Achievement Icons always mirrored this method.
  _processAchievements(entityIds) {
    let rows = [];
    for (const entityId of entityIds) {
      const stateObj = this._hass.states[entityId];
      if (!stateObj) continue;
      const playerName = gamingStatusCleanPlayerName(stateObj.attributes.friendly_name || entityId);
      const avatar = stateObj.attributes.entity_picture || "";
      const unlocks = stateObj.attributes.recent_achievements || [];

      for (const u of unlocks) {
        const platformLower = (u.platform || "").toLowerCase();
        const platformKey = ["steam", "xbox", "playstation"].find(k => platformLower.includes(k));
        const filterKey = platformKey || gamingStatusLibraryLauncherKey(u.platform);
        if (filterKey && this.config[`show_platform_${filterKey}`] === false) continue;

        // This row's own platform's avatar/gamertag, not the player's
        // overall active-or-recent identity -- see _processSessions for why.
        // Epic/GOG/Ubisoft unlocks carry their launcher's label ("Epic").
        const gamertagAttr = GAMING_STATUS_GAMERTAG_ATTR_BY_PLATFORM[filterKey];
        const rowGamertag = gamertagAttr ? (stateObj.attributes[gamertagAttr] || "") : "";
        const platformEntityId = platformKey ? entityId.replace(/_master$/, `_${platformKey}`) : "";
        const platformStateObj = platformEntityId ? this._hass.states[platformEntityId] : null;
        const rowAvatar = (platformStateObj && platformStateObj.attributes.entity_picture) || avatar;

        rows.push({
          entity_id: entityId,
          player: playerName,
          shared_from: gamingStatusSharedFrom(stateObj),
          player_gamertag: rowGamertag,
          avatar: rowAvatar,
          game: u.game || "Unknown",
          platform: u.platform || "",
          console: u.console || "",
          name: u.name || "",
          description: u.description || "",
          unlocked_at: u.unlocked_at || "",
          hero_art_url: u.hero_art_url || "",
          icon_url: u.icon_url || "",
          game_dominant_color: u.game_dominant_color || "",
        });
      }
    }

    rows.sort((a, b) => (Date.parse(b.unlocked_at) || 0) - (Date.parse(a.unlocked_at) || 0));

    // Same idea as the Gamercard's own per-game cap (_matchGameAchievements)
    // -- applied here across the whole list instead of one selected game, so
    // a single recently-played game with a lot of unlocks can't fill the
    // entire list/grid and crowd out every other game. Rows are already
    // newest-first, so counting occurrences in order and dropping anything
    // past the cap naturally keeps each game's most recent entries.
    if (this.config.achievements_per_game !== "all") {
      const perGameCap = this.config.achievements_per_game;
      const seenPerGame = Object.create(null);
      rows = rows.filter((r) => {
        const key = (r.game || "").trim().toLowerCase();
        seenPerGame[key] = (seenPerGame[key] || 0) + 1;
        return seenPerGame[key] <= perGameCap;
      });
    }

    const limit = this.config.display_mode === "icons"
      ? this.config.icons_per_row * this.config.rows
      : Math.min(20, Math.max(1, parseInt(this.config.max_achievements) || 10));
    return rows.slice(0, limit);
  }

  _getSessionColumns() {
    const isSingle = this.config.mode === "single";
    const ALL_COLUMNS = [
      { key: "player", label: "Player", flex: "1.2" },
      { key: "game", label: "Game", flex: "2" },
      { key: "platform", label: "Platform", flex: "1" },
      { key: "duration", label: "Duration", flex: "0.9" },
      { key: "date", label: "Date", flex: "0.9" },
      { key: "start", label: "Start", flex: "0.9" },
      { key: "end", label: "End", flex: "0.9" },
    ];
    return ALL_COLUMNS.filter(c => {
      if (c.key === "player") return !isSingle && this.config.show_column_player;
      return this.config[`show_column_${c.key}`];
    });
  }

  _getAchievementColumns() {
    const isSingle = this.config.mode === "single";
    const ALL_COLUMNS = [
      { key: "player", label: "Player", flex: "1.2" },
      { key: "game", label: "Game", flex: "1.6" },
      { key: "platform", label: "Platform", flex: "1" },
      { key: "achievement", label: "Achievement", flex: "2" },
      { key: "date", label: "Date", flex: "0.9" },
      { key: "time", label: "Time", flex: "0.9" },
    ];
    return ALL_COLUMNS.filter(c => {
      if (c.key === "player") return !isSingle && this.config.show_column_player;
      return this.config[`show_column_${c.key}`];
    });
  }

  _formatDuration(seconds) {
    // A missing/unreadable duration shows as "0m" rather than "NaNm".
    const totalMins = Math.round((Number(seconds) || 0) / 60);
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  // Sessions' `date` field is date-only ("YYYY-MM-DD") -- anchored to noon
  // to avoid a timezone shift landing on the wrong calendar day.
  _formatSessionDate(dateStr) {
    if (!dateStr) return "";
    const d = new Date(`${dateStr}T12:00:00`);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  // Achievements' `unlocked_at` is already a full ISO timestamp.
  _formatAchievementDate(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  _formatTime(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  _formatDateTime(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }

  _ensureShell() {
    if (this.content) return;
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card { padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); box-sizing: border-box; }
        #ract-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }

        .ract-header-row { display: flex; align-items: center; gap: 8px; padding: 0 10px 8px 10px; box-sizing: border-box; }
        .ract-header-cell { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

        .ract-body { display: flex; flex-direction: column; gap: 6px; }
        .ract-body.scrollable { overflow-y: auto; overflow-x: hidden; padding-right: 4px; }
        .ract-body::-webkit-scrollbar { width: 6px; }
        .ract-body::-webkit-scrollbar-track { background: transparent; }
        .ract-body::-webkit-scrollbar-thumb { background: rgba(120, 120, 120, 0.4); border-radius: 4px; }
        .ract-body::-webkit-scrollbar-thumb:hover { background: rgba(120, 120, 120, 0.8); }

        .ract-row {
          position: relative; overflow: hidden; border-radius: var(--ha-card-border-radius, 12px); display: flex; align-items: center; gap: 8px;
          padding: 9px 10px; box-sizing: border-box; flex-shrink: 0;
        }
        .ract-row.no-bg { background: var(--secondary-background-color, rgba(120, 120, 120, 0.08)); }
        .ract-row.has-bg::before {
          content: ''; position: absolute; top: -10px; left: -10px; right: -10px; bottom: -10px; z-index: 0; pointer-events: none;
          background-size: cover; background-position: center;
          background-image: linear-gradient(to right, var(--ract-tint-start, rgba(0, 0, 0, 0.55)) 0%, var(--ract-tint-end, rgba(0, 0, 0, 0.75)) 100%), var(--ract-bg-url);
          filter: blur(6px);
        }

        .ract-cell { position: relative; z-index: 1; font-size: 13px; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ract-cell.primary { font-weight: 600; }
        .ract-row.has-bg .ract-cell { color: #ffffff; text-shadow: 1px 1px 2px rgba(0,0,0,0.8); }
        .ract-achievement-icon { width: 20px; height: 20px; border-radius: 4px; object-fit: cover; vertical-align: middle; margin-right: 6px; flex-shrink: 0; }
        .ract-player-avatar { width: 18px; height: 18px; border-radius: 50%; object-fit: cover; vertical-align: middle; margin-right: 6px; flex-shrink: 0; }
        .ract-avatar-placeholder { display: inline-flex; align-items: center; justify-content: center; background: #000; color: #fff; --mdc-icon-size: 12px; }

        .ract-grid { display: grid; gap: 8px; }
        .ract-icon-cell { position: relative; aspect-ratio: 1 / 1; border-radius: 4px; overflow: hidden; display: flex; align-items: center; justify-content: center; }
        .ract-icon-cell img { width: 100%; height: 100%; }

        .ract-empty { padding: 20px; color: var(--secondary-text-color); font-style: italic; }
      </style>
      <ha-card>
        <div id="ract-title"></div>
        <div id="ract-header" class="ract-header-row"></div>
        <div id="ract-body" class="ract-body"></div>
      </ha-card>
      <div id="ract-tooltip" style="position:fixed;pointer-events:none;background:rgba(20,20,20,0.92);color:#fff;padding:6px 10px;border-radius:4px;font-size:12px;line-height:1.5;white-space:normal;max-width:220px;display:none;z-index:9999;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>
    `;
    this._titleEl = this.shadowRoot.getElementById("ract-title");
    this._headerEl = this.shadowRoot.getElementById("ract-header");
    this._bodyEl = this.shadowRoot.getElementById("ract-body");
    this._tooltipEl = this.shadowRoot.getElementById("ract-tooltip");
    this.content = this._bodyEl;
    gamingStatusWireDetails(this, this._bodyEl);
  }

  render(rows, trackingEnabled) {
    this._ensureShell();
    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    if (this.config.event_type === "achievements" && this.config.display_mode === "icons") {
      this._renderAchievementIconGrid(rows, trackingEnabled);
    } else if (this.config.event_type === "achievements") {
      this._renderAchievementsTable(rows, trackingEnabled);
    } else {
      this._renderSessionsTable(rows);
    }
  }

  _detailsAttrs(row) {
    return gamingStatusDetailsAttrs(this, row.game === "Unknown" ? "" : row.game, [row.entity_id]);
  }

  _renderSessionsTable(rows) {
    const escapeHTML = gamingStatusEscapeHTML;
    const colorExtractionEnabled = gamingStatusIsColorExtractionEnabled(this._hass);

    this._bodyEl.classList.remove("ract-grid");
    this._bodyEl.classList.add("ract-body");
    this._bodyEl.style.gridTemplateColumns = "";
    this._tooltipEl.style.display = "none";

    const columns = this._getSessionColumns();
    this._headerEl.style.display = this.config.show_header !== false ? "flex" : "none";
    this._headerEl.innerHTML = columns.map(c => `<div class="ract-header-cell" style="flex: ${c.flex};">${c.label}</div>`).join("");

    if (rows.length > 10) {
      const rowH = 40, gap = 6;
      this._bodyEl.style.maxHeight = `${(rowH * 10) + (gap * 9)}px`;
      this._bodyEl.classList.add("scrollable");
    } else {
      this._bodyEl.style.maxHeight = "";
      this._bodyEl.classList.remove("scrollable");
    }

    if (!rows.length) {
      this._bodyEl.innerHTML = `<div class="ract-empty">No recent sessions found.</div>`;
      return;
    }

    this._bodyEl.innerHTML = rows.map(row => {
      let bgUrl = "";
      if (this.config.background === "avatar") bgUrl = row.avatar;
      else if (this.config.background !== "none") bgUrl = row.hero_art_url || row.avatar || "";
      const hasBg = !!bgUrl;

      let tintStyle = "";
      if (hasBg && (this.config.color_mode === "platform" || !colorExtractionEnabled)) {
        const tintKey = row.platform_key || gamingStatusResolvePlatformKey(row.platform);
        if (tintKey) {
          const rgb = GAMING_STATUS_PLATFORM_TINTS[tintKey];
          tintStyle = ` --ract-tint-start: rgb(${rgb}); --ract-tint-end: rgba(0, 0, 0, 0.5);`;
        }
      } else if (hasBg) {
        const parsedGameColor = gamingStatusParseGameColor(row.game_dominant_color);
        if (parsedGameColor) {
          tintStyle = ` --ract-tint-start: ${parsedGameColor}; --ract-tint-end: rgba(0, 0, 0, 0.5);`;
        }
      }

      const cellsHTML = columns.map(c => {
        let value = "";
        let cls = "ract-cell";
        switch (c.key) {
          case "player":
            value = (!this.config.show_column_avatar ? ""
              : row.avatar
              ? `<img class="ract-player-avatar" src="${escapeHTML(gamingStatusArtUrl(row.avatar))}" alt="" loading="lazy">`
              : `<span class="ract-player-avatar ract-avatar-placeholder"><ha-icon icon="mdi:controller"></ha-icon></span>`) + escapeHTML(row.player)
              + (this.config.show_gamertags && row.player_gamertag ? ` (${escapeHTML(row.player_gamertag)})` : "")
              + gamingStatusFriendBadge(row.shared_from, this.config.show_friend_names);
            cls += " primary";
            break;
          case "game": value = escapeHTML(row.game); cls += " primary"; break;
          case "platform": value = escapeHTML(row.platform); break;
          case "duration": value = escapeHTML(this._formatDuration(row.duration_seconds)); break;
          case "date": value = escapeHTML(this._formatSessionDate(row.date)); break;
          case "start": value = escapeHTML(this._formatTime(row.start_time)); break;
          case "end": value = escapeHTML(this._formatTime(row.end_time)); break;
        }
        return `<div class="${cls}" style="flex: ${c.flex};">${value}</div>`;
      }).join("");

      const bg = hasBg ? gamingStatusBackgroundHTML("--ract-bg-url", bgUrl) : null;
      return `<div class="ract-row ${hasBg ? "has-bg" : "no-bg"}" style="${hasBg ? `--ract-bg-url: ${bg.value};${tintStyle}` : ""}"${bg ? bg.attrs : ""}${this._detailsAttrs(row)}>${cellsHTML}</div>`;
    }).join("");
    gamingStatusWatchBackgrounds(this._bodyEl);
  }

  _renderAchievementsTable(rows, trackingEnabled) {
    const escapeHTML = gamingStatusEscapeHTML;
    const colorExtractionEnabled = gamingStatusIsColorExtractionEnabled(this._hass);

    this._bodyEl.classList.remove("ract-grid");
    this._bodyEl.classList.add("ract-body");
    this._bodyEl.style.gridTemplateColumns = "";
    this._tooltipEl.style.display = "none";

    const columns = this._getAchievementColumns();
    this._headerEl.style.display = (this.config.show_header !== false && trackingEnabled) ? "flex" : "none";
    this._headerEl.innerHTML = columns.map(c => `<div class="ract-header-cell" style="flex: ${c.flex};">${c.label}</div>`).join("");

    if (!trackingEnabled) {
      this._bodyEl.style.maxHeight = "";
      this._bodyEl.classList.remove("scrollable");
      this._bodyEl.innerHTML = `<div class="ract-empty">Achievement/Trophy Tracking isn't enabled. Turn it on under Achievements &amp; Ratings to start building this history.</div>`;
      return;
    }

    if (rows.length > 10) {
      const rowH = 40, gap = 6;
      this._bodyEl.style.maxHeight = `${(rowH * 10) + (gap * 9)}px`;
      this._bodyEl.classList.add("scrollable");
    } else {
      this._bodyEl.style.maxHeight = "";
      this._bodyEl.classList.remove("scrollable");
    }

    if (!rows.length) {
      this._bodyEl.innerHTML = `<div class="ract-empty">No recent achievements found.</div>`;
      return;
    }

    const hoverDescriptionEnabled = this.config.show_hover_description !== false;

    this._bodyEl.innerHTML = rows.map((row, rowIdx) => {
      let bgUrl = "";
      if (this.config.background === "avatar") bgUrl = row.avatar;
      else if (this.config.background === "icon") bgUrl = row.icon_url || row.hero_art_url || row.avatar || "";
      else if (this.config.background !== "none") bgUrl = row.hero_art_url || row.avatar || "";
      const hasBg = !!bgUrl;

      let tintStyle = "";
      if (hasBg && (this.config.color_mode === "platform" || (this.config.color_mode === "game" && !colorExtractionEnabled))) {
        const tintKey = row.platform_key || gamingStatusResolvePlatformKey(row.platform);
        if (tintKey) {
          const rgb = GAMING_STATUS_PLATFORM_TINTS[tintKey];
          tintStyle = ` --ract-tint-start: rgb(${rgb}); --ract-tint-end: rgba(0, 0, 0, 0.5);`;
        }
      } else if (hasBg && this.config.color_mode === "game") {
        const parsedGameColor = gamingStatusParseGameColor(row.game_dominant_color);
        if (parsedGameColor) {
          tintStyle = ` --ract-tint-start: ${parsedGameColor}; --ract-tint-end: rgba(0, 0, 0, 0.5);`;
        }
      }

      const cellsHTML = columns.map(c => {
        let value = "";
        let cls = "ract-cell";
        let extraAttrs = "";
        switch (c.key) {
          case "player":
            value = (!this.config.show_column_avatar ? ""
              : row.avatar
              ? `<img class="ract-player-avatar" src="${escapeHTML(gamingStatusArtUrl(row.avatar))}" alt="" loading="lazy">`
              : `<span class="ract-player-avatar ract-avatar-placeholder"><ha-icon icon="mdi:controller"></ha-icon></span>`) + escapeHTML(row.player)
              + (this.config.show_gamertags && row.player_gamertag ? ` (${escapeHTML(row.player_gamertag)})` : "")
              + gamingStatusFriendBadge(row.shared_from, this.config.show_friend_names);
            cls += " primary";
            break;
          case "game": value = escapeHTML(row.game); cls += " primary"; break;
          case "platform": value = escapeHTML(row.console || row.platform); break;
          case "achievement":
            value = (row.icon_url ? `<img class="ract-achievement-icon" src="${escapeHTML(gamingStatusArtUrl(row.icon_url))}" alt="" loading="lazy">` : "") + escapeHTML(row.name);
            if (hoverDescriptionEnabled && row.description) {
              cls += " ract-achievement-hover";
              extraAttrs = ` data-idx="${rowIdx}"`;
            }
            break;
          case "date": value = escapeHTML(this._formatAchievementDate(row.unlocked_at)); break;
          case "time": value = escapeHTML(this._formatTime(row.unlocked_at)); break;
        }
        return `<div class="${cls}" style="flex: ${c.flex};"${extraAttrs}>${value}</div>`;
      }).join("");

      const bg = hasBg ? gamingStatusBackgroundHTML("--ract-bg-url", bgUrl) : null;
      return `<div class="ract-row ${hasBg ? "has-bg" : "no-bg"}" style="${hasBg ? `--ract-bg-url: ${bg.value};${tintStyle}` : ""}"${bg ? bg.attrs : ""}${this._detailsAttrs(row)}>${cellsHTML}</div>`;
    }).join("");
    gamingStatusWatchBackgrounds(this._bodyEl);

    if (hoverDescriptionEnabled) {
      gamingStatusWireHtmlTooltip(this._bodyEl, this._tooltipEl, ".ract-achievement-hover", (el) => {
        const row = rows[parseInt(el.getAttribute("data-idx"), 10)];
        return row && row.description ? escapeHTML(row.description) : "";
      });
    }
  }

  _renderAchievementIconGrid(rows, trackingEnabled) {
    const escapeHTML = gamingStatusEscapeHTML;

    this._headerEl.style.display = "none";
    this._bodyEl.classList.remove("ract-body");
    this._bodyEl.classList.add("ract-grid");
    this._bodyEl.style.maxHeight = "";
    this._bodyEl.classList.remove("scrollable");

    if (!trackingEnabled) {
      this._tooltipEl.style.display = "none";
      this._bodyEl.innerHTML = `<div class="ract-empty">Achievement/Trophy Tracking isn't enabled. Turn it on under Achievements &amp; Ratings to start building this history.</div>`;
      return;
    }

    if (!rows.length) {
      this._tooltipEl.style.display = "none";
      this._bodyEl.innerHTML = `<div class="ract-empty">No recent achievements found.</div>`;
      return;
    }

    const bgByMode = { none: "transparent", black: "#000", white: "#fff" };
    const cellBg = bgByMode[this.config.icon_background] || "transparent";
    const objectFit = this.config.artwork_size === "contain" ? "contain" : "cover";

    this._bodyEl.style.gridTemplateColumns = `repeat(${this.config.icons_per_row}, 1fr)`;
    this._bodyEl.innerHTML = rows.map((row, i) => {
      const imgUrl = row.icon_url || row.hero_art_url || "";
      const inner = imgUrl
        ? `<img src="${escapeHTML(gamingStatusArtUrl(imgUrl))}" alt="" loading="lazy" style="object-fit: ${objectFit};">`
        : `<ha-icon icon="mdi:trophy" style="width: 48px; height: 48px; --mdc-icon-size: 48px; color: var(--secondary-text-color); opacity: 0.6;"></ha-icon>`;
      const details = this._detailsAttrs(row);
      const label = details ? ` aria-label="${escapeHTML(`${row.name}, ${row.game}`)}"` : "";
      return `<div class="ract-icon-cell" data-idx="${i}" style="background: ${cellBg};"${details}${label}>${inner}</div>`;
    }).join("");

    // "Four MOST RECENT icons" -- recency order is preserved even for older,
    // icon-less entries (the mdi:trophy fallback above), so the hover text
    // (built from the same `rows` array by index) always matches what's
    // actually shown in that cell.
    const isSinglePlayer = this.config.mode === "single";
    gamingStatusWireHtmlTooltip(this._bodyEl, this._tooltipEl, ".ract-icon-cell", (el) => {
      const row = rows[parseInt(el.getAttribute("data-idx"), 10)];
      if (!row) return "";
      const lines = [];
      if (this.config.show_hover_player && !isSinglePlayer) {
        lines.push(
          escapeHTML(gamingStatusFriendText(row.player, row.shared_from, true))
          + (this.config.show_gamertags && row.player_gamertag ? ` (${escapeHTML(row.player_gamertag)})` : "")
        );
      }
      const platformLabel = row.console || GAMING_STATUS_PLATFORM_LABELS[row.platform] || row.platform;
      if (this.config.show_hover_game) {
        lines.push(this.config.show_hover_platform
          ? `${escapeHTML(row.game)} (${escapeHTML(platformLabel)})`
          : escapeHTML(row.game));
      } else if (this.config.show_hover_platform) {
        lines.push(escapeHTML(platformLabel));
      }
      if (this.config.show_hover_achievement) lines.push(escapeHTML(row.name));
      if (this.config.show_hover_achievement && this.config.show_hover_description && row.description) lines.push(escapeHTML(row.description));
      if (this.config.show_hover_datetime) lines.push(escapeHTML(this._formatDateTime(row.unlocked_at)));
      return lines.join("<br>");
    });
  }

  getCardSize() {
    return 4;
  }
}

class GamingStatusRecentActivityEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    // Same focus-preserving echo-guard as the pre-merge editors -- HA echoes
    // our own config-changed dispatches back through setConfig(), and
    // rebuilding the form on every one of those would steal focus mid-typing.
    if (this._config && this.shadowRoot.firstChild && JSON.stringify(this._config) === JSON.stringify(config)) {
      this._config = config;
      return;
    }
    this._config = config;
    this.render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const mode = this._config.mode || "all";
    const eventType = this._config.event_type === "achievements" ? "achievements" : "sessions";
    const displayMode = this._config.display_mode === "icons" ? "icons" : "table";
    const isIconMode = eventType === "achievements" && displayMode === "icons";
    const isTableMode = !isIconMode;
    const targetSuffix = this._config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, targetSuffix);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, this._config.single_entity, (s) => this._esc(s));
    const availablePlatforms = eventType === "sessions" ? gamingStatusGetSessionPlatforms(this._hass) : gamingStatusGetAvailablePlatforms(this._hass);
    const colorExtractionEnabled = gamingStatusIsColorExtractionEnabled(this._hass);
    const platformKeys = eventType === "sessions" ? Object.keys(GAMING_STATUS_PLATFORM_LABELS) : ["steam", "xbox", "playstation"];
    const stores = gamingStatusGetStores(this._hass);

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], input[type="number"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        .radio-group, .checkbox-group { display: flex; flex-direction: column; gap: 10px; }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
        .inline-apply { display: flex; gap: 8px; align-items: center; }
        .inline-apply input { flex: 1; }
        .inline-apply button { padding: 8px 14px; background: var(--primary-color); color: var(--text-primary-color, #fff); border: none; border-radius: 4px; cursor: pointer; font-size: 14px; }
        .inline-apply button:hover { opacity: 0.9; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Event Type</div>
          <div class="radio-group">
            <label><input type="radio" name="event_type" data-field="event_type" value="sessions" ${eventType === "sessions" ? "checked" : ""}> Sessions</label>
            <label><input type="radio" name="event_type" data-field="event_type" value="achievements" ${eventType === "achievements" ? "checked" : ""}> Achievements/Trophies</label>
          </div>
        </div>
        ${eventType === "achievements" ? `
        <hr>
        <div>
          <div class="section-title">Display Mode</div>
          <div class="radio-group">
            <label><input type="radio" name="display_mode" data-field="display_mode" value="table" ${displayMode === "table" ? "checked" : ""}> Table</label>
            <label><input type="radio" name="display_mode" data-field="display_mode" value="icons" ${displayMode === "icons" ? "checked" : ""}> Icon Grid</label>
          </div>
        </div>` : ""}
        <hr>
        <div>
          <div class="section-title">Platforms</div>
          <div class="helper-text">Only include ${eventType === "sessions" ? "sessions" : "unlocks"} from the selected platforms.</div>
          <div class="checkbox-group">
            ${platformKeys
              .filter(key => !availablePlatforms || availablePlatforms.has(key))
              .map(key => `<label><input type="checkbox" data-field="show_platform_${key}" ${this._config[`show_platform_${key}`] !== false ? "checked" : ""}> ${gamingStatusPlatformEditorLabel(key)}</label>`).join("")}
            ${stores
              .map(key => `<label><input type="checkbox" data-field="show_platform_${key}" ${gamingStatusShowsStore({ ...this._config, event_type: eventType }, key) ? "checked" : ""}> ${GAMING_STATUS_LIBRARY_ONLY_LABELS[key]}</label>`).join("")}
          </div>
        </div>
        <hr>
        <div>
          <div class="section-title">Player Filter</div>
          <select id="mode">
            <option value="all" ${mode === "all" ? "selected" : ""}>All Tracked Players</option>
            <option value="single" ${mode === "single" ? "selected" : ""}>Single Player</option>
            <option value="selected" ${mode === "selected" ? "selected" : ""}>Selected Players</option>
          </select>
        </div>
        ${mode === "single" ? `
        <div>
          <div class="section-title">Select Player</div>
          <select id="single_entity">
            <option value="" disabled ${!this._config.single_entity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>` : ""}
        ${mode === "selected" ? `
        <div>
          <div class="section-title">Selected Entities</div>
          <div class="helper-text">Comma-separated player names (or full entity IDs) to include.</div>
          <input type="text" id="selected_entities" value="${this._esc(this._config.selected_entities || "")}" placeholder="player1, player2, player3">
        </div>` : ""}
        ${eventType === "sessions" ? `
        <hr>
        <div>
          <div class="section-title">Number of Sessions to Display</div>
          <div class="helper-text">Shows the most recently completed sessions, newest first (1-20). If more than 10 would be shown, the list scrolls instead of growing taller. Click Apply to confirm the value.</div>
          <div class="inline-apply">
            <input type="number" id="max_sessions" value="${parseInt(this._config.max_sessions) || 10}" min="1" max="20">
            <button type="button" id="max_sessions_apply">Apply</button>
          </div>
        </div>
        ${mode !== "single" ? `
        <div>
          <div class="section-title">Sort By</div>
          <div class="helper-text">Order of the sessions shown. Player Name keeps each player's sessions newest-first.</div>
          <select id="session_sort">
            <option value="start_time" ${this._config.session_sort !== "end_time" && this._config.session_sort !== "player" ? "selected" : ""}>Start Time</option>
            <option value="end_time" ${this._config.session_sort === "end_time" ? "selected" : ""}>End Time</option>
            <option value="player" ${this._config.session_sort === "player" ? "selected" : ""}>Player Name</option>
          </select>
        </div>` : ""}` : ""}
        ${eventType === "achievements" && displayMode === "table" ? `
        <hr>
        <div>
          <div class="section-title">Number of Achievements to Display</div>
          <div class="helper-text">Shows the most recently unlocked achievements/trophies, newest first (1-20). If more than 10 would be shown, the list scrolls instead of growing taller. Click Apply to confirm the value.</div>
          <div class="inline-apply">
            <input type="number" id="max_achievements" value="${parseInt(this._config.max_achievements) || 10}" min="1" max="20">
            <button type="button" id="max_achievements_apply">Apply</button>
          </div>
        </div>` : ""}
        ${eventType === "achievements" ? `
        <hr>
        <div>
          <div class="section-title">Achievements Per Game</div>
          <div class="helper-text">Caps how many achievements/trophies from the same game can appear before older ones for that game are excluded -- keeps one recently-played game with a lot of unlocks from crowding out every other game. The most recent per game are always kept.</div>
          <select id="achievements_per_game">
            <option value="all" ${this._config.achievements_per_game === "all" || this._config.achievements_per_game === undefined ? "selected" : ""}>All</option>
            ${Array.from({ length: displayMode === "icons" ? 30 : 20 }, (_, i) => i + 1).map(n => `<option value="${n}" ${parseInt(this._config.achievements_per_game) === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>` : ""}
        ${mode !== "single" ? `
        <hr>
        <div>
          <label><input type="checkbox" data-field="show_gamertags" ${this._config.show_gamertags === true ? "checked" : ""}> Display Gamertags</label>
          <div class="helper-text">Show each player's platform gamertag alongside their name, e.g. "Player1 (Gamertag)".</div>
          <label style="margin-top: 10px;"><input type="checkbox" data-field="show_friend_names" ${this._config.show_friend_names === true ? "checked" : ""}> Show Friends' Names</label>
          <div class="helper-text">Friends' players (shared through Gaming Status Server) always show a small friends icon after their name. Turn this on to show the friend's name too.</div>
        </div>` : ""}
        ${isIconMode ? `
        <hr>
        <div>
          <div class="section-title">Icons Per Row</div>
          <select id="icons_per_row">
            ${[2, 3, 4, 5, 6].map(n => `<option value="${n}" ${parseInt(this._config.icons_per_row) === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>
        <div>
          <div class="section-title">Rows</div>
          <div class="helper-text">Total icons shown = Icons Per Row &times; Rows.</div>
          <select id="rows">
            ${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${parseInt(this._config.rows) === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Icon Background</div>
          <div class="helper-text">Backdrop behind each icon -- useful since some icons have transparent backgrounds.</div>
          <div class="radio-group">
            <label><input type="radio" name="icon_background" data-field="icon_background" value="none" ${this._config.icon_background !== "black" && this._config.icon_background !== "white" ? "checked" : ""}> None (Transparent)</label>
            <label><input type="radio" name="icon_background" data-field="icon_background" value="black" ${this._config.icon_background === "black" ? "checked" : ""}> Black</label>
            <label><input type="radio" name="icon_background" data-field="icon_background" value="white" ${this._config.icon_background === "white" ? "checked" : ""}> White</label>
          </div>
        </div>
        <hr>
        <div>
          <div class="section-title">Artwork Size</div>
          <div class="helper-text">How each achievement's image fills its square cell.</div>
          <div class="radio-group">
            <label><input type="radio" name="artwork_size" data-field="artwork_size" value="crop" ${this._config.artwork_size !== "contain" ? "checked" : ""}> Crop to Square</label>
            <label><input type="radio" name="artwork_size" data-field="artwork_size" value="contain" ${this._config.artwork_size === "contain" ? "checked" : ""}> Show Full Image</label>
          </div>
        </div>
        <hr>
        <div>
          <div class="section-title">Hover Info</div>
          <div class="helper-text">Choose what's shown when hovering over an icon.</div>
          <div class="checkbox-group">
            ${mode !== "single" ? `<label><input type="checkbox" data-field="show_hover_player" ${this._config.show_hover_player !== false ? "checked" : ""}> Player</label>` : ""}
            <label><input type="checkbox" data-field="show_hover_platform" ${this._config.show_hover_platform !== false ? "checked" : ""}> Platform</label>
            <label><input type="checkbox" data-field="show_hover_game" ${this._config.show_hover_game !== false ? "checked" : ""}> Game</label>
            <label><input type="checkbox" data-field="show_hover_achievement" ${this._config.show_hover_achievement !== false ? "checked" : ""}> Achievement</label>
            ${this._config.show_hover_achievement !== false ? `<label style="padding-left: 24px;"><input type="checkbox" data-field="show_hover_description" ${this._config.show_hover_description !== false ? "checked" : ""}> Description</label>` : ""}
            <label><input type="checkbox" data-field="show_hover_datetime" ${this._config.show_hover_datetime !== false ? "checked" : ""}> Date/Time</label>
          </div>
        </div>` : ""}
        ${isTableMode ? `
        <hr>
        <div>
          <div class="section-title">Background</div>
          <div class="radio-group">
            <label><input type="radio" name="background" data-field="background" value="art" ${this._config.background !== "avatar" && this._config.background !== "none" && this._config.background !== "icon" ? "checked" : ""}> Game Artwork</label>
            ${eventType === "achievements" ? `<label><input type="radio" name="background" data-field="background" value="icon" ${this._config.background === "icon" ? "checked" : ""}> Achievement Icon</label>` : ""}
            <label><input type="radio" name="background" data-field="background" value="avatar" ${this._config.background === "avatar" ? "checked" : ""}> Player Avatar</label>
            <label><input type="radio" name="background" data-field="background" value="none" ${this._config.background === "none" ? "checked" : ""}> None</label>
          </div>
          ${eventType === "achievements" ? `<div class="helper-text">Achievement Icon falls back to the game's artwork (then the player's avatar) for any unlock that doesn't have its own icon captured yet.</div>` : ""}
        </div>` : ""}
        ${isTableMode && this._config.background !== "none" && eventType === "sessions" && colorExtractionEnabled ? `
        <div>
          <div class="section-title">Color Mode</div>
          <div class="radio-group">
            <label><input type="radio" name="color_mode" data-field="color_mode" value="game" ${this._config.color_mode !== "platform" ? "checked" : ""}> Game Artwork (Dynamic)</label>
            <label><input type="radio" name="color_mode" data-field="color_mode" value="platform" ${this._config.color_mode === "platform" ? "checked" : ""}> Platform Native (Pre-Defined)</label>
          </div>
          <div class="helper-text">Tint each row's blurred background with that session's own game color, or with a fixed color per platform (Steam blue, Xbox green, etc).</div>
        </div>` : ""}
        ${isTableMode && this._config.background !== "none" && eventType === "achievements" ? `
        <div>
          <div class="section-title">Color Mode</div>
          <div class="radio-group">
            <label><input type="radio" name="color_mode" data-field="color_mode" value="none" ${this._config.color_mode === "none" ? "checked" : ""}> None</label>
            <label><input type="radio" name="color_mode" data-field="color_mode" value="platform" ${this._config.color_mode === "platform" ? "checked" : ""}> Platform Native</label>
            ${colorExtractionEnabled ? `<label><input type="radio" name="color_mode" data-field="color_mode" value="game" ${this._config.color_mode === "game" ? "checked" : ""}> Game Artwork (Dynamic)</label>` : ""}
          </div>
          <div class="helper-text">Tint each row's blurred background with a fixed color per platform (Steam blue, Xbox green, etc), that unlock's own extracted game color (only reliably available for recently-played titles -- older backfilled entries fall back to the plain default look), or leave it untinted.</div>
        </div>` : ""}
        ${isTableMode ? `
        <hr>
        <div>
          <label><input type="checkbox" data-field="show_header" ${this._config.show_header !== false ? "checked" : ""}> Show Header Row</label>
        </div>
        <hr>
        <div>
          <div class="section-title">Visible Columns</div>
          <div class="checkbox-group">
            ${mode !== "single" ? `<label><input type="checkbox" data-field="show_column_avatar" ${this._config.show_column_avatar === true ? "checked" : ""}> Avatar</label>` : ""}
            ${mode !== "single" ? `<label><input type="checkbox" data-field="show_column_player" ${this._config.show_column_player !== false ? "checked" : ""}> Player</label>` : ""}
            <label><input type="checkbox" data-field="show_column_game" ${this._config.show_column_game !== false ? "checked" : ""}> Game</label>
            <label><input type="checkbox" data-field="show_column_platform" ${this._config.show_column_platform !== false ? "checked" : ""}> Platform</label>
            ${eventType === "sessions" ? `<label><input type="checkbox" data-field="show_column_duration" ${this._config.show_column_duration !== false ? "checked" : ""}> Duration</label>` : ""}
            <label><input type="checkbox" data-field="show_column_date" ${this._config.show_column_date !== false ? "checked" : ""}> Date</label>
            ${eventType === "sessions" ? `
            <label><input type="checkbox" data-field="show_column_start" ${this._config.show_column_start !== false ? "checked" : ""}> Start</label>
            <label><input type="checkbox" data-field="show_column_end" ${this._config.show_column_end !== false ? "checked" : ""}> End</label>` : `
            <label><input type="checkbox" data-field="show_column_achievement" ${this._config.show_column_achievement !== false ? "checked" : ""}> Achievement</label>
            <label><input type="checkbox" data-field="show_column_time" ${this._config.show_column_time !== false ? "checked" : ""}> Time</label>`}
          </div>
        </div>` : ""}
        ${isTableMode && eventType === "achievements" ? `
        <hr>
        <div>
          <label><input type="checkbox" data-field="show_hover_description" ${this._config.show_hover_description !== false ? "checked" : ""}> Show Achievement Description on Hover</label>
          <div class="helper-text">Hovering the Achievement column shows its description text, when the platform provided one -- some entries (especially "secret" Steam achievements) have none.</div>
        </div>` : ""}
      </div>
    `;

    const fireChanged = () => {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    };

    this.shadowRoot.getElementById("title").addEventListener("change", (ev) => {
      this._config = { ...this._config, title: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.querySelectorAll('input[name="event_type"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, event_type: ev.target.value };
        fireChanged();
        this.render();
      });
    });

    this.shadowRoot.querySelectorAll('input[name="display_mode"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, display_mode: ev.target.value };
        fireChanged();
        this.render();
      });
    });

    this.shadowRoot.getElementById("mode").addEventListener("change", (ev) => {
      this._config = { ...this._config, mode: ev.target.value };
      fireChanged();
      this.render();
    });

    const singleEntity = this.shadowRoot.getElementById("single_entity");
    if (singleEntity) {
      singleEntity.addEventListener("change", (ev) => {
        this._config = { ...this._config, single_entity: ev.target.value };
        fireChanged();
      });
    }

    const selectedEntities = this.shadowRoot.getElementById("selected_entities");
    if (selectedEntities) {
      selectedEntities.addEventListener("change", (ev) => {
        this._config = { ...this._config, selected_entities: ev.target.value };
        fireChanged();
      });
    }

    // Typing alone never dispatches a config change (avoids the HA editor's
    // config-changed -> setConfig -> re-render round trip stealing focus
    // mid-keystroke). The value is only read, clamped, and applied on click.
    const maxSessionsApply = this.shadowRoot.getElementById("max_sessions_apply");
    if (maxSessionsApply) {
      maxSessionsApply.addEventListener("click", () => {
        const input = this.shadowRoot.getElementById("max_sessions");
        const clamped = Math.min(20, Math.max(1, parseInt(input.value) || 10));
        input.value = clamped;
        this._config = { ...this._config, max_sessions: clamped };
        fireChanged();
      });
    }

    const maxAchievementsApply = this.shadowRoot.getElementById("max_achievements_apply");
    if (maxAchievementsApply) {
      maxAchievementsApply.addEventListener("click", () => {
        const input = this.shadowRoot.getElementById("max_achievements");
        const clamped = Math.min(20, Math.max(1, parseInt(input.value) || 10));
        input.value = clamped;
        this._config = { ...this._config, max_achievements: clamped };
        fireChanged();
      });
    }

    const sessionSort = this.shadowRoot.getElementById("session_sort");
    if (sessionSort) {
      sessionSort.addEventListener("change", (ev) => {
        this._config = { ...this._config, session_sort: ev.target.value };
        fireChanged();
      });
    }

    const achievementsPerGame = this.shadowRoot.getElementById("achievements_per_game");
    if (achievementsPerGame) {
      achievementsPerGame.addEventListener("change", (ev) => {
        this._config = { ...this._config, achievements_per_game: ev.target.value === "all" ? "all" : parseInt(ev.target.value) };
        fireChanged();
      });
    }

    const iconsPerRow = this.shadowRoot.getElementById("icons_per_row");
    if (iconsPerRow) {
      iconsPerRow.addEventListener("change", (ev) => {
        this._config = { ...this._config, icons_per_row: parseInt(ev.target.value) };
        fireChanged();
      });
    }

    const rowsSelect = this.shadowRoot.getElementById("rows");
    if (rowsSelect) {
      rowsSelect.addEventListener("change", (ev) => {
        this._config = { ...this._config, rows: parseInt(ev.target.value) };
        fireChanged();
      });
    }

    this.shadowRoot.querySelectorAll('input[name="icon_background"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, icon_background: ev.target.value };
        fireChanged();
      });
    });

    this.shadowRoot.querySelectorAll('input[name="artwork_size"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, artwork_size: ev.target.value };
        fireChanged();
      });
    });

    this.shadowRoot.querySelectorAll('input[name="background"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, background: ev.target.value };
        fireChanged();
        this.render();
      });
    });

    this.shadowRoot.querySelectorAll('input[name="color_mode"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, color_mode: ev.target.value };
        fireChanged();
      });
    });

    this.shadowRoot.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.addEventListener("change", (ev) => {
        const field = ev.target.dataset.field;
        // The stores follow GSA until they're set, so save what their own
        // checkboxes show before GSA changes.
        const kept = field !== "show_platform_gsa" ? {} : Object.fromEntries(
          stores.map(key => [`show_platform_${key}`, gamingStatusShowsStore({ ...this._config, event_type: eventType }, key)]));
        this._config = { ...this._config, ...kept, [field]: ev.target.checked };
        fireChanged();
        // "Description" is only shown (and only relevant) when "Achievement"
        // itself is on -- re-render so it appears/disappears immediately.
        if (field === "show_hover_achievement") this.render();
      });
    });
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
}

// ---- Backward-compatible wrappers for the pre-merge card types ----
// Each old tag keeps working exactly as before (existing dashboards need no
// changes) but is hidden from the "Add Card" picker (see the REGISTRATION
// section below) since GamingStatusRecentActivityCard now covers all three.
// Every wrapper's editor forces the same fixed mode so opening an
// *existing* card's visual editor pre-selects the right Event
// Type/Display Mode -- HA calls the editor's setConfig directly with the
// raw stored config, bypassing the card wrapper's own setConfig
// translation entirely, so the editor needs the same forced defaults too.

class GamingStatusRecentSessionsCard extends GamingStatusRecentActivityCard {
  static getConfigElement() {
    return document.createElement("gaming-status-recent-sessions-editor");
  }
  setConfig(config) {
    super.setConfig({ ...config, event_type: "sessions" });
  }
}

class GamingStatusRecentSessionsEditor extends GamingStatusRecentActivityEditor {
  setConfig(config) {
    super.setConfig({ ...config, event_type: "sessions" });
  }
}

class GamingStatusRecentAchievementsCard extends GamingStatusRecentActivityCard {
  static getConfigElement() {
    return document.createElement("gaming-status-recent-achievements-editor");
  }
  setConfig(config) {
    super.setConfig({ ...config, event_type: "achievements", display_mode: "table" });
  }
}

class GamingStatusRecentAchievementsEditor extends GamingStatusRecentActivityEditor {
  setConfig(config) {
    super.setConfig({ ...config, event_type: "achievements", display_mode: "table" });
  }
}

class GamingStatusAchievementIconsCard extends GamingStatusRecentActivityCard {
  static getConfigElement() {
    return document.createElement("gaming-status-achievement-icons-editor");
  }
  setConfig(config) {
    super.setConfig({ ...config, event_type: "achievements", display_mode: "icons" });
  }
}

class GamingStatusAchievementIconsEditor extends GamingStatusRecentActivityEditor {
  setConfig(config) {
    super.setConfig({ ...config, event_type: "achievements", display_mode: "icons" });
  }
}

// ====================================================================
// CARD 8: GAMING STATUS - GAME MANAGEMENT
// ====================================================================

// Converts an <input type="datetime-local"> value (e.g. "2026-07-18T12:37",
// no seconds/offset -- always parsed by the browser as local time) into the
// ISO-with-local-offset format already used throughout stored session data
// (e.g. "2026-07-18T12:37:00-04:00"). Returns null for an empty/invalid value.
function gamingStatusLocalDateTimeToISO(value) {
  if (!value) return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, "0");
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  return `${value}:00${sign}${pad(Math.floor(absMin / 60))}:${pad(absMin % 60)}`;
}

// Formats the current moment as a local "YYYY-MM-DDTHH:mm" string, matching
// the value format of <input type="datetime-local">, for use as its `max`.
function gamingStatusNowLocalDateTimeString() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

class GamingStatusGameManagementCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._selectedAction = "rename";
    this._selectedPlayerId = "";
    this._selectedPlatform = "";
    this._selectedGame = "";
    this._chosen = new Set(); // sessions, as _sessionId names them
    this._month = "";
    this._saved = null; // what the play history has: see _loadSaved
    this._sessions = null; // see _loadSessions
    this._newName = "";
    this._addGame = "";
    this._addStartTime = "";
    this._addEndTime = "";
    this._reassignToPlayerId = "";
    this._reassignToPlatform = "";
    this._status = null;
  }

  static getConfigElement() {
    return document.createElement("gaming-status-game-management-editor");
  }

  static getStubConfig() {
    return { title: "", mode: "all", single_entity: "" };
  }

  setConfig(config) {
    this.config = {
      ...config,
      title: config.title || "",
      mode: config.mode || "all",
      single_entity: config.single_entity || "",
    };
    this._lastHash = null;
    this._lastCheapFingerprint = "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    this._resolveTarget();
    this._loadSaved();

    const stateObj = this._targetEntityId ? this._hass.states[this._targetEntityId] : null;

    // Cheap pre-check before ever calling the real aggregation below --
    // last_updated changes whenever this entity's state OR attributes
    // change, so this alone rules out the common case (some unrelated
    // entity elsewhere in Home Assistant triggered this hass() call)
    // without walking recent_sessions/play_history/recent_achievements
    // every single time.
    const cheapFingerprint = [
      this._selectedPlayerId,
      this._selectedPlatform,
      this._targetEntityId,
      stateObj ? stateObj.last_updated : "none",
    ].join("|");
    if (this._lastCheapFingerprint === cheapFingerprint && this.content && !this._renderDue) return;
    this._lastCheapFingerprint = cheapFingerprint;

    // Hash on the actual game list/totals (what _getGameOptions derives and
    // the dropdown displays), not just session count/dates — a rename or
    // delete leaves both of those unchanged (same sessions, same days, just
    // relabeled or reduced totals), so hashing them made the card miss its
    // own service-triggered updates and only show fresh data after a full
    // reload. Also append every session's own start_time: deleting an
    // individual session that's already aged out of the totals above (its
    // seconds no longer counted in play_history, only in the raw session
    // log) would otherwise leave this hash unchanged and skip the re-render,
    // stranding a stale, still-clickable "Delete Session" control.
    const gameOptions = this._getGameOptions(this._targetEntityId);
    const sessionIds = ((stateObj && stateObj.attributes.recent_sessions) || []).map(s => s.start_time).join(",");
    const hash = [
      this._selectedPlayerId,
      this._selectedPlatform,
      gameOptions.map(g => `${g.game}:${g.totalSeconds}:${g.achievementCount}`).join(","),
      sessionIds,
    ].join("|");

    if (this._lastHash === hash && this.content && !this._renderDue) return;
    this._lastHash = hash;

    this._renderUnlessInUse();
  }

  // Drawing replaces every field, which would take the cursor out of the one
  // being typed in, or close an open list. While a player is in a game that
  // could happen every 30 seconds, so it waits until the field is left.
  _renderUnlessInUse() {
    if (this.shadowRoot.activeElement) this._renderDue = true;
    else this.render();
  }

  // Leaving a field is often the start of selecting a button, which mustn't
  // be replaced before the selection reaches it.
  _handleFocusOut() {
    clearTimeout(this._focusTimer);
    this._focusTimer = setTimeout(() => {
      if (this._renderDue) this._renderUnlessInUse();
    }, 500);
  }

  // Resolves which player + which of their entities (master, or one specific
  // platform sensor) game data should be read from and service calls scoped
  // to. Shared by set hass() and the player/platform <select> change handlers
  // so both paths stay in sync without waiting for a fresh hass push.
  _resolveTarget() {
    let playerId = this.config.mode === "single" ? this.config.single_entity : this._selectedPlayerId;
    if (!playerId || !this._hass.states[playerId]) {
      // Only scan/sort every player entity in Home Assistant when there's
      // no already-valid selection to fall back on -- the common case
      // (a configured, still-existing player) never needs this list.
      const players = gamingStatusGetOwnPlayerEntities(this._hass);
      playerId = players.length ? players[0].id : "";
    }
    if (gamingStatusSharedFrom(this._hass.states[playerId])) playerId = "";
    this._selectedPlayerId = playerId;

    // A specific platform with no sensor for this player (e.g. globally
    // enabled for someone else but not this player) must resolve to nothing
    // rather than silently falling back to the master entity -- otherwise
    // every platform tab would show that player's combined all-platform
    // history, falsely implying each platform tracked all of it.
    let entityId = playerId;
    if (playerId && this._selectedPlatform) {
      const platformEntityId = playerId.replace(/_master$/, `_${this._selectedPlatform}`);
      entityId = this._hass.states[platformEntityId] ? platformEntityId : "";
    }
    this._targetEntityId = entityId;
  }

  // Every game the play history has for the player, which goes back further
  // than the sensors: {player, games}. It's null until the answer comes, and
  // `games` is null if there isn't one, such as from an older Gaming Status.
  // Then the card works from the sensors alone. Asked again when a session
  // ends, or after a change (`force`).
  async _loadSaved(force) {
    const player = this._selectedPlayerId;
    const recent = this._hass.states[player]?.attributes.recent_sessions || [];
    const key = `${player}|${recent.map(s => s.start_time).join()}`;
    if (!force && this._savedKey === key) return;
    this._savedKey = key;
    if (this._saved && this._saved.player !== player) this._saved = null;
    if (!player) return;
    const request = this._savedRequest = {};
    let games = null;
    try {
      const answer = await this._hass.callWS({ type: "gaming_status/saved_games", entity_id: player });
      if (Array.isArray(answer?.games)) games = answer.games;
    } catch (e) { /* works from the sensors */ }
    if (this._savedRequest !== request) return;
    this._saved = { player, games };
    this._loadSessions(force);
    this._renderUnlessInUse();
  }

  // All of the selected game's saved sessions, newest first, in
  // this._sessions.list. That's null while the first answer is on its way.
  async _loadSessions(force) {
    const game = this._selectedGame;
    if (!this._saved?.games || !game || !["delete", "reassign"].includes(this._selectedAction)) return;
    const { player } = this._saved;
    const key = `${player}|${game}`;
    const before = this._sessions?.key === key ? this._sessions : null;
    if (!force && before && !before.failed && before.savedKey === this._savedKey) return;
    const request = this._sessions = { key, savedKey: this._savedKey, list: before ? before.list : null };
    try {
      const answer = await this._hass.callWS({ type: "gaming_status/game_sessions", entity_id: player, game });
      request.list = answer.sessions;
    } catch (e) {
      request.list = null;
      request.failed = true;
    }
    // Another game or player may have been picked since.
    if (this._sessions === request) this._renderUnlessInUse();
  }

  _sessionId(session) {
    return `${session.platform}|${session.start_time}`;
  }

  // The selected game's sessions to choose from: {sessions} in the chosen
  // month and the {months} there are, or a {message} instead. Months go back
  // to this one last year, which keeps the list short enough to use. Without the
  // play history, they're the ones in the sensor's own list.
  _sessionChoices() {
    if (!this._selectedGame) return { sessions: [], months: [] };
    if (this._saved && !this._saved.games) {
      const sessions = this._getSessionsForGame(this._targetEntityId, this._selectedGame)
        .map(s => ({ platform: this._selectedPlatform, label: s.platform, start_time: s.start_time, seconds: s.duration_seconds }));
      return { sessions, months: [] };
    }
    const found = this._sessions?.key === `${this._selectedPlayerId}|${this._selectedGame}` ? this._sessions : null;
    if (found?.failed) return { sessions: [], months: [], message: "Couldn't load this game's sessions." };
    if (!found?.list) return { sessions: [], months: [], message: "Loading\u2026" };
    const byMonth = new Map();
    const monthOf = (date, yearsAgo = 0) => {
      const { y, m } = gamingStatusToday(this._hass, date);
      return `${y - yearsAgo}-${String(m).padStart(2, "0")}`;
    };
    const oldest = monthOf(new Date(), 1);
    for (const session of found.list) {
      if (this._selectedPlatform && session.platform !== this._selectedPlatform) continue;
      const month = monthOf(new Date(session.start_time));
      if (month < oldest) continue;
      if (!byMonth.has(month)) byMonth.set(month, []);
      byMonth.get(month).push(session);
    }
    if (!byMonth.size) return { sessions: [], months: [], message: "No saved sessions of this game in the last year." };
    const months = [...byMonth].map(([month, sessions]) => ({ month, count: sessions.length }));
    if (!byMonth.has(this._month)) this._month = months[0].month;
    return { sessions: byMonth.get(this._month), months };
  }

  _formatMonth(month) {
    const [y, m] = month.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }

  // Such as "Mon, Dec 28, 7:42 PM", in Home Assistant's time zone.
  _formatStart(startTime) {
    const date = new Date(startTime);
    if (isNaN(date.getTime())) return "";
    const options = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
    if (gamingStatusToday(this._hass, date).y !== gamingStatusToday(this._hass).y) options.year = "numeric";
    try {
      return date.toLocaleString(undefined, { ...options, timeZone: gamingStatusTimeZone(this._hass) || undefined });
    } catch (e) {
      return date.toLocaleString(undefined, options); // a time zone this browser doesn't know
    }
  }

  // The platform is only worth saying when every platform is listed.
  _describeSession(session) {
    const platform = this._selectedPlatform || !session.label ? "" : ` \u00b7 ${session.label}`;
    return `${this._formatStart(session.start_time)} \u00b7 ${this._formatDuration(session.seconds)}${platform}`;
  }

  // Unions games from recent_sessions + every day in play_history (not just a
  // recent window, since this is a picker, not a trend chart) and sums each
  // game's total seconds across all of play_history for the duration label.
  _getGameOptions(entityId) {
    const stateObj = entityId ? this._hass.states[entityId] : null;
    if (!stateObj) return [];
    const sessions = stateObj.attributes.recent_sessions || [];
    const history = stateObj.attributes.play_history || {};
    const achievements = stateObj.attributes.recent_achievements || [];

    const totals = Object.create(null);
    for (const dayData of Object.values(history)) {
      if (!dayData || typeof dayData !== "object") continue;
      for (const [game, seconds] of Object.entries(dayData)) {
        totals[game] = (totals[game] || 0) + (parseFloat(seconds) || 0);
      }
    }
    // play_history only covers a rolling ~8-day window (older days get
    // pruned) plus it never includes the still-in-progress current day --
    // recent_sessions (capped by count, not date) can easily hold sessions
    // whose date fell outside that window entirely. Credit those directly
    // from their own duration_seconds instead of leaving them at 0, but skip
    // any date already folded into a play_history day so it isn't counted
    // twice.
    for (const s of sessions) {
      if (!s.game) continue;
      if (s.date && s.date in history) continue;
      totals[s.game] = (totals[s.game] || 0) + (parseFloat(s.duration_seconds) || 0);
    }

    // Achievement/trophy-only games -- discovered via the library scan,
    // never actually tracked as "currently playing" in real time -- have no
    // entry in play_history/recent_sessions at all, so without this they'd
    // have no way to ever appear in this picker. Union them in too, counted
    // by unlock count instead of playtime.
    const achievementCounts = Object.create(null);
    for (const a of achievements) {
      if (!a.game) continue;
      achievementCounts[a.game] = (achievementCounts[a.game] || 0) + 1;
    }

    // Games from longer ago: every one in the play history, and the most
    // played from before it began. A game already listed keeps its name, and
    // shows the most time that's known for it.
    const plain = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") || name;
    const listed = new Map([...Object.keys(achievementCounts), ...Object.keys(totals)].map(name => [plain(name), name]));
    const older = new Map();
    for (const { game, platform, seconds } of this._saved?.games || []) {
      if (!this._selectedPlatform || platform === this._selectedPlatform) older.set(game, (older.get(game) || 0) + seconds);
    }
    for (const [game, seconds] of [...older, ...(stateObj.attributes.all_time_top_games || []).map(g => [g.game, g.hours * 3600])]) {
      if (!game || !(seconds > 0)) continue;
      if (!listed.has(plain(game))) listed.set(plain(game), game);
      const name = listed.get(plain(game));
      totals[name] = Math.max(totals[name] || 0, seconds);
    }

    const allGames = new Set([...Object.keys(totals), ...Object.keys(achievementCounts)]);
    return Array.from(allGames)
      .sort((a, b) => a.localeCompare(b))
      .map(game => ({
        game,
        totalSeconds: totals[game] || 0,
        achievementCount: achievementCounts[game] || 0,
      }));
  }

  // totalSeconds takes priority since it's the more informative number when
  // both exist; an achievement-only game (0 playtime) falls back to its
  // unlock count instead of a meaningless "0m".
  _formatGameOptionLabel(g) {
    if (g.totalSeconds > 0) return this._formatDuration(g.totalSeconds);
    if (g.achievementCount > 0) return `${g.achievementCount} achievement${g.achievementCount === 1 ? "" : "s"}`;
    return this._formatDuration(0);
  }

  // Delete permanently purges stored history -- an achievement-only game
  // (0 playtime, discovered via the library scan) has no playtime/session
  // history to actually remove, and would simply reappear at its next
  // scheduled scan anyway, so Delete specifically excludes it rather than
  // offering an action that can't accomplish anything. Rename/Reassign are
  // unaffected -- Reassign naturally has nothing to reassign for such a
  // game (no sessions), and Rename is exactly how these get cleaned up.
  _getGameOptionsForAction(entityId, action) {
    const options = this._getGameOptions(entityId);
    if (action !== "delete") return options;
    return options.filter(g => g.totalSeconds > 0);
  }

  // The selected game's sessions in the sensor's own list, for a Gaming Status
  // that can't list the whole play history (see _sessionChoices). A plain case-insensitive compare is
  // enough here (no cross-platform title-variant matching needed) since
  // these sessions come from the same entity's data the Game dropdown
  // itself was built from.
  _getSessionsForGame(entityId, game) {
    const stateObj = entityId ? this._hass.states[entityId] : null;
    if (!stateObj || !game) return [];
    const sessions = stateObj.attributes.recent_sessions || [];
    return sessions
      .filter(s => (s.game || "").toLowerCase() === game.toLowerCase())
      .sort((a, b) => (b.start_time || "").localeCompare(a.start_time || ""));
  }

  _formatDuration(seconds) {
    // A missing/unreadable duration shows as "0m" rather than "NaNm".
    const totalMins = Math.round((Number(seconds) || 0) / 60);
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  // rename_game/delete_game take a plain player NAME (they slugify it
  // themselves to find the matching entities), not an entity id, so resolve
  // the full name gamingStatusGetOwnPlayerEntities found, as the picker shows.
  _resolvePlayerName(playerId) {
    const players = gamingStatusGetOwnPlayerEntities(this._hass);
    const match = players.find(p => p.id === playerId);
    return match ? match.name : "";
  }

  // Makes one change to the history. Until it's done, _busy says which kind
  // and every button is off, so a second tap can't make it twice.
  async _change(kind, request) {
    this._busy = kind;
    try {
      this.render();
      await request();
    } finally {
      this._busy = "";
    }
  }

  _setStatus(text, type) {
    this._status = { text, type };
    this._renderStatus();
  }

  _renderStatus() {
    if (!this._statusEl) return;
    if (!this._status) {
      this._statusEl.textContent = "";
      this._statusEl.style.display = "none";
      return;
    }
    this._statusEl.innerHTML = this._status.text;
    this._statusEl.style.display = "block";
    this._statusEl.className = `gm-status ${this._status.type}`;
  }

  // In-card modal used in place of window.confirm() -- the native dialog
  // prefixes itself with the page's origin (e.g. "192.168.1.24:8123 says"),
  // which isn't something a page can suppress or restyle.
  _showConfirm(title, lines) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "gm-confirm-overlay";
      overlay.innerHTML = `
        <div class="gm-confirm-box">
          <div class="gm-confirm-title">${gamingStatusEscapeHTML(title)}</div>
          ${lines.map(l => `<div class="gm-confirm-line">${gamingStatusEscapeHTML(l)}</div>`).join("")}
          <div class="gm-confirm-actions">
            <button class="gm-confirm-cancel">Cancel</button>
            <button class="gm-confirm-yes">Yes</button>
          </div>
        </div>`;
      const opener = this.shadowRoot.activeElement;
      this.shadowRoot.appendChild(overlay);
      const finish = (result) => {
        overlay.remove();
        if (opener && opener.isConnected) opener.focus();
        resolve(result);
      };
      overlay.querySelector(".gm-confirm-yes").addEventListener("click", () => finish(true));
      overlay.querySelector(".gm-confirm-cancel").addEventListener("click", () => finish(false));
      overlay.addEventListener("click", (ev) => { if (ev.target === overlay) finish(false); });
      // Not on the button behind it, where Enter would ask again.
      overlay.querySelector(".gm-confirm-cancel").focus();
    });
  }

  async _handleRename() {
    const player = this._resolvePlayerName(this._selectedPlayerId);
    const game = this._selectedGame;
    const newName = (this._newName || "").trim();
    if (this._busy || !player || !game || !newName) return;
    try {
      await this._change("rename", () => this._hass.callService("gaming_status", "rename_game", {
        player,
        ...(this._selectedPlatform ? { platform: this._selectedPlatform } : {}),
        old_name: game,
        new_name: newName,
      }));
      this._setStatus(`Renamed <strong>${gamingStatusEscapeHTML(game)}</strong> to <strong>${gamingStatusEscapeHTML(newName)}</strong>.`, "success");
      this._selectedGame = "";
      this._newName = "";
      this._refreshAfterAction();
    } catch (err) {
      this._setStatus(`Rename failed: ${gamingStatusEscapeHTML(String(err?.message || err))}`, "error");
      this.render();
    }
  }

  async _handleDelete() {
    const player = this._resolvePlayerName(this._selectedPlayerId);
    // What the question names is what's deleted, even if the sensors change
    // the selection before it's answered.
    const game = this._selectedGame, platform = this._selectedPlatform;
    if (this._busy || !player || !game) return;
    const platformLabel = platform ? (GAMING_STATUS_PLATFORM_LABELS[platform] || platform) : "All Platforms";
    const confirmed = await this._showConfirm("Are you sure you want to completely delete this game?", [
      `Profile: ${player}`,
      `Game: ${game} (${platformLabel})`,
    ]);
    if (!confirmed || this._busy) return;
    try {
      await this._change("delete", () => this._hass.callService("gaming_status", "delete_game", {
        player,
        ...(platform ? { platform } : {}),
        game,
      }));
      this._setStatus(`Deleted all history for <strong>${gamingStatusEscapeHTML(game)}</strong>.`, "success");
      this._selectedGame = "";
      this._refreshAfterAction();
    } catch (err) {
      this._setStatus(`Delete failed: ${gamingStatusEscapeHTML(String(err?.message || err))}`, "error");
      this.render();
    }
  }

  async _handleDeleteSessions() {
    const player = this._resolvePlayerName(this._selectedPlayerId);
    const game = this._selectedGame;
    const sessions = this._sessionChoices().sessions.filter(s => this._chosen.has(this._sessionId(s)));
    if (this._busy || !player || !game || !sessions.length) return;
    const several = !!this._saved?.games;
    const count = sessions.length;
    const listed = count > 6 ? sessions.slice(0, 5) : sessions;
    const confirmed = await this._showConfirm(
      count === 1 ? "Are you sure you want to delete this session?" : `Are you sure you want to delete these ${count} sessions?`,
      [
        `Profile: ${player}`,
        `Game: ${game}`,
        ...(count > 1 ? [`Total: ${this._formatDuration(sessions.reduce((sum, s) => sum + (Number(s.seconds) || 0), 0))}`] : []),
        ...listed.map(s => this._describeSession(s)),
        ...(count > listed.length ? [`and ${count - listed.length} more`] : []),
      ]);
    if (!confirmed || this._busy) return;
    // One request for each platform, so a session that another platform
    // recorded at the same moment isn't touched.
    const platforms = new Map();
    for (const s of sessions) platforms.set(s.platform, [...(platforms.get(s.platform) || []), s.start_time]);
    const problems = [];
    await this._change("sessions", async () => {
      for (const [platform, startTimes] of platforms) {
        try {
          await this._hass.callService("gaming_status", "delete_session", {
            player,
            ...(platform ? { platform } : {}),
            game,
            start_time: several ? startTimes : startTimes[0],
          });
          // They're gone, so they aren't offered while the list is asked for again.
          if (this._sessions?.list) {
            this._sessions.list = this._sessions.list.filter(s => s.platform !== platform || !startTimes.includes(s.start_time));
          }
        } catch (err) {
          problems.push(String(err?.message || err));
        }
      }
    });
    const name = `<strong>${gamingStatusEscapeHTML(game)}</strong>`;
    if (problems.length) {
      this._setStatus(`${count === 1 ? "Delete session failed" : "Not every session was deleted"}: ${gamingStatusEscapeHTML(problems.join(" "))}`, "error");
    } else {
      this._setStatus(count === 1 ? `Deleted that session of ${name}.` : `Deleted ${count} sessions of ${name}.`, "success");
    }
    this._chosen = new Set();
    this._refreshAfterAction();
  }

  async _handleAddSession() {
    const player = this._resolvePlayerName(this._selectedPlayerId);
    const game = (this._addGame || "").trim();
    const startISO = gamingStatusLocalDateTimeToISO(this._addStartTime);
    const endISO = gamingStatusLocalDateTimeToISO(this._addEndTime);
    if (this._busy || !player || !this._selectedPlatform || !game || !startISO || !endISO) return;
    const now = new Date();
    if (new Date(startISO) > now || new Date(endISO) > now) {
      this._setStatus("Start/end time cannot be in the future.", "error");
      return;
    }
    try {
      await this._change("add", () => this._hass.callService("gaming_status", "add_session", {
        player,
        platform: this._selectedPlatform,
        game,
        start_time: startISO,
        end_time: endISO,
      }));
      this._setStatus(`Added a session of <strong>${gamingStatusEscapeHTML(game)}</strong>.`, "success");
      this._addGame = "";
      this._addStartTime = "";
      this._addEndTime = "";
      this._refreshAfterAction();
    } catch (err) {
      this._setStatus(`Add session failed: ${gamingStatusEscapeHTML(String(err?.message || err))}`, "error");
      this.render();
    }
  }

  async _handleReassignSession() {
    const fromPlayer = this._resolvePlayerName(this._selectedPlayerId);
    const toPlayer = this._resolvePlayerName(this._reassignToPlayerId);
    const session = this._sessionChoices().sessions.find(s => this._chosen.has(this._sessionId(s)));
    const game = this._selectedGame;
    if (this._busy || !fromPlayer || !game || !session || !toPlayer || !this._reassignToPlatform) return;
    try {
      await this._change("reassign", () => this._hass.callService("gaming_status", "reassign_session", {
        from_player: fromPlayer,
        ...(session.platform ? { from_platform: session.platform } : {}),
        game,
        start_time: session.start_time,
        to_player: toPlayer,
        to_platform: this._reassignToPlatform,
      }));
      this._setStatus(`Reassigned that session of <strong>${gamingStatusEscapeHTML(game)}</strong> to <strong>${gamingStatusEscapeHTML(toPlayer)}</strong>.`, "success");
      this._chosen = new Set();
      this._reassignToPlayerId = "";
      this._reassignToPlatform = "";
      this._refreshAfterAction();
    } catch (err) {
      this._setStatus(`Reassign failed: ${gamingStatusEscapeHTML(String(err?.message || err))}`, "error");
      this.render();
    }
  }

  // A service call resolving only means the backend accepted the change --
  // this._hass won't reflect the resulting entity state until a later,
  // separate hass push from the dashboard, and nothing guarantees one
  // arrives soon (a rename/delete/reassign changes history attributes, not
  // an entity's live state, so it may not prompt a push at all). Render
  // once now for instant feedback on local-only state (cleared selections),
  // then refetch current states once over the WS API rather than passively
  // waiting -- that's what actually picks up the change without a full page
  // reload. This used to also poll several more times on a delay to cover
  // the "All Platforms" case (the master sensor re-merging off the platform
  // sensor's own state-change event asynchronously) -- that's now handled
  // backend-side instead (the service call doesn't return until master has
  // already recomputed), so a single refetch here is enough. The repeated
  // polling was removed because it was both ineffective at the actual
  // problem and actively harmful: each poll fully rebuilds the card's DOM,
  // which drops focus out of an open dropdown if you clicked back into it
  // while a cycle was still running.
  _refreshAfterAction() {
    this.render();
    this._refetchStates().then(() => {
      this._loadSaved(true);
      this._renderUnlessInUse();
    });
  }

  async _refetchStates() {
    try {
      const freshStates = await this._hass.callWS({ type: "get_states" });
      const statesById = {};
      for (const s of freshStates) statesById[s.entity_id] = s;
      this._hass = { ...this._hass, states: { ...this._hass.states, ...statesById } };
      this._resolveTarget();
    } catch (e) {
      // No WS connection available (or the call failed) -- fall back to
      // whatever hass we already have; a subsequent natural hass push, or a
      // manual reload, will still eventually pick up the change.
    }
  }

  render() {
    const escapeHTML = gamingStatusEscapeHTML;

    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <style>
          :host { display: block; }
          ha-card { padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); box-sizing: border-box; }
          #gm-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }
          .gm-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 14px; }
          .gm-field label { font-size: 12px; font-weight: 600; color: var(--secondary-text-color); }
          select, input[type="text"] { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; font-size: 14px; }
          select:focus, input:focus { outline: none; border-color: var(--primary-color); }
          hr { border: 0; border-top: 1px solid var(--divider-color); margin: 4px 0 14px 0; }
          .gm-action-row { display: flex; gap: 8px; align-items: flex-end; }
          .gm-action-row .gm-field { flex: 1; margin-bottom: 0; }
          button { width: 140px; padding: 9px 16px; border: none; border-radius: 4px; cursor: pointer; font-size: 14px; font-weight: 500; white-space: nowrap; text-align: center; flex-shrink: 0; }
          button:disabled { opacity: 0.4; cursor: not-allowed; }
          #gm-rename-btn { background: var(--primary-color); color: var(--text-primary-color, #fff); }
          #gm-rename-btn:not(:disabled):hover { opacity: 0.9; }
          #gm-delete-btn { background: var(--error-color, #db4437); color: #fff; }
          #gm-delete-btn:not(:disabled):hover { opacity: 0.9; }
          #gm-delete-session-btn { width: auto; min-width: 140px; margin-left: auto; background: var(--error-color, #db4437); color: #fff; }
          .gm-sessions { max-height: 260px; overflow-y: auto; border: 1px solid var(--divider-color); border-radius: 4px; }
          .gm-field .gm-check { display: flex; align-items: center; gap: 10px; padding: 8px 10px; font-size: 14px; font-weight: 400; color: var(--primary-text-color); cursor: pointer; }
          .gm-sessions .gm-check + .gm-check { border-top: 1px solid var(--divider-color); }
          .gm-check input { flex-shrink: 0; width: 18px; height: 18px; margin: 0; accent-color: var(--primary-color); }
          .gm-message { margin-bottom: 14px; font-size: 14px; font-style: italic; color: var(--secondary-text-color); }
          #gm-delete-session-btn:not(:disabled):hover { opacity: 0.9; }
          #gm-reassign-btn { background: var(--primary-color); color: var(--text-primary-color, #fff); }
          #gm-reassign-btn:not(:disabled):hover { opacity: 0.9; }
          #gm-add-session-btn { background: var(--primary-color); color: var(--text-primary-color, #fff); }
          #gm-add-session-btn:not(:disabled):hover { opacity: 0.9; }
          .gm-status { margin-top: 12px; padding: 8px 10px; border-radius: 4px; font-size: 13px; }
          .gm-status.success { background: rgba(76, 175, 80, 0.15); color: var(--success-color, #4caf50); }
          .gm-status.error { background: rgba(219, 68, 55, 0.15); color: var(--error-color, #db4437); }
          .gm-confirm-overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5); display: flex; align-items: center; justify-content: center; z-index: 1000; }
          .gm-confirm-box { background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); border-radius: 4px; padding: 20px; max-width: 320px; width: calc(100% - 40px); box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4); box-sizing: border-box; }
          .gm-confirm-title { font-size: 15px; font-weight: 600; color: var(--primary-text-color); margin-bottom: 12px; }
          .gm-confirm-line { font-size: 13px; color: var(--primary-text-color); margin-bottom: 4px; }
          .gm-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
          .gm-confirm-actions button { width: auto; padding: 8px 16px; }
          .gm-confirm-yes { background: var(--error-color, #db4437); color: #fff; }
          .gm-confirm-cancel { background: var(--secondary-background-color); color: var(--primary-text-color); }
        </style>
        <ha-card>
          <div id="gm-title"></div>
          <div id="gm-body"></div>
        </ha-card>
      `;
      this._titleEl = this.shadowRoot.getElementById("gm-title");
      this._bodyEl = this.shadowRoot.getElementById("gm-body");
      this.content = this._bodyEl;
      this._bodyEl.addEventListener("focusout", () => this._handleFocusOut());
    }
    this._renderDue = false;

    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    if (this.config.mode === "single" && gamingStatusSharedFrom(this._hass.states[this.config.single_entity])) {
      this._bodyEl.innerHTML = `<div style="color: var(--secondary-text-color); font-style: italic;">A friend shares this player with you, so their play history can only be changed in the friend's Home Assistant.</div>`;
      return;
    }
    const players = gamingStatusGetOwnPlayerEntities(this._hass);
    const availablePlatforms = gamingStatusGetAvailablePlatforms(this._hass);
    const gameOptions = this._getGameOptionsForAction(this._targetEntityId, this._selectedAction);
    // A game picked under Rename can still be selected internally after
    // switching to Delete (the action switch doesn't clear it) even though
    // Delete's filtered list no longer includes it -- without this, the
    // <select> would silently fall back to showing some other game as
    // selected while this._selectedGame (what a click would actually act
    // on) still pointed at the excluded one.
    if (this._selectedGame && !gameOptions.some(g => g.game === this._selectedGame)) {
      this._selectedGame = "";
    }

    // Action chosen first, then only the fields relevant to it show below --
    // keeps five actions' worth of fields from all being visible at once.
    const actionOptions = [
      { value: "rename", label: "Rename" },
      { value: "add", label: "Add" },
      { value: "delete", label: "Delete" },
      { value: "reassign", label: "Reassign" },
    ].map(a => `<option value="${a.value}" ${this._selectedAction === a.value ? "selected" : ""}>${a.label}</option>`).join("");

    const actionFieldHTML = `
      <div class="gm-field">
        <label>Action</label>
        <select id="gm-action">${actionOptions}</select>
      </div>`;

    const playerFieldHTML = this.config.mode === "single" ? "" : `
      <div class="gm-field">
        <label>Player</label>
        <select id="gm-player">
          ${gamingStatusPlayerOptionsHTML(players, this._selectedPlayerId, escapeHTML)}
        </select>
      </div>`;

    const platformOptions = Object.keys(GAMING_STATUS_PLATFORM_LABELS)
      .filter(key => !availablePlatforms || availablePlatforms.has(key))
      .map(key => `<option value="${key}" ${this._selectedPlatform === key ? "selected" : ""}>${GAMING_STATUS_PLATFORM_LABELS[key]}</option>`)
      .join("");

    const gameSelectOptions = gameOptions.map(g =>
      `<option value="${escapeHTML(g.game)}" ${this._selectedGame === g.game ? "selected" : ""}>${escapeHTML(g.game)} — ${this._formatGameOptionLabel(g)}</option>`
    ).join("");

    // Only rename/delete/reassign operate on an existing game -- add names a
    // brand new one via free text instead, so the picker stays out of the way.
    const gameFieldHTML = this._selectedAction === "add" ? "" : `
      <div class="gm-field">
        <label>Game</label>
        <select id="gm-game" ${!gameOptions.length ? "disabled" : ""}>
          <option value="" ${!this._selectedGame ? "selected" : ""} disabled>${gameOptions.length ? "Select a game…" : "No games found"}</option>
          ${gameSelectOptions}
        </select>
      </div>`;

    const newNameTrimmed = (this._newName || "").trim();
    // Exact (case-sensitive) comparison, not case-insensitive -- the whole
    // point of this field is sometimes a pure capitalization fix (e.g.
    // "Skull And Bones" -> "Skull and Bones"), which the backend's
    // rename_game/_merge_rename already handles correctly (merges into
    // whatever casing already exists, or renames cleanly if not). Blocking
    // on case-insensitive equality would reject exactly that legitimate use
    // case, only a truly identical no-op rename should be disabled.
    const renameEnabled = !this._busy && !!(this._selectedGame && newNameTrimmed && newNameTrimmed !== this._selectedGame);
    const deleteEnabled = !this._busy && !!this._selectedGame;

    const { sessions, months, message } = this._sessionChoices();
    // Only what's listed can be chosen, so nothing out of sight is changed.
    const listedIds = new Set(sessions.map(s => this._sessionId(s)));
    this._chosen = new Set([...this._chosen].filter(id => listedIds.has(id)));
    const severalSessions = !!this._saved?.games;
    const monthHTML = months.length < 2 ? "" : `
      <div class="gm-field">
        <label for="gm-month">Month</label>
        <select id="gm-month">
          ${months.map(({ month, count }) => `<option value="${month}" ${this._month === month ? "selected" : ""}>${escapeHTML(this._formatMonth(month))} (${count})</option>`).join("")}
        </select>
      </div>`;
    const messageHTML = message ? `<div class="gm-message">${escapeHTML(message)}</div>` : "";
    const sessionSelectHTML = (label) => `
          <label for="gm-session">${label}</label>
          <select id="gm-session">
            <option value="" ${!this._chosen.size ? "selected" : ""} disabled>Select a session…</option>
            ${sessions.map(s => `<option value="${escapeHTML(this._sessionId(s))}" ${this._chosen.has(this._sessionId(s)) ? "selected" : ""}>${escapeHTML(this._describeSession(s))}</option>`).join("")}
          </select>`;
    const listKey = [this._selectedPlayerId, this._selectedPlatform, this._selectedGame, this._month].join("|");

    // Each action-specific section stays out of the DOM entirely (not just
    // disabled) unless its action is the one currently selected AND a game
    // is picked (matches the same conditional-HTML pattern playerFieldHTML
    // already uses above for single-vs-multi-player mode).
    const renameHTML = (this._selectedAction !== "rename" || !this._selectedGame) ? "" : `
      <hr>
      <div class="gm-action-row">
        <div class="gm-field">
          <label>Rename to</label>
          <input type="text" id="gm-new-name" placeholder="New name" value="${escapeHTML(this._newName || "")}">
        </div>
        <button id="gm-rename-btn" ${renameEnabled ? "" : "disabled"}>Rename</button>
      </div>`;

    const deleteHTML = (this._selectedAction !== "delete" || !this._selectedGame) ? "" : `
      ${!sessions.length && !message ? "" : `
      <hr>
      ${monthHTML}
      ${messageHTML}`}
      ${!sessions.length ? "" : severalSessions ? `
      <div class="gm-field">
        <label id="gm-sessions-label">Sessions to delete</label>
        <label class="gm-check"><input type="checkbox" id="gm-select-all"> Select All</label>
        <div class="gm-sessions" role="group" aria-labelledby="gm-sessions-label">
          ${sessions.map(s => `<label class="gm-check"><input type="checkbox" value="${escapeHTML(this._sessionId(s))}" ${this._chosen.has(this._sessionId(s)) ? "checked" : ""}> <span>${escapeHTML(this._describeSession(s))}</span></label>`).join("")}
        </div>
      </div>
      <div class="gm-action-row" style="margin-bottom: 14px;">
        <button id="gm-delete-session-btn"></button>
      </div>` : `
      <div class="gm-action-row">
        <div class="gm-field">${sessionSelectHTML("Session to delete")}
        </div>
        <button id="gm-delete-session-btn"></button>
      </div>`}
      <hr>
      <div class="gm-action-row">
        <div class="gm-field">
          <label>Delete game from profile</label>
        </div>
        <button id="gm-delete-btn" ${deleteEnabled ? "" : "disabled"}>Delete</button>
      </div>`;

    // Destination platforms for reassignment are scoped to whichever player
    // is currently picked in "Reassign to player" -- mirrors _resolveTarget's
    // own existence-check pattern, so a platform the destination player
    // doesn't actually have configured is never offered.
    const reassignPlatformOptions = !this._reassignToPlayerId ? "" : Object.keys(GAMING_STATUS_PLATFORM_LABELS)
      .filter(key => this._hass.states[this._reassignToPlayerId.replace(/_master$/, `_${key}`)])
      .map(key => `<option value="${key}" ${this._reassignToPlatform === key ? "selected" : ""}>${GAMING_STATUS_PLATFORM_LABELS[key]}</option>`)
      .join("");
    const reassignEnabled = !this._busy && !!(this._chosen.size && this._reassignToPlayerId && this._reassignToPlatform);

    const reassignHTML = (this._selectedAction !== "reassign" || !this._selectedGame || (!sessions.length && !message)) ? "" : !sessions.length ? `<hr>${messageHTML}` : `
      <hr>
      ${monthHTML}
      <div class="gm-field">${sessionSelectHTML("Session to reassign")}
      </div>
      <div class="gm-action-row">
        <div class="gm-field">
          <label>Reassign to player</label>
          <select id="gm-reassign-player">
            <option value="" ${!this._reassignToPlayerId ? "selected" : ""} disabled>Select a player…</option>
            ${gamingStatusPlayerOptionsHTML(players, this._reassignToPlayerId, escapeHTML)}
          </select>
        </div>
        <div class="gm-field">
          <label>Reassign to platform</label>
          <select id="gm-reassign-platform" ${!this._reassignToPlayerId ? "disabled" : ""}>
            <option value="" ${!this._reassignToPlatform ? "selected" : ""} disabled>${this._reassignToPlayerId ? "Select a platform…" : "Pick a player first"}</option>
            ${reassignPlatformOptions}
          </select>
        </div>
        <button id="gm-reassign-btn" ${reassignEnabled ? "" : "disabled"}>Reassign</button>
      </div>`;

    // Add Session is independent of an existing game selection -- available
    // as soon as a specific platform (not "All Platforms") is picked above,
    // since a new session must go to exactly one sensor.
    const addNowLocal = gamingStatusNowLocalDateTimeString();
    const addNow = new Date();
    const addStartDate = this._addStartTime ? new Date(this._addStartTime) : null;
    const addEndDate = this._addEndTime ? new Date(this._addEndTime) : null;
    const addFutureError = !!((addStartDate && !isNaN(addStartDate.getTime()) && addStartDate > addNow) || (addEndDate && !isNaN(addEndDate.getTime()) && addEndDate > addNow));
    const addDurationValid = !!(addStartDate && addEndDate && !isNaN(addStartDate.getTime()) && !isNaN(addEndDate.getTime()) && addEndDate > addStartDate && !addFutureError);
    const addDurationText = addDurationValid ? this._formatDuration((addEndDate - addStartDate) / 1000) : "";
    const addSessionEnabled = !this._busy && !!(this._selectedPlayerId && this._selectedPlatform && (this._addGame || "").trim() && addDurationValid);

    const addSessionHTML = (this._selectedAction !== "add" || !this._selectedPlayerId || !this._selectedPlatform) ? "" : `
      <hr>
      <div class="gm-field">
        <label>Add Session — Game Title</label>
        <input type="text" id="gm-add-game" placeholder="Game title" value="${escapeHTML(this._addGame || "")}">
      </div>
      <div class="gm-action-row">
        <div class="gm-field">
          <label>Start time</label>
          <input type="datetime-local" id="gm-add-start" max="${addNowLocal}" value="${escapeHTML(this._addStartTime || "")}">
        </div>
        <div class="gm-field">
          <label>End time</label>
          <input type="datetime-local" id="gm-add-end" max="${addNowLocal}" value="${escapeHTML(this._addEndTime || "")}">
        </div>
      </div>
      <div id="gm-add-duration" style="font-size: 12px; color: var(--secondary-text-color); margin-bottom: 10px;">${addFutureError ? `<span style="color: var(--error-color, #db4437);">Start/end time cannot be in the future.</span>` : (addDurationText ? `Duration: ${addDurationText}` : "")}</div>
      <div class="gm-action-row">
        <div class="gm-field"></div>
        <button id="gm-add-session-btn" ${addSessionEnabled ? "" : "disabled"}>Add Session</button>
      </div>`;

    const oldList = this.shadowRoot.querySelector(".gm-sessions");
    const scrolled = oldList && this._listKey === listKey ? oldList.scrollTop : 0;
    this._listKey = listKey;

    this._bodyEl.innerHTML = `
      ${actionFieldHTML}
      ${playerFieldHTML}
      <div class="gm-field">
        <label>Platform</label>
        <select id="gm-platform">
          <option value="" ${!this._selectedPlatform ? "selected" : ""}>All Platforms</option>
          ${platformOptions}
        </select>
      </div>
      ${gameFieldHTML}
      ${renameHTML}
      ${deleteHTML}
      ${reassignHTML}
      ${addSessionHTML}
      <div id="gm-status" class="gm-status" style="display: none;"></div>
    `;
    this._statusEl = this.shadowRoot.getElementById("gm-status");
    this._renderStatus();
    const newList = this.shadowRoot.querySelector(".gm-sessions");
    if (newList) newList.scrollTop = scrolled;

    const actionSelect = this.shadowRoot.getElementById("gm-action");
    if (actionSelect) {
      actionSelect.addEventListener("change", (ev) => {
        this._selectedAction = ev.target.value;
        this._newName = "";
        this._chosen = new Set();
        this._reassignToPlayerId = "";
        this._reassignToPlatform = "";
        this._addGame = "";
        this._addStartTime = "";
        this._addEndTime = "";
        this._loadSessions();
        this.render();
      });
    }

    const playerSelect = this.shadowRoot.getElementById("gm-player");
    if (playerSelect) {
      playerSelect.addEventListener("change", (ev) => {
        this._selectedPlayerId = ev.target.value;
        this._selectedGame = "";
        this._chosen = new Set();
        this._newName = "";
        this._addGame = "";
        this._addStartTime = "";
        this._addEndTime = "";
        this._reassignToPlayerId = "";
        this._reassignToPlatform = "";
        this._resolveTarget();
        this._loadSaved();
        this.render();
      });
    }

    this.shadowRoot.getElementById("gm-platform").addEventListener("change", (ev) => {
      this._selectedPlatform = ev.target.value;
      this._selectedGame = "";
      this._chosen = new Set();
      this._newName = "";
      this._addGame = "";
      this._addStartTime = "";
      this._addEndTime = "";
      this._reassignToPlayerId = "";
      this._reassignToPlatform = "";
      this._resolveTarget();
      this.render();
    });

    const gameSelect = this.shadowRoot.getElementById("gm-game");
    if (gameSelect) {
      gameSelect.addEventListener("change", (ev) => {
        this._selectedGame = ev.target.value;
        this._chosen = new Set();
        this._newName = "";
        this._reassignToPlayerId = "";
        this._reassignToPlatform = "";
        this._month = "";
        this._loadSessions();
        this.render();
      });
    }

    const monthSelect = this.shadowRoot.getElementById("gm-month");
    if (monthSelect) {
      monthSelect.addEventListener("change", (ev) => {
        this._month = ev.target.value;
        this._chosen = new Set();
        this.render();
      });
    }

    const newNameInput = this.shadowRoot.getElementById("gm-new-name");
    if (newNameInput) {
      newNameInput.addEventListener("input", (ev) => {
        this._newName = ev.target.value;
        const trimmed = this._newName.trim();
        // Exact (case-sensitive) comparison -- see the matching renameEnabled
        // computation in render() for why a case-only fix (e.g. "Skull And
        // Bones" -> "Skull and Bones") must be allowed through, not just an
        // identical no-op rename.
        const enabled = !this._busy && !!(this._selectedGame && trimmed && trimmed !== this._selectedGame);
        this.shadowRoot.getElementById("gm-rename-btn").disabled = !enabled;
      });
    }

    const renameBtn = this.shadowRoot.getElementById("gm-rename-btn");
    if (renameBtn) renameBtn.addEventListener("click", () => this._handleRename());
    const deleteBtn = this.shadowRoot.getElementById("gm-delete-btn");
    if (deleteBtn) deleteBtn.addEventListener("click", () => this._handleDelete());

    // Shared by both Delete's and Reassign's session picker -- only one of
    // the two is ever actually in the DOM at a time (they're mutually
    // exclusive action tabs), so each button lookup is guarded individually
    // rather than assumed to exist.
    const deleteSessionBtn = this.shadowRoot.getElementById("gm-delete-session-btn");
    const selectAll = this.shadowRoot.getElementById("gm-select-all");
    // Without drawing again, which would move the list and lose the focus.
    const showChosen = () => {
      const count = this._chosen.size;
      if (deleteSessionBtn) {
        deleteSessionBtn.disabled = !count || !!this._busy;
        deleteSessionBtn.textContent = this._busy === "sessions" ? "Deleting…" : count > 1 ? `Delete ${count} Sessions` : "Delete Session";
      }
      if (selectAll) {
        selectAll.checked = count === sessions.length;
        selectAll.indeterminate = count > 0 && count < sessions.length;
      }
      const reassignBtn = this.shadowRoot.getElementById("gm-reassign-btn");
      if (reassignBtn) reassignBtn.disabled = !!this._busy || !(count && this._reassignToPlayerId && this._reassignToPlatform);
    };
    showChosen();
    const sessionSelect = this.shadowRoot.getElementById("gm-session");
    if (sessionSelect) {
      sessionSelect.addEventListener("change", (ev) => {
        this._chosen = new Set([ev.target.value]);
        showChosen();
      });
    }
    if (newList) {
      newList.addEventListener("change", (ev) => {
        if (ev.target.checked) this._chosen.add(ev.target.value);
        else this._chosen.delete(ev.target.value);
        showChosen();
      });
      selectAll.addEventListener("change", () => {
        this._chosen = new Set(selectAll.checked ? listedIds : []);
        for (const box of newList.querySelectorAll("input")) box.checked = selectAll.checked;
        showChosen();
      });
    }
    if (deleteSessionBtn) deleteSessionBtn.addEventListener("click", () => this._handleDeleteSessions());

    const reassignPlayerSelect = this.shadowRoot.getElementById("gm-reassign-player");
    if (reassignPlayerSelect) {
      reassignPlayerSelect.addEventListener("change", (ev) => {
        this._reassignToPlayerId = ev.target.value;
        this._reassignToPlatform = "";
        this.render();
      });
    }
    const reassignPlatformSelect = this.shadowRoot.getElementById("gm-reassign-platform");
    if (reassignPlatformSelect) {
      reassignPlatformSelect.addEventListener("change", (ev) => {
        this._reassignToPlatform = ev.target.value;
        const reassignBtn = this.shadowRoot.getElementById("gm-reassign-btn");
        if (reassignBtn) reassignBtn.disabled = !!this._busy || !(this._chosen.size && this._reassignToPlayerId && this._reassignToPlatform);
      });
    }
    const reassignBtn = this.shadowRoot.getElementById("gm-reassign-btn");
    if (reassignBtn) reassignBtn.addEventListener("click", () => this._handleReassignSession());

    const addGameInput = this.shadowRoot.getElementById("gm-add-game");
    const addStartInput = this.shadowRoot.getElementById("gm-add-start");
    const addEndInput = this.shadowRoot.getElementById("gm-add-end");
    const updateAddSessionState = () => {
      const addSessionBtn = this.shadowRoot.getElementById("gm-add-session-btn");
      if (!addSessionBtn) return;
      const s = addStartInput && addStartInput.value ? new Date(addStartInput.value) : null;
      const e = addEndInput && addEndInput.value ? new Date(addEndInput.value) : null;
      const durationValid = !!(s && e && !isNaN(s.getTime()) && !isNaN(e.getTime()) && e > s);
      const durationEl = this.shadowRoot.getElementById("gm-add-duration");
      if (durationEl) durationEl.textContent = durationValid ? `Duration: ${this._formatDuration((e - s) / 1000)}` : "";
      addSessionBtn.disabled = !!this._busy || !(this._selectedPlayerId && this._selectedPlatform && (this._addGame || "").trim() && durationValid);
    };
    if (addGameInput) {
      addGameInput.addEventListener("input", (ev) => {
        this._addGame = ev.target.value;
        updateAddSessionState();
      });
    }
    if (addStartInput) {
      addStartInput.addEventListener("input", (ev) => {
        this._addStartTime = ev.target.value;
        updateAddSessionState();
      });
    }
    if (addEndInput) {
      addEndInput.addEventListener("input", (ev) => {
        this._addEndTime = ev.target.value;
        updateAddSessionState();
      });
    }
    const addSessionBtn = this.shadowRoot.getElementById("gm-add-session-btn");
    if (addSessionBtn) addSessionBtn.addEventListener("click", () => this._handleAddSession());
  }

  getCardSize() {
    return 4;
  }
}

class GamingStatusGameManagementEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    if (this._config && this.shadowRoot.firstChild && JSON.stringify(this._config) === JSON.stringify(config)) {
      this._config = config;
      return;
    }
    this._config = config;
    this.render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const mode = this._config.mode || "all";
    const playerEntities = gamingStatusGetOwnPlayerEntities(this._hass);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const effectiveSingleEntity = gamingStatusEffectiveSingleEntity(this._config, playerEntities);
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, effectiveSingleEntity, (s) => this._esc(s));

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Player Filter</div>
          <div class="helper-text">"All Players" shows a player picker on the card itself. "Single Player" pins the card to one player.</div>
          <select id="mode">
            <option value="all" ${mode === "all" ? "selected" : ""}>All Players (picker on card)</option>
            <option value="single" ${mode === "single" ? "selected" : ""}>Single Player</option>
          </select>
        </div>
        ${mode === "single" ? `
        <div>
          <div class="section-title">Select Player</div>
          <select id="single_entity">
            <option value="" disabled ${!effectiveSingleEntity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>` : ""}
      </div>
    `;

    const fireChanged = () => {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    };

    this.shadowRoot.getElementById("title").addEventListener("change", (ev) => {
      this._config = { ...this._config, title: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("mode").addEventListener("change", (ev) => {
      this._config = { ...this._config, mode: ev.target.value };
      fireChanged();
      this.render();
    });

    const singleEntity = this.shadowRoot.getElementById("single_entity");
    if (singleEntity) {
      singleEntity.addEventListener("change", (ev) => {
        this._config = { ...this._config, single_entity: ev.target.value };
        fireChanged();
      });
    }
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
}

// ====================================================================
// CARD 10: GAMING STATUS - PLAYSTATION TROPHIES
// ====================================================================

class GamingStatusPlaystationTrophiesCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-playstation-trophies-editor");
  }

  static getStubConfig() {
    return {
      title: "",
      single_entity: "",
      background: "none",
      show_total: true,
      show_labels: true,
      show_active_game: false,
      show_game_title: true,
      show_active_artwork: false,
      image_style: "official",
    };
  }

  setConfig(config) {
    this.config = {
      ...config,
      // No all/single/selected mode on this card (it's always exactly one
      // player) -- "single" is set purely so the shared
      // gamingStatusDefaultSingleEntity helper (which gates on config.mode
      // === "single") works unchanged in the editor.
      mode: "single",
      title: config.title || "",
      single_entity: config.single_entity || "",
      background: ["black", "white"].includes(config.background) ? config.background : "none",
      show_total: config.show_total !== false,
      show_labels: config.show_labels !== false,
      show_active_game: config.show_active_game === true,
      show_game_title: config.show_game_title !== false,
      show_active_artwork: config.show_active_artwork === true,
      image_style: config.image_style === "icons" ? "icons" : "official",
    };
    this._lastHash = null;
    this._lastCheapFingerprint = "";
  }

  _resolvePlayerId(hass) {
    let playerId = this.config.single_entity;
    if (!playerId || !hass.states[playerId]) {
      // Only scan/sort every player entity in Home Assistant when there's
      // no already-valid selection to fall back on -- the common case
      // (a configured, still-existing player) never needs this list.
      const players = gamingStatusGetPlayerEntities(hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
      playerId = players.length ? players[0].id : "";
    }
    return playerId;
  }

  // Derives sensor.gaming_status_<owner>_library_playstation from the
  // selected player's base ("_master") entity id -- same suffix-replace
  // technique GamingStatusGameManagementCard._resolveTarget already uses.
  // Returns "" if that library sensor doesn't exist (Full Game Library Scan
  // not enabled for PlayStation on this player).
  _resolveTargetEntityId(hass, playerId) {
    if (!playerId) return "";
    const libraryEntityId = playerId.replace(/_master$/, "_library_playstation");
    return hass.states[libraryEntityId] ? libraryEntityId : "";
  }

  // Resolves the title of whatever PlayStation game this player is
  // CURRENTLY playing, via the real-time sensor.gaming_status_<owner>_
  // playstation entity -- its state IS the current game name when active
  // (same offline/unavailable/unknown/idle check the List card already
  // uses elsewhere in this bundle). Distinct from the library-scanned
  // lifetime totals _resolveTargetEntityId reads. Returns "" if this
  // player isn't currently playing anything on PlayStation.
  _resolveActiveGameTitle(hass, playerId) {
    if (!playerId) return "";
    const psState = hass.states[playerId.replace(/_master$/, "_playstation")];
    if (!psState) return "";
    const state = String(psState.state || "");
    return ["offline", "unavailable", "unknown", "idle"].includes(state.toLowerCase()) ? "" : state;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    const playerId = this._resolvePlayerId(hass);
    const targetEntityId = this._resolveTargetEntityId(hass, playerId);
    const stateObj = targetEntityId ? hass.states[targetEntityId] : null;
    const activeTitle = this.config.show_active_game
      ? this._resolveActiveGameTitle(hass, playerId)
      : "";

    // Cheap pre-check before ever scanning the (potentially large,
    // uncapped) games array below via .find() -- everything the eventual
    // activeGame result can depend on (which library entity, its
    // last_updated, and the live active-game title) is already captured
    // here, cheaply.
    const cheapFingerprint = [
      targetEntityId,
      stateObj ? stateObj.last_updated : "",
      activeTitle,
      this.config.background,
      this.config.title,
      this.config.show_total,
      this.config.show_labels,
      this.config.show_active_game,
      this.config.show_game_title,
      this.config.show_active_artwork,
      this.config.image_style,
    ].join("|");
    if (this._lastCheapFingerprint === cheapFingerprint) return;
    this._lastCheapFingerprint = cheapFingerprint;

    // "Show Active Game Trophies" swaps the displayed tier counts to just
    // the currently-played game's own trophies_earned/trophies_total
    // (from this same library sensor's `games` list) -- falls back to the
    // full-library aggregate below (activeGame left null) whenever no
    // PlayStation game is currently active, or the active game isn't in
    // the scanned list yet (e.g. a brand new title not yet resolved by a
    // library scan).
    let activeGame = null;
    if (this.config.show_active_game && stateObj && activeTitle) {
      const normalized = activeTitle.trim().toLowerCase();
      const games = stateObj.attributes.games || [];
      activeGame = games.find(g =>
        (g.platform || "").toLowerCase() === "playstation" && (g.title || "").trim().toLowerCase() === normalized
      ) || null;
    }

    const hash = [
      targetEntityId,
      stateObj ? stateObj.last_updated : "",
      this.config.background,
      this.config.title,
      this.config.show_total,
      this.config.show_labels,
      this.config.show_active_game,
      this.config.show_game_title,
      this.config.show_active_artwork,
      activeGame ? activeGame.title : "",
      activeGame ? activeGame.console : "",
      activeGame ? activeGame.game_hero_art : "",
      activeGame ? JSON.stringify(activeGame.trophies_earned) : "",
      this.config.image_style,
    ].join("|");

    if (this._lastHash === hash) return;
    this._lastHash = hash;

    this.render(stateObj, activeGame);
  }

  render(stateObj, activeGame) {
    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <style>
          :host { display: block; }
          ha-card { position: relative; overflow: hidden; padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); box-sizing: border-box; }
          #pt-bg { position: absolute; inset: 0; background-size: cover; background-position: center; filter: blur(6px) brightness(0.5); transform: scale(1.1); z-index: 0; display: none; }
          #pt-content { position: relative; z-index: 1; }
          #pt-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }
          #pt-subtitle { font-size: 13px; color: var(--secondary-text-color); padding-top: 12px; text-align: center; display: none; }
          .pt-row { display: flex; justify-content: space-around; gap: 8px; border-radius: 4px; padding: 14px 0; }
          .pt-cell { display: flex; flex-direction: column; align-items: center; gap: 6px; flex: 1; }
          .pt-icon-wrap { position: relative; width: 56px; height: 56px; }
          .pt-icon-wrap ha-icon { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); }
          .pt-icon-wrap img { position: relative; z-index: 1; width: 100%; height: 100%; object-fit: contain; }
          .pt-tier-label { font-size: 12px; color: var(--secondary-text-color); text-transform: uppercase; letter-spacing: 0.03em; }
          .pt-count { font-size: 20px; font-weight: 700; color: var(--primary-text-color); }
          .pt-total { font-size: 11px; color: var(--secondary-text-color); }
          .pt-empty { padding: 20px; color: var(--secondary-text-color); font-style: italic; }
        </style>
        <ha-card>
          <div id="pt-bg"></div>
          <div id="pt-content">
            <div id="pt-title"></div>
            <div id="pt-body"></div>
            <div id="pt-subtitle"></div>
          </div>
        </ha-card>
      `;
      this._bgEl = this.shadowRoot.getElementById("pt-bg");
      this._titleEl = this.shadowRoot.getElementById("pt-title");
      this._subtitleEl = this.shadowRoot.getElementById("pt-subtitle");
      this._bodyEl = this.shadowRoot.getElementById("pt-body");
      this.content = this._bodyEl;
    }

    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    if (!stateObj) {
      this._bgEl.style.display = "none";
      this._subtitleEl.style.display = "none";
      this._bodyEl.innerHTML = `<div class="pt-empty">PlayStation Trophy totals require Full Game Library Scan to be enabled for PlayStation.</div>`;
      return;
    }

    // Active-game mode reads its four tier counts from the matched game's
    // own trophies_earned/trophies_total (per-tier objects) instead of
    // this sensor's own aggregate trophies_<tier>/trophies_<tier>_total
    // attributes (lifetime totals across the whole library) -- see
    // set hass() for how/when activeGame gets resolved (and falls back to
    // null, i.e. the full-library aggregate, whenever it shouldn't apply).
    const attrs = activeGame
      ? {
          trophies_bronze: (activeGame.trophies_earned || {}).bronze,
          trophies_bronze_total: (activeGame.trophies_total || {}).bronze,
          trophies_silver: (activeGame.trophies_earned || {}).silver,
          trophies_silver_total: (activeGame.trophies_total || {}).silver,
          trophies_gold: (activeGame.trophies_earned || {}).gold,
          trophies_gold_total: (activeGame.trophies_total || {}).gold,
          trophies_platinum: (activeGame.trophies_earned || {}).platinum,
          trophies_platinum_total: (activeGame.trophies_total || {}).platinum,
        }
      : stateObj.attributes;

    if (activeGame && this.config.show_game_title) {
      this._subtitleEl.textContent = activeGame.console ? `${activeGame.title} (${activeGame.console})` : activeGame.title;
      this._subtitleEl.style.display = "block";
    } else {
      this._subtitleEl.style.display = "none";
    }

    // Blurred, darkened hero art behind the card's whole content -- only
    // while showing a specific active game's trophies (see #pt-bg's own
    // blur/brightness filter + scale-up above, which sits behind
    // #pt-content in a separate absolutely-positioned layer so the filter
    // never blurs the actual trophy icons/text on top of it).
    if (activeGame && this.config.show_active_artwork && activeGame.game_hero_art) {
      gamingStatusSetBackground(this._bgEl, "background-image", activeGame.game_hero_art);
      this._bgEl.style.display = "block";
    } else {
      this._bgEl.style.display = "none";
    }

    const bgByMode = { none: "transparent", black: "#000", white: "#fff" };
    const cellBg = bgByMode[this.config.background] || "transparent";

    // Colors approximate PSN's own trophy tier look (no single official hex
    // exists for these) -- Bronze/Silver/Gold are the standard metal tones,
    // Platinum approximates PSN's pale "chrome" trophy rather than true
    // white/gray, which would blend into a light-theme background.
    const TIERS = [
      { key: "bronze", label: "Bronze", color: "205, 127, 50", url: GAMING_STATUS_TIERS.bronze[2] },
      { key: "silver", label: "Silver", color: "192, 192, 192", url: GAMING_STATUS_TIERS.silver[2] },
      { key: "gold", label: "Gold", color: "255, 215, 0", url: GAMING_STATUS_TIERS.gold[2] },
      { key: "platinum", label: "Platinum", color: "159, 216, 232", url: GAMING_STATUS_TIERS.platinum[2] },
    ];

    const useIconsOnly = this.config.image_style === "icons";

    this._bodyEl.innerHTML = `<div class="pt-row" style="background: ${cellBg};">` +
      TIERS.map(t => {
        const earned = attrs[`trophies_${t.key}`];
        const total = attrs[`trophies_${t.key}_total`];
        // Icons-only mode never attempts the official image at all. In
        // "official" mode, the icon starts hidden (display:none) rather
        // than sitting visibly behind the image -- these Wikia PNGs have
        // transparent backgrounds, so a same-size icon behind an
        // always-visible one would peek through the transparent parts.
        // The image's onerror handler reveals the icon (and hides itself)
        // only if the image actually fails to load.
        const imageHtml = useIconsOnly
          ? ""
          : `<img src="${t.url}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; this.previousElementSibling.style.removeProperty('display');">`;
        return `
          <div class="pt-cell">
            <div class="pt-icon-wrap">
              <ha-icon icon="mdi:trophy" style="width: 50px; height: 50px; --mdc-icon-size: 50px; color: rgb(${t.color}); ${imageHtml ? "display: none;" : ""}"></ha-icon>
              ${imageHtml}
            </div>
            ${this.config.show_labels ? `<div class="pt-tier-label">${t.label}</div>` : ""}
            <div class="pt-count">${gamingStatusNum(earned)}</div>
            ${this.config.show_total ? `<div class="pt-total">of ${gamingStatusNum(total)}</div>` : ""}
          </div>`;
      }).join("") +
      `</div>`;
  }
}

class GamingStatusPlaystationTrophiesEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    if (this._config && this.shadowRoot.firstChild && JSON.stringify(this._config) === JSON.stringify(config)) {
      this._config = config;
      return;
    }
    this._config = config;
    this.render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const effectiveSingleEntity = gamingStatusEffectiveSingleEntity(this._config, playerEntities);
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, effectiveSingleEntity, (s) => this._esc(s));

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        .radio-group, .checkbox-group { display: flex; flex-direction: column; gap: 10px; }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-top: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Player</div>
          <select id="single_entity">
            <option value="" disabled ${!effectiveSingleEntity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Background</div>
          <div class="radio-group">
            <label><input type="radio" name="background" data-field="background" value="none" ${this._config.background !== "black" && this._config.background !== "white" ? "checked" : ""}> None (Transparent)</label>
            <label><input type="radio" name="background" data-field="background" value="black" ${this._config.background === "black" ? "checked" : ""}> Black</label>
            <label><input type="radio" name="background" data-field="background" value="white" ${this._config.background === "white" ? "checked" : ""}> White</label>
          </div>
        </div>
        <hr>
        <div>
          <div class="section-title">Display</div>
          <div class="checkbox-group">
            <label><input type="checkbox" data-field="show_labels" ${this._config.show_labels !== false ? "checked" : ""}> Show Tier Labels</label>
            <label><input type="checkbox" data-field="show_total" ${this._config.show_total !== false ? "checked" : ""}> Show Total Available</label>
            <label><input type="checkbox" data-field="show_active_game" ${this._config.show_active_game === true ? "checked" : ""}> Show Active Game Trophies</label>
            ${this._config.show_active_game === true ? `
            <label><input type="checkbox" data-field="show_game_title" ${this._config.show_game_title !== false ? "checked" : ""}> Show Game Title</label>
            <label><input type="checkbox" data-field="show_active_artwork" ${this._config.show_active_artwork === true ? "checked" : ""}> Show Active Game Artwork</label>` : ""}
          </div>
          <div class="helper-text">When checked, shows trophies for the PlayStation game this player is currently playing instead of their full library totals. Falls back to the full library whenever no PlayStation game is currently active.</div>
        </div>
        <hr>
        <div>
          <div class="section-title">Trophy Images</div>
          <div class="radio-group">
            <label><input type="radio" name="image_style" data-field="image_style" value="official" ${this._config.image_style !== "icons" ? "checked" : ""}> Official Trophy Images</label>
            <label><input type="radio" name="image_style" data-field="image_style" value="icons" ${this._config.image_style === "icons" ? "checked" : ""}> Icons Only</label>
          </div>
        </div>
      </div>
    `;

    const fireChanged = () => {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    };

    this.shadowRoot.getElementById("title").addEventListener("change", (ev) => {
      this._config = { ...this._config, title: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("single_entity").addEventListener("change", (ev) => {
      this._config = { ...this._config, single_entity: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.querySelectorAll('input[name="background"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, background: ev.target.value };
        fireChanged();
      });
    });

    this.shadowRoot.querySelectorAll('input[name="image_style"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, image_style: ev.target.value };
        fireChanged();
      });
    });

    this.shadowRoot.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.addEventListener("change", (ev) => {
        const field = ev.target.dataset.field;
        this._config = { ...this._config, [field]: ev.target.checked };
        fireChanged();
        // "Show Game Title" only applies (and is only shown) when Show
        // Active Game Trophies is on -- re-render so it appears/
        // disappears immediately rather than on some unrelated change.
        if (field === "show_active_game") this.render();
      });
    });
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
}

// ====================================================================
// CARD 11: GAMING STATUS - COMPLETION TRACKER
// ====================================================================
// Merges the former 100% Completion and Near Completion cards into one --
// both read the same games list from sensor.gaming_status_<owner>_
// library_summary and use the same platform-checkbox model (aggregating
// multiple platforms at once), differing only in which games they keep
// (percent >= 100 vs < 100) and how they're displayed. Filter picks which
// set of games; Display Mode picks Grid/Slideshow (100% Completion's
// artwork-based views) or Ranked List (Near Completion's bar-row view).

class GamingStatusCompletionTrackerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    if (this._slides) this._slides.start();
  }

  disconnectedCallback() {
    if (this._slides) this._slides.stop();
  }

  static getConfigElement() {
    return document.createElement("gaming-status-completion-tracker-editor");
  }

  static getStubConfig() {
    return {
      title: "",
      single_entity: "",
      show_platform_steam: true,
      show_platform_xbox: true,
      show_platform_playstation: true,
      filter: "complete",
      exclude_playstation_no_platinum: false,
      exclude_inactive_months: 0,
      max_games: 12,
      display_mode: "grid",
      grid_columns: 3,
      grid_max_rows: 3,
      time_per_slide: 5,
      transition_time: 1,
      artwork_mode: "cover",
      scroll_after: 10,
      color_palette: "platform",
      custom_colors: "",
    };
  }

  setConfig(config) {
    const filter = config.filter === "near" ? "near" : "complete";
    // Ranked List isn't offered for 100% Complete -- reset to Grid if a
    // saved config had it selected and the user then switches filters.
    let displayMode = ["slideshow", "list"].includes(config.display_mode) ? config.display_mode : "grid";
    if (filter === "complete" && displayMode === "list") {
      displayMode = "grid";
    }
    let artworkMode = ["cover", "hero", "logo", "icon"].includes(config.artwork_mode) ? config.artwork_mode : "cover";
    // Logo/Icon are excluded from Slideshow -- their transparent backgrounds
    // can look broken crossfading over whatever the card's own background
    // is, in a way that's less noticeable in a static grid cell. Reset to
    // Cover if a saved config had one of these selected under Grid and the
    // user then switches to Slideshow.
    if (displayMode === "slideshow" && (artworkMode === "logo" || artworkMode === "icon")) {
      artworkMode = "cover";
    }
    this.config = {
      ...config,
      mode: "single", // see GamingStatusPlaystationTrophiesCard.setConfig for why
      title: config.title || "",
      single_entity: config.single_entity || "",
      show_platform_steam: config.show_platform_steam !== false,
      show_platform_xbox: config.show_platform_xbox !== false,
      show_platform_playstation: config.show_platform_playstation !== false,
      show_platform_epic: config.show_platform_epic !== false,
      show_platform_ubisoft: config.show_platform_ubisoft !== false,
      show_platform_gog: config.show_platform_gog !== false,
      filter,
      exclude_playstation_no_platinum: config.exclude_playstation_no_platinum === true,
      // 0 = off (default -- no existing config should suddenly start hiding
      // games). 1-12 = exclude anything with no recorded activity in that
      // many months. Only meaningful for the "near" filter.
      exclude_inactive_months: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(parseInt(config.exclude_inactive_months))
        ? parseInt(config.exclude_inactive_months) : 0,
      max_games: config.max_games !== undefined ? Math.min(50, Math.max(1, parseInt(config.max_games) || 12)) : 12,
      display_mode: displayMode,
      grid_columns: [1, 2, 3, 4].includes(parseInt(config.grid_columns)) ? parseInt(config.grid_columns) : 3,
      grid_max_rows: config.grid_max_rows !== undefined ? Math.max(1, parseInt(config.grid_max_rows) || 3) : 3,
      // Positive only: the slideshow can't use a negative value.
      time_per_slide: parseFloat(config.time_per_slide) > 0 ? parseFloat(config.time_per_slide) : 5,
      transition_time: config.transition_time !== undefined ? Math.max(0, parseFloat(config.transition_time) || 1) : 1,
      artwork_mode: artworkMode,
      scroll_after: config.scroll_after !== undefined ? Math.max(1, parseInt(config.scroll_after) || 10) : 10,
      // "platform" (per-game platform tint, not an index-cycled array) is
      // this card's own default for Ranked List -- deliberately NOT routed
      // through gamingStatusNormalizePalette, which would default to
      // "vivid" instead. Unused entirely by Grid/Slideshow.
      color_palette: config.color_palette || "platform",
      custom_colors: config.custom_colors || "",
    };
    this._lastHash = null;
    this._lastCheapFingerprint = "";
  }

  // Per-artwork-mode fixed box heights so `object-fit: contain` never has to
  // clip -- hero/logo/icon are landscape/square/irregular, so a shorter box
  // suits them better than a tall portrait default. Grid uses these
  // directly; slideshow scales them up since it's the card's sole content
  // there, not one cell among several. Cover is deliberately absent from
  // both maps: it uses an aspect-ratio-preserving box instead of a fixed
  // height (see _renderGrid/_renderSlideshow), so its art always spans the
  // full available width without letterboxing, the same as Hero already
  // does at these fixed sizes.
  static ARTWORK_HEIGHTS = { hero: 120, logo: 100, icon: 120 };
  static ARTWORK_HEIGHTS_SLIDESHOW = { hero: 200, logo: 160, icon: 200 };
  // 2:3 portrait, the common aspect for cover/poster art -- used as a
  // padding-top percentage so cover's box height is always exactly 150% of
  // its own width, regardless of the card's actual rendered width.
  static COVER_ASPECT_PERCENT = 150;

  _artFor(g) {
    const fieldByMode = { cover: "game_cover_art", hero: "game_hero_art", logo: "game_logo_art", icon: "game_icon_art" };
    const primary = g[fieldByMode[this.config.artwork_mode]];
    return primary || g.game_cover_art || g.game_hero_art || "";
  }

  // Derives sensor.gaming_status_<owner>_library_summary -- same technique
  // as GamingStatusPlaystationTrophiesCard, different target sensor.
  _resolveTargetEntityId(hass) {
    let playerId = this.config.single_entity;
    if (!playerId || !hass.states[playerId]) {
      // Only scan/sort every player entity in Home Assistant when there's
      // no already-valid selection to fall back on -- the common case
      // (a configured, still-existing player) never needs this list.
      const players = gamingStatusGetPlayerEntities(hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
      playerId = players.length ? players[0].id : "";
    }
    if (!playerId) return "";
    const libraryEntityId = playerId.replace(/_master$/, "_library_summary");
    return hass.states[libraryEntityId] ? libraryEntityId : "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    const targetEntityId = this._resolveTargetEntityId(hass);
    this._playerId = targetEntityId.replace(/_library_summary$/, "_master");

    // Cheap pre-check before ever touching the (potentially large) games
    // array below -- last_updated changes whenever this entity's state OR
    // attributes change, so this alone rules out the common case (some
    // unrelated entity elsewhere in Home Assistant triggered this hass()
    // call) without doing a full per-game filter+map+join every single time.
    const cheapFingerprint = [
      gamingStatusLibraryFingerprint(hass, targetEntityId),
      this.config.filter,
      this.config.max_games,
      this.config.display_mode,
      this.config.grid_columns,
      this.config.grid_max_rows,
      this.config.time_per_slide,
      this.config.transition_time,
      this.config.artwork_mode,
      this.config.scroll_after,
      this.config.exclude_inactive_months,
      this.config.exclude_playstation_no_platinum,
      this.config.color_palette,
      this.config.custom_colors,
      this.config.show_platform_steam,
      this.config.show_platform_xbox,
      this.config.show_platform_playstation,
      this.config.show_platform_epic,
      this.config.show_platform_ubisoft,
      this.config.show_platform_gog,
    ].join("|");
    if (this._lastCheapFingerprint === cheapFingerprint) return;
    this._lastCheapFingerprint = cheapFingerprint;

    const games = gamingStatusLibraryGames(hass, targetEntityId);
    // Hash exactly what render() will show (title, platform, console,
    // percent, art), so late-arriving artwork or a console change re-renders
    // too -- not just a percent or title change.
    const rows = games === null ? null : this.processData(games);

    const hash = [
      targetEntityId,
      JSON.stringify(rows),
      this.config.filter,
      this.config.max_games,
      this.config.display_mode,
      this.config.grid_columns,
      this.config.grid_max_rows,
      this.config.time_per_slide,
      this.config.transition_time,
      this.config.artwork_mode,
      this.config.scroll_after,
      this.config.exclude_inactive_months,
      this.config.exclude_playstation_no_platinum,
      this.config.color_palette,
      this.config.custom_colors,
      [this.config.show_platform_steam, this.config.show_platform_xbox, this.config.show_platform_playstation].join(","),
    ].join("|");

    if (this._lastHash === hash) return;
    this._lastHash = hash;

    this.render(rows);
  }

  // Unified row shape covers every display mode at once (art for
  // Grid/Slideshow, percent/console for Ranked List) -- cheaper than
  // branching processData itself, and each render method just reads
  // whichever fields it needs.
  processData(games) {
    const isComplete = this.config.filter !== "near";
    let filtered = games
      // A game with achievement data confirmed unavailable (a restricted
      // Steam family-shared account -- see the backend's is_confirmed_owner
      // gate) has percent === null, not a real 0 -- it can't honestly be
      // called either "complete" or "near complete," so it's excluded
      // entirely rather than showing as a misleading 0%-complete entry.
      .filter(g => g.percent != null)
      .filter(g => isComplete ? g.percent >= 100 : g.percent < 100)
      .filter(g => this.config[`show_platform_${(g.platform || "").toLowerCase()}`] !== false);

    if (isComplete) {
      filtered = filtered.filter(g => {
        if (!this.config.exclude_playstation_no_platinum) return true;
        if ((g.platform || "").toLowerCase() !== "playstation") return true;
        return ((g.trophies_total || {}).platinum || 0) > 0;
      });
    } else if (this.config.exclude_inactive_months > 0) {
      // _activity_ts is Xbox's last-played timestamp, PSN's last-trophy-
      // earned timestamp, or Steam's last-achievement-earned timestamp (see
      // library_scan.py) -- for PSN/Steam specifically this is "last
      // achievement/trophy earned," not "last played," so a game someone is
      // actively stuck on without progress could still get excluded here --
      // a known, accepted tradeoff of using the only recency signal
      // actually available. A game with no _activity_ts at all (never
      // resolved yet, or genuinely zero achievements ever earned) is left
      // in rather than excluded, since there's no data to judge staleness
      // from.
      const cutoff = Date.now() - this.config.exclude_inactive_months * 30 * 24 * 60 * 60 * 1000;
      filtered = filtered.filter(g => {
        if (!g._activity_ts) return true;
        const ts = Date.parse(g._activity_ts);
        return isNaN(ts) || ts >= cutoff;
      });
    }

    const sorted = isComplete
      ? filtered.sort((a, b) => (a.title || "").localeCompare(b.title || ""))
      : filtered.sort((a, b) => (b.percent || 0) - (a.percent || 0));

    return sorted.slice(0, this.config.max_games).map(g => ({
      title: g.title || "Unknown",
      platform: g.platform || "",
      console: g.console || "",
      percent: g.percent || 0,
      art: this._artFor(g),
    }));
  }

  _ensureShell() {
    if (this.content) return;
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card { padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); box-sizing: border-box; overflow: hidden; }
        #ct-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }
        .ct-empty { padding: 20px; color: var(--secondary-text-color); font-style: italic; }
        .ct-grid { display: grid; gap: 8px; }
        .ct-grid.scrollable { overflow-y: auto; }
        .ct-cell { display: flex; border-radius: 4px; overflow: hidden; background: var(--secondary-background-color, rgba(120, 120, 120, 0.08)); }
        .ct-cell img { width: 100%; object-fit: contain; display: block; }
        .ct-slideshow { position: relative; width: 100%; border-radius: 4px; overflow: hidden; background-size: contain; background-repeat: no-repeat; background-position: center; }
        .ct-slide { position: absolute; top: 0; left: 0; width: 100%; height: 100%; opacity: 0; z-index: 1; background-size: contain; background-repeat: no-repeat; background-position: center; }
        .ct-list { display: flex; flex-direction: column; gap: 14px; margin-top: 8px; }
        .ct-list.scrollable { overflow-y: auto; }
      </style>
      <ha-card>
        <div id="ct-title"></div>
        <div id="ct-body"></div>
      </ha-card>
      <div id="ct-tooltip" style="position:fixed;pointer-events:none;background:rgba(20,20,20,0.92);color:#fff;padding:6px 10px;border-radius:4px;font-size:12px;line-height:1.5;white-space:normal;max-width:220px;display:none;z-index:9999;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>
    `;
    this._titleEl = this.shadowRoot.getElementById("ct-title");
    this._bodyEl = this.shadowRoot.getElementById("ct-body");
    this._tooltipEl = this.shadowRoot.getElementById("ct-tooltip");
    this.content = this._bodyEl;
    gamingStatusWireDetails(this, this._bodyEl);
  }

  render(games) {
    gamingStatusSetSlides(this, null);
    this._ensureShell();
    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    if (games === null) {
      this._bodyEl.innerHTML = `<div class="ct-empty">Completion Tracker requires Full Game Library Scan to be enabled for at least one platform.</div>`;
      return;
    }
    if (!games.length) {
      const msg = this.config.filter === "near" ? "No in-progress games to display." : "No games at 100% completion yet.";
      this._bodyEl.innerHTML = `<div class="ct-empty">${msg}</div>`;
      return;
    }

    if (this.config.display_mode === "slideshow") {
      this._renderSlideshow(games);
    } else if (this.config.display_mode === "list") {
      this._renderRankedList(games);
    } else {
      this._renderGrid(games);
    }
  }

  _renderGrid(games) {
    const escapeHTML = gamingStatusEscapeHTML;
    const cols = this.config.grid_columns;
    const isCover = this.config.artwork_mode === "cover";
    // Cover's real per-row height varies with the grid's actual column
    // width (full width, auto height, true aspect preserved) -- this is a
    // best-effort estimate for the scroll-cap budget only, the same
    // "typical content" assumption every other scroll-capped list in this
    // bundle already makes, not a value enforced on the rendered image.
    const rowHeight = isCover ? 180 : GamingStatusCompletionTrackerCard.ARTWORK_HEIGHTS[this.config.artwork_mode];
    const gap = 8;
    const maxRows = this.config.grid_max_rows;
    const totalRows = Math.ceil(games.length / cols);

    let gridStyle = `grid-template-columns: repeat(${cols}, 1fr);`;
    if (totalRows > maxRows) {
      gridStyle += ` max-height: ${(rowHeight * maxRows) + (gap * (maxRows - 1))}px;`;
    }

    const imgStyle = isCover ? `width: 100%; height: auto;` : `height: ${rowHeight}px;`;

    this._bodyEl.innerHTML = `<div class="ct-grid${totalRows > maxRows ? " scrollable" : ""}" style="${gridStyle}">` +
      games.map((g, i) => `
        <div class="ct-cell" data-idx="${i}" aria-label="${escapeHTML(g.title)}"${gamingStatusDetailsAttrs(this, g.title, [this._playerId])}>
          <img src="${escapeHTML(gamingStatusArtUrl(g.art))}" alt="" loading="lazy" style="${imgStyle}">
        </div>`).join("") +
      `</div>`;

    // Epic, Ubisoft, and GOG count only once they have a game here: they're
    // selected on cards saved before they had a checkbox.
    const checkedPlatformCount = [this.config.show_platform_steam, this.config.show_platform_xbox, this.config.show_platform_playstation].filter(Boolean).length
      + Object.keys(GAMING_STATUS_LIBRARY_ONLY_LABELS).filter(key => games.some(g => g.platform === key)).length;
    gamingStatusWireHtmlTooltip(this._bodyEl, this._tooltipEl, ".ct-cell", (el) => {
      const g = games[parseInt(el.getAttribute("data-idx"), 10)];
      if (!g) return "";
      // Platform rides along on the title's line -- "Game Title (Platform)"
      // -- rather than getting its own dedicated line. The specific
      // console (e.g. "PS4") always wins over the generic platform label
      // when known, and is shown regardless of how many platforms are
      // checked -- unlike the generic label (which only helps once more
      // than one platform is mixed together), a console variant needs
      // disambiguating even within a single, PlayStation-only view.
      if (g.console) {
        return `${escapeHTML(g.title)} (${escapeHTML(g.console)})`;
      }
      if (checkedPlatformCount > 1) {
        const platformLabel = GAMING_STATUS_LIBRARY_ONLY_LABELS[g.platform] || GAMING_STATUS_PLATFORM_LABELS[g.platform] || g.platform;
        return `${escapeHTML(g.title)} (${escapeHTML(platformLabel)})`;
      }
      return escapeHTML(g.title);
    });
  }

  // The same slideshow as GamingSlideshowCard, fed with the filtered game
  // list instead of "currently active" entities. No text at all here
  // (title/platform) -- a hover tooltip can't distinguish individual slides
  // in this stacked layout; artwork only.
  _renderSlideshow(games) {
    const escapeHTML = gamingStatusEscapeHTML;
    const isCover = this.config.artwork_mode === "cover";
    // Cover uses a padding-top aspect-ratio box (a real, explicit height
    // the absolutely-positioned .ct-slide children's height:100% can still
    // correctly resolve against -- percentage heights on an absolutely
    // positioned element resolve against its containing block's PADDING
    // box, which padding-top establishes here even though content height
    // is 0) instead of a fixed pixel height, so it always spans the full
    // card width with no letterboxing, same as Hero's fixed size already
    // achieves in practice for a typically-wide hero image.
    const containerStyle = isCover
      ? `padding-top: ${GamingStatusCompletionTrackerCard.COVER_ASPECT_PERCENT}%; height: 0;`
      : `height: ${GamingStatusCompletionTrackerCard.ARTWORK_HEIGHTS_SLIDESHOW[this.config.artwork_mode]}px;`;

    if (games.length === 1) {
      this._bodyEl.innerHTML = `
        <div class="ct-slideshow" style="${containerStyle} background-image: ${escapeHTML(gamingStatusCssUrl(games[0].art))};"></div>`;
      return;
    }

    this._bodyEl.innerHTML = `
      <div class="ct-slideshow" style="${containerStyle} background-image: ${escapeHTML(gamingStatusCssUrl(games[0].art))};">${'<div class="ct-slide"></div>'.repeat(games.length)}</div>`;
    const slides = [...this._bodyEl.querySelectorAll(".ct-slide")];
    // There can be 50 slides, so a slide's artwork is loaded two turns before
    // it's shown instead of all of it at once.
    const load = (index) => {
      for (let i = index; i <= index + 2; i++) {
        const slide = slides[i % slides.length];
        if (!slide.style.backgroundImage) slide.style.backgroundImage = gamingStatusCssUrl(games[i % slides.length].art);
      }
    };
    gamingStatusSetSlides(this, slides, this.config.time_per_slide, this.config.transition_time, load);
  }

  // Same bar-row markup/CSS as GamingStatusLeaderboardCard's non-"longest"
  // metric branch, reused as-is rather than inventing new bar styling --
  // carried over verbatim from Near Completion.
  _renderRankedList(games) {
    const escapeHTML = gamingStatusEscapeHTML;
    const usePlatformColors = this.config.color_palette === "platform";
    const palette = usePlatformColors ? null : gamingStatusResolvePalette(this.config);

    const rowHeight = 24; // bar height; gap below matches the flex container's own 14px gap
    const gap = 14;
    const maxEntries = this.config.scroll_after;
    const needsScroll = games.length > maxEntries;
    const listStyle = needsScroll
      ? ` style="max-height: ${(rowHeight * maxEntries) + (gap * (maxEntries - 1))}px;"`
      : "";

    let html = `<div class="ct-list${needsScroll ? " scrollable" : ""}"${listStyle}>`;
    games.forEach((row, index) => {
      let color;
      if (usePlatformColors) {
        const platformLower = row.platform.toLowerCase();
        const tintKey = Object.keys(GAMING_STATUS_LIBRARY_TINTS).find(k => platformLower.includes(k));
        color = tintKey ? `rgb(${GAMING_STATUS_LIBRARY_TINTS[tintKey]})` : "var(--primary-color)";
      } else {
        color = palette[index % palette.length];
      }
      const pct = Math.max(gamingStatusNum(row.percent), 2);
      html += `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%;"${gamingStatusDetailsAttrs(this, row.title, [this._playerId])}>
          <div style="width: 140px; flex-shrink: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 14px; font-weight: 500; color: var(--primary-text-color);">
            ${escapeHTML(row.title)}
          </div>
          <div style="flex-grow: 1; height: 24px; background: var(--secondary-background-color, rgba(120,120,120,0.2)); position: relative; overflow: hidden; border-radius: 0;">
            <div style="width: ${pct}%; height: 100%; background: ${gamingStatusEscapeHTML(color)}; border-radius: 0; transition: width 0.5s ease-out;"></div>
          </div>
          <div style="min-width: 40px; flex-shrink: 0; text-align: right; font-size: 14px; font-weight: 600; color: var(--primary-text-color); white-space: nowrap;">
            ${gamingStatusNum(row.percent)}%
          </div>
        </div>
      `;
    });
    html += `</div>`;
    this._bodyEl.innerHTML = html;
  }

  getCardSize() { return 4; }
}

class GamingStatusCompletionTrackerEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    if (this._config && this.shadowRoot.firstChild && JSON.stringify(this._config) === JSON.stringify(config)) {
      this._config = config;
      return;
    }
    this._config = config;
    this.render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const effectiveSingleEntity = gamingStatusEffectiveSingleEntity(this._config, playerEntities);
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, effectiveSingleEntity, (s) => this._esc(s));
    const availablePlatforms = gamingStatusGetAvailablePlatforms(this._hass);
    const completionPlatforms = ["steam", "xbox", "playstation"].filter(key => !availablePlatforms || availablePlatforms.has(key))
      .concat(Object.keys(GAMING_STATUS_LIBRARY_ONLY_LABELS).filter(key => gamingStatusHasLibrary(this._hass, key)));
    const filter = this._config.filter === "near" ? "near" : "complete";
    // Ranked List isn't offered for 100% Complete -- fall back to Grid for
    // display purposes if a saved config had it selected under Near
    // Completion and the user then switches filters (setConfig applies the
    // same reset on the next save).
    let displayMode = ["slideshow", "list"].includes(this._config.display_mode) ? this._config.display_mode : "grid";
    if (filter === "complete" && displayMode === "list") {
      displayMode = "grid";
    }
    const showArtwork = displayMode !== "list";
    const isGridArtwork = displayMode === "grid";
    const isCustomPalette = this._config.color_palette === "custom";

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], input[type="number"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        .radio-group, .checkbox-group { display: flex; flex-direction: column; gap: 10px; }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
        .inline-apply { display: flex; gap: 8px; align-items: center; }
        .inline-apply input { flex: 1; }
        .inline-apply button { padding: 8px 14px; background: var(--primary-color); color: var(--text-primary-color, #fff); border: none; border-radius: 4px; cursor: pointer; font-size: 14px; }
        .inline-apply button:hover { opacity: 0.9; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Player</div>
          <select id="single_entity">
            <option value="" disabled ${!effectiveSingleEntity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Filter</div>
          <div class="radio-group">
            <label><input type="radio" name="filter" data-field="filter" value="complete" ${filter === "complete" ? "checked" : ""}> 100% Complete</label>
            <label><input type="radio" name="filter" data-field="filter" value="near" ${filter === "near" ? "checked" : ""}> Near Completion</label>
          </div>
        </div>
        <hr>
        <div>
          <div class="section-title">Platforms</div>
          <div class="helper-text">Only include ${filter === "near" ? "in-progress" : "100%-complete"} games from the selected platforms.</div>
          <div class="checkbox-group">
            ${completionPlatforms
              .map(key => `<label><input type="checkbox" data-field="show_platform_${key}" ${this._config[`show_platform_${key}`] !== false ? "checked" : ""}> ${GAMING_STATUS_LIBRARY_ONLY_LABELS[key] || gamingStatusPlatformEditorLabel(key)}</label>`).join("")}
          </div>
        </div>
        ${filter === "complete" && this._config.show_platform_playstation !== false ? `
        <hr>
        <div>
          <div class="section-title">PlayStation Options</div>
          <div class="checkbox-group">
            <label><input type="checkbox" data-field="exclude_playstation_no_platinum" ${this._config.exclude_playstation_no_platinum === true ? "checked" : ""}> Exclude PlayStation games without platinum trophies</label>
          </div>
          <div class="helper-text">Some PlayStation titles (e.g. Journey) have no platinum trophy at all, so 100% completion is achievable without one. Check this to only show 100%-complete PlayStation games that actually have a platinum.</div>
        </div>` : ""}
        ${filter === "near" ? `
        <hr>
        <div>
          <div class="section-title">Exclude Games Inactive For</div>
          <div class="helper-text">Based on each game's last recorded activity: Xbox uses last time played, while PlayStation and Steam use last achievement/trophy earned instead (neither API exposes a separate "last played" signal) -- so a game you're actively playing without making progress can still get excluded on those two platforms. A game with no recorded activity at all is never excluded.</div>
          <select id="exclude_inactive_months">
            <option value="0" ${parseInt(this._config.exclude_inactive_months) === 0 ? "selected" : ""}>Never (Show All)</option>
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => `<option value="${m}" ${parseInt(this._config.exclude_inactive_months) === m ? "selected" : ""}>${m} Month${m === 1 ? "" : "s"}</option>`).join("")}
          </select>
        </div>` : ""}
        <hr>
        <div>
          <div class="section-title">Max Games to Display</div>
          <div class="inline-apply">
            <input type="number" id="max_games" value="${parseInt(this._config.max_games) || 12}" min="1" max="50">
            <button type="button" id="max_games_apply">Apply</button>
          </div>
        </div>
        <hr>
        <div>
          <div class="section-title">Display Mode</div>
          <div class="radio-group">
            <label><input type="radio" name="display_mode" data-field="display_mode" value="grid" ${displayMode === "grid" ? "checked" : ""}> Grid</label>
            <label><input type="radio" name="display_mode" data-field="display_mode" value="slideshow" ${displayMode === "slideshow" ? "checked" : ""}> Slideshow</label>
            ${filter === "near" ? `<label><input type="radio" name="display_mode" data-field="display_mode" value="list" ${displayMode === "list" ? "checked" : ""}> Ranked List</label>` : ""}
          </div>
        </div>
        ${showArtwork ? `
        <hr>
        <div>
          <div class="section-title">Artwork</div>
          <select id="artwork_mode">
            <option value="cover" ${this._config.artwork_mode === "cover" ? "selected" : ""}>Cover/Grid (Vertical Portrait)</option>
            <option value="hero" ${this._config.artwork_mode === "hero" ? "selected" : ""}>Hero (Horizontal Landscape)</option>
            ${isGridArtwork ? `
            <option value="logo" ${this._config.artwork_mode === "logo" ? "selected" : ""}>Logo (Transparent Title)</option>
            <option value="icon" ${this._config.artwork_mode === "icon" ? "selected" : ""}>Icon (Small Square)</option>` : ""}
          </select>
          ${!isGridArtwork ? `<div class="helper-text">Logo and Icon aren't offered in Slideshow mode -- their transparent backgrounds can look broken crossfading over the card's own background.</div>` : ""}
        </div>` : ""}
        ${displayMode === "grid" ? `
        <hr>
        <div>
          <div class="section-title">Grid Columns</div>
          <select id="grid_columns">
            ${[1, 2, 3, 4].map(n => `<option value="${n}" ${parseInt(this._config.grid_columns) === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>
        <div>
          <div class="section-title">Rows Before Scrolling</div>
          <input type="number" id="grid_max_rows" value="${parseInt(this._config.grid_max_rows) || 3}" min="1" max="20">
        </div>` : ""}
        ${displayMode === "slideshow" ? `
        <hr>
        <div>
          <div class="section-title">Time Per Slide (Seconds)</div>
          <input type="number" id="time_per_slide" value="${this._esc(this._config.time_per_slide ?? 5)}" min="1" step="0.5">
        </div>
        <div>
          <div class="section-title">Transition Fade Time (Seconds)</div>
          <input type="number" id="transition_time" value="${this._esc(this._config.transition_time ?? 1)}" min="0.1" step="0.1">
        </div>` : ""}
        ${displayMode === "list" ? `
        <hr>
        <div>
          <div class="section-title">Scroll After (Entries)</div>
          <input type="number" id="scroll_after" value="${parseInt(this._config.scroll_after) || 10}" min="1" max="50">
        </div>
        <hr>
        <div>
          <div class="section-title">Bar Color</div>
          <select id="color_palette">
            <option value="platform" ${this._config.color_palette === "platform" ? "selected" : ""}>Platform Colors (Default)</option>
            ${gamingStatusPaletteOptionsHTML(this._config.color_palette)}
          </select>
        </div>
        ${isCustomPalette ? `
        <div>
          <div class="section-title">Custom Colors</div>
          <div class="helper-text">Comma-separated hex colors, e.g. #FFBE0B, #FB5607</div>
          <input type="text" id="custom_colors" value="${this._esc(this._config.custom_colors || "")}">
        </div>` : ""}` : ""}
      </div>
    `;

    const fireChanged = () => {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    };

    this.shadowRoot.getElementById("title").addEventListener("change", (ev) => {
      this._config = { ...this._config, title: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("single_entity").addEventListener("change", (ev) => {
      this._config = { ...this._config, single_entity: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.querySelectorAll('input[name="filter"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        const newFilter = ev.target.value;
        // Ranked List isn't offered for 100% Complete -- reset immediately
        // so the saved config doesn't end up with a Display Mode that's no
        // longer selectable through the UI.
        const needsDisplayModeReset = newFilter === "complete" && this._config.display_mode === "list";
        this._config = {
          ...this._config,
          filter: newFilter,
          display_mode: needsDisplayModeReset ? "grid" : this._config.display_mode,
        };
        fireChanged();
        this.render();
      });
    });

    this.shadowRoot.getElementById("max_games_apply").addEventListener("click", () => {
      const input = this.shadowRoot.getElementById("max_games");
      const clamped = Math.min(50, Math.max(1, parseInt(input.value) || 12));
      input.value = clamped;
      this._config = { ...this._config, max_games: clamped };
      fireChanged();
    });

    const artworkMode = this.shadowRoot.getElementById("artwork_mode");
    if (artworkMode) {
      artworkMode.addEventListener("change", (ev) => {
        this._config = { ...this._config, artwork_mode: ev.target.value };
        fireChanged();
      });
    }

    this.shadowRoot.querySelectorAll('input[name="display_mode"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        const newMode = ev.target.value;
        // Logo/Icon aren't valid under Slideshow -- reset immediately so
        // the editor's own visible state doesn't lag behind what setConfig
        // would enforce anyway on the next round-trip.
        const needsArtworkReset = newMode === "slideshow" && ["logo", "icon"].includes(this._config.artwork_mode);
        this._config = {
          ...this._config,
          display_mode: newMode,
          artwork_mode: needsArtworkReset ? "cover" : this._config.artwork_mode,
        };
        fireChanged();
        this.render();
      });
    });

    const gridColumns = this.shadowRoot.getElementById("grid_columns");
    if (gridColumns) {
      gridColumns.addEventListener("change", (ev) => {
        this._config = { ...this._config, grid_columns: parseInt(ev.target.value) };
        fireChanged();
      });
    }

    const gridMaxRows = this.shadowRoot.getElementById("grid_max_rows");
    if (gridMaxRows) {
      gridMaxRows.addEventListener("change", (ev) => {
        this._config = { ...this._config, grid_max_rows: Math.max(1, parseInt(ev.target.value) || 3) };
        fireChanged();
      });
    }

    const timePerSlide = this.shadowRoot.getElementById("time_per_slide");
    if (timePerSlide) {
      timePerSlide.addEventListener("change", (ev) => {
        this._config = { ...this._config, time_per_slide: parseFloat(ev.target.value) || 5 };
        fireChanged();
      });
    }

    const transitionTime = this.shadowRoot.getElementById("transition_time");
    if (transitionTime) {
      transitionTime.addEventListener("change", (ev) => {
        this._config = { ...this._config, transition_time: parseFloat(ev.target.value) || 1 };
        fireChanged();
      });
    }

    const scrollAfter = this.shadowRoot.getElementById("scroll_after");
    if (scrollAfter) {
      scrollAfter.addEventListener("change", (ev) => {
        this._config = { ...this._config, scroll_after: Math.max(1, parseInt(ev.target.value) || 10) };
        fireChanged();
      });
    }

    const excludeInactiveMonths = this.shadowRoot.getElementById("exclude_inactive_months");
    if (excludeInactiveMonths) {
      excludeInactiveMonths.addEventListener("change", (ev) => {
        this._config = { ...this._config, exclude_inactive_months: parseInt(ev.target.value) || 0 };
        fireChanged();
      });
    }

    const colorPalette = this.shadowRoot.getElementById("color_palette");
    if (colorPalette) {
      colorPalette.addEventListener("change", (ev) => {
        this._config = { ...this._config, color_palette: ev.target.value };
        fireChanged();
        this.render();
      });
    }

    const customColors = this.shadowRoot.getElementById("custom_colors");
    if (customColors) {
      customColors.addEventListener("change", (ev) => {
        this._config = { ...this._config, custom_colors: ev.target.value };
        fireChanged();
      });
    }

    this.shadowRoot.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.addEventListener("change", (ev) => {
        const field = ev.target.dataset.field;
        this._config = { ...this._config, [field]: ev.target.checked };
        fireChanged();
        // The PlayStation-only section above depends on this checkbox's
        // state -- re-render so it appears/disappears immediately rather
        // than waiting for some unrelated later change.
        if (field === "show_platform_playstation") this.render();
      });
    });
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
}

// ---- Backward-compatible wrappers for the pre-merge card types ----
// Same rationale as the other merges above: existing dashboards keep
// working under the old tags, hidden from the "Add Card" picker.

class GamingStatusCompletionCard extends GamingStatusCompletionTrackerCard {
  static getConfigElement() {
    return document.createElement("gaming-status-completion-editor");
  }
  setConfig(config) {
    super.setConfig({ ...config, filter: "complete" });
  }
}

class GamingStatusCompletionEditor extends GamingStatusCompletionTrackerEditor {
  setConfig(config) {
    super.setConfig({ ...config, filter: "complete" });
  }
}

class GamingStatusNearCompletionCard extends GamingStatusCompletionTrackerCard {
  static getConfigElement() {
    return document.createElement("gaming-status-near-completion-editor");
  }
  setConfig(config) {
    super.setConfig({ ...config, filter: "near", display_mode: "list" });
  }
}

class GamingStatusNearCompletionEditor extends GamingStatusCompletionTrackerEditor {
  setConfig(config) {
    super.setConfig({ ...config, filter: "near", display_mode: "list" });
  }
}

// ====================================================================
// CARD 13: GAMING STATUS - STATS
// ====================================================================

// Ordered list of every stat this card can show -- same order used for both
// the editor's checkboxes and the card's own 2-column grid, so toggling one
// on/off doesn't reshuffle the rest.
const GAMING_STATUS_STAT_KEYS = [
  "games_tracked", "avg_completion", "total_achievements", "games_completed",
  "total_gamerscore", "xbox_achievements",
  "total_trophies", "platinum_trophies", "gold_trophies", "silver_trophies", "bronze_trophies",
  "steam_achievements", "total_steam_hours",
  "epic_achievements", "epic_xp",
  "gog_achievements", "total_gog_hours",
  "ubisoft_achievements",
];
// The platform a stat belongs to. Its row is hidden when that platform is
// unchecked on the card or the player has no games on it, so a card never
// shows "0 / 0" for a platform the player doesn't use. Stats not listed here
// cover every checked platform and always show.
const GAMING_STATUS_STAT_PLATFORM = {
  total_gamerscore: "xbox",
  xbox_achievements: "xbox",
  total_trophies: "playstation",
  platinum_trophies: "playstation",
  gold_trophies: "playstation",
  silver_trophies: "playstation",
  bronze_trophies: "playstation",
  steam_achievements: "steam",
  total_steam_hours: "steam",
  epic_achievements: "epic",
  epic_xp: "epic",
  gog_achievements: "gog",
  total_gog_hours: "gog",
  ubisoft_achievements: "ubisoft",
};
const GAMING_STATUS_STAT_PLATFORMS = ["steam", "xbox", "playstation", "epic", "ubisoft", "gog"];
// Heading for each group of stats, when the card's optional group headings
// are on. Stats without a platform are "general". Groups appear in the order
// their stats have in GAMING_STATUS_STAT_KEYS.
const GAMING_STATUS_STAT_GROUP_LABELS = {
  general: "General",
  xbox: "Xbox",
  playstation: "PlayStation",
  steam: "Steam",
  epic: "Epic Games",
  gog: "GOG",
  ubisoft: "Ubisoft",
};
function gamingStatusStatGroup(key) {
  return GAMING_STATUS_STAT_PLATFORM[key] || "general";
}
const GAMING_STATUS_STAT_LABELS = {
  games_tracked: "Games Tracked",
  avg_completion: "Average Completion",
  total_achievements: "Total Achievements",
  games_completed: "Games Completed",
  total_gamerscore: "Total Gamerscore",
  xbox_achievements: "Xbox Achievements",
  total_trophies: "Total Trophies",
  platinum_trophies: "Platinum Trophies",
  gold_trophies: "Gold Trophies",
  silver_trophies: "Silver Trophies",
  bronze_trophies: "Bronze Trophies",
  steam_achievements: "Steam Achievements",
  total_steam_hours: "Total Steam Hours",
  epic_achievements: "Epic Achievements",
  epic_xp: "Epic XP",
  gog_achievements: "GOG Achievements",
  total_gog_hours: "Total GOG Hours",
  ubisoft_achievements: "Ubisoft Achievements",
};

class GamingStatusStatsCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-stats-editor");
  }

  static getStubConfig() {
    const config = {
      title: "",
      single_entity: "",
      show_group_headings: false,
    };
    GAMING_STATUS_STAT_PLATFORMS.forEach(p => { config[`show_platform_${p}`] = true; });
    GAMING_STATUS_STAT_KEYS.forEach(key => { config[`show_stat_${key}`] = true; });
    return config;
  }

  setConfig(config) {
    this.config = {
      ...config,
      mode: "single", // see GamingStatusPlaystationTrophiesCard.setConfig for why
      title: config.title || "",
      single_entity: config.single_entity || "",
      // Off by default, so existing cards keep their plain list.
      show_group_headings: config.show_group_headings === true,
    };
    GAMING_STATUS_STAT_PLATFORMS.forEach(p => {
      this.config[`show_platform_${p}`] = config[`show_platform_${p}`] !== false;
    });
    GAMING_STATUS_STAT_KEYS.forEach(key => {
      this.config[`show_stat_${key}`] = config[`show_stat_${key}`] !== false;
    });
    this._lastHash = null;
  }

  // Derives sensor.gaming_status_<owner>_library_summary -- same technique
  // as GamingStatusCompletionCard.
  _resolveTargetEntityId(hass) {
    let playerId = this.config.single_entity;
    if (!playerId || !hass.states[playerId]) {
      // Only scan/sort every player entity in Home Assistant when there's
      // no already-valid selection to fall back on -- the common case
      // (a configured, still-existing player) never needs this list.
      const players = gamingStatusGetPlayerEntities(hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
      playerId = players.length ? players[0].id : "";
    }
    if (!playerId) return "";
    const libraryEntityId = playerId.replace(/_master$/, "_library_summary");
    return hass.states[libraryEntityId] ? libraryEntityId : "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    const targetEntityId = this._resolveTargetEntityId(hass);
    this._playerId = targetEntityId.replace(/_library_summary$/, "_master");
    const hash = [
      gamingStatusLibraryFingerprint(hass, targetEntityId),
      GAMING_STATUS_STAT_KEYS.map(key => this.config[`show_stat_${key}`]).join(","),
      GAMING_STATUS_STAT_PLATFORMS.map(p => this.config[`show_platform_${p}`]).join(","),
      this.config.show_group_headings,
    ].join("|");

    if (this._lastHash === hash) return;
    this._lastHash = hash;

    const games = gamingStatusLibraryGames(hass, targetEntityId);
    this.render(games === null ? null : this.computeStats(games));
  }

  // Derived entirely client-side from the platform-filtered game list --
  // never from library_summary's own pre-aggregated totals directly, since
  // those are computed across ALL platforms regardless of this card's own
  // checkboxes (unchecking Steam here must remove Steam's contribution).
  computeStats(games) {
    const filtered = games.filter(g => this.config[`show_platform_${(g.platform || "").toLowerCase()}`] !== false);
    const onPlatform = p => filtered.filter(g => g.platform === p);
    const xboxGames = onPlatform("xbox");
    const psGames = onPlatform("playstation");
    const steamGames = onPlatform("steam");
    const epicGames = onPlatform("epic");
    const gogGames = onPlatform("gog");
    const ubisoftGames = onPlatform("ubisoft");

    const sum = (arr, key) => arr.reduce((s, g) => s + (g[key] || 0), 0);
    // A GOG game whose achievement page hasn't been read yet has null
    // counts: it's left out of both sides rather than counted as 0 / 0.
    const counted = arr => arr.filter(g => g.achievements_earned != null && g.achievements_total != null);
    const achievements = arr => `${sum(counted(arr), "achievements_earned")} / ${sum(counted(arr), "achievements_total")}`;
    const hours = arr => `${Math.round(sum(arr, "playtime_hours") * 10) / 10}h`;
    // Every achievement earned. A GOG game without counts yet goes by GOG's
    // own percentage; a game with no achievements at all never counts.
    const isComplete = g => (g.achievements_earned != null && g.achievements_total
      ? g.achievements_earned >= g.achievements_total
      : g.achievements_total == null && (g.percent || 0) >= 100);
    const sumTier = (arr, tier) => arr.reduce((s, g) => s + ((g.trophies_earned || {})[tier] || 0), 0);
    const sumTierTotal = (arr, tier) => arr.reduce((s, g) => s + ((g.trophies_total || {})[tier] || 0), 0);

    const gamerscoreEarned = sum(xboxGames, "gamerscore_earned");
    const gamerscoreTotal = sum(xboxGames, "gamerscore_total");

    const tierKeys = ["bronze", "silver", "gold", "platinum"];
    const trophyEarned = {};
    const trophyTotal = {};
    tierKeys.forEach(t => {
      trophyEarned[t] = sumTier(psGames, t);
      trophyTotal[t] = sumTierTotal(psGames, t);
    });
    const totalTrophiesEarned = tierKeys.reduce((s, t) => s + trophyEarned[t], 0);
    const totalTrophiesTotal = tierKeys.reduce((s, t) => s + trophyTotal[t], 0);

    const steamAchEarned = sum(steamGames, "achievements_earned");
    const steamAchTotal = sum(steamGames, "achievements_total");
    const steamHours = sum(steamGames, "playtime_hours");

    // Excludes (not coerces to 0) games with achievement data confirmed
    // unavailable (percent === null, e.g. a restricted Steam family-shared
    // account) -- counting those as 0% would silently deflate this average
    // for a reason that has nothing to do with anyone's actual completion.
    const knownPercent = filtered.filter(g => g.percent != null);
    const avgCompletion = knownPercent.length ? knownPercent.reduce((s, g) => s + g.percent, 0) / knownPercent.length : 0;

    return {
      games_tracked: `${filtered.length}`,
      avg_completion: `${Math.round(avgCompletion * 10) / 10}%`,
      total_gamerscore: `${gamerscoreEarned} / ${gamerscoreTotal}`,
      total_trophies: `${totalTrophiesEarned} / ${totalTrophiesTotal}`,
      platinum_trophies: `${trophyEarned.platinum} / ${trophyTotal.platinum}`,
      gold_trophies: `${trophyEarned.gold} / ${trophyTotal.gold}`,
      silver_trophies: `${trophyEarned.silver} / ${trophyTotal.silver}`,
      bronze_trophies: `${trophyEarned.bronze} / ${trophyTotal.bronze}`,
      steam_achievements: `${steamAchEarned} / ${steamAchTotal}`,
      total_steam_hours: `${Math.round(steamHours * 10) / 10}h`,
      total_achievements: achievements(filtered),
      games_completed: `${filtered.filter(isComplete).length}`,
      xbox_achievements: achievements(xboxGames),
      epic_achievements: achievements(epicGames),
      epic_xp: `${sum(epicGames, "xp_earned")} / ${sum(epicGames, "xp_total")}`,
      gog_achievements: achievements(gogGames),
      total_gog_hours: hours(gogGames),
      ubisoft_achievements: achievements(ubisoftGames),
      // Platforms with at least one game among the checked ones; a stat tied
      // to any other platform is hidden.
      _platforms: new Set(filtered.map(g => g.platform)),
    };
  }

  render(stats) {
    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <style>
          :host { display: block; }
          ha-card { padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); box-sizing: border-box; }
          #st-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }
          .st-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; }
          .st-label { font-size: 14px; color: var(--primary-text-color); }
          .st-value { font-size: 15px; font-weight: 600; color: var(--primary-text-color); text-align: right; }
          .st-heading { grid-column: 1 / -1; margin-top: 8px; padding-bottom: 4px; border-bottom: 1px solid var(--divider-color); font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--secondary-text-color); }
          .st-heading:first-child { margin-top: 0; }
          .st-empty { padding: 20px; color: var(--secondary-text-color); font-style: italic; }
        </style>
        <ha-card>
          <div id="st-title"></div>
          <div id="st-body"></div>
        </ha-card>
      `;
      this._titleEl = this.shadowRoot.getElementById("st-title");
      this._bodyEl = this.shadowRoot.getElementById("st-body");
      this.content = this._bodyEl;
    }

    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    if (stats === null) {
      this._bodyEl.innerHTML = `<div class="st-empty">Stats requires Full Game Library Scan to be enabled for at least one platform.</div>`;
      return;
    }

    const escapeHTML = gamingStatusEscapeHTML;
    const visibleKeys = GAMING_STATUS_STAT_KEYS.filter(key => this.config[`show_stat_${key}`] !== false
      && (!GAMING_STATUS_STAT_PLATFORM[key] || stats._platforms.has(GAMING_STATUS_STAT_PLATFORM[key])));
    if (!visibleKeys.length) {
      this._bodyEl.innerHTML = `<div class="st-empty">No stats to show for the selected platforms.</div>`;
      return;
    }

    // With group headings on, a heading goes above the first visible stat of
    // each group; a group whose stats are all hidden gets no heading.
    let group = null;
    this._bodyEl.innerHTML = `<div class="st-grid">` +
      visibleKeys.map(key => {
        let heading = "";
        if (this.config.show_group_headings && gamingStatusStatGroup(key) !== group) {
          group = gamingStatusStatGroup(key);
          heading = `<div class="st-heading">${escapeHTML(GAMING_STATUS_STAT_GROUP_LABELS[group])}</div>`;
        }
        return `${heading}
        <div class="st-label">${escapeHTML(GAMING_STATUS_STAT_LABELS[key])}</div>
        <div class="st-value">${escapeHTML(stats[key])}</div>`;
      }).join("") +
      `</div>`;
  }
}

class GamingStatusStatsEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    if (this._config && this.shadowRoot.firstChild && JSON.stringify(this._config) === JSON.stringify(config)) {
      this._config = config;
      return;
    }
    this._config = config;
    this.render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const effectiveSingleEntity = gamingStatusEffectiveSingleEntity(this._config, playerEntities);
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, effectiveSingleEntity, (s) => this._esc(s));
    // A platform is offered when some player has its library sensor (Epic,
    // Ubisoft and GOG have no status sensor, only a library).
    const hasLibrary = (key) => !this._hass || Object.keys(this._hass.states).some(k =>
      k.startsWith("sensor.gaming_status_") && k.endsWith(`_library_${key}`));
    const platformLabel = (key) => GAMING_STATUS_LIBRARY_ONLY_LABELS[key] || gamingStatusPlatformEditorLabel(key);

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        .checkbox-group { display: flex; flex-direction: column; gap: 10px; }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Player</div>
          <select id="single_entity">
            <option value="" disabled ${!effectiveSingleEntity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Platforms</div>
          <div class="helper-text">Only include stats from the checked platforms. A platform's own stats (such as Total Gamerscore for Xbox) are hidden when it's unchecked or the player has no games on it.</div>
          <div class="checkbox-group">
            ${GAMING_STATUS_STAT_PLATFORMS
              .filter(hasLibrary)
              .map(key => `<label><input type="checkbox" data-field="show_platform_${key}" ${this._config[`show_platform_${key}`] !== false ? "checked" : ""}> ${platformLabel(key)}</label>`).join("")}
          </div>
        </div>
        <hr>
        <div>
          <div class="section-title">Stats to Display</div>
          <div class="checkbox-group">
            <label><input type="checkbox" data-field="show_group_headings" ${this._config.show_group_headings === true ? "checked" : ""}> Show group headings (General, Xbox, PlayStation, ...)</label>
            ${Object.keys(GAMING_STATUS_STAT_GROUP_LABELS).map(group => {
              const keys = GAMING_STATUS_STAT_KEYS.filter(key => gamingStatusStatGroup(key) === group);
              return `<div style="margin-top: 6px; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--secondary-text-color);">${GAMING_STATUS_STAT_GROUP_LABELS[group]}</div>` +
                keys.map(key => `<label><input type="checkbox" data-field="show_stat_${key}" ${this._config[`show_stat_${key}`] !== false ? "checked" : ""}> ${GAMING_STATUS_STAT_LABELS[key]}</label>`).join("");
            }).join("")}
          </div>
        </div>
      </div>
    `;

    const fireChanged = () => {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    };

    this.shadowRoot.getElementById("title").addEventListener("change", (ev) => {
      this._config = { ...this._config, title: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("single_entity").addEventListener("change", (ev) => {
      this._config = { ...this._config, single_entity: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.addEventListener("change", (ev) => {
        const field = ev.target.dataset.field;
        this._config = { ...this._config, [field]: ev.target.checked };
        fireChanged();
      });
    });
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
}

// ====================================================================
// CARD 14: GAMING STATUS - LIBRARY
// ====================================================================

class GamingStatusLibraryCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-library-editor");
  }

  // width is only used for non-hero (left-aligned thumbnail) modes; hero art
  // always spans the row's full width instead. rowHeight is a best-effort
  // fixed budget for the scroll-cap math (same "typical content" assumption
  // every other scrollable list in this bundle already makes) -- generous
  // enough for title + percent + one counts line (PS's counts line is the
  // same single-line shape, just with all 4 tiers in it).
  static ARTWORK_THUMB = {
    cover: { width: 60, height: 90, rowHeight: 110 },
    hero: { width: null, height: 80, rowHeight: 190 },
    logo: { width: 100, height: 50, rowHeight: 100 },
    icon: { width: 60, height: 60, rowHeight: 100 },
  };

  // Same brand icons already used for platform badges in the List card.
  // Epic, Ubisoft and GOG use the integration's "gaming-status:" icon set.
  static PLATFORMS = ["steam", "xbox", "playstation", "epic", "ubisoft", "gog"];
  // Shown only when the library actually has games on them, so cards saved
  // before they existed don't grow empty tabs.
  static OPTIONAL_PLATFORMS = ["epic", "ubisoft", "gog"];
  static PLATFORM_ICONS = {
    steam: "mdi:steam",
    xbox: "mdi:microsoft-xbox",
    playstation: "mdi:sony-playstation",
    epic: "gaming-status:epic",
    ubisoft: "gaming-status:ubisoft",
    gog: "gaming-status:gog",
  };
  // Selected-tab colors.
  static PLATFORM_TINTS = GAMING_STATUS_LIBRARY_TINTS;

  static tabIconHTML(platform) {
    return `<ha-icon icon="${GamingStatusLibraryCard.PLATFORM_ICONS[platform]}"></ha-icon>`;
  }

  static getStubConfig() {
    return {
      title: "",
      single_entity: "",
      show_platform_steam: true,
      show_platform_xbox: true,
      show_platform_playstation: true,
      show_platform_epic: true,
      show_platform_ubisoft: true,
      show_platform_gog: true,
      exclude_zero_completion: false,
      show_search: false,
      sort_by: "title",
      artwork_mode: "cover",
      scroll_after: 4,
      show_total: true,
      show_field_title: true,
      show_field_percent: true,
      show_field_counts: true,
    };
  }

  setConfig(config) {
    const hasNewPlatformFields = config.show_platform_steam !== undefined || config.show_platform_xbox !== undefined || config.show_platform_playstation !== undefined || config.show_platform_epic !== undefined || config.show_platform_ubisoft !== undefined || config.show_platform_gog !== undefined;
    const legacyPlatform = ["steam", "xbox", "playstation"].includes(config.platform) ? config.platform : null;
    this.config = {
      ...config,
      mode: "single", // see GamingStatusPlaystationTrophiesCard.setConfig for why
      title: config.title || "",
      single_entity: config.single_entity || "",
      // Backward compat: a config saved before Platforms became checkboxes
      // had exactly one `platform` string -- migrate it to that one
      // platform enabled and the other two off, so an existing
      // single-platform card doesn't silently grow tabs for platforms the
      // user never selected.
      show_platform_steam: hasNewPlatformFields ? config.show_platform_steam !== false : (legacyPlatform ? legacyPlatform === "steam" : true),
      show_platform_xbox: hasNewPlatformFields ? config.show_platform_xbox !== false : (legacyPlatform ? legacyPlatform === "xbox" : true),
      show_platform_playstation: hasNewPlatformFields ? config.show_platform_playstation !== false : (legacyPlatform ? legacyPlatform === "playstation" : true),
      // On unless unchecked, but its tab only appears when the library
      // actually has Epic games (see processData), so cards saved before
      // Epic existed don't grow an empty tab.
      // A leftover single `platform` key only matters for a card saved before
      // the checkboxes existed -- once any checkbox is saved, they win.
      show_platform_epic: hasNewPlatformFields ? config.show_platform_epic !== false : !legacyPlatform,
      show_platform_ubisoft: hasNewPlatformFields ? config.show_platform_ubisoft !== false : !legacyPlatform,
      show_platform_gog: hasNewPlatformFields ? config.show_platform_gog !== false : !legacyPlatform,
      exclude_zero_completion: config.exclude_zero_completion === true,
      // Opt-in -- adds a visible search box to the card, so it stays off
      // for existing cards unless explicitly turned on.
      show_search: config.show_search === true,
      sort_by: ["title", "completion", "recent"].includes(config.sort_by) ? config.sort_by : "title",
      artwork_mode: ["cover", "hero", "logo", "icon"].includes(config.artwork_mode) ? config.artwork_mode : "cover",
      scroll_after: config.scroll_after !== undefined ? Math.max(1, parseInt(config.scroll_after) || 4) : 4,
      show_total: config.show_total !== false,
      show_field_title: config.show_field_title !== false,
      show_field_percent: config.show_field_percent !== false,
      show_field_counts: config.show_field_counts !== false,
    };
    this._lastHash = null;
    this._lastCheapFingerprint = "";
  }

  // Derives sensor.gaming_status_<owner>_library_summary -- same technique
  // as GamingStatusCompletionCard.
  _resolveTargetEntityId(hass) {
    let playerId = this.config.single_entity;
    if (!playerId || !hass.states[playerId]) {
      // Only scan/sort every player entity in Home Assistant when there's
      // no already-valid selection to fall back on -- the common case
      // (a configured, still-existing player) never needs this list.
      const players = gamingStatusGetPlayerEntities(hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
      playerId = players.length ? players[0].id : "";
    }
    if (!playerId) return "";
    const libraryEntityId = playerId.replace(/_master$/, "_library_summary");
    return hass.states[libraryEntityId] ? libraryEntityId : "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    const targetEntityId = this._resolveTargetEntityId(hass);
    this._playerId = targetEntityId.replace(/_library_summary$/, "_master");

    // Cheap pre-check before ever touching the (potentially large) games
    // array below -- last_updated changes whenever this entity's state OR
    // attributes change, so this alone rules out the common case (some
    // unrelated entity elsewhere in Home Assistant triggered this hass()
    // call) without doing a full per-game filter+map+join every single time.
    const cheapFingerprint = [
      gamingStatusLibraryFingerprint(hass, targetEntityId),
      this.config.show_platform_steam,
      this.config.show_platform_xbox,
      this.config.show_platform_playstation,
      this.config.show_platform_epic,
      this.config.show_platform_ubisoft,
      this.config.show_platform_gog,
      this.config.exclude_zero_completion,
      this.config.show_search,
      this.config.sort_by,
      this.config.artwork_mode,
      this.config.scroll_after,
      this.config.show_total,
      this.config.show_field_title,
      this.config.show_field_percent,
      this.config.show_field_counts,
    ].join("|");
    if (this._lastCheapFingerprint === cheapFingerprint) return;
    this._lastCheapFingerprint = cheapFingerprint;

    const games = gamingStatusLibraryGames(hass, targetEntityId);
    // Hash exactly what render() is given (each platform's filtered,
    // sorted games with their art, console and counts), so late-arriving
    // artwork or a count change re-renders too -- not just title/percent.
    const byPlatform = games === null ? null : this.processData(games);

    const hash = [
      targetEntityId,
      JSON.stringify(byPlatform),
      [this.config.show_platform_steam, this.config.show_platform_xbox, this.config.show_platform_playstation, this.config.show_platform_epic, this.config.show_platform_ubisoft, this.config.show_platform_gog].join(","),
      this.config.exclude_zero_completion,
      this.config.show_search,
      this.config.sort_by,
      this.config.artwork_mode,
      this.config.scroll_after,
      this.config.show_total,
      this.config.show_field_title,
      this.config.show_field_percent,
      this.config.show_field_counts,
    ].join("|");

    if (this._lastHash === hash) return;
    this._lastHash = hash;

    this.render(byPlatform);
  }

  // Returns {platformKey: games[]}, one entry per enabled platform, each
  // already filtered/sorted -- built once per real data/config change so
  // tab clicks can switch instantly without touching hass or recomputing.
  processData(games) {
    const byPlatform = {};
    const sortBy = this.config.sort_by;
    const comparator =
      sortBy === "completion" ? (a, b) => (b.percent || 0) - (a.percent || 0) :
      sortBy === "recent" ? (a, b) => (Date.parse(b._activity_ts) || 0) - (Date.parse(a._activity_ts) || 0) :
      (a, b) => (a.title || "").localeCompare(b.title || "");
    for (const p of GamingStatusLibraryCard.PLATFORMS) {
      if (this.config[`show_platform_${p}`] === false) continue;
      if (GamingStatusLibraryCard.OPTIONAL_PLATFORMS.includes(p) && !games.some(g => g.platform === p)) continue;
      byPlatform[p] = games
        .filter(g => g.platform === p)
        .filter(g => !this.config.exclude_zero_completion || (g.percent || 0) > 0)
        .sort(comparator);
    }
    return byPlatform;
  }

  _artFor(g) {
    const fieldByMode = { cover: "game_cover_art", hero: "game_hero_art", logo: "game_logo_art", icon: "game_icon_art" };
    const primary = g[fieldByMode[this.config.artwork_mode]];
    return primary || g.game_cover_art || g.game_hero_art || "";
  }

  render(byPlatform) {
    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <style>
          :host { display: block; }
          ha-card { padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); box-sizing: border-box; }
          #lb-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }
          /* Wraps when the tabs and search box don't fit side by side. With
             tabs showing, the tabs take nearly all spare room (a grow ratio
             of 1000 to the search box's 1), so beside them the search box
             keeps its own width; wrapped onto a row of its own, it's the
             only item there and fills the card's width. */
          #lb-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-bottom: 12px; }
          #lb-tabs { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
          #lb-toolbar.with-tabs #lb-tabs { flex: 1000 1 auto; }
          #lb-toolbar.with-tabs #lb-search-wrap { flex: 1 0 auto; }
          .lb-tab { width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; transition: background 0.2s ease; }
          .lb-tab ha-icon { color: #ffffff; --mdc-icon-size: 20px; position: relative; top: -1px; }
          #lb-search-wrap { display: flex; align-items: center; gap: 6px; margin-left: auto; background: rgba(120, 120, 120, 0.15); border-radius: 18px; padding: 0 12px; height: 36px; box-sizing: border-box; flex-shrink: 0; }
          #lb-search-wrap ha-icon { color: var(--secondary-text-color); --mdc-icon-size: 18px; flex-shrink: 0; }
          #lb-search { border: none; background: transparent; color: var(--primary-text-color); font-size: 13px; outline: none; width: 130px; min-width: 0; flex: 1 1 auto; }
          #lb-search::placeholder { color: var(--secondary-text-color); }
          #lb-total { font-size: 13px; color: var(--secondary-text-color); padding-bottom: 8px; }
          .lb-list { display: flex; flex-direction: column; gap: 8px; }
          .lb-list.scrollable { overflow-y: auto; }
          /* flex-shrink: 0 -- once the list is capped to scroll_after rows
             it has a fixed height, and flex rows would otherwise shrink to
             fit it, squashing the artwork compared with a short list. */
          .lb-row { display: flex; gap: 10px; border-radius: 4px; overflow: hidden; background: var(--secondary-background-color, rgba(120, 120, 120, 0.08)); padding: 8px; box-sizing: border-box; flex-shrink: 0; }
          .lb-row.hero-layout { flex-direction: column; }
          .lb-art { object-fit: contain; flex-shrink: 0; display: block; }
          .lb-art-placeholder { border-radius: 4px; background: rgba(120, 120, 120, 0.12); }
          .lb-data { display: flex; flex-direction: column; justify-content: center; gap: 2px; min-width: 0; }
          .lb-title-text { font-size: 14px; font-weight: 600; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .lb-line { font-size: 12px; color: var(--secondary-text-color); }
          .lb-empty { padding: 20px; color: var(--secondary-text-color); font-style: italic; }
        </style>
        <ha-card>
          <div id="lb-title"></div>
          <div id="lb-toolbar">
            <div id="lb-tabs"></div>
            <div id="lb-search-wrap">
              <ha-icon icon="mdi:magnify"></ha-icon>
              <input type="text" id="lb-search" placeholder="Search titles…" autocomplete="off">
            </div>
          </div>
          <div id="lb-total"></div>
          <div id="lb-body"></div>
        </ha-card>
      `;
      this._titleEl = this.shadowRoot.getElementById("lb-title");
      this._tabsEl = this.shadowRoot.getElementById("lb-tabs");
      this._toolbarEl = this.shadowRoot.getElementById("lb-toolbar");
      this._totalEl = this.shadowRoot.getElementById("lb-total");
      this._bodyEl = this.shadowRoot.getElementById("lb-body");
      this._searchWrapEl = this.shadowRoot.getElementById("lb-search-wrap");
      this._searchInputEl = this.shadowRoot.getElementById("lb-search");
      this._searchQuery = "";
      // Mirrors the tab-click pattern below: mutate ephemeral instance
      // state, then re-render the active tab's list directly -- never
      // touches hass/processData, so typing can't lose focus/cursor
      // position to an unrelated state update mid-keystroke.
      // Debounced: rebuilding every row (and its artwork) per keystroke
      // makes typing lag in a library of a thousand-plus games.
      this._searchInputEl.addEventListener("input", (ev) => {
        this._searchQuery = ev.target.value.trim().toLowerCase();
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => {
          const games = this._byPlatform && this._byPlatform[this._activePlatform];
          if (games) this._renderList(games);
        }, 120);
      });
      this.content = this._bodyEl;
      gamingStatusWireDetails(this, this._bodyEl);
    }

    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    if (byPlatform === null) {
      this._tabsEl.style.display = "none";
      this._searchWrapEl.style.display = "none";
      this._totalEl.style.display = "none";
      this._bodyEl.innerHTML = `<div class="lb-empty">Library requires Full Game Library Scan to be enabled for at least one platform.</div>`;
      return;
    }

    this._byPlatform = byPlatform;
    const enabledPlatforms = GamingStatusLibraryCard.PLATFORMS.filter(p => byPlatform[p] !== undefined);

    if (!enabledPlatforms.length) {
      this._tabsEl.style.display = "none";
      this._searchWrapEl.style.display = "none";
      this._totalEl.style.display = "none";
      this._bodyEl.innerHTML = `<div class="lb-empty">No platforms selected.</div>`;
      return;
    }

    this._searchWrapEl.style.display = this.config.show_search ? "flex" : "none";
    if (!this.config.show_search && this._searchQuery) {
      // A hidden search box mustn't keep filtering the list.
      this._searchQuery = "";
      this._searchInputEl.value = "";
    }

    // Persist the active tab across renders (data refreshes, config
    // tweaks) -- only fall back to the first enabled platform if there's
    // no active tab yet, or the one that was active just got unchecked.
    if (!this._activePlatform || !enabledPlatforms.includes(this._activePlatform)) {
      this._activePlatform = enabledPlatforms[0];
    }

    this._renderTabs(enabledPlatforms);
    this._renderList(byPlatform[this._activePlatform]);
  }

  // Icon-only tab buttons (per the user's explicit direction, not text
  // labels) -- white brand icon on every button regardless of state; the
  // active tab gets a filled platform-color background for contrast,
  // inactive tabs a muted neutral one. Hidden entirely when there's only
  // one enabled platform, since there's nothing to switch between.
  _renderTabs(enabledPlatforms) {
    this._toolbarEl.classList.toggle("with-tabs", enabledPlatforms.length >= 2);
    if (enabledPlatforms.length < 2) {
      this._tabsEl.style.display = "none";
      this._tabsEl.innerHTML = "";
      return;
    }
    this._tabsEl.style.display = "flex";
    this._tabsEl.innerHTML = enabledPlatforms.map(p => {
      const isActive = p === this._activePlatform;
      const bg = isActive ? `rgb(${GamingStatusLibraryCard.PLATFORM_TINTS[p]})` : "rgba(120, 120, 120, 0.15)";
      return `<div class="lb-tab" data-platform="${p}" style="background: ${bg};">${GamingStatusLibraryCard.tabIconHTML(p)}</div>`;
    }).join("");

    this._tabsEl.querySelectorAll(".lb-tab").forEach((el) => {
      el.addEventListener("click", () => {
        const p = el.getAttribute("data-platform");
        // Always re-render, even for the already-active tab -- clicking
        // doubles as a manual recovery if the initial page-load render
        // measured the list before the card was actually laid out (see
        // _capListHeight's own retry for the automatic case).
        this._activePlatform = p;
        this._renderTabs(enabledPlatforms);
        this._renderList(this._byPlatform[p]);
      });
    });
  }

  // Renders the currently active tab's game list -- called on initial
  // render and again (with no new data) on every tab click, so switching
  // tabs is instant and never touches hass.
  _renderList(games) {
    if (this._searchQuery) {
      games = games.filter(g => (g.title || "").toLowerCase().includes(this._searchQuery));
    }

    if (this.config.show_total) {
      this._totalEl.style.display = "block";
      this._totalEl.textContent = `${games.length} game${games.length === 1 ? "" : "s"}`;
    } else {
      this._totalEl.style.display = "none";
    }

    if (!games.length) {
      this._bodyEl.innerHTML = `<div class="lb-empty">No games to display.</div>`;
      return;
    }

    const escapeHTML = gamingStatusEscapeHTML;
    const mode = this.config.artwork_mode;
    const thumb = GamingStatusLibraryCard.ARTWORK_THUMB[mode];
    const isHero = mode === "hero";
    const maxEntries = this.config.scroll_after;

    // Trophy-tier breakdown vs. a single achievement-count line is now
    // keyed off the ACTIVE TAB, not a config value -- a single card can
    // show either shape depending on which platform you're viewing.
    const isPS = this._activePlatform === "playstation";

    const rowHtml = g => {
        const art = this._artFor(g);
        // Hero art scales to the row's full width at its own natural aspect
        // ratio (no fixed height/object-fit) rather than being boxed into a
        // fixed-height crop -- unlike the left-aligned thumbnail modes,
        // where a fixed box keeps every row the same height.
        const imgStyle = isHero
          ? `width: 100%; height: auto;`
          : `width: ${thumb.width}px; height: ${thumb.height}px;`;
        // A missing-art placeholder keeps the same box size art would have
        // occupied, so rows without art don't shift their text left/up to
        // fill the gap -- hero mode has no intrinsic image height to fall
        // back on (height: auto depends on the image loading), so its
        // placeholder pins to the thumb's nominal height instead.
        const imgHtml = art
          ? `<img class="lb-art" src="${escapeHTML(gamingStatusArtUrl(art))}" alt="" loading="lazy" style="${imgStyle}">`
          : `<div class="lb-art lb-art-placeholder" style="${isHero ? `width: 100%; height: ${thumb.height}px;` : imgStyle}"></div>`;

        const lines = [];
        if (this.config.show_field_title) {
          // Console (e.g. "PS4") rides along on the title, same as the
          // tooltip/column treatment elsewhere -- only ever set for a
          // genuinely single-console PSN title, never a cross-buy release
          // spanning multiple platforms (see library_scan.py's _scan_psn).
          const titleText = g.console ? `${g.title || "Unknown"} (${g.console})` : (g.title || "Unknown");
          lines.push(`<div class="lb-title-text">${escapeHTML(titleText)}</div>`);
        }
        // percent/achievements_earned === null means achievement data is
        // confirmed unavailable (e.g. a restricted Steam family-shared
        // account -- see the backend's is_confirmed_owner gate), not a
        // real 0 -- shown as "unavailable" instead of a misleading "0%"/
        // "0 / 47".
        if (this.config.show_field_percent) lines.push(`<div class="lb-line">${g.percent == null ? "Achievement data unavailable" : `${Math.round(g.percent * 10) / 10}%`}</div>`);
        if (this.config.show_field_counts) {
          if (isPS) {
            const earned = g.trophies_earned || {};
            const total = g.trophies_total || {};
            // All 4 tiers on one line -- unlike Steam/Xbox, which only ever
            // have a single "Achievements: X / Y" line to show here.
            const tierText = ["bronze", "silver", "gold", "platinum"]
              .map(tier => `${tier.charAt(0).toUpperCase() + tier.slice(1)}: ${gamingStatusNum(earned[tier])}/${gamingStatusNum(total[tier])}`)
              .join(" | ");
            lines.push(`<div class="lb-line">${tierText}</div>`);
          } else if (g.achievements_earned == null) {
            lines.push(`<div class="lb-line">Achievements: data unavailable</div>`);
          } else {
            lines.push(`<div class="lb-line">Achievements: ${gamingStatusNum(g.achievements_earned)} / ${gamingStatusNum(g.achievements_total)}</div>`);
          }
        }

        return `
          <div class="lb-row${isHero ? " hero-layout" : ""}" style="min-height: ${thumb.rowHeight - 16}px;"${gamingStatusDetailsAttrs(this, g.title, [this._playerId])}${this.config.show_field_title ? "" : ` aria-label="${escapeHTML(g.title || "Unknown")}"`}>
            ${imgHtml}
            <div class="lb-data">${lines.join("")}</div>
          </div>`;
    };

    // Rows are added a chunk at a time as the list is scrolled, instead of
    // building one row (and image) per game up front: a library can have
    // thousands of games, and only `scroll_after` rows are visible at once.
    // The first chunk is several screens long, so scrolling stays smooth.
    const chunk = Math.max(maxEntries * 3, 50);
    let shown = Math.min(chunk, games.length);
    this._bodyEl.innerHTML = `<div class="lb-list">${games.slice(0, shown).map(rowHtml).join("")}</div>`;
    const listEl = this._bodyEl.querySelector(".lb-list");
    if (shown < games.length) {
      const onScroll = () => {
        if (listEl.scrollTop + listEl.clientHeight < listEl.scrollHeight - 400) return;
        const next = Math.min(shown + chunk, games.length);
        listEl.insertAdjacentHTML("beforeend", games.slice(shown, next).map(rowHtml).join(""));
        shown = next;
        if (shown >= games.length) listEl.removeEventListener("scroll", onScroll);
      };
      // Replaced along with the list on the next render, so nothing leaks.
      listEl.addEventListener("scroll", onScroll, { passive: true });
    }

    // Cap the list to exactly `scroll_after` full rows before scrolling,
    // measured from the ACTUAL rendered row heights rather than a
    // per-artwork-mode estimate -- real rows can end up taller than the
    // estimate (e.g. a wrapped/longer counts line), which previously cut
    // the last visible row off mid-image instead of showing it in full.
    if (games.length > maxEntries) {
      this._capListHeight(listEl, maxEntries, 0, 0);
    }
  }

  // Measures from the top of the first row to the bottom of the
  // `maxEntries`-th, and caps the list to exactly that -- then keeps
  // re-checking for a few more frames rather than trusting one snapshot.
  // Two distinct settling problems both show up as a "single measurement
  // taken too early": (1) if this card's hass/config were set before it
  // was actually connected/laid out on the page (e.g. Home Assistant
  // hydrating cards in a not-yet-visible view), rows report a zero-height
  // rect at first -- same "not laid out yet" retry idiom
  // gamingStatusChartWidth already uses for the chart cards; (2) applying
  // the max-height/overflow itself can shift layout again afterward (a
  // scrollbar narrowing the row and wrapping a text line, a web font
  // swapping in with a different line-height, etc.), so even a first
  // *valid* measurement isn't final until it's stopped changing between
  // frames. Bounded to a handful of attempts so a pathologically unstable
  // layout can't retry forever.
  _capListHeight(listEl, maxEntries, lastApplied, attempt) {
    const rows = listEl.querySelectorAll(".lb-row");
    if (rows.length < maxEntries) return;
    const firstTop = rows[0].getBoundingClientRect().top;
    const lastBottom = rows[maxEntries - 1].getBoundingClientRect().bottom;
    const measured = lastBottom - firstTop;

    if (measured > 0) {
      listEl.style.maxHeight = `${measured}px`;
      listEl.classList.add("scrollable");
    }

    if ((measured <= 0 || measured !== lastApplied) && attempt < 8) {
      requestAnimationFrame(() => this._capListHeight(listEl, maxEntries, measured, attempt + 1));
    } else if (measured <= 0 && typeof ResizeObserver !== "undefined") {
      // Still not laid out after the retries (a hidden tab, conditional card
      // or collapsed section): measure once it actually gets a size, instead
      // of giving up and showing the whole library uncapped later.
      if (this._capObserver) this._capObserver.disconnect();
      const observer = new ResizeObserver(() => {
        if (!listEl.isConnected || listEl.getBoundingClientRect().height > 0) {
          observer.disconnect();
          if (this._capObserver === observer) this._capObserver = null;
          if (listEl.isConnected) this._capListHeight(listEl, maxEntries, 0, 0);
        }
      });
      this._capObserver = observer;
      observer.observe(listEl);
    }
  }
}

class GamingStatusLibraryEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    if (this._config && this.shadowRoot.firstChild && JSON.stringify(this._config) === JSON.stringify(config)) {
      this._config = config;
      return;
    }
    this._config = config;
    this.render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const effectiveSingleEntity = gamingStatusEffectiveSingleEntity(this._config, playerEntities);
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, effectiveSingleEntity, (s) => this._esc(s));
    const availablePlatforms = gamingStatusGetAvailablePlatforms(this._hass);
    const libraryPlatforms = GamingStatusLibraryCard.PLATFORMS;
    // Epic, Ubisoft and GOG have no status sensor, so they're "available" when
    // any player has their library sensor rather than a platform sensor.
    const isAvailable = (key) => GamingStatusLibraryCard.OPTIONAL_PLATFORMS.includes(key)
      ? gamingStatusHasLibrary(this._hass, key)
      : (!availablePlatforms || availablePlatforms.has(key));
    const platformLabel = (key) => GAMING_STATUS_LIBRARY_ONLY_LABELS[key] || gamingStatusPlatformEditorLabel(key);

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], input[type="number"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        .radio-group, .checkbox-group { display: flex; flex-direction: column; gap: 10px; }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-bottom: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Player</div>
          <select id="single_entity">
            <option value="" disabled ${!effectiveSingleEntity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Platforms</div>
          <div class="helper-text">Enabled platforms appear as tabs across the top of the card.</div>
          <div class="checkbox-group">
            ${libraryPlatforms
              .filter(isAvailable)
              .map(key => `<label><input type="checkbox" data-field="show_platform_${key}" ${this._config[`show_platform_${key}`] !== false ? "checked" : ""}> ${platformLabel(key)}</label>`).join("")}
          </div>
        </div>
        <hr>
        <div>
          <label><input type="checkbox" data-field="exclude_zero_completion" ${this._config.exclude_zero_completion ? "checked" : ""}> Exclude Games With Zero Completion</label>
        </div>
        <hr>
        <div>
          <label><input type="checkbox" data-field="show_search" ${this._config.show_search ? "checked" : ""}> Show Search Box</label>
          <div class="helper-text">Adds a search field next to the platform tabs to filter the list by title as you type. It moves below the tabs when the card is too narrow for both.</div>
        </div>
        <hr>
        <div>
          <div class="section-title">Sort By</div>
          <select id="sort_by">
            <option value="title" ${this._config.sort_by !== "completion" && this._config.sort_by !== "recent" ? "selected" : ""}>Title (A-Z)</option>
            <option value="completion" ${this._config.sort_by === "completion" ? "selected" : ""}>Completion %</option>
            <option value="recent" ${this._config.sort_by === "recent" ? "selected" : ""}>Recently Played</option>
          </select>
          <div class="helper-text">"Recently Played" uses Xbox's true last-played time, but PlayStation/Steam's last-achievement-earned time, since that's the only recency signal those platforms' library data provides. Ubisoft uses each game's last unlock and GOG its true last-played time. Epic's library data has no recency signal, so Epic games keep their library order.</div>
        </div>
        <hr>
        <div>
          <div class="section-title">Artwork</div>
          <select id="artwork_mode">
            <option value="cover" ${this._config.artwork_mode === "cover" ? "selected" : ""}>Cover/Grid (Vertical Portrait)</option>
            <option value="hero" ${this._config.artwork_mode === "hero" ? "selected" : ""}>Hero (Horizontal Landscape)</option>
            <option value="logo" ${this._config.artwork_mode === "logo" ? "selected" : ""}>Logo (Transparent Title)</option>
            <option value="icon" ${this._config.artwork_mode === "icon" ? "selected" : ""}>Icon (Small Square)</option>
          </select>
          <div class="helper-text">Hero artwork displays above each game's data instead of to the left, since it doesn't suit a narrow thumbnail.</div>
        </div>
        <hr>
        <div>
          <div class="section-title">Scroll After (Entries)</div>
          <input type="number" id="scroll_after" value="${parseInt(this._config.scroll_after) || 4}" min="1" max="50">
        </div>
        <hr>
        <div>
          <label><input type="checkbox" data-field="show_total" ${this._config.show_total !== false ? "checked" : ""}> Show Total</label>
        </div>
        <hr>
        <div>
          <div class="section-title">Fields to Display</div>
          <div class="checkbox-group">
            <label><input type="checkbox" data-field="show_field_title" ${this._config.show_field_title !== false ? "checked" : ""}> Title</label>
            <label><input type="checkbox" data-field="show_field_percent" ${this._config.show_field_percent !== false ? "checked" : ""}> Completion Percentage</label>
            <label><input type="checkbox" data-field="show_field_counts" ${this._config.show_field_counts !== false ? "checked" : ""}> Achievement/Trophy Counts</label>
          </div>
        </div>
      </div>
    `;

    const fireChanged = () => {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    };

    this.shadowRoot.getElementById("title").addEventListener("change", (ev) => {
      this._config = { ...this._config, title: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("single_entity").addEventListener("change", (ev) => {
      this._config = { ...this._config, single_entity: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("artwork_mode").addEventListener("change", (ev) => {
      this._config = { ...this._config, artwork_mode: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("sort_by").addEventListener("change", (ev) => {
      this._config = { ...this._config, sort_by: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("scroll_after").addEventListener("change", (ev) => {
      this._config = { ...this._config, scroll_after: Math.max(1, parseInt(ev.target.value) || 4) };
      fireChanged();
    });

    this.shadowRoot.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.addEventListener("change", (ev) => {
        const field = ev.target.dataset.field;
        this._config = { ...this._config, [field]: ev.target.checked };
        fireChanged();
      });
    });
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
}

// ====================================================================
// CARD 15: GAMING STATUS - GAMERCARD
// ====================================================================

class GamingStatusGamercardCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  static getConfigElement() {
    return document.createElement("gaming-status-gamercard-editor");
  }

  static getStubConfig() {
    return {
      title: "",
      single_entity: "",
      platform: "playstation",
      recent_games_count: 2,
      show_game_count: true,
      show_completion_percent: true,
      show_game_completion: true,
      show_gamerscore: true,
      show_xp: true,
      show_total_trophies: true,
      show_total_playtime: true,
      show_trophy_breakdown: true,
      image_style: "official",
      exclude_zero_completion: false,
      show_achievement_hover: true,
      show_achievement_description: true,
      show_gamertags: false,
    };
  }

  // Epic, Ubisoft and GOG have no status sensor of their own: their live
  // sessions and unlocks come from the player's Gaming Status Agent sensor.
  static isAgentPlatform(platform) {
    return GamingStatusLibraryCard.OPTIONAL_PLATFORMS.includes(platform);
  }

  static platformLabel(platform) {
    return GAMING_STATUS_LIBRARY_ONLY_LABELS[platform] || GAMING_STATUS_PLATFORM_LABELS[platform] || platform;
  }

  setConfig(config) {
    this.config = {
      ...config,
      mode: "single", // see GamingStatusPlaystationTrophiesCard.setConfig for why
      title: config.title || "",
      single_entity: config.single_entity || "",
      platform: GamingStatusLibraryCard.PLATFORMS.includes(config.platform) ? config.platform : "playstation",
      recent_games_count: Math.min(10, Math.max(1, parseInt(config.recent_games_count) || 2)),
      show_game_count: config.show_game_count !== false,
      show_completion_percent: config.show_completion_percent !== false,
      show_game_completion: config.show_game_completion !== false,
      show_gamerscore: config.show_gamerscore !== false,
      show_xp: config.show_xp !== false,
      show_total_trophies: config.show_total_trophies !== false,
      show_total_playtime: config.show_total_playtime !== false,
      show_trophy_breakdown: config.show_trophy_breakdown !== false,
      image_style: config.image_style === "icons" ? "icons" : "official",
      // Opt-in, matching GamingStatusLibraryCard's identical option -- off
      // by default so existing Gamercards don't silently start dropping
      // rows. When on, hides a matched game with no real completion data,
      // e.g. a title the platform's own sensor mis-tracked (a PC game
      // launched through a different platform that Xbox's presence data
      // nonetheless picked up) rather than one genuinely just started.
      exclude_zero_completion: config.exclude_zero_completion === true,
      // Opt-out master switch for the achievement-icon hover tooltip --
      // defaults on to match today's always-on behavior. Description is
      // nested under it (only ever relevant when the tooltip itself shows).
      show_achievement_hover: config.show_achievement_hover !== false,
      show_achievement_description: config.show_achievement_description !== false,
      // Opt-in -- existing Gamercards shouldn't suddenly grow a
      // "(gamertag)" suffix they never asked for.
      show_gamertags: config.show_gamertags === true,
    };
    this._lastHash = null;
  }

  _resolvePlayerId(hass) {
    let playerId = this.config.single_entity;
    if (!playerId || !hass.states[playerId]) {
      // Only scan/sort every player entity in Home Assistant when there's
      // no already-valid selection to fall back on -- the common case
      // (a configured, still-existing player) never needs this list.
      const players = gamingStatusGetPlayerEntities(hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
      playerId = players.length ? players[0].id : "";
    }
    return playerId;
  }

  // Derives sensor.gaming_status_<owner>_library_<platform> -- same
  // suffix-replace technique GamingStatusPlaystationTrophiesCard uses --
  // for the scanned games list plus this platform's pre-computed totals.
  _resolveLibraryEntityId(hass, playerId) {
    if (!playerId) return "";
    const libraryEntityId = playerId.replace(/_master$/, `_library_${this.config.platform}`);
    return hass.states[libraryEntityId] ? libraryEntityId : "";
  }

  // Derives sensor.gaming_status_<owner>_<platform> -- the real-time
  // sensor, needed only for its recent_achievements (the library sensor
  // above has no per-unlock history, only lifetime tier/count totals).
  // Epic/Ubisoft/GOG unlocks live on the player's Gaming Status Agent
  // sensor (_gsa) instead, mixed with its other launchers' unlocks.
  _resolveRealtimeEntityId(hass, playerId) {
    if (!playerId) return "";
    const suffix = GamingStatusGamercardCard.isAgentPlatform(this.config.platform) ? "gsa" : this.config.platform;
    const realtimeEntityId = playerId.replace(/_master$/, `_${suffix}`);
    return hass.states[realtimeEntityId] ? realtimeEntityId : "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;

    const playerId = this._resolvePlayerId(hass);
    const masterState = playerId ? hass.states[playerId] : null;
    const libraryEntityId = this._resolveLibraryEntityId(hass, playerId);
    const libraryState = libraryEntityId ? hass.states[libraryEntityId] : null;
    const realtimeEntityId = this._resolveRealtimeEntityId(hass, playerId);
    const realtimeState = realtimeEntityId ? hass.states[realtimeEntityId] : null;

    // Home Assistant makes a new object for a state only when it changes, and
    // most updates are about something else entirely.
    const read = [masterState, libraryState, realtimeState];
    if (this._lastHash && this._lastRead && read.every((state, i) => state === this._lastRead[i])) return;
    this._lastRead = read;

    const games = libraryState ? (libraryState.attributes.games || []) : null;

    const hash = [
      libraryEntityId,
      libraryState ? libraryState.last_updated : "",
      realtimeEntityId,
      // Only recent_achievements is read from the real-time sensor, and its
      // last_updated moves every 30 s during a session -- hash just the list
      // so the whole card isn't rebuilt (and re-sorted) for nothing.
      realtimeState ? JSON.stringify(realtimeState.attributes.recent_achievements || []) : "",
      masterState ? masterState.attributes.entity_picture : "",
      masterState ? masterState.attributes.friendly_name : "",
      gamingStatusSharedFrom(masterState),
      this.config.show_friend_names,
      masterState
        ? gamingStatusPlayerSessions(hass, playerId)
            .map((s) => s.start_time)
            .join(",")
        : "",
      this.config.title,
      this.config.platform,
      this.config.recent_games_count,
      this.config.show_game_count,
      this.config.show_completion_percent,
      this.config.show_game_completion,
      this.config.show_gamerscore,
      this.config.show_xp,
      this.config.show_total_trophies,
      this.config.show_total_playtime,
      this.config.show_trophy_breakdown,
      this.config.image_style,
      this.config.exclude_zero_completion,
      this.config.show_achievement_hover,
      this.config.show_achievement_description,
      this.config.show_gamertags,
    ].join("|");

    if (this._lastHash === hash) return;
    this._lastHash = hash;

    this.render(libraryState, realtimeState, masterState, games);
  }

  // Same fallback chain as GamingStatusLibraryCard._artFor's "logo" mode,
  // but with no artwork_mode config -- a gamercard row always wants the
  // transparent title logo first, since it's showing multiple small rows
  // rather than one large piece of art per game.
  _artFor(g) {
    return g.game_logo_art || g.game_icon_art || g.game_cover_art || g.game_hero_art || "";
  }

  // Up to 4 of THIS game's own most recent unlocks, newest first -- a game
  // with fewer than 4 (or zero) recorded unlocks just renders fewer icons,
  // never a placeholder for a slot that isn't backed by a real unlock.
  _matchGameAchievements(recentAchievements, gameTitle) {
    const normalized = (gameTitle || "").trim().toLowerCase();
    if (!normalized) return [];
    return recentAchievements
      .filter(u => (u.game || "").trim().toLowerCase() === normalized)
      .sort((a, b) => (Date.parse(b.unlocked_at) || 0) - (Date.parse(a.unlocked_at) || 0))
      .slice(0, 4);
  }

  _formatDateTime(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }

  render(libraryState, realtimeState, masterState, games) {
    if (!this.content) {
      this.shadowRoot.innerHTML = `
        <style>
          :host { display: block; }
          ha-card { position: relative; overflow: hidden; padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); box-sizing: border-box; }
          #gc-bg { position: absolute; inset: 0; background-size: cover; background-position: center; filter: blur(6px) brightness(0.5); transform: scale(1.1); z-index: 0; display: none; }
          #gc-content { position: relative; z-index: 1; }
          #gc-title { font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px; display: none; }
          .gc-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 14px; }
          .gc-player { display: flex; align-items: center; gap: 10px; min-width: 0; }
          .gc-avatar { width: 44px; height: 44px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
          .gc-avatar-placeholder { width: 44px; height: 44px; border-radius: 50%; background: rgba(120, 120, 120, 0.2); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
          .gc-player-name { font-size: 16px; font-weight: 600; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .gc-stats { display: flex; gap: 16px; flex-shrink: 0; }
          .gc-stat { display: flex; flex-direction: column; align-items: center; }
          .gc-stat-value { font-size: 16px; font-weight: 700; color: var(--primary-text-color); }
          .gc-stat-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.03em; color: var(--secondary-text-color); white-space: nowrap; }
          .gc-rows { display: flex; flex-direction: column; gap: 8px; }
          .gc-game-row { display: flex; align-items: center; gap: 10px; background: rgba(120, 120, 120, 0.5); border-radius: 4px; padding: 8px; box-sizing: border-box; }
          .gc-game-art { width: 96px; height: 40px; object-fit: contain; flex-shrink: 0; border-radius: 4px; }
          .gc-game-art-placeholder { display: flex; align-items: center; justify-content: center; background: rgba(120, 120, 120, 0.12); text-align: center; padding: 2px; box-sizing: border-box; }
          .gc-game-fallback-title { font-size: 11px; font-weight: 600; color: var(--primary-text-color); line-height: 1.2; }
          .gc-game-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; margin-left: auto; }
          .gc-icon-row { display: flex; gap: 4px; flex-shrink: 0; }
          .gc-icon { width: 28px; height: 28px; border-radius: 4px; overflow: hidden; display: flex; align-items: center; justify-content: center; background: rgba(120, 120, 120, 0.12); flex-shrink: 0; }
          .gc-game-percent { font-size: 14px; font-weight: 700; color: var(--primary-text-color); white-space: nowrap; min-width: 42px; text-align: right; flex-shrink: 0; }
          .gc-icon img { width: 100%; height: 100%; object-fit: cover; }
          .gc-bottom-bar { display: flex; justify-content: center; gap: 18px; padding-top: 14px; }
          .gc-bottom-stat { display: flex; flex-direction: column; align-items: center; gap: 2px; }
          .gc-bottom-value { font-size: 15px; font-weight: 700; color: var(--primary-text-color); }
          .gc-bottom-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.03em; color: var(--secondary-text-color); }
          .gc-tiers { gap: 14px; }
          .gc-tier-cell { display: flex; flex-direction: column; align-items: center; gap: 4px; }
          .gc-tier-icon-wrap { position: relative; width: 26px; height: 26px; }
          .gc-tier-icon-wrap ha-icon { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); }
          .gc-tier-icon-wrap img { position: relative; z-index: 1; width: 100%; height: 100%; object-fit: contain; }
          .gc-tier-count { font-size: 13px; font-weight: 700; color: var(--primary-text-color); }
          .gc-content.has-bg .gc-player-name, .gc-content.has-bg .gc-stat-value, .gc-content.has-bg .gc-stat-label,
          .gc-content.has-bg .gc-bottom-value, .gc-content.has-bg .gc-bottom-label, .gc-content.has-bg .gc-tier-count {
            color: #ffffff; text-shadow: 1px 1px 2px rgba(0,0,0,0.8);
          }
          .gc-empty { padding: 20px; color: var(--secondary-text-color); font-style: italic; }
        </style>
        <ha-card>
          <div id="gc-bg"></div>
          <div id="gc-content" class="gc-content">
            <div id="gc-title"></div>
            <div id="gc-body"></div>
          </div>
        </ha-card>
        <div id="gc-tooltip" style="position:fixed;pointer-events:none;background:rgba(20,20,20,0.92);color:#fff;padding:6px 10px;border-radius:4px;font-size:12px;line-height:1.5;white-space:normal;max-width:220px;display:none;z-index:9999;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>
      `;
      this._bgEl = this.shadowRoot.getElementById("gc-bg");
      this._contentEl = this.shadowRoot.getElementById("gc-content");
      this._titleEl = this.shadowRoot.getElementById("gc-title");
      this._bodyEl = this.shadowRoot.getElementById("gc-body");
      this._tooltipEl = this.shadowRoot.getElementById("gc-tooltip");
      this.content = this._bodyEl;
    }

    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";

    const platformKey = this.config.platform;
    const isAgentPlatform = GamingStatusGamercardCard.isAgentPlatform(platformKey);

    if (!libraryState) {
      this._bgEl.style.display = "none";
      this._contentEl.classList.remove("has-bg");
      const label = gamingStatusEscapeHTML(GamingStatusGamercardCard.platformLabel(platformKey));
      // Ubisoft's library comes entirely from Gaming Status Agent, so say so
      // rather than pointing only at the scan setting.
      const agentNote = platformKey === "ubisoft"
        ? " Ubisoft data comes from Gaming Status Agent, with its Ubisoft achievements option turned on."
        : "";
      this._bodyEl.innerHTML = `<div class="gc-empty">Gamercard requires Full Game Library Scan to be enabled for ${label}.${agentNote}</div>`;
      return;
    }

    if (!games.length) {
      this._bgEl.style.display = "none";
      this._contentEl.classList.remove("has-bg");
      this._bodyEl.innerHTML = `<div class="gc-empty">No games found.</div>`;
      return;
    }

    const escapeHTML = gamingStatusEscapeHTML;
    let recentAchievements = realtimeState ? (realtimeState.attributes.recent_achievements || []) : [];
    // The Agent sensor holds every launcher's unlocks; keep this platform's.
    if (isAgentPlatform) {
      recentAchievements = recentAchievements.filter(u => gamingStatusLabelMatchesLauncher(u.platform, platformKey));
    }

    // Only affects which games are eligible for the "recently played" rows
    // below -- header stats (game count, average completion) still use the
    // unfiltered `games` list, since those are meant to reflect the whole
    // tracked library, not just this filtered view.
    const recentCandidateGames = this.config.exclude_zero_completion
      ? games.filter((g) => (g.percent || 0) > 0)
      : games;

    const sortedGames = [...recentCandidateGames].sort((a, b) => (Date.parse(b._activity_ts) || 0) - (Date.parse(a._activity_ts) || 0));
    let selectedGames = sortedGames.slice(0, this.config.recent_games_count);

    // Prefer the master sensor's own recent_sessions for "recently played"
    // ordering over the library scan's _activity_ts -- recent_sessions is
    // written by the same live tracker Gaming Status's ghost-suppression
    // protects, so a mis-attributed session (e.g. a shared PC/Xbox-app
    // sign-in echoing someone else's play onto this player's account) that
    // never reached recent_sessions won't surface here either, unlike
    // _activity_ts, which comes from an independent library scan with no
    // ghost-awareness at all. Falls back to the _activity_ts sort above
    // whenever there's nothing usable to prefer instead.
    const recentSessions = masterState ? gamingStatusPlayerSessions(this._hass, masterState.entity_id) : [];
    // An Agent session's platform label is its launcher ("Epic", "GOG",
    // "Ubisoft"), matched the same way as the unlocks above.
    const platformSessions = recentSessions.filter((s) => isAgentPlatform
      ? gamingStatusLabelMatchesLauncher(s.platform, platformKey)
      : (s.platform || "").toLowerCase() === platformKey
    );
    const sortedSessions = [...platformSessions].sort(
      (a, b) => (Date.parse(b.start_time) || 0) - (Date.parse(a.start_time) || 0)
    );
    const seenTitles = new Set();
    const orderedNames = [];
    for (const s of sortedSessions) {
      const key = (s.game || "").trim().toLowerCase();
      if (!key || seenTitles.has(key)) continue;
      seenTitles.add(key);
      orderedNames.push(s.game);
    }
    if (orderedNames.length) {
      const gamesByTitle = new Map(
        recentCandidateGames.map((g) => [(g.title || "").trim().toLowerCase(), g])
      );
      const matchedGames = orderedNames
        .map((name) => gamesByTitle.get((name || "").trim().toLowerCase()))
        .filter(Boolean);
      if (matchedGames.length) {
        // Games from before the oldest session fill the rows that are left. A
        // newer one would be in the sessions if this player really played it.
        const oldest = Math.min(...sortedSessions.map((s) => Date.parse(s.start_time) || 0));
        const older = sortedGames.filter((g) => Date.parse(g._activity_ts) < oldest && !matchedGames.includes(g));
        selectedGames = [...matchedGames, ...older].slice(0, this.config.recent_games_count);
      }
    }

    // Hero background comes from the single most-recently-played game only
    // (the first of selectedGames), not a blend of all shown rows.
    const heroArt = selectedGames.length ? (selectedGames[0].game_hero_art || selectedGames[0].game_cover_art || "") : "";
    if (heroArt) {
      gamingStatusSetBackground(this._bgEl, "background-image", heroArt);
      this._bgEl.style.display = "block";
      this._contentEl.classList.add("has-bg");
    } else {
      this._bgEl.style.display = "none";
      this._contentEl.classList.remove("has-bg");
    }

    // The realtime per-platform sensor's own entity_picture (e.g. the PSN
    // avatar for _playstation) -- NOT masterState's, which is a
    // cross-platform merged value (MasterGamingSensor picks one platform's
    // picture per its own priority/most-recent logic) and would otherwise
    // show the wrong platform's avatar regardless of which one this card
    // is configured for.
    const avatar = realtimeState ? (realtimeState.attributes.entity_picture || "") : (masterState ? (masterState.attributes.entity_picture || "") : "");
    const playerName = masterState ? gamingStatusCleanPlayerName(masterState.attributes.friendly_name || "") : "";
    // Same reasoning as the avatar above -- the platform-specific gamertag
    // this card is actually configured for, not master's cross-platform
    // merged value.
    // An Agent sensor's gamertag changes with the launcher it last saw, so
    // for Epic/Ubisoft/GOG use the account name the library scan found
    // (Epic display name, GOG username, or the Agent's Ubisoft gamertag),
    // falling back to the one recorded on the player's latest session from
    // that launcher (older Gaming Status, or an Agent with no Ubisoft name).
    const gamertag = isAgentPlatform
      ? (libraryState.attributes.gamertag
          || (masterState && masterState.attributes[GAMING_STATUS_GAMERTAG_ATTR_BY_PLATFORM[platformKey]])
          || (sortedSessions.find(s => s.gamertag) || {}).gamertag
          || "")
      : (realtimeState ? (realtimeState.attributes.gamertag || "") : (masterState ? (masterState.attributes.gamertag || "") : ""));

    // Averaged across the platform's WHOLE library, not just the rows shown
    // below -- same formula as GamingStatusStatsCard.computeStats' avgCompletion,
    // including excluding (not coercing to 0) games with achievement data
    // confirmed unavailable (percent === null, e.g. a restricted Steam
    // family-shared account).
    const knownPercentGames = games.filter(g => g.percent != null);
    const avgCompletion = knownPercentGames.length ? knownPercentGames.reduce((s, g) => s + g.percent, 0) / knownPercentGames.length : 0;

    const statCells = [];
    if (this.config.show_game_count) {
      statCells.push({ label: "Games", value: `${libraryState.attributes.game_count != null ? libraryState.attributes.game_count : games.length}` });
    }
    if (this.config.show_completion_percent) {
      statCells.push({ label: "Completion", value: `${Math.round(avgCompletion * 10) / 10}%` });
    }
    // Xbox shows Gamerscore here instead of a raw achievement count;
    // PlayStation/Steam show their earned trophy/achievement count instead
    // of a gamerscore they don't have -- deliberately mutually exclusive
    // per platform, not a missing option.
    if (platformKey === "xbox" && this.config.show_gamerscore) {
      statCells.push({ label: "Gamerscore", value: `${libraryState.attributes.gamerscore_earned || 0}` });
    } else if (platformKey !== "xbox" && this.config.show_total_trophies) {
      // libraryState.state (native_value) IS achievements_earned for this
      // platform -- see library_sensor.py's TrophyLibraryPlatformSensor.
      statCells.push({ label: platformKey === "playstation" ? "Trophies" : "Achievements", value: `${libraryState.state || 0}` });
    }
    // Epic's own XP total, from the public Epic profile.
    if (platformKey === "epic" && this.config.show_xp) {
      statCells.push({ label: "XP", value: `${libraryState.attributes.xp_earned || 0}` });
    }

    const headerHTML = `
      <div class="gc-header">
        <div class="gc-player">
          ${avatar
            ? `<img class="gc-avatar" src="${escapeHTML(gamingStatusArtUrl(avatar))}" alt="">`
            : `<div class="gc-avatar-placeholder"><ha-icon icon="mdi:controller" style="color: var(--secondary-text-color); --mdc-icon-size: 22px;"></ha-icon></div>`}
          <div class="gc-player-name">${escapeHTML(playerName)}${this.config.show_gamertags && gamertag ? ` (${escapeHTML(gamertag)})` : ""}${gamingStatusFriendBadge(gamingStatusSharedFrom(masterState), this.config.show_friend_names)}</div>
        </div>
        ${statCells.length ? `<div class="gc-stats">${statCells.map(s => `<div class="gc-stat"><div class="gc-stat-value">${escapeHTML(s.value)}</div><div class="gc-stat-label">${escapeHTML(s.label)}</div></div>`).join("")}</div>` : ""}
      </div>`;

    const iconsByRow = selectedGames.map(g => this._matchGameAchievements(recentAchievements, g.title));

    const rowsHTML = selectedGames.map((g, gi) => {
      const art = this._artFor(g);
      const titleText = g.console ? `${g.title || "Unknown"} (${g.console})` : (g.title || "Unknown");
      const artHTML = art
        ? `<img class="gc-game-art" src="${escapeHTML(gamingStatusArtUrl(art))}" alt="" loading="lazy">`
        : `<div class="gc-game-art gc-game-art-placeholder"><span class="gc-game-fallback-title">${escapeHTML(titleText)}</span></div>`;

      const iconsHTML = iconsByRow[gi].map((u, ii) => {
        const inner = u.icon_url
          ? `<img src="${escapeHTML(gamingStatusArtUrl(u.icon_url))}" alt="" loading="lazy">`
          : `<ha-icon icon="mdi:trophy" style="width: 20px; height: 20px; --mdc-icon-size: 20px; color: var(--secondary-text-color); opacity: 0.6;"></ha-icon>`;
        return `<div class="gc-icon" data-game="${gi}" data-idx="${ii}">${inner}</div>`;
      }).join("");

      const percentHTML = this.config.show_game_completion
        ? (g.percent == null
            ? `<span class="gc-game-percent">Unavailable</span>`
            : `<span class="gc-game-percent">${escapeHTML(Math.round(g.percent * 10) / 10)}%</span>`)
        : "";

      return `
        <div class="gc-game-row">
          ${artHTML}
          <div class="gc-game-right">
            <div class="gc-icon-row">${iconsHTML}</div>
            ${percentHTML}
          </div>
        </div>`;
    }).join("");

    // Steam/GOG playtime and PlayStation's tier breakdown occupy the same
    // "secondary detail" slot -- Xbox has nothing here since Gamerscore
    // already lives in the header's stat cluster above.
    let bottomHTML = "";
    if ((platformKey === "steam" || platformKey === "gog") && this.config.show_total_playtime) {
      const hours = libraryState.attributes.playtime_hours || 0;
      if (hours > 0) {
        bottomHTML = `<div class="gc-bottom-bar"><div class="gc-bottom-stat"><span class="gc-bottom-value">${escapeHTML(Math.round(hours * 10) / 10)}h</span><span class="gc-bottom-label">Playtime</span></div></div>`;
      }
    } else if (this.config.platform === "playstation" && this.config.show_trophy_breakdown) {
      // Same tier colors/official-image URLs as GamingStatusPlaystationTrophiesCard,
      // shrunk down for this card's more compact bottom bar.
      const TIERS = [
        { key: "bronze", color: "205, 127, 50", url: GAMING_STATUS_TIERS.bronze[2] },
        { key: "silver", color: "192, 192, 192", url: GAMING_STATUS_TIERS.silver[2] },
        { key: "gold", color: "255, 215, 0", url: GAMING_STATUS_TIERS.gold[2] },
        { key: "platinum", color: "159, 216, 232", url: GAMING_STATUS_TIERS.platinum[2] },
      ];
      const useIconsOnly = this.config.image_style === "icons";
      const attrs = libraryState.attributes;
      bottomHTML = `<div class="gc-bottom-bar gc-tiers">` + TIERS.map(t => {
        const earned = attrs[`trophies_${t.key}`];
        // Same "hidden until the official image fails" onerror technique
        // as GamingStatusPlaystationTrophiesCard.render.
        const imageHtml = useIconsOnly
          ? ""
          : `<img src="${t.url}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'; this.previousElementSibling.style.removeProperty('display');">`;
        return `
          <div class="gc-tier-cell">
            <div class="gc-tier-icon-wrap">
              <ha-icon icon="mdi:trophy" style="width: 22px; height: 22px; --mdc-icon-size: 22px; color: rgb(${t.color}); ${imageHtml ? "display: none;" : ""}"></ha-icon>
              ${imageHtml}
            </div>
            <span class="gc-tier-count">${gamingStatusNum(earned)}</span>
          </div>`;
      }).join("") + `</div>`;
    }

    this._bodyEl.innerHTML = headerHTML + `<div class="gc-rows">${rowsHTML}</div>` + bottomHTML;

    if (this.config.show_achievement_hover) {
      gamingStatusWireHtmlTooltip(this._bodyEl, this._tooltipEl, ".gc-icon", (el) => {
        const gi = parseInt(el.getAttribute("data-game"), 10);
        const ii = parseInt(el.getAttribute("data-idx"), 10);
        const u = (iconsByRow[gi] || [])[ii];
        if (!u) return "";
        const lines = [escapeHTML(u.name || "Unknown")];
        if (this.config.show_achievement_description && u.description) lines.push(escapeHTML(u.description));
        const dt = this._formatDateTime(u.unlocked_at);
        if (dt) lines.push(escapeHTML(dt));
        return lines.join("<br>");
      });
    }
  }
}

class GamingStatusGamercardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    if (this._config && this.shadowRoot.firstChild && JSON.stringify(this._config) === JSON.stringify(config)) {
      this._config = config;
      return;
    }
    this._config = config;
    this.render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this.render();
  }

  render() {
    if (!this._config) return;
    const playerEntities = gamingStatusGetPlayerEntities(this._hass, GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, playerEntities);
    if (defaulted) {
      this._config = defaulted;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    }
    const effectiveSingleEntity = gamingStatusEffectiveSingleEntity(this._config, playerEntities);
    const entityOptions = gamingStatusPlayerOptionsHTML(playerEntities, effectiveSingleEntity, (s) => this._esc(s));
    const availablePlatforms = gamingStatusGetAvailablePlatforms(this._hass);
    const gamercardPlatforms = GamingStatusLibraryCard.PLATFORMS;
    // Same availability rule as the Library card's editor: Epic, Ubisoft and
    // GOG have no status sensor, so they're offered once any player has
    // their library sensor.
    const hasLibrary = (key) => !this._hass || Object.keys(this._hass.states).some(k =>
      k.startsWith("sensor.gaming_status_") && k.endsWith(`_library_${key}`));
    const isAvailable = (key) => GamingStatusGamercardCard.isAgentPlatform(key)
      ? hasLibrary(key)
      : (!availablePlatforms || availablePlatforms.has(key));
    const platform = gamercardPlatforms.includes(this._config.platform) ? this._config.platform : "playstation";
    const isAgentPlatform = GamingStatusGamercardCard.isAgentPlatform(platform);
    const showTrophyBreakdown = this._config.show_trophy_breakdown !== false;

    this.shadowRoot.innerHTML = `
      <style>
        .editor-container { display: flex; flex-direction: column; gap: 20px; color: var(--primary-text-color); }
        .section-title { font-weight: 600; margin-bottom: 8px; }
        input[type="text"], select { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        input:focus, select:focus { outline: none; border-color: var(--primary-color); }
        .radio-group, .checkbox-group { display: flex; flex-direction: column; gap: 10px; }
        label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
        hr { border: 0; border-top: 1px solid var(--divider-color); margin: 0; }
        .helper-text { font-size: 12px; color: var(--secondary-text-color); margin-top: 8px; line-height: 1.4; }
      </style>
      <div class="editor-container">
        <div>
          <div class="section-title">Card Title (Optional)</div>
          <input type="text" id="title" value="${this._esc(this._config.title || "")}">
        </div>
        <hr>
        <div>
          <div class="section-title">Player</div>
          <select id="single_entity">
            <option value="" disabled ${!effectiveSingleEntity ? "selected" : ""}>Select a player…</option>
            ${entityOptions}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Platform</div>
          <div class="radio-group">
            ${gamercardPlatforms
              .filter(key => isAvailable(key))
              .map(key => `<label><input type="radio" name="platform" data-field="platform" value="${key}" ${platform === key ? "checked" : ""}> ${GAMING_STATUS_LIBRARY_ONLY_LABELS[key] || gamingStatusPlatformEditorLabel(key)}</label>`).join("")}
          </div>
          ${isAgentPlatform ? `<div class="helper-text">${platform === "ubisoft"
            ? "Ubisoft's library and unlocks both come from Gaming Status Agent."
            : platform === "epic"
              ? "The library comes from the player's public Epic profile. Achievement icons and recently-played order need Gaming Status Agent."
              : "The library comes from the player's public GOG profile. Achievement icons need Gaming Status Agent."}</div>` : ""}
        </div>
        <hr>
        <div>
          <div class="section-title">Recent Games to Show</div>
          <select id="recent_games_count">
            ${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<option value="${n}" ${parseInt(this._config.recent_games_count) === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>
        <hr>
        <div>
          <div class="section-title">Stats to Display</div>
          <div class="checkbox-group">
            <label><input type="checkbox" data-field="show_game_count" ${this._config.show_game_count !== false ? "checked" : ""}> Total Games in Library</label>
            <label><input type="checkbox" data-field="show_completion_percent" ${this._config.show_completion_percent !== false ? "checked" : ""}> Total Completion Percentage</label>
            <label><input type="checkbox" data-field="show_game_completion" ${this._config.show_game_completion !== false ? "checked" : ""}> Game Completion Percentage</label>
            ${platform === "xbox" ? `<label><input type="checkbox" data-field="show_gamerscore" ${this._config.show_gamerscore !== false ? "checked" : ""}> Total Gamerscore</label>` : ""}
            ${platform !== "xbox" ? `<label><input type="checkbox" data-field="show_total_trophies" ${this._config.show_total_trophies !== false ? "checked" : ""}> Total ${platform === "playstation" ? "Trophies" : "Achievements"}</label>` : ""}
            ${platform === "epic" ? `<label><input type="checkbox" data-field="show_xp" ${this._config.show_xp !== false ? "checked" : ""}> Total XP</label>` : ""}
            ${platform === "steam" || platform === "gog" ? `<label><input type="checkbox" data-field="show_total_playtime" ${this._config.show_total_playtime !== false ? "checked" : ""}> Total Playtime</label>` : ""}
            ${platform === "playstation" ? `<label><input type="checkbox" data-field="show_trophy_breakdown" ${showTrophyBreakdown ? "checked" : ""}> Trophy Breakdown</label>` : ""}
          </div>
          <div class="helper-text">Game Completion Percentage shows next to each game row's icons, individually -- unlike Total Completion Percentage above, which averages the whole library.</div>
          ${platform === "steam" || platform === "gog" ? `<div class="helper-text">Playtime is hidden automatically when it's 0, even if this is checked.</div>` : ""}
        </div>
        <hr>
        <div>
          <label><input type="checkbox" data-field="exclude_zero_completion" ${this._config.exclude_zero_completion === true ? "checked" : ""}> Exclude Games With Zero Completion</label>
          <div class="helper-text">Keeps a game out of the recently-played rows above if it has no real completion data -- useful if this platform's sensor sometimes mis-tracks a game actually played through a different platform (it'll always show 0% since it was never really played here).</div>
        </div>
        <hr>
        <div>
          <label><input type="checkbox" data-field="show_achievement_hover" ${this._config.show_achievement_hover !== false ? "checked" : ""}> Show Achievement Hover</label>
          <div class="helper-text">Shows a tooltip (name, description, date) when hovering an achievement icon. Turn off to disable hovering entirely.</div>
          ${this._config.show_achievement_hover !== false ? `
          <label style="margin-top: 10px;"><input type="checkbox" data-field="show_achievement_description" ${this._config.show_achievement_description !== false ? "checked" : ""}> Show Achievement Description</label>` : ""}
        </div>
        <hr>
        <div>
          <label><input type="checkbox" data-field="show_gamertags" ${this._config.show_gamertags === true ? "checked" : ""}> Display Gamertag</label>
          <div class="helper-text">Show the player's platform gamertag alongside their name, e.g. "Player1 (Gamertag)".</div>
          <label style="margin-top: 10px;"><input type="checkbox" data-field="show_friend_names" ${this._config.show_friend_names === true ? "checked" : ""}> Show Friend's Name</label>
          <div class="helper-text">For a friend's player (shared through Gaming Status Server), show the friend's name after the friends icon.</div>
        </div>
        ${platform === "playstation" && showTrophyBreakdown ? `
        <hr>
        <div>
          <div class="section-title">Trophy Images</div>
          <div class="radio-group">
            <label><input type="radio" name="image_style" data-field="image_style" value="official" ${this._config.image_style !== "icons" ? "checked" : ""}> Official Trophy Images</label>
            <label><input type="radio" name="image_style" data-field="image_style" value="icons" ${this._config.image_style === "icons" ? "checked" : ""}> Icons Only</label>
          </div>
        </div>` : ""}
      </div>
    `;

    const fireChanged = () => {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
    };

    this.shadowRoot.getElementById("title").addEventListener("change", (ev) => {
      this._config = { ...this._config, title: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.getElementById("single_entity").addEventListener("change", (ev) => {
      this._config = { ...this._config, single_entity: ev.target.value };
      fireChanged();
    });

    this.shadowRoot.querySelectorAll('input[name="platform"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, platform: ev.target.value };
        fireChanged();
        this.render();
      });
    });

    this.shadowRoot.getElementById("recent_games_count").addEventListener("change", (ev) => {
      this._config = { ...this._config, recent_games_count: parseInt(ev.target.value) };
      fireChanged();
    });

    this.shadowRoot.querySelectorAll('input[name="image_style"]').forEach((radio) => {
      radio.addEventListener("change", (ev) => {
        this._config = { ...this._config, image_style: ev.target.value };
        fireChanged();
      });
    });

    this.shadowRoot.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.addEventListener("change", (ev) => {
        const field = ev.target.dataset.field;
        this._config = { ...this._config, [field]: ev.target.checked };
        fireChanged();
        // "Trophy Images" only applies (and is only shown) when Trophy
        // Breakdown is on -- re-render so it appears/disappears immediately.
        if (field === "show_trophy_breakdown") this.render();
        // "Show Achievement Description" is only shown when the achievement
        // hover itself is on -- re-render so it appears/disappears immediately.
        if (field === "show_achievement_hover") this.render();
      });
    });
  }

  _esc(s) {
    return gamingStatusEscapeHTML(s);
  }
}

// ====================================================================
// CARD 16: GAMING STATUS - YEAR CALENDAR
// ====================================================================

// The fewest hours for each shade above "none", lightest first.
const GAMING_STATUS_CALENDAR_LEVELS = [0, 1, 2, 4];
// The same for achievements in a day.
const GAMING_STATUS_CALENDAR_COUNTS = [1, 3, 6, 10];
const GAMING_STATUS_CALENDAR_OPACITY = [0.3, 0.52, 0.76, 1];
const GAMING_STATUS_CALENDAR_EMPTY = "rgba(128,128,128,0.16)";
// Squares smaller than this are hard to select, so the year is split into
// more rows of months instead.
const GAMING_STATUS_CALENDAR_MIN_CELL = 12;
const GAMING_STATUS_CALENDAR_MAX_CELL = 20;

const GAMING_STATUS_CALENDAR_PLATFORMS = {
  Xbox: "rgb(11, 124, 16)", PlayStation: "rgb(0, 48, 135)", Nintendo: "rgb(230, 0, 18)", PC: "rgb(2, 173, 239)",
};
const GAMING_STATUS_CALENDAR_OTHER = "rgb(128, 128, 128)";
const GAMING_STATUS_CALENDAR_COLOR_BY = [["hours", "Hours (One Color)"], ["platform", "Platform"], ["game", "Game"], ["player", "Player"]];

function gamingStatusCalendarColorBy(config) {
  return GAMING_STATUS_CALENDAR_COLOR_BY.some(([key]) => key === config.color_by) ? config.color_by : "hours";
}

// The palette in use. "native" is the platforms' own colors, or the games'
// artwork colors. Players have neither.
function gamingStatusCalendarPalette(config) {
  const colorBy = gamingStatusCalendarColorBy(config);
  const palette = config.color_palette || (colorBy === "platform" ? "native" : "vivid");
  return palette === "native" && colorBy === "player" ? "vivid" : palette;
}

// Platform and artwork colors can be close to the card's background. Some of
// the theme's text color lightens them on a dark theme, and darkens them on a
// light one.
function gamingStatusCalendarVisible(color) {
  return `color-mix(in oklab, ${color} 78%, var(--primary-text-color, #ddd))`;
}

function gamingStatusCalendarColor(config) {
  return gamingStatusParseCustomColors(config.color)[0] || "var(--primary-color,#03a9f4)";
}

function gamingStatusHoursMinutes(seconds) {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

class GamingStatusCalendarCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    // Asks for a year of days rather than a year of months.
    this._daily = true;
    this._day = null;
  }

  static getConfigElement() { return document.createElement("gaming-status-calendar-editor"); }

  static getStubConfig() {
    return { title: "", mode: "all", single_entity: "", selected_entities: "", entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN };
  }

  setConfig(config) {
    this.config = {
      title: "",
      mode: "all",
      rolling: false,
      show_period_arrows: true,
      show_summary: true,
      show_player_picker: false,
      show_tier_badges: true,
      entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
      ...config,
      window: "year",
    };
    this._achievements = gamingStatusShowsAchievements(this.config);
    this._lastHash = null;
    this._lastDataHash = null;
    this._day = null;
    this._pickedPlayer = "";
    gamingStatusResetView(this);
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;
    const entityIds = gamingStatusLeaderboardEntityIds(hass, this.config).slice().sort();
    const hash = [gamingStatusEntityHash(hass, entityIds), gamingStatusWindowHash(this), gamingStatusTodayKey(hass)].join("|");
    if (this._lastHash === hash) return;
    this._lastHash = hash;
    this._update(entityIds);
  }

  _ensureShell() {
    if (!this._contentEl) {
      this.shadowRoot.innerHTML = `
        <style>
          rect[data-day] { cursor: pointer; outline: none; }
          rect[data-day]:hover, rect[data-day]:focus-visible { stroke: var(--primary-text-color, #ddd); stroke-width: 1.5; }
          rect[data-day][aria-selected="true"] { stroke: var(--primary-text-color, #ddd); stroke-width: 2; }
          text { font-family: var(--primary-font-family, sans-serif); fill: var(--secondary-text-color, #888); font-size: 12px; }
          .foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 20px; margin-top: 10px; font-size: 13px; color: var(--secondary-text-color, #888); }
          .foot b { font-weight: 500; color: var(--primary-text-color, #ddd); }
          .groups { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 10px; }
          .groups button { display: flex; align-items: center; gap: 6px; border: 0; padding: 4px 0; background: transparent; color: var(--primary-text-color, #ddd); font: inherit; font-size: 13px; cursor: pointer; }
          .groups button[aria-pressed="true"] { text-decoration: underline; }
          .groups i { width: 12px; height: 12px; border-radius: 2px; }
          .stats { display: flex; flex-wrap: wrap; gap: 4px 16px; }
          .legend { display: flex; align-items: center; gap: 4px; margin-left: auto; }
          .legend i { width: 12px; height: 12px; border-radius: 2px; }
          .day { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--divider-color, rgba(128,128,128,0.4)); color: var(--primary-text-color, #ddd); }
          .day-head { display: flex; align-items: center; font-size: 15px; font-weight: 500; }
          .day-head span { flex: 1; }
          .day-head button { border: 0; background: transparent; color: var(--secondary-text-color, #888); font-size: 20px; line-height: 32px; width: 36px; height: 32px; cursor: pointer; }
          .rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); column-gap: 32px; }
          .row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; padding: 6px 0; font-size: 14px; }
          .row small { grid-column: 1 / -1; font-size: 12px; color: var(--secondary-text-color, #888); }
          .row.unlock { grid-template-columns: 36px minmax(0, 1fr); }
          .row .art { grid-row: 1 / 3; position: relative; width: 36px; height: 36px; border-radius: 4px; overflow: visible; }
          .art img { display: block; width: 100%; height: 100%; border-radius: 4px; object-fit: cover; }
          .art .official { box-sizing: border-box; padding: 2px; object-fit: contain; }
          .art svg { display: block; width: 22px; height: 22px; padding: 7px; }
          .unlock img ~ svg, .art .own ~ .official { display: none; }
          .unlock .name { display: flex; align-items: center; gap: 6px; }
          .name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .name .tier { flex: none; width: 12px; height: 12px; }
          .tier img, .tier svg { display: block; width: 100%; height: 100%; }
          .row.unlock small { grid-column: 2; }
          .row.unlock small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .row:not(.unlock) div:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        </style>
        <ha-card style="padding: 16px; border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e));">
          <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 0 12px;">
          <div id="title" style="font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); padding-bottom: 12px;"></div>
          <select id="player" aria-label="Player" style="display: none; margin: 0 0 12px auto; max-width: 100%; height: 32px; padding: 0 8px; font: inherit; font-size: 14px; color: var(--primary-text-color); background: var(--secondary-background-color, transparent); border: 1px solid var(--divider-color, rgba(128,128,128,0.4)); border-radius: 6px;"></select>
          </div>
          <div id="content"></div>
          <div id="day" aria-live="polite"></div>
        </ha-card>
        <div id="tooltip" style="position:fixed;pointer-events:none;background:rgba(20,20,20,0.92);color:#fff;padding:5px 9px;border-radius:4px;font-size:12px;white-space:nowrap;display:none;z-index:9999;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`;
      this._titleEl = this.shadowRoot.getElementById("title");
      this._contentEl = this.shadowRoot.getElementById("content");
      this._dayEl = this.shadowRoot.getElementById("day");
      this._playerEl = this.shadowRoot.getElementById("player");
      this._playerEl.addEventListener("change", () => {
        this._pickedPlayer = this._playerEl.value;
        this._lastHash = null;
        this.hass = this._hass;
      });
      this._tooltipEl = this.shadowRoot.getElementById("tooltip");
      this._ro = gamingStatusWireResize(this._contentEl, gamingStatusRerenderer(this));
    }
    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "block" : "none";
  }

  _update(entityIds) {
    this._ensureShell();
    this._entityIds = entityIds;
    const data = gamingStatusHistoryToDraw(this, "year", entityIds, this._contentEl);
    if (!data) return;
    this._syncPlayers(Object.keys(data.players));
    const shown = this._pickedPlayer ? [[this._pickedPlayer, data.players[this._pickedPlayer]]] : Object.entries(data.players);

    const colorBy = gamingStatusCalendarColorBy(this.config);
    const most = (totals) => (Object.entries(totals).sort((a, b) => b[1] - a[1])[0] || [""])[0];
    const days = new Map();
    const groupTotals = Object.create(null);
    data.bars.forEach((bar, i) => {
      const games = Object.create(null), platforms = Object.create(null), players = Object.create(null), list = [];
      let seconds = 0;
      for (const [id, player] of shown) {
        for (const [name, s] of Object.entries(player.bars[i] || {})) {
          list.push({ entity_id: id, game: name, seconds: s });
          games[name] = (games[name] || 0) + s;
          players[id] = (players[id] || 0) + s;
          seconds += s;
        }
        for (const [name, s] of Object.entries((player.platform_bars || [])[i] || {})) {
          platforms[name] = (platforms[name] || 0) + s;
        }
      }
      // One square has one color, so the most played that day decides it.
      const totals = { platform: platforms, game: games, player: players }[colorBy] || {};
      for (const [name, s] of Object.entries(totals)) groupTotals[name] = (groupTotals[name] || 0) + s;
      days.set(bar.start, { seconds, top: most(games), games: Object.keys(games).length, group: most(totals), list });
    });
    let groups;
    if (colorBy === "player") {
      // Colored by everyone's totals, so picking one player keeps their color.
      const everyone = Object.fromEntries(Object.entries(data.players).map(([id, player]) =>
        [id, player.bars.reduce((sum, bar) => sum + Object.values(bar).reduce((a, b) => a + b, 0), 0)]));
      groups = this._groups(colorBy, everyone, {}).filter(g => groupTotals[g.name] > 0);
    } else {
      groups = this._groups(colorBy, groupTotals, data.game_colors || {});
    }
    if (this._day && !days.has(this._day)) this._day = null;
    const key = JSON.stringify([data.start, [...days], groups]);
    if (this._lastDataHash !== key || !this._contentEl.hasChildNodes()) {
      this._lastDataHash = key;
      this._renderChart(data.start, days, groups);
      this._loadDay();
    }
  }

  // A day's hours, or its number of achievements.
  _amount(value) {
    return this._achievements ? gamingStatusAchievementCount(value) : gamingStatusHoursMinutes(value);
  }

  _playerName(entityId) {
    const state = this._hass.states[entityId];
    return state ? gamingStatusCleanPlayerName(state.attributes.friendly_name || entityId) : entityId;
  }

  // The list for picking one of the card's players, or all of them.
  _syncPlayers(ids) {
    const on = (this.config.show_player_picker === true || this.config.show_player_picker === "true") && ids.length > 1;
    if (!on || !ids.includes(this._pickedPlayer)) this._pickedPlayer = "";
    this._playerEl.style.display = on ? "" : "none";
    if (!on) return;
    const players = ids.map(id => [id, this._playerName(id)]).sort((a, b) => a[1].localeCompare(b[1]));
    const html = [["", "All"], ...players].map(([id, name]) => `<option value="${gamingStatusEscapeHTML(id)}">${gamingStatusEscapeHTML(name)}</option>`).join("");
    if (this._playerHTML !== html) this._playerEl.innerHTML = this._playerHTML = html;
    this._playerEl.value = this._pickedPlayer;
  }

  // What the colors stand for, most played first: [{name, label, color}].
  _groups(colorBy, totals, gameColors) {
    if (colorBy === "hours") return [];
    const platforms = this._achievements ? GAMING_STATUS_ACHIEVEMENT_PLATFORMS : GAMING_STATUS_CALENDAR_PLATFORMS;
    const palette = gamingStatusCalendarPalette(this.config);
    const colors = palette === "native" ? null : gamingStatusResolvePalette({ ...this.config, color_palette: palette });
    let names = Object.keys(totals).filter(name => totals[name] > 0).sort((a, b) => totals[b] - totals[a]);
    // The platforms keep their colors no matter which is played most.
    if (colorBy === "platform") names = Object.keys(platforms).filter(name => names.includes(name));
    if (colorBy === "game") names = names.slice(0, parseInt(this.config.max_games) || 6);
    return names.map((name, i) => {
      let color;
      if (colors) {
        color = colors[(colorBy === "platform" ? Object.keys(platforms).indexOf(name) : i) % colors.length];
      } else {
        const own = colorBy === "platform" ? platforms[name] : gamingStatusParseGameColor(gameColors[name]);
        color = gamingStatusCalendarVisible(own || GAMING_STATUS_CALENDAR_OTHER);
      }
      return { name, color, label: colorBy === "player" ? this._playerName(name) : name };
    });
  }

  _date(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  _dateText(key, options) {
    return this._date(key).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...options });
  }

  _renderChart(start, days, groups) {
    this._lastRenderArgs = [start, days, groups];
    const width = gamingStatusChartWidth(this);
    if (!width) return;

    const first = this._date(start);
    const months = Array.from({ length: 12 }, (_, i) => new Date(first.getFullYear(), first.getMonth() + i, 1));
    const left = 30, top = 18, rowGap = 12;
    // As few rows of months as fit with squares that are big enough. The
    // most weeks that 12, 6, 4, or 3 months can touch are 54, 28, 19, and 15.
    const layouts = [[1, 54], [2, 28], [3, 19], [4, 15]];
    const [rows, columns] = layouts.find(([, c]) => (width - left) / c >= GAMING_STATUS_CALENDAR_MIN_CELL) || layouts[3];
    const cell = Math.min(GAMING_STATUS_CALENDAR_MAX_CELL, (width - left) / columns);
    const gap = cell > 14 ? 3 : 2;
    const size = cell - gap;
    const levels = this._achievements ? GAMING_STATUS_CALENDAR_COUNTS : GAMING_STATUS_CALENDAR_LEVELS.map(h => h * 3600);
    const single = gamingStatusCalendarColorBy(this.config) === "hours";
    const color = gamingStatusEscapeHTML(single ? gamingStatusCalendarColor(this.config) : GAMING_STATUS_CALENDAR_OTHER);
    const groupColors = new Map(groups.map(g => [g.name, gamingStatusEscapeHTML(g.color)]));
    const rowHeight = top + cell * 7 + rowGap;
    const pad = (n) => String(n).padStart(2, "0");
    // One for the whole year: making one for each day is slow. Not kept for
    // longer, because it holds on to the time zone it was made in.
    const dayText = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
    const weekday = (n) => new Date(2023, 0, 1 + n).toLocaleDateString(undefined, { weekday: "short" });

    let svg = `<svg width="${width}" height="${(rowHeight * rows - rowGap).toFixed(1)}" style="display:block;overflow:visible;" role="grid" aria-label="${this._achievements ? "Achievements unlocked" : "Hours played"} each day">`;
    const perRow = 12 / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rowHeight + top;
      for (const n of [1, 3, 5]) {
        svg += `<text x="0" y="${(y0 + cell * n + size / 2 + 4).toFixed(1)}">${gamingStatusEscapeHTML(weekday(n))}</text>`;
      }
      let index = months[r * perRow].getDay();
      for (const month of months.slice(r * perRow, (r + 1) * perRow)) {
        const y = month.getFullYear(), m = month.getMonth();
        // Above the first full week, so it never sits over the month before.
        svg += `<text x="${(left + Math.ceil(index / 7) * cell).toFixed(1)}" y="${y0 - 6}">${gamingStatusEscapeHTML(month.toLocaleDateString(undefined, { month: "short" }))}</text>`;
        const last = new Date(y, m + 1, 0).getDate();
        for (let d = 1; d <= last; d++, index++) {
          const key = `${y}-${pad(m + 1)}-${pad(d)}`;
          const day = days.get(key);
          const x = left + Math.floor(index / 7) * cell, cy = y0 + (index % 7) * cell;
          const box = `x="${x.toFixed(1)}" y="${cy.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" rx="${Math.min(3, size / 5).toFixed(1)}"`;
          if (!day) {
            // Still to come.
            svg += `<rect ${box} fill="none" stroke="${GAMING_STATUS_CALENDAR_EMPTY}"/>`;
            continue;
          }
          const level = day.seconds > 0 ? levels.filter(least => day.seconds >= least).length - 1 : -1;
          const group = level < 0 ? "" : groupColors.has(day.group) ? day.group : "other";
          const fill = level < 0 ? `fill="${GAMING_STATUS_CALENDAR_EMPTY}"`
            : `style="fill:${groupColors.get(group) || color}" fill-opacity="${GAMING_STATUS_CALENDAR_OPACITY[level]}"`;
          const text = `${dayText.format(new Date(y, m, d))}: ${day.seconds > 0 ? this._amount(day.seconds) : this._achievements ? "no achievements" : "nothing played"}`;
          svg += `<rect ${box} ${fill} data-day="${key}" data-group="${gamingStatusEscapeHTML(group)}" role="gridcell" tabindex="-1" aria-label="${gamingStatusEscapeHTML(text)}"/>`;
        }
      }
    }
    svg += "</svg>";
    this._contentEl.innerHTML = svg + this._groupsHTML(days, groups) + this._footHTML(days, color);
    this._wireGroups();

    gamingStatusWireTooltip(this._contentEl, this._tooltipEl, "rect[data-day]", (el) => {
      const day = days.get(el.dataset.day);
      const more = day.games > 1 ? ` + ${day.games - 1} more` : "";
      return el.getAttribute("aria-label") + (day.top ? ` \u2013 ${day.top}${more}` : "");
    });
    const svgEl = this._contentEl.querySelector("svg");
    svgEl.addEventListener("click", (ev) => {
      const key = ev.target.dataset && ev.target.dataset.day;
      if (key) this._select(key === this._day ? null : key);
    });
    svgEl.addEventListener("keydown", (ev) => {
      const key = ev.target.dataset && ev.target.dataset.day;
      if (!key) return;
      const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[ev.key];
      if (step) {
        const cells = [...svgEl.querySelectorAll("rect[data-day]")];
        const next = cells[cells.indexOf(ev.target) + step];
        if (next) {
          ev.target.tabIndex = -1;
          next.tabIndex = 0;
          next.focus();
        }
      } else if (ev.key === "Enter" || ev.key === " ") {
        this._select(key === this._day ? null : key);
      } else {
        return;
      }
      ev.preventDefault();
    });
    this._markDay();
  }

  _groupsHTML(days, groups) {
    if (!groups.length) return "";
    const known = new Set(groups.map(g => g.name));
    const items = groups.slice();
    if ([...days.values()].some(d => d.seconds > 0 && !known.has(d.group))) {
      items.push({ name: "other", label: "Other", color: GAMING_STATUS_CALENDAR_OTHER });
    }
    const esc = gamingStatusEscapeHTML;
    return `<div class="groups">${items.map(g => `<button type="button" data-name="${esc(g.name)}" aria-pressed="false"><i style="background:${esc(g.color)}"></i>${esc(g.label)}</button>`).join("")}</div>`;
  }

  // Pointing at a name in the legend, or selecting it, fades the other days.
  _wireGroups() {
    const buttons = [...this._contentEl.querySelectorAll(".groups button")];
    let picked = null;
    const show = (name) => {
      for (const el of this._contentEl.querySelectorAll("rect[data-day]")) {
        el.style.opacity = name === null || el.dataset.group === name ? "" : "0.15";
      }
      for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.name === picked));
    };
    for (const button of buttons) {
      const name = button.dataset.name;
      button.addEventListener("click", () => { picked = picked === name ? null : name; show(picked); });
      button.addEventListener("mouseenter", () => { if (picked === null) show(name); });
      button.addEventListener("mouseleave", () => { if (picked === null) show(null); });
    }
  }

  _footHTML(days, color) {
    let html = "";
    if (this.config.show_summary !== false && this.config.show_summary !== "false") {
      let total = 0, played = 0, streak = 0, longest = 0, busiest = null;
      for (const [key, day] of days) {
        streak = day.seconds > 0 ? streak + 1 : 0;
        longest = Math.max(longest, streak);
        if (!(day.seconds > 0)) continue;
        total += day.seconds;
        played++;
        if (!busiest || day.seconds > busiest.seconds) busiest = { key, seconds: day.seconds };
      }
      const count = (n) => `<b>${n}</b> ${n === 1 ? "day" : "days"}`;
      const stats = [`Total <b>${this._amount(total)}</b>`, `${this._achievements ? "Unlocked" : "Played"} on ${count(played)}`, `Longest streak ${count(longest)}`];
      if (busiest) {
        stats.push(`${this._achievements ? "Best day" : "Busiest"} <b>${gamingStatusEscapeHTML(this._dateText(busiest.key, { weekday: undefined }))}</b> (${this._achievements ? busiest.seconds : this._amount(busiest.seconds)})`);
      }
      html += `<div class="stats">${stats.map(s => `<span>${s}</span>`).join("")}</div>`;
    }
    const shades = GAMING_STATUS_CALENDAR_OPACITY.map(o => `<i style="background:${color};opacity:${o}"></i>`).join("");
    return `<div class="foot">${html}<div class="legend">${this._achievements ? "0" : "0h"} <i style="background:${GAMING_STATUS_CALENDAR_EMPTY}"></i>${shades} ${this._achievements ? GAMING_STATUS_CALENDAR_COUNTS[3] : `${GAMING_STATUS_CALENDAR_LEVELS[3]}h`}+</div></div>`;
  }

  _markDay() {
    const cells = [...this._contentEl.querySelectorAll("rect[data-day]")];
    for (const el of cells) el.setAttribute("aria-selected", String(el.dataset.day === this._day));
    const stop = cells.find(el => el.dataset.day === this._day) || cells[cells.length - 1];
    if (stop) stop.tabIndex = 0;
  }

  _select(day) {
    this._day = day;
    this._sessions = null;
    this._markDay();
    this._loadDay();
  }

  // Lists the selected day's sessions below the calendar.
  _loadDay() {
    const day = this._day;
    if (!day) {
      this._dayEl.innerHTML = "";
      return;
    }
    this._renderDay();
    // The public page has each day's games, but not its sessions.
    if (this._hass.readOnly) return;
    const settle = (result) => {
      if (this._day !== day) return;
      const list = this._achievements ? result.achievements : result.sessions;
      if (list || !this._sessions) this._sessions = list || "error";
      this._renderDay();
    };
    this._hass.callWS({ type: this._achievements ? "gaming_status/play_achievements" : "gaming_status/play_sessions", day, entity_ids: this._entityIds })
      .then(answer => settle(answer), () => settle({}));
  }

  _renderDay() {
    const esc = gamingStatusEscapeHTML;
    const info = this._lastRenderArgs[1].get(this._day);
    const zone = gamingStatusTimeZone(this._hass);
    const time = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", ...(zone ? { timeZone: zone } : {}) });
    const several = Object.keys(this._history.data.players).length > 1 && !this._pickedPlayer;
    const row = (game, seconds, details) => `<div class="row"><div>${esc(game)}</div><div>${this._achievements ? seconds : gamingStatusHoursMinutes(seconds)}</div><small>${esc(details.filter(Boolean).join(" \u00b7 "))}</small></div>`;
    const nameOf = (id) => several ? this._playerName(id) : "";
    const played = info ? info.list.filter(g => g.seconds > 0) : [];
    let body = "";
    if (this._hass.readOnly) {
      body = played.sort((a, b) => b.seconds - a.seconds).map(g => row(g.game, g.seconds, [nameOf(g.entity_id)])).join("")
        || `<div class="row"><small>${this._achievements ? "No achievements." : "Nothing played."}</small></div>`;
    } else if (this._sessions === "error") {
      body = `<div class="row"><small>Couldn't load this day's ${this._achievements ? "achievements" : "sessions"}.</small></div>`;
    } else if (!this._sessions) {
      body = `<div class="row"><small>Loading\u2026</small></div>`;
    } else if (this._achievements) {
      const badges = this.config.show_tier_badges !== false && this.config.show_tier_badges !== "false";
      body = this._sessions.filter(a => !this._pickedPlayer || a.entity_id === this._pickedPlayer).map(a => {
        const badge = badges && GAMING_STATUS_TIERS[a.tier]
          ? `<div class="tier" style="fill:${GAMING_STATUS_TIERS[a.tier][1]}">${gamingStatusTierImageHTML(a.tier)}</div>` : "";
        const details = [a.game, nameOf(a.entity_id), a.tier ? "PlayStation" : a.platform, time(a.unlocked_at)].filter(Boolean).join(" \u00b7 ");
        return `<div class="row unlock" title="${esc(a.description || "")}">${gamingStatusUnlockIconHTML(a)}<div class="name"><span>${esc(a.name)}</span>${badge}</div><small>${esc(details)}</small></div>`;
      }).join("") || `<div class="row"><small>No achievements.</small></div>`;
    } else {
      const sessions = this._sessions.filter(s => !this._pickedPlayer || s.entity_id === this._pickedPlayer);
      body = sessions.map(s => row(s.game, s.seconds, [nameOf(s.entity_id), s.platform, `${time(s.start)} \u2013 ${time(s.end)}`])).join("");
      // A session is saved when it ends, so one still going on is only in
      // the day's total.
      if (this._day === gamingStatusTodayKey(this._hass)) {
        const key = (id, game) => `${id}|${game.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")}`;
        const saved = {};
        for (const s of sessions) saved[key(s.entity_id, s.game)] = (saved[key(s.entity_id, s.game)] || 0) + s.seconds;
        for (const g of played) {
          const more = g.seconds - (saved[key(g.entity_id, g.game)] || 0);
          if (more >= 60) body += row(g.game, more, [nameOf(g.entity_id), "Not finished yet"]);
        }
      }
      body = body || `<div class="row"><small>No sessions.</small></div>`;
    }
    const total = info && info.seconds > 0 ? ` \u00b7 ${this._amount(info.seconds)}` : "";
    const title = this._dateText(this._day, { weekday: "long", month: "long", year: "numeric" });
    this._dayEl.innerHTML = `<div class="day"><div class="day-head"><span>${esc(title + total)}</span><button type="button" aria-label="Close">\u00d7</button></div><div class="rows">${body}</div></div>`;
    this._dayEl.querySelector("button").addEventListener("click", () => this._select(null));
    // Without a picture, the trophy that stands in for it shows.
    for (const img of this._dayEl.querySelectorAll(".unlock img")) {
      img.addEventListener("error", () => img.remove());
    }
  }

  getCardSize() { return 4; }
}

class GamingStatusCalendarEditor extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); }

  setConfig(config) {
    this._config = { ...config };
    this.render();
  }

  set hass(hass) {
    const firstLoad = !this._hass;
    this._hass = hass;
    if (firstLoad) this.render();
  }

  _save(config) {
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }

  render() {
    if (!this._hass || !this._config) return;
    const esc = gamingStatusEscapeHTML;
    const players = gamingStatusGetPlayerEntities(this._hass, this._config.entities_pattern || GAMING_STATUS_DEFAULT_ENTITIES_PATTERN);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, players);
    if (defaulted) this._save(defaulted);
    const c = this._config;
    const mode = c.mode || "all";
    const achievements = gamingStatusShowsAchievements(c);
    const colorBy = gamingStatusCalendarColorBy(c), palette = gamingStatusCalendarPalette(c);
    const onOff = (field, fallback) => gamingStatusPickerOptionsHTML({ [field]: c[field] === undefined ? fallback : c[field] }, field);
    this.shadowRoot.innerHTML = `
      <style>
        .container { display: flex; flex-direction: column; gap: 15px; color: var(--primary-text-color); }
        select, input { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        label { display: flex; flex-direction: column; gap: 5px; font-weight: 600; }
        .helper-text { font-size: 12px; font-weight: normal; color: var(--secondary-text-color); margin-top: 2px; }
      </style>
      <div class="container">
        <label>Card Title (Optional)<input type="text" data-field="title" value="${esc(c.title || "")}"></label>
        <label>Show<select data-field="show">${gamingStatusShowOptionsHTML(c)}</select><span class="helper-text">${GAMING_STATUS_SHOW_HELP}</span></label>
        <label>Player Filter
          <select data-field="mode">
            ${[["all", "All Tracked Players"], ["single", "Single Player"], ["selected", "Selected Players"]].map(([v, t]) => `<option value="${v}" ${mode === v ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </label>
        ${mode === "single" ? `<label>Select Player<select data-field="single_entity">${gamingStatusPlayerOptionsHTML(players, c.single_entity, esc)}</select></label>` : ""}
        ${mode === "selected" ? `<label>Selected Entities<input type="text" data-field="selected_entities" value="${esc(c.selected_entities || "")}" placeholder="player1, player2, player3"><span class="helper-text">Comma-separated player names (or full entity IDs) to combine.</span></label>` : ""}
        ${mode === "single" ? "" : `<label>Player Picker<select data-field="show_player_picker">${onOff("show_player_picker", false)}</select><span class="helper-text">Show a list on the card for picking one player or all of them. Each viewer's choice affects only their own screen, and resets when the page is reloaded.</span></label>`}
        <label>Rolling<select data-field="rolling">${onOff("rolling", false)}</select><span class="helper-text">On: the past 12 months, including this one. Off: since January 1.</span></label>
        <label>Period Arrows<select data-field="show_period_arrows">${onOff("show_period_arrows", true)}</select><span class="helper-text">Show arrows for going back to earlier years. They aren't shown on the public page.</span></label>
        <label>Summary<select data-field="show_summary">${onOff("show_summary", true)}</select><span class="helper-text">${achievements ? "Total achievements, days with an unlock, longest streak, and best day." : "Total time, days played, longest streak, and busiest day."}</span></label>
        ${achievements ? `<label>Trophy Tier Badges<select data-field="show_tier_badges">${onOff("show_tier_badges", true)}</select><span class="helper-text">Mark PlayStation trophies as bronze, silver, gold, or platinum in the list for a selected day.</span></label>` : ""}
        <label>Color By<select data-field="color_by">${GAMING_STATUS_CALENDAR_COLOR_BY.map(([v, t]) => `<option value="${v}" ${colorBy === v ? "selected" : ""}>${achievements && v === "hours" ? "Number of Achievements (One Color)" : t}</option>`).join("")}</select><span class="helper-text">${achievements ? "Each day takes the color of whatever had the most unlocks that day. The shade always shows the number of achievements." : "Each day takes the color of what was played most that day. The shade always shows the hours."}</span></label>
        ${colorBy === "hours"
          ? `<label>Color (Optional)<input type="text" data-field="color" value="${esc(c.color || "")}" placeholder="#38B000"><span class="helper-text">Uses your theme's main color if empty.</span></label>`
          : `<label>Color Palette<select data-field="color_palette">${colorBy === "platform" ? `<option value="native" ${palette === "native" ? "selected" : ""}>Platform Colors (Default)</option>` : ""}${colorBy === "game" && (palette === "native" || gamingStatusIsColorExtractionEnabled(this._hass)) ? `<option value="native" ${palette === "native" ? "selected" : ""}>Game Artwork Colors</option>` : ""}${gamingStatusPaletteOptionsHTML(palette)}</select></label>`}
        ${colorBy !== "hours" && palette === "custom" ? `<label>Custom Colors<input type="text" data-field="custom_colors" value="${esc(c.custom_colors || "")}" placeholder="#FFBE0B, rgb(58,134,255)"><span class="helper-text">${colorBy === "platform" ? achievements ? "Colors in order: Xbox, PlayStation, Steam, Epic Games, Ubisoft, and GOG." : "Colors in order: Xbox, PlayStation, Nintendo, and PC." : achievements ? "Comma-separated, most achievements first." : "Comma-separated, most played first."}</span></label>` : ""}
        ${colorBy === "game" ? `<label>Games With Their Own Color<input type="number" min="1" max="10" data-field="max_games" value="${esc(String(parseInt(c.max_games) || 6))}"><span class="helper-text">The games with the most ${achievements ? "achievements" : "playtime"} that year. Other games are gray.</span></label>` : ""}
      </div>`;
    this.shadowRoot.querySelectorAll("[data-field]").forEach(el => el.addEventListener("change", () => {
      const field = el.dataset.field;
      const value = ["rolling", "show_period_arrows", "show_summary", "show_player_picker", "show_tier_badges"].includes(field) ? el.value === "true" : el.value;
      const next = { ...this._config, [field]: value };
      // Each has its own default, and "native" means something else in each.
      if (field === "color_by") delete next.color_palette;
      this._save(next);
      this.render();
    }));
  }
}

// ====================================================================
// PARENTAL CONTROLS CARD
// ====================================================================
// Each player's screen time, curfew, and rating limit for today, with the
// controls to change them. Everything is read from and written to the
// integration's own setting entities, which also check who may change them.

const GAMING_STATUS_PARENTAL_SWITCH = "switch.gaming_status_enable_parental";
// The curfew ends at this hour the next morning, as in the integration.
const GAMING_STATUS_CURFEW_END = 6;

// key: [domain, end of the default entity ID, end of the default name]
const GAMING_STATUS_PARENTAL_ENTITIES = {
  screen_time: ["switch", "parental_screen_time", "screen time limit"],
  curfew: ["switch", "parental_curfew", "curfew"],
  ratings: ["switch", "parental_ratings", "rating limit"],
  time_weekday: ["number", "parental_screen_time_weekday", "weekday screen time"],
  time_weekend: ["number", "parental_screen_time_weekend", "weekend screen time"],
  time_extra: ["number", "parental_screen_time_extra", "screen time extra today"],
  time_warning: ["number", "parental_screen_time_warning", "screen time warning"],
  time_repeat: ["select", "parental_screen_time_repeat", "screen time reminder interval"],
  curfew_weekday: ["time", "parental_curfew_weekday", "weekday curfew"],
  curfew_weekend: ["time", "parental_curfew_weekend", "weekend curfew"],
  curfew_repeat: ["select", "parental_curfew_repeat", "curfew reminder interval"],
  max_age: ["select", "parental_max_age", "maximum age rating"],
};
const GAMING_STATUS_PARENTAL_RULES = ["screen_time", "curfew", "ratings"];

const GAMING_STATUS_PARENTAL_CONTROLS = [["admins", "Administrators"], ["everyone", "Everyone"], ["none", "No One (Display Only)"]];
const GAMING_STATUS_PARENTAL_SETTINGS = [["collapsed", "Collapsed"], ["expanded", "Expanded"], ["hidden", "Hidden"]];

// From Material Design Icons.
const GAMING_STATUS_PARENTAL_ICONS = {
  account: "M12,4A4,4 0 0,1 16,8A4,4 0 0,1 12,12A4,4 0 0,1 8,8A4,4 0 0,1 12,4M12,14C16.42,14 20,15.79 20,18V20H4V18C4,15.79 7.58,14 12,14Z",
  alert: "M13,13H11V7H13M13,17H11V15H13M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z",
  chevron: "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z",
  close: "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z",
  curfew: "M17.75,4.09L15.22,6.03L16.13,9.09L13.5,7.28L10.87,9.09L11.78,6.03L9.25,4.09L12.44,4L13.5,1L14.56,4L17.75,4.09M21.25,11L19.61,12.25L20.2,14.23L18.5,13.06L16.8,14.23L17.39,12.25L15.75,11L17.81,10.95L18.5,9L19.19,10.95L21.25,11M18.97,15.95C19.8,15.87 20.69,17.05 20.16,17.8C19.84,18.25 19.5,18.67 19.08,19.07C15.17,23 8.84,23 4.94,19.07C1.03,15.17 1.03,8.83 4.94,4.93C5.34,4.53 5.76,4.17 6.21,3.85C6.96,3.32 8.14,4.21 8.06,5.04C7.79,7.9 8.75,10.87 10.95,13.06C13.14,15.26 16.1,16.22 18.97,15.95M17.33,17.97C14.5,17.81 11.7,16.64 9.53,14.5C7.36,12.31 6.2,9.5 6.04,6.68C3.23,9.82 3.34,14.64 6.35,17.66C9.37,20.67 14.19,20.78 17.33,17.97Z",
  ratings: "M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1M12,5A3,3 0 0,1 15,8A3,3 0 0,1 12,11A3,3 0 0,1 9,8A3,3 0 0,1 12,5M17.13,17C15.92,18.85 14.11,20.24 12,20.92C9.89,20.24 8.08,18.85 6.87,17C6.53,16.5 6.24,16 6,15.47C6,13.82 8.71,12.47 12,12.47C15.29,12.47 18,13.79 18,15.47C17.76,16 17.47,16.5 17.13,17Z",
};

function gamingStatusParentalIcon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${GAMING_STATUS_PARENTAL_ICONS[name]}"/></svg>`;
}

function gamingStatusParentalChoice(options, value) {
  return options.some(([key]) => key === value) ? value : options[0][0];
}

// The minutes the add buttons give, from text such as "15, 30, 60". The
// integration's extra time goes in steps of 5.
function gamingStatusParentalMinutes(text) {
  const minutes = String(text === undefined || text === null ? "" : text).split(",")
    .map(part => Math.round(parseFloat(part) / 5) * 5)
    .filter(n => n > 0 && n <= 1440);
  return minutes.length ? [...new Set(minutes)].slice(0, 5) : [15, 30, 60];
}

// Which entities are on each device. Home Assistant replaces hass.entities
// only when the registry changes, so this is worked out once each time.
const GAMING_STATUS_DEVICE_ENTITIES = new WeakMap();
function gamingStatusDeviceEntities(hass, entityId) {
  const registry = hass.entities;
  const device = registry && registry[entityId] && registry[entityId].device_id;
  if (!device) return [];
  let byDevice = GAMING_STATUS_DEVICE_ENTITIES.get(registry);
  if (!byDevice) {
    byDevice = new Map();
    for (const id of Object.keys(registry)) {
      const on = registry[id].device_id;
      if (!on) continue;
      if (!byDevice.has(on)) byDevice.set(on, []);
      byDevice.get(on).push(id);
    }
    GAMING_STATUS_DEVICE_ENTITIES.set(registry, byDevice);
  }
  return byDevice.get(device) || [];
}

// {key: entity ID} of a player's parental settings that exist right now. A
// rule's details exist only while the rule is on.
function gamingStatusParentalIds(hass, masterId) {
  const base = masterId.replace(/^sensor\./, "").replace(/_master$/, "");
  const ids = {};
  let siblings = null;
  for (const [key, [domain, suffix, name]] of Object.entries(GAMING_STATUS_PARENTAL_ENTITIES)) {
    const usual = `${domain}.${base}_${suffix}`;
    if (hass.states[usual]) { ids[key] = usual; continue; }
    // One that was given another ID is still on the same device.
    siblings = siblings || gamingStatusDeviceEntities(hass, masterId);
    const found = siblings.find(id => id.startsWith(`${domain}.`) && hass.states[id]
      && String(hass.states[id].attributes.friendly_name || "").toLowerCase().endsWith(name));
    if (found) ids[key] = found;
  }
  return ids;
}

// The time now in Home Assistant's time zone: minutes since midnight, and
// the day of the week (0 is Sunday).
function gamingStatusParentalNow(hass) {
  const now = new Date();
  const { weekday } = gamingStatusToday(hass, now);
  const tz = gamingStatusTimeZone(hass);
  if (tz) {
    try {
      const p = gamingStatusZoneParts(tz, now.getTime());
      return { weekday, minute: p.h * 60 + p.min };
    } catch (e) { /* unrecognized time zone -- use the browser's */ }
  }
  return { weekday, minute: now.getHours() * 60 + now.getMinutes() };
}

// The curfew in force, or else the next one within a day, as minutes since
// midnight: {active, start}. A curfew belongs to the evening it starts on,
// and a time before 6:00 means after midnight that night.
function gamingStatusCurfew(weekdayTime, weekendTime, now) {
  let next = null;
  for (const day of [-1, 0]) {
    const night = (now.weekday + day + 7) % 7;
    const time = /^(\d{1,2}):(\d{2})/.exec((night === 0 || night === 6 ? weekendTime : weekdayTime) || "");
    if (!time) continue;
    const start = (+time[1] >= GAMING_STATUS_CURFEW_END ? day : day + 1) * 1440 + +time[1] * 60 + +time[2];
    const end = (day + 1) * 1440 + GAMING_STATUS_CURFEW_END * 60;
    if (start <= now.minute && now.minute < end) return { active: true, start };
    if (start > now.minute && (!next || start < next.start)) next = { active: false, start };
  }
  return next;
}

function gamingStatusParentalClock(hass, minutes) {
  const locale = hass.locale || {};
  const hour12 = { 12: true, 24: false }[locale.time_format];
  const inDay = ((minutes % 1440) + 1440) % 1440;
  return new Date(2000, 0, 1, Math.floor(inDay / 60), inDay % 60)
    .toLocaleTimeString(locale.time_format === "system" ? undefined : locale.language, { hour: "numeric", minute: "2-digit", hour12 });
}

class GamingStatusParentalControlsCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    // Changes on their way to Home Assistant, by entity ID: the card shows
    // them right away instead of waiting for the entity.
    this._pending = new Map();
    this._errors = new Map();
    this._open = new Map();
    this._shown = new Set();
  }

  static getConfigElement() { return document.createElement("gaming-status-parental-controls-editor"); }

  static getStubConfig() {
    return { title: "Parental Controls", mode: "all", single_entity: "", selected_entities: "" };
  }

  setConfig(config) {
    this.config = {
      title: "",
      mode: "all",
      show_all_players: false,
      controls: "admins",
      settings: "collapsed",
      add_minutes: "15, 30, 60",
      ...config,
      entities_pattern: GAMING_STATUS_DEFAULT_ENTITIES_PATTERN,
    };
    this._open.clear();
    this._shown.clear();
    this._lastHash = null;
    if (this._hass) this.hass = this._hass;
  }

  getCardSize() { return 4; }

  set hass(hass) {
    this._hass = hass;
    if (!this.config) return;
    // The public page is for looking, and these are a family's rules.
    this.hidden = Boolean(hass.readOnly);
    if (hass.readOnly) return;
    for (const [id, change] of this._pending) {
      if (change.sent && this._saved(id) === change.value) this._pending.delete(id);
    }
    this._players = this._findPlayers();
    const ids = this._players.flatMap(p => [p.id, ...Object.values(p.ids)]);
    const hash = [
      gamingStatusEntityHash(hass, [GAMING_STATUS_PARENTAL_SWITCH, ...ids]),
      gamingStatusParentalNow(hass).minute, gamingStatusTodayKey(hass),
      this._canControl(), Boolean(hass.themes && hass.themes.darkMode),
    ].join("|");
    if (this._lastHash === hash) return;
    this._lastHash = hash;
    this._renderUnlessInUse();
  }

  _findPlayers() {
    const hass = this._hass;
    const all = gamingStatusLeaderboardEntityIds(hass, this.config)
      // A friend's players follow the rules of their own Home Assistant.
      .filter(id => hass.states[id] && !gamingStatusSharedFrom(hass.states[id]))
      .map(id => ({
        id,
        name: gamingStatusCleanPlayerName(hass.states[id].attributes.friendly_name || id),
        ids: gamingStatusParentalIds(hass, id),
      }))
      .filter(p => GAMING_STATUS_PARENTAL_RULES.some(rule => p.ids[rule]));
    if (this.config.mode !== "selected") all.sort((a, b) => a.name.localeCompare(b.name));
    if (this.config.mode !== "all" || gamingStatusPickerOn({ show_window_picker: this.config.show_all_players })) return all;
    // Only the players with a rule. One stays after its last rule is turned
    // off, so that turning it back on doesn't mean looking for the player.
    for (const p of all) {
      if (GAMING_STATUS_PARENTAL_RULES.some(rule => this._value(p.ids[rule]) === "on")) this._shown.add(p.id);
    }
    const ruled = all.filter(p => this._shown.has(p.id));
    return ruled.length ? ruled : all;
  }

  _canControl() {
    const who = gamingStatusParentalChoice(GAMING_STATUS_PARENTAL_CONTROLS, this.config.controls);
    return who === "everyone" || (who === "admins" && Boolean(this._hass.user && this._hass.user.is_admin));
  }

  // An entity's saved value: a number, "HH:MM", or text; null when unknown.
  _saved(id) {
    const state = id && this._hass.states[id];
    if (!state || ["unknown", "unavailable"].includes(state.state)) return null;
    if (id.startsWith("number.")) return gamingStatusNum(state.state);
    return id.startsWith("time.") ? state.state.slice(0, 5) : state.state;
  }

  _value(id) {
    return this._pending.has(id) ? this._pending.get(id).value : this._saved(id);
  }

  // Saves a value. A wait lets several quick selections become one change.
  _change(player, id, value, wait = 0) {
    if (!id || !this._canControl()) return;
    const last = this._pending.get(id);
    if (last) clearTimeout(last.timer);
    const change = { value, sent: false };
    change.send = async () => {
      clearTimeout(change.timer);
      change.send = null;
      change.sent = true;
      const domain = id.split(".")[0];
      const [action, data] = {
        switch: [value === "on" ? "turn_on" : "turn_off", {}],
        number: ["set_value", { value }],
        time: ["set_value", { time: `${value}:00` }],
        select: ["select_option", { option: value }],
      }[domain];
      const done = () => {
        if (this._pending.get(id) === change) this._pending.delete(id);
        this._refresh();
      };
      try {
        await this._hass.callService(domain, action, { entity_id: id, ...data });
        this._errors.delete(player);
        // Usually the entity has changed by now. If it hasn't, go back to
        // what Home Assistant says rather than showing a guess.
        setTimeout(done, 5000);
      } catch (error) {
        const refused = error && (error.code === "unauthorized" || error.message === "Unauthorized");
        this._errors.set(player, refused ? "Only an administrator can change this."
          : (error && error.message) || "Home Assistant didn't accept the change.");
        done();
      }
    };
    this._pending.set(id, change);
    if (wait) change.timer = setTimeout(() => change.send(), wait);
    else change.send();
    this._refresh();
  }

  _refresh() {
    this._lastHash = null;
    this.hass = this._hass;
  }

  // Drawing replaces every field, which would close an open list or take the
  // cursor out of a time being typed, so it waits until the field is left.
  // activeElement can't tell: it's briefly null while a time field moves from
  // the hour to the minutes.
  _renderUnlessInUse() {
    if (this._field && this._field.isConnected) this._renderDue = true;
    else this._render();
  }

  _ensureShell() {
    if (this._contentEl) return;
    this.shadowRoot.innerHTML = `
      <style>
        :host([hidden]) { display: none; }
        ha-card { display: block; padding: 16px; color: var(--primary-text-color, #ddd); border-radius: var(--ha-card-border-radius, 12px); background: var(--ha-card-background, var(--card-background-color, #1e1e1e)); }
        #title { padding-bottom: 12px; font-size: 20px; font-weight: 400; letter-spacing: -0.012em; line-height: 32px; color: var(--ha-card-header-color, var(--primary-text-color)); }
        #content { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); gap: 12px; align-items: start; }
        svg { display: block; flex: none; width: 18px; height: 18px; }
        button, select, input { font: inherit; color: inherit; }
        button { border: 0; background: transparent; cursor: pointer; }
        button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 1px; }
        #content.even { align-items: stretch; }
        .player { display: flex; flex-direction: column; box-sizing: border-box; min-width: 0; padding: 12px; border-radius: 4px; background: var(--gs-fill); }
        .head { display: flex; align-items: center; gap: 12px; }
        .avatar { position: relative; display: grid; place-items: center; flex: none; width: 44px; height: 44px; border-radius: 4px; overflow: hidden; background: var(--gs-fill); color: var(--secondary-text-color, #888); }
        .avatar img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .who { flex: 1; min-width: 0; }
        .name { font-size: 16px; font-weight: 500; line-height: 22px; }
        .name, .now { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .now, .foot, .hint { font-size: 13px; line-height: 18px; color: var(--secondary-text-color, #888); }
        .left { flex: none; text-align: right; font-size: 13px; line-height: 18px; color: var(--secondary-text-color, #888); }
        .left b { display: block; font-size: 20px; font-weight: 500; line-height: 24px; color: var(--primary-text-color, #ddd); font-variant-numeric: tabular-nums; }
        .over .left b { color: var(--error-color, #db4437); }
        .bar { position: relative; height: 8px; margin: 12px 0 6px; border-radius: 4px; overflow: hidden; background: var(--divider-color, rgba(128,128,128,0.4)); }
        .bar i { display: block; height: 100%; border-radius: 4px; background: var(--primary-color, #03a9f4); }
        .soon .bar i { background: var(--warning-color, #ffa600); }
        .over .bar i { background: var(--error-color, #db4437); }
        .bar u { position: absolute; top: 0; width: 2px; height: 100%; background: var(--primary-text-color, #ddd); }
        .foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 12px; min-height: 24px; }
        .extra { display: flex; align-items: center; }
        .extra button { display: grid; place-items: center; width: 28px; height: 28px; margin: -2px -5px -2px 0; padding: 0; border-radius: 4px; }
        .extra svg { width: 16px; height: 16px; }
        .add { display: flex; gap: 8px; margin: 8px 0 4px; }
        .add button, .message button { flex: 1; min-height: 40px; padding: 0 8px; border-radius: 4px; background: var(--gs-fill-strong); font-size: 14px; font-weight: 500; white-space: nowrap; }
        .add button:hover, .message button:hover, .step button:hover, .extra button:hover { background: var(--gs-fill-hover); }
        .rules { display: grid; gap: 4px; margin: 12px 0 8px; font-size: 14px; line-height: 20px; }
        .rules div { display: flex; gap: 8px; align-items: flex-start; }
        .rules svg { margin-top: 1px; color: var(--secondary-text-color, #888); }
        .rules .soon svg { color: var(--warning-color, #ffa600); }
        .rules .over svg, .error svg { color: var(--error-color, #db4437); }
        .error { display: flex; gap: 8px; margin: 4px 0 8px; font-size: 14px; line-height: 20px; }
        .more { display: flex; align-items: center; justify-content: space-between; width: calc(100% + 24px); flex: none; min-height: 40px; margin: auto -12px -12px; padding: 0 12px; font-size: 14px; color: var(--secondary-text-color, #888); }
        .more svg { width: 20px; height: 20px; }
        .more[aria-expanded="true"] { margin-bottom: 0; }
        .more[aria-expanded="true"] svg { transform: rotate(180deg); }
        fieldset { min-width: 0; margin: 0; padding: 8px 0; border: 0; border-top: 1px solid var(--divider-color, rgba(128,128,128,0.4)); }
        fieldset:last-child { padding-bottom: 0; }
        .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; font-size: 14px; }
        .row > span:first-child { min-width: 0; }
        .rule { font-weight: 500; }
        .switch { position: relative; flex: none; width: 40px; height: 32px; margin: 0; padding: 0; }
        .switch::before { content: ""; position: absolute; inset: 6px 0; border-radius: 10px; background: var(--gs-off); }
        .switch::after { content: ""; position: absolute; top: 9px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform 0.15s; }
        .switch[aria-checked="true"]::before { background: var(--primary-color, #03a9f4); }
        .switch[aria-checked="true"]::after { transform: translateX(20px); }
        .step { display: flex; align-items: center; flex: none; }
        .step button { width: 36px; height: 36px; padding: 0; border-radius: 4px; background: var(--gs-fill-strong); font-size: 20px; line-height: 36px; }
        .step button:disabled { opacity: 0.4; cursor: default; }
        .step output { min-width: 68px; text-align: center; font-variant-numeric: tabular-nums; }
        select, input { box-sizing: border-box; min-width: 0; max-width: 62%; height: 36px; padding: 0 8px; border: 1px solid var(--divider-color, rgba(128,128,128,0.4)); border-radius: 4px; background: var(--secondary-background-color, transparent); font-size: 14px; }
        .hint { padding-bottom: 6px; }
        .message { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 14px; line-height: 20px; color: var(--secondary-text-color, #888); }
        .message button { flex: none; padding: 0 16px; color: var(--primary-text-color, #ddd); }
        @media (prefers-reduced-motion: reduce) { .switch::after { transition: none; } }
      </style>
      <ha-card><div id="title"></div><div id="content"></div></ha-card>`;
    this._titleEl = this.shadowRoot.getElementById("title");
    this._contentEl = this.shadowRoot.getElementById("content");
    const tint = (percent) => `color-mix(in srgb, var(--primary-text-color, #ddd) ${percent}%, transparent)`;
    for (const [name, percent] of [["fill", 5], ["fill-strong", 10], ["fill-hover", 18], ["off", 35]]) {
      this._contentEl.style.setProperty(`--gs-${name}`, tint(percent));
    }
    this._contentEl.addEventListener("click", (ev) => {
      const el = ev.target.closest("button[data-do]");
      if (el) this._select(el);
    });
    this._contentEl.addEventListener("change", (ev) => {
      const el = ev.target;
      const player = this._playerOf(el);
      if (!player || !el.dataset.key) return;
      const id = player.ids[el.dataset.key];
      if (el.type !== "time") { this._change(player.id, id, el.value); return; }
      // A time field reports every part as it's typed, so 9:30 PM can pass
      // through 9:03 AM. Wait for a pause, or for the field to be left.
      if (el.value) this._change(player.id, id, el.value, 1500);
    });
    this._contentEl.addEventListener("focusin", (ev) => {
      this._field = ev.target.matches("select, input") ? ev.target : null;
    });
    this._contentEl.addEventListener("focusout", (ev) => {
      this._field = null;
      if (ev.target.type === "time") {
        const player = this._playerOf(ev.target);
        const change = player && this._pending.get(player.ids[ev.target.dataset.key]);
        if (change && change.send) change.send();
      }
      // Leaving a field is often the start of selecting a button, which
      // mustn't be replaced before the selection reaches it.
      clearTimeout(this._focusTimer);
      this._focusTimer = setTimeout(() => {
        if (this._renderDue) this._renderUnlessInUse();
      }, 500);
    });
    // The icon behind a picture that doesn't load is shown instead.
    this._contentEl.addEventListener("error", (ev) => {
      if (ev.target.tagName === "IMG") ev.target.remove();
    }, true);
  }

  _playerOf(el) {
    const box = el.closest("[data-player]");
    return box && this._players.find(p => p.id === box.dataset.player);
  }

  _select(el) {
    if (el.dataset.do === "enable") {
      this._change("", GAMING_STATUS_PARENTAL_SWITCH, "on");
      return;
    }
    const player = this._playerOf(el);
    if (!player) return;
    const { key } = el.dataset;
    const id = player.ids[key];
    if (el.dataset.do === "settings") {
      this._open.set(player.id, !this._isOpen(player));
      this._render();
    } else if (el.dataset.do === "switch") {
      this._change(player.id, id, this._value(id) === "on" ? "off" : "on");
    } else if (el.dataset.do === "add") {
      const extra = (this._value(id) || 0) + Number(el.dataset.minutes);
      this._change(player.id, id, Math.min(1440, extra), 400);
    } else if (el.dataset.do === "clear") {
      this._change(player.id, id, 0);
    } else if (el.dataset.do === "step") {
      const { step, max } = this._stepOf(key);
      const now = this._value(id) || 0;
      // To the next whole step, wherever it is now.
      const next = Number(el.dataset.by) > 0 ? (Math.floor(now / step) + 1) * step : (Math.ceil(now / step) - 1) * step;
      this._change(player.id, id, Math.max(0, Math.min(max, next)), 700);
    }
  }

  _stepOf(key) { return key === "time_warning" ? { step: 5, max: 120 } : { step: 15, max: 1440 }; }

  _isOpen(player) {
    return this._open.has(player.id) ? this._open.get(player.id)
      : gamingStatusParentalChoice(GAMING_STATUS_PARENTAL_SETTINGS, this.config.settings) === "expanded";
  }

  _render() {
    this._ensureShell();
    this._renderDue = false;
    this._titleEl.textContent = this.config.title || "";
    this._titleEl.style.display = this.config.title ? "" : "none";
    this._contentEl.style.colorScheme = this._hass.themes && this._hass.themes.darkMode === false ? "light" : "dark";
    // Drawing replaces the button that was selected, so the keyboard's place
    // is found again afterward.
    const active = this.shadowRoot.activeElement;
    const place = active && active.dataset.place;
    this._contentEl.innerHTML = this._messageHTML() || this._players.map(p => this._playerHTML(p)).join("");
    // Level with each other, until one is opened and is much taller.
    this._contentEl.classList.toggle("even", !this._contentEl.querySelector('[aria-expanded="true"]'));
    if (place) {
      const again = [...this._contentEl.querySelectorAll("[data-place]")].find(el => el.dataset.place === place);
      if (again) again.focus({ preventScroll: true });
    }
  }

  _messageHTML() {
    const enabled = this._value(GAMING_STATUS_PARENTAL_SWITCH);
    const error = this._errors.has("") ? this._errorHTML("") : "";
    if (enabled === "off") {
      return `<div class="message"><span>Parental controls are turned off for everyone.</span>${this._canControl() ? `<button type="button" data-do="enable" data-place="enable">Turn On</button>` : ""}${error}</div>`;
    }
    if (this._players.length) return "";
    const text = this.config.mode === "all"
      ? (enabled === "on" ? "Players appear here about 30 seconds after parental controls are turned on." : "Turn on parental controls in the Gaming Status settings to use this card.")
      : "None of the selected players can have parental controls. Check the players in the card's settings.";
    return `<div class="message"><span>${text}</span></div>`;
  }

  _errorHTML(player) {
    return `<div class="error" role="alert">${gamingStatusParentalIcon("alert")}<span>${gamingStatusEscapeHTML(this._errors.get(player))}</span></div>`;
  }

  // Today's screen time, worked out from the settings, so that a change
  // shows right away instead of when the player's sensor next updates.
  _screenTime(player) {
    const attrs = this._hass.states[player.id].attributes;
    const { weekday } = gamingStatusParentalNow(this._hass);
    const usual = this._value(player.ids[weekday === 0 || weekday === 6 ? "time_weekend" : "time_weekday"]);
    const extra = this._value(player.ids.time_extra) || 0;
    const before = gamingStatusNum(attrs.daily_play_limit_minutes);
    const remaining = gamingStatusNum(attrs.remaining_play_time_minutes);
    return {
      on: this._value(player.ids.screen_time) === "on",
      extra,
      usual: usual === null ? Math.max(0, before - extra) : usual,
      limit: usual === null ? before : Math.min(1440, usual + extra),
      // The remaining time stops at 0, so it can't say how far over it is.
      spent: remaining > 0 && before >= remaining ? before - remaining : Math.round(gamingStatusNum(attrs.total_daily_hours) * 60),
    };
  }

  _playerHTML(player) {
    const esc = gamingStatusEscapeHTML;
    const attrs = this._hass.states[player.id].attributes;
    const control = this._canControl();
    const value = (key) => this._value(player.ids[key]);
    const hm = (minutes) => gamingStatusHoursMinutes(minutes * 60);
    const time = this._screenTime(player);
    const game = typeof attrs.current_game === "string" ? attrs.current_game : "";
    const left = time.limit - time.spent;
    const tone = !time.on ? "" : left <= 0 ? "over" : left <= Math.max(5, value("time_warning") || 0) ? "soon" : "";
    const picture = gamingStatusArtUrl(attrs.entity_picture);
    const button = (action, key, text, label, extra = "") =>
      `<button type="button" data-do="${action}" data-key="${key}" data-place="${esc(`${player.id} ${action} ${key} ${label}`)}" aria-label="${esc(label)}" ${extra}>${text}</button>`;

    let head = "", bar = "";
    if (time.on) {
      head = left > 0 ? `<b>${hm(left)}</b>left today` : left === 0 ? "<b>0m</b>left today" : `<b>${hm(-left)}</b>over today`;
      const percent = time.limit ? Math.min(100, (time.spent / time.limit) * 100) : 100;
      bar = `
        <div class="bar" role="progressbar" aria-label="Screen time used today" aria-valuemin="0" aria-valuemax="${time.limit}" aria-valuenow="${Math.min(time.spent, time.limit)}" aria-valuetext="${hm(time.spent)} of ${hm(time.limit)}">
          <i style="width: ${percent}%"></i>${time.extra && time.limit ? `<u style="left: calc(${(time.usual / time.limit) * 100}% - 1px)" title="Usual limit"></u>` : ""}
        </div>
        <div class="foot"><span>${hm(time.spent)} of ${hm(time.limit)} played</span>${time.extra
          ? `<span class="extra">${hm(time.extra)} extra today${control ? button("clear", "time_extra", gamingStatusParentalIcon("close"), `Take back ${player.name}'s extra time`, `title="Take back the extra time"`) : ""}</span>` : ""}</div>
        ${control && player.ids.time_extra ? `<div class="add">${gamingStatusParentalMinutes(this.config.add_minutes)
          .map(n => button("add", "time_extra", `+${hm(n)}`, `Give ${player.name} ${n} more minutes today`, `data-minutes="${n}"`)).join("")}</div>` : ""}`;
    } else {
      head = `<b>${hm(time.spent)}</b>played today`;
    }

    return `
      <div class="player ${tone}" data-player="${esc(player.id)}" role="group" aria-label="${esc(player.name)}">
        <div class="head">
          <div class="avatar">${gamingStatusParentalIcon("account")}${picture ? `<img src="${esc(picture)}" alt="">` : ""}</div>
          <div class="who"><div class="name">${esc(player.name)}</div><div class="now">${game ? `Playing ${esc(game)}` : "Not playing"}</div></div>
          <div class="left">${head}</div>
        </div>
        ${bar}
        ${this._rulesHTML(player, value, game, attrs)}
        ${this._errors.has(player.id) ? this._errorHTML(player.id) : ""}
        ${control ? this._settingsHTML(player, value, button) : ""}
      </div>`;
  }

  // What the curfew and the rating limit mean right now.
  _rulesHTML(player, value, game, attrs) {
    const esc = gamingStatusEscapeHTML;
    const hass = this._hass;
    const lines = [];
    if (value("curfew") === "on") {
      const now = gamingStatusParentalNow(hass);
      const curfew = gamingStatusCurfew(value("curfew_weekday"), value("curfew_weekend"), now);
      if (curfew && curfew.active) {
        lines.push(game
          ? ["curfew", "over", `Playing past the ${gamingStatusParentalClock(hass, curfew.start)} curfew`]
          : ["curfew", "", `Curfew until ${gamingStatusParentalClock(hass, GAMING_STATUS_CURFEW_END * 60)}`]);
      } else if (curfew) {
        const wait = curfew.start - now.minute;
        lines.push(["curfew", game && wait <= 60 ? "soon" : "",
          `Curfew at ${gamingStatusParentalClock(hass, curfew.start)}${wait <= 60 ? `, in ${gamingStatusHoursMinutes(wait * 60)}` : ""}`]);
      } else {
        lines.push(["curfew", "", "Curfew is on"]);
      }
    }
    if (value("ratings") === "on") {
      const age = value("max_age");
      if (game && (attrs.rating_exceeded === true)) {
        const rating = typeof attrs.current_game_rating === "string" ? attrs.current_game_rating : "";
        lines.push(["ratings", "over", `${game} is above the rating limit${rating ? ` (rated ${rating})` : ""}`]);
      } else {
        lines.push(["ratings", "", age ? `Games up to ${age.replace(/^Ages/, "ages")}` : "Rating limit is on"]);
      }
    }
    return lines.length ? `<div class="rules">${lines.map(([icon, tone, text]) =>
      `<div class="${tone}">${gamingStatusParentalIcon(icon)}<span>${esc(text)}</span></div>`).join("")}</div>` : "";
  }

  _settingsHTML(player, value, button) {
    if (gamingStatusParentalChoice(GAMING_STATUS_PARENTAL_SETTINGS, this.config.settings) === "hidden") return "";
    const esc = gamingStatusEscapeHTML;
    const open = this._isOpen(player);
    const more = `<button type="button" class="more" data-do="settings" data-place="${esc(player.id)} settings" aria-expanded="${open}"><span>Edit Rules</span>${gamingStatusParentalIcon("chevron")}</button>`;
    if (!open) return more;
    const row = (label, control) => `<div class="row"><span>${label}</span>${control}</div>`;
    const field = (key, label, attrs) => `data-key="${key}" data-place="${esc(`${player.id} field ${key}`)}" aria-label="${esc(`${label} for ${player.name}`)}" ${attrs || ""}`;
    const step = (key, label) => {
      if (value(key) === null) return "";
      const minutes = value(key);
      return row(label, `<span class="step">${button("step", key, "−", `Less: ${label} for ${player.name}`, `data-by="-1" ${minutes <= 0 ? "disabled" : ""}`)}<output>${gamingStatusHoursMinutes(minutes * 60)}</output>${button("step", key, "+", `More: ${label} for ${player.name}`, `data-by="1" ${minutes >= this._stepOf(key).max ? "disabled" : ""}`)}</span>`);
    };
    const clock = (key, label) => value(key) === null ? "" : row(label, `<input type="time" ${field(key, label)} value="${esc(value(key))}">`);
    const list = (key, label) => {
      if (value(key) === null) return "";
      const options = this._hass.states[player.ids[key]].attributes.options || [value(key)];
      return row(label, `<select ${field(key, label)}>${options.map(o => `<option ${o === value(key) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`);
    };
    const rule = (key, label, details) => {
      if (!player.ids[key]) return "";
      const on = value(key) === "on";
      const rows = on ? details() : "";
      return `<fieldset>
        <div class="row rule"><span>${label}</span>${button("switch", key, "", `${label} for ${player.name}`, `class="switch" role="switch" aria-checked="${on}"`)}</div>
        ${on && !rows ? `<div class="hint">These settings appear in about 30 seconds.</div>` : rows}
      </fieldset>`;
    };
    return `${more}
      ${rule("screen_time", "Screen Time Limit", () => step("time_weekday", "Weekdays") + step("time_weekend", "Weekends") + step("time_warning", "Warn before the limit") + list("time_repeat", "Reminders"))}
      ${rule("curfew", "Curfew", () => clock("curfew_weekday", "Weekdays") + clock("curfew_weekend", "Weekends") + list("curfew_repeat", "Reminders"))}
      ${rule("ratings", "Rating Limit", () => list("max_age", "Highest rating"))}`;
  }
}

class GamingStatusParentalControlsEditor extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); }

  setConfig(config) {
    this._config = { ...config };
    this.render();
  }

  set hass(hass) {
    const firstLoad = !this._hass;
    this._hass = hass;
    if (firstLoad) this.render();
  }

  _save(config) {
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }

  render() {
    if (!this._hass || !this._config) return;
    const esc = gamingStatusEscapeHTML;
    const players = gamingStatusGetOwnPlayerEntities(this._hass);
    const defaulted = gamingStatusDefaultSingleEntity(this._config, players);
    if (defaulted) this._save(defaulted);
    const c = this._config;
    const mode = c.mode || "all";
    const settings = gamingStatusParentalChoice(GAMING_STATUS_PARENTAL_SETTINGS, c.settings);
    const controls = gamingStatusParentalChoice(GAMING_STATUS_PARENTAL_CONTROLS, c.controls);
    const options = (list, current) => list.map(([v, t]) => `<option value="${v}" ${current === v ? "selected" : ""}>${t}</option>`).join("");
    this.shadowRoot.innerHTML = `
      <style>
        .container { display: flex; flex-direction: column; gap: 15px; color: var(--primary-text-color); }
        select, input { width: 100%; padding: 8px; background: var(--secondary-background-color); color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 4px; box-sizing: border-box; }
        label { display: flex; flex-direction: column; gap: 5px; font-weight: 600; }
        .helper-text { font-size: 12px; font-weight: normal; color: var(--secondary-text-color); margin-top: 2px; }
      </style>
      <div class="container">
        <label>Card Title (Optional)<input type="text" data-field="title" value="${esc(c.title || "")}"></label>
        <label>Player Filter<select data-field="mode">${options([["all", "All Tracked Players"], ["single", "Single Player"], ["selected", "Selected Players"]], mode)}</select></label>
        ${mode === "single" ? `<label>Select Player<select data-field="single_entity">${gamingStatusPlayerOptionsHTML(players, c.single_entity, esc)}</select></label>` : ""}
        ${mode === "selected" ? `<label>Selected Entities<input type="text" data-field="selected_entities" value="${esc(c.selected_entities || "")}" placeholder="player1, player2, player3"><span class="helper-text">Comma-separated player names (or full entity IDs), in the order to show them.</span></label>` : ""}
        ${mode === "all" ? `<label>Players Without Rules<select data-field="show_all_players">${gamingStatusPickerOptionsHTML(c, "show_all_players")}</select><span class="helper-text">Also show players who have no screen time limit, curfew, or rating limit.</span></label>` : ""}
        <label>Who Can Use the Controls<select data-field="controls">${options(GAMING_STATUS_PARENTAL_CONTROLS, controls)}</select><span class="helper-text">Everyone else sees the time and rules without the controls. Gaming Status also refuses changes from people who aren't administrators, unless you've allowed them in its settings.</span></label>
        ${controls === "none" ? "" : `<label>Add Time Buttons<input type="text" data-field="add_minutes" value="${esc(gamingStatusParentalMinutes(c.add_minutes).join(", "))}"><span class="helper-text">Up to five amounts, in minutes, in steps of 5. Extra time is for today only.</span></label>
        <label>Edit Rules Section<select data-field="settings">${options(GAMING_STATUS_PARENTAL_SETTINGS, settings)}</select><span class="helper-text">The section for changing each player's rules.</span></label>`}
      </div>`;
    this.shadowRoot.querySelectorAll("[data-field]").forEach(el => el.addEventListener("change", () => {
      const field = el.dataset.field;
      this._save({ ...this._config, [field]: field === "show_all_players" ? el.value === "true" : el.value });
      this.render();
    }));
  }
}

// ====================================================================
// GAME DETAILS POP-UP
// ====================================================================
// Selecting a game on the Leaderboard, Recent Activity, Completion Tracker,
// and Library cards opens what's saved about it. The integration answers
// from what it already has, so opening it never asks a store for anything.

// How many achievements are listed before Show All.
const GAMING_STATUS_DETAILS_UNLOCKS = 10;

// The attributes that make an element open a game's details, or "" where
// there are none to show: on the public page, and for friends' players,
// whose play history is in their own Home Assistant.
function gamingStatusDetailsAttrs(card, game, entityIds) {
  const hass = card._hass;
  if (!hass || hass.readOnly || !hass.callWS || !game) return "";
  const ids = entityIds.filter(id => /_master$/.test(id) && hass.states[id] && !gamingStatusSharedFrom(hass.states[id]));
  if (!ids.length) return "";
  return ` data-details="${gamingStatusEscapeHTML(game)}" data-details-players="${gamingStatusEscapeHTML(ids.join())}" role="button" tabindex="0" aria-haspopup="dialog"`;
}

// Listens on the element the rows are drawn in, so rows added later work too.
function gamingStatusWireDetails(card, container) {
  const style = document.createElement("style");
  style.textContent = "[data-details] { cursor: pointer; outline-offset: -2px; }";
  card.shadowRoot.append(style);
  const open = (ev) => {
    const el = ev.target.closest("[data-details]");
    if (!el) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (card._tooltipEl) card._tooltipEl.style.display = "none";
    gamingStatusOpenDetails(card, el.dataset.details, el.dataset.detailsPlayers.split(","));
  };
  container.addEventListener("click", open);
  container.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") open(ev);
  });
}

function gamingStatusDetailsDate(value) {
  // Days are anchored to noon, so no time zone moves them to another day.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value || "") ? `${value}T12:00:00` : value || "");
  return isNaN(date) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function gamingStatusDetailsError(error) {
  if (error.code === "unknown_command") return "Update Gaming Status to 2026.12.15 or later to see game details.";
  if (error.code === "not_found") return "This player's play history isn't saved in this Home Assistant.";
  if (error.code === "unauthorized") return "You don't have permission to see this player's play history.";
  return "Couldn't load this game's details.";
}

// A bar for each month, or each year once there are too many months.
function gamingStatusDetailsChartHTML(data) {
  const bars = data.bars || [];
  const most = Math.max(0, ...bars.map(b => b.seconds));
  // One bar says nothing the total doesn't.
  if (bars.length < 2 || !most) return "";
  const yearly = data.unit === "year";
  const name = (bar) => new Date(`${bar.start}T12:00:00`)
    .toLocaleDateString(undefined, yearly ? { year: "numeric" } : { month: "short", year: "numeric" });
  const best = bars.findIndex(b => b.seconds === most);
  return `
    <h3>Playtime by ${yearly ? "Year" : "Month"}</h3>
    <div class="chart" role="list">${bars.map((bar, i) => {
      const label = `${name(bar)}: ${gamingStatusHoursMinutes(bar.seconds)}`;
      return `<div class="slot" role="listitem" tabindex="0" data-tip="${gamingStatusEscapeHTML(label)}" aria-label="${gamingStatusEscapeHTML(label)}">`
        + (i === best ? `<span class="most" aria-hidden="true">${gamingStatusHoursMinutes(most)}</span>` : "")
        + `<div class="bar" style="height:${bar.seconds ? Math.max(2, bar.seconds / most * 100) : 0}%"></div></div>`;
    }).join("")}</div>
    <div class="ends"><span>${gamingStatusEscapeHTML(name(bars[0]))}</span><span>${gamingStatusEscapeHTML(name(bars[bars.length - 1]))}</span></div>`;
}

function gamingStatusDetailsUnlockHTML(unlock) {
  const escapeHTML = gamingStatusEscapeHTML;
  return `
    <li>${gamingStatusUnlockIconHTML(unlock)}
      <div><div class="name">${escapeHTML(unlock.name || "Achievement")}</div>
      ${unlock.description ? `<div class="sub">${escapeHTML(unlock.description)}</div>` : ""}</div>
      <div class="sub when">${escapeHTML(gamingStatusDetailsDate(unlock.unlocked_at))}</div>
    </li>`;
}

function gamingStatusDetailsBodyHTML(data) {
  const escapeHTML = gamingStatusEscapeHTML;
  const date = (session) => session ? escapeHTML(gamingStatusDetailsDate(session.start)) : "";
  const storeName = (key) => GAMING_STATUS_LIBRARY_ONLY_LABELS[key] || GAMING_STATUS_PLATFORM_LABELS[key] || key;
  const tile = (label, value, sub) => `<div class="tile"><div class="sub">${label}</div><div class="value">${escapeHTML(value)}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;
  const count = data.achievement_count || 0;
  const played = data.total_seconds > 0 || data.session_count > 0;
  let html = "";
  if (played) {
    html += `<div class="tiles">
      ${tile("Time played", gamingStatusHoursMinutes(data.total_seconds))}
      ${tile("Sessions", data.session_count.toLocaleString())}
      ${data.longest_session ? tile("Longest session", gamingStatusHoursMinutes(data.longest_session.seconds), date(data.longest_session)) : ""}
    </div>`;
  } else {
    html += `<p class="sub">${data.playing_now ? "The first session is still going." : "No sessions of this game are saved."}</p>`;
  }

  const facts = [];
  if (data.first_session) facts.push(["First session", date(data.first_session)]);
  if (data.last_session) facts.push(["Last session", `${date(data.last_session)}, ${gamingStatusHoursMinutes(data.last_session.seconds)}`]);
  const platforms = Object.entries(data.platforms || {}).sort((a, b) => b[1] - a[1]);
  if (platforms.length) {
    facts.push([platforms.length > 1 ? "Platforms" : "Platform", platforms.length > 1
      ? platforms.map(([name, seconds]) => `${escapeHTML(name)} ${gamingStatusHoursMinutes(seconds)}`).join("<br>")
      : escapeHTML(platforms[0][0])]);
  }
  for (const entry of data.library || []) {
    const name = escapeHTML(storeName(entry.platform));
    if (entry.achievements_total > 0 && entry.achievements_earned != null) {
      facts.push([`${name} ${entry.platform === "playstation" ? "trophies" : "achievements"}`,
        `${gamingStatusNum(entry.achievements_earned)} of ${gamingStatusNum(entry.achievements_total)}${entry.percent == null ? "" : ` (${Math.round(entry.percent * 10) / 10}%)`}`]);
    }
    // The store's own total, which includes play from before anything was saved here.
    if (entry.playtime_hours > 0) facts.push([`${name} lifetime playtime`, `${(Math.round(entry.playtime_hours * 10) / 10).toLocaleString()}h`]);
  }
  if (facts.length) html += `<dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;

  html += gamingStatusDetailsChartHTML(data);

  const unlocks = data.achievements || [];
  if (unlocks.length) {
    html += `<h3>Achievements Unlocked (${count.toLocaleString()})</h3>
      <ul class="unlocks">${unlocks.slice(0, GAMING_STATUS_DETAILS_UNLOCKS).map(gamingStatusDetailsUnlockHTML).join("")}</ul>
      ${unlocks.length > GAMING_STATUS_DETAILS_UNLOCKS ? `<button type="button" class="all">Show ${unlocks.length < count ? `Newest ${unlocks.length}` : "All"}</button>` : ""}`;
  }
  const since = gamingStatusDetailsDate(data.saved_since);
  if (since) html += `<p class="sub note">Play history saved here starts on ${escapeHTML(since)}. Earlier play isn't included.</p>`;
  return html;
}

const GAMING_STATUS_DETAILS_CSS = `
  dialog { box-sizing: border-box; width: min(480px, calc(100vw - 24px)); max-height: min(720px, calc(100dvh - 24px)); padding: 0; border: 0; overflow: hidden;
    border-radius: var(--ha-card-border-radius, 12px); color: var(--primary-text-color, #212121); font-family: var(--ha-font-family-body, Roboto, sans-serif); font-size: 14px; line-height: 1.4; text-align: start;
    background: var(--ha-dialog-surface-background, var(--mdc-theme-surface, var(--card-background-color, #fff))); box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4); }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: rgba(0, 0, 0, 0.5); }
  .scroll { overflow-y: auto; padding: 20px; }
  .close { position: absolute; top: 8px; right: 8px; z-index: 1; width: 36px; height: 36px; border: 0; border-radius: 50%; padding: 6px; cursor: pointer; background: var(--secondary-background-color, #eee); color: inherit; }
  .close svg { display: block; width: 24px; height: 24px; fill: currentColor; }
  .head { display: flex; gap: 16px; align-items: center; min-height: 36px; padding-right: 36px; }
  .head img { display: block; }
  .cover { flex: 0 0 auto; }
  .cover img { width: 96px; max-height: 144px; object-fit: contain; border-radius: 4px; }
  .who { min-width: 0; flex: 1; }
  h2 { margin: 0 0 4px; font-size: 20px; font-weight: 500; line-height: 1.25; overflow-wrap: anywhere; }
  h3 { margin: 20px 0 8px; font-size: 14px; font-weight: 600; }
  select { max-width: 100%; padding: 6px; font: inherit; color: inherit; background: var(--secondary-background-color, #eee); border: 1px solid var(--divider-color, #ccc); border-radius: 4px; }
  .sub { font-size: 12px; color: var(--secondary-text-color, #666); }
  p.sub { margin: 16px 0 0; }
  .now { color: var(--primary-text-color); font-size: 12px; margin-top: 4px; }
  .now::before { content: ""; display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: var(--success-color, #43a047); }
  .tiles { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
  .tile { flex: 1 1 110px; padding: 10px 12px; border-radius: 4px; background: var(--secondary-background-color, #eee); }
  .value { font-size: 20px; font-weight: 600; }
  dl { margin: 12px 0 0; }
  dl div { display: flex; justify-content: space-between; gap: 16px; padding: 7px 0; border-bottom: 1px solid var(--divider-color, #ddd); }
  dt { color: var(--secondary-text-color, #666); }
  dd { margin: 0; text-align: end; }
  .chart { display: flex; align-items: flex-end; height: 88px; padding-top: 16px; border-bottom: 1px solid var(--divider-color, #ddd); }
  .slot { position: relative; flex: 1 1 0; min-width: 0; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; }
  .bar { width: calc(100% - 2px); max-width: 24px; border-radius: 4px 4px 0 0; background: var(--primary-color, #03a9f4); }
  .slot:hover .bar, .slot:focus-visible .bar { filter: brightness(1.2); }
  /* The tallest bar fills its slot, so this sits just above it. */
  .most { position: absolute; bottom: 100%; font-size: 11px; line-height: 16px; white-space: nowrap; }
  .slot:first-child .most { left: 0; }
  .slot:last-child .most { right: 0; }
  .ends { display: flex; justify-content: space-between; margin-top: 4px; font-size: 11px; color: var(--secondary-text-color, #666); }
  .unlocks { list-style: none; margin: 0; padding: 0; }
  .unlocks li { display: grid; grid-template-columns: 36px 1fr auto; gap: 10px; align-items: center; padding: 6px 0; }
  .unlocks .name { font-weight: 500; }
  .unlocks .name, .unlocks .sub { overflow-wrap: anywhere; }
  .unlocks .when { white-space: nowrap; }
  .art { width: 36px; height: 36px; border-radius: 4px; overflow: hidden; }
  .art img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .art .official { box-sizing: border-box; padding: 2px; object-fit: contain; }
  .art svg { display: block; width: 22px; height: 22px; padding: 7px; }
  .art img ~ svg, .art .own ~ .official { display: none; }
  .all { margin-top: 8px; padding: 8px 14px; font: inherit; cursor: pointer; border: 1px solid var(--divider-color, #ccc); border-radius: 4px; background: transparent; color: inherit; }
  .tip { position: fixed; z-index: 2; display: none; pointer-events: none; padding: 5px 9px; border-radius: 4px; font-size: 12px; white-space: nowrap; background: rgba(20, 20, 20, 0.92); color: #fff; }`;

// The game's cover, or nothing if it has none or it doesn't load.
function gamingStatusDetailsShowCover(dialog, data) {
  const cover = dialog.querySelector(".cover");
  const url = gamingStatusArtUrl(data.cover_art);
  cover.hidden = !url;
  cover.replaceChildren();
  if (!url) return;
  const img = document.createElement("img");
  img.alt = "";
  img.addEventListener("error", () => { if (img.isConnected) cover.hidden = true; });
  img.src = url;
  cover.append(img);
}

function gamingStatusOpenDetails(card, game, entityIds) {
  const escapeHTML = gamingStatusEscapeHTML;
  const hass = card._hass;
  // In a shadow root of its own, inside the card's: the view's theme reaches
  // it there, and the card's own styles don't.
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  const names = entityIds.map(id => gamingStatusCleanPlayerName(hass.states[id].attributes.friendly_name || id));
  root.innerHTML = `
    <style>${GAMING_STATUS_DETAILS_CSS}</style>
    <dialog aria-labelledby="game">
      <button type="button" class="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg></button>
      <div class="scroll">
        
        <div class="head">
          <div class="cover" hidden></div>
          <div class="who">
            <h2 id="game">${escapeHTML(game)}</h2>
            ${names.length > 1
              ? `<select aria-label="Player">${names.map((name, i) => `<option value="${i}">${escapeHTML(name)}</option>`).join("")}</select>`
              : `<div class="sub">${escapeHTML(names[0])}</div>`}
            <div class="now" hidden>Playing now</div>
          </div>
        </div>
        <div class="body" aria-live="polite"></div>
      </div>
      <div class="tip"></div>
    </dialog>`;
  const dialog = root.querySelector("dialog");
  const body = root.querySelector(".body");
  const tip = root.querySelector(".tip");

  let asked = 0;
  const load = (entityId) => {
    const mine = ++asked;
    if (body.hasChildNodes()) body.style.opacity = "0.5";
    else body.innerHTML = `<p class="sub">Loading\u2026</p>`;
    hass.callWS({ type: "gaming_status/game_details", entity_id: entityId, game }).then((data) => {
      if (mine !== asked) return;
      body.style.opacity = "";
      root.querySelector("h2").textContent = data.game || game;
      root.querySelector(".now").hidden = !data.playing_now;
      gamingStatusDetailsShowCover(dialog, data);
      body.innerHTML = gamingStatusDetailsBodyHTML(data);
      const all = body.querySelector(".all");
      if (all) {
        all.addEventListener("click", () => {
          const list = body.querySelector(".unlocks");
          const next = list.children.length;
          list.insertAdjacentHTML("beforeend", data.achievements.slice(next).map(gamingStatusDetailsUnlockHTML).join(""));
          all.remove();
          // Keep the keyboard's place, now that the button is gone.
          list.children[next].tabIndex = -1;
          list.children[next].focus();
        });
      }
    }).catch((error) => {
      if (mine !== asked) return;
      body.style.opacity = "";
      root.querySelector(".now").hidden = true;
      body.innerHTML = `<p class="sub">${escapeHTML(gamingStatusDetailsError(error || {}))}</p>`;
    });
  };

  const showTip = (slot) => {
    if (!slot) {
      tip.style.display = "none";
      return;
    }
    tip.textContent = slot.dataset.tip;
    tip.style.display = "block";
    const at = slot.getBoundingClientRect();
    const left = at.left + at.width / 2 - tip.offsetWidth / 2;
    tip.style.left = `${Math.max(4, Math.min(left, innerWidth - tip.offsetWidth - 4))}px`;
    tip.style.top = `${at.top - 14}px`;
  };
  body.addEventListener("pointerover", (ev) => showTip(ev.target.closest(".slot")));
  body.addEventListener("pointerleave", () => showTip(null));
  body.addEventListener("focusin", (ev) => showTip(ev.target.closest(".slot")));
  body.addEventListener("focusout", () => showTip(null));
  root.querySelector(".scroll").addEventListener("scroll", () => showTip(null), { passive: true });
  // An image that won't load gives way to what's behind it. Errors don't bubble.
  body.addEventListener("error", (ev) => { if (ev.target.localName === "img") ev.target.remove(); }, true);

  const select = root.querySelector("select");
  if (select) select.addEventListener("change", () => load(entityIds[select.value]));
  root.querySelector(".close").addEventListener("click", () => dialog.close());
  // Only a click outside the box lands on the dialog itself.
  dialog.addEventListener("click", (ev) => { if (ev.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => {
    asked++;
    host.remove();
  });
  card.shadowRoot.append(host);
  dialog.showModal();
  load(entityIds[0]);
}

// ====================================================================
// REGISTRATION
// ====================================================================

// Card 1
// Registration is skipped for anything already defined, so loading this
// script twice (a duplicate dashboard resource, or the public page picking
// up a new cards URL) doesn't throw on the first define and abort the rest.
function gamingStatusDefine(name, cls) {
  if (!customElements.get(name)) customElements.define(name, cls);
}
function gamingStatusAddCustomCard(info) {
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === info.type)) window.customCards.push(info);
}

// Whether the viewer gave this card a height on a Sections dashboard, rather
// than the automatic one.
function gamingStatusHasFixedRows(config) {
  return typeof config?.grid_options?.rows === "number";
}

// Sizes on a Sections dashboard, where a section is 12 columns wide. The
// height is automatic, because every card's depends on what's in it. One
// that's been given a height scrolls inside it, instead of covering the card
// below.
for (const [cls, min_columns, min_rows] of [
  [GamingStatusCard, 6, 2],
  [GamingSlideshowCard, 6, 2],
  [GamingStatusWeeklyActivityCard, 9, 4],
  [GamingStatusDonutCard, 6, 3],
  [GamingStatusLeaderboardCard, 9, 2],
  [GamingStatusRecentActivityCard, 9, 2],
  [GamingStatusGameManagementCard, 6, 4],
  [GamingStatusPlaystationTrophiesCard, 9, 3],
  [GamingStatusCompletionTrackerCard, 6, 3],
  [GamingStatusStatsCard, 6, 3],
  [GamingStatusLibraryCard, 6, 4],
  [GamingStatusGamercardCard, 9, 3],
  [GamingStatusCalendarCard, 6, 4],
  [GamingStatusParentalControlsCard, 6, 3],
]) {
  cls.prototype.getGridOptions = () => ({ columns: 12, rows: "auto", min_columns, min_rows });
  const setConfig = cls.prototype.setConfig;
  cls.prototype.setConfig = function (config) {
    setConfig.call(this, config);
    const fixed = gamingStatusHasFixedRows(config);
    this.style.height = fixed ? "100%" : "";
    this.style.overflow = fixed ? "auto" : "";
    // Some cards hide themselves this way when there's nothing to show.
    if (fixed && !this.style.display) this.style.display = "block";
  };
}

gamingStatusDefine("gaming-status-card", GamingStatusCard);
gamingStatusDefine("gaming-status-card-editor", GamingStatusCardEditor);

// Card 2
gamingStatusDefine("gaming-slideshow-card", GamingSlideshowCard);
gamingStatusDefine(
  "gaming-slideshow-card-editor",
  GamingSlideshowCardEditor
);

// Card 3
gamingStatusDefine("gaming-status-chart-card", GamingStatusChartCard);
gamingStatusDefine("gaming-status-chart-editor", GamingStatusChartEditor);

// Card 4
gamingStatusDefine("gaming-status-donut-card", GamingStatusDonutCard);
gamingStatusDefine("gaming-status-donut-editor", GamingStatusDonutEditor);

// Card 5
gamingStatusDefine("gaming-status-leaderboard-card", GamingStatusLeaderboardCard);
gamingStatusDefine("gaming-status-leaderboard-editor", GamingStatusLeaderboardEditor);

// Card 6
gamingStatusDefine("gaming-status-game-chart-card", GamingStatusGameChartCard);
gamingStatusDefine("gaming-status-game-chart-editor", GamingStatusGameChartEditor);

// Card 7
gamingStatusDefine("gaming-status-recent-sessions-card", GamingStatusRecentSessionsCard);
gamingStatusDefine("gaming-status-recent-sessions-editor", GamingStatusRecentSessionsEditor);

// Card 7B
gamingStatusDefine("gaming-status-recent-achievements-card", GamingStatusRecentAchievementsCard);
gamingStatusDefine("gaming-status-recent-achievements-editor", GamingStatusRecentAchievementsEditor);

// Card 8
gamingStatusDefine("gaming-status-game-management-card", GamingStatusGameManagementCard);
gamingStatusDefine("gaming-status-game-management-editor", GamingStatusGameManagementEditor);

// Card 9
gamingStatusDefine("gaming-status-achievement-icons-card", GamingStatusAchievementIconsCard);
gamingStatusDefine("gaming-status-achievement-icons-editor", GamingStatusAchievementIconsEditor);

// Card 10
gamingStatusDefine("gaming-status-playstation-trophies-card", GamingStatusPlaystationTrophiesCard);
gamingStatusDefine("gaming-status-playstation-trophies-editor", GamingStatusPlaystationTrophiesEditor);

// Card 11
gamingStatusDefine("gaming-status-completion-card", GamingStatusCompletionCard);
gamingStatusDefine("gaming-status-completion-editor", GamingStatusCompletionEditor);

// Card 12
gamingStatusDefine("gaming-status-near-completion-card", GamingStatusNearCompletionCard);
gamingStatusDefine("gaming-status-near-completion-editor", GamingStatusNearCompletionEditor);

// Card 13
gamingStatusDefine("gaming-status-stats-card", GamingStatusStatsCard);
gamingStatusDefine("gaming-status-stats-editor", GamingStatusStatsEditor);

// Card 14
gamingStatusDefine("gaming-status-library-card", GamingStatusLibraryCard);
gamingStatusDefine("gaming-status-library-editor", GamingStatusLibraryEditor);

// Card 15
gamingStatusDefine("gaming-status-gamercard-card", GamingStatusGamercardCard);
gamingStatusDefine("gaming-status-gamercard-editor", GamingStatusGamercardEditor);

// Card 16
gamingStatusDefine("gaming-status-calendar-card", GamingStatusCalendarCard);
gamingStatusDefine("gaming-status-calendar-editor", GamingStatusCalendarEditor);

// Card 17
gamingStatusDefine("gaming-status-parental-controls-card", GamingStatusParentalControlsCard);
gamingStatusDefine("gaming-status-parental-controls-editor", GamingStatusParentalControlsEditor);

// Card 3 (merged: Weekly Hours + Weekly Games)
gamingStatusDefine("gaming-status-weekly-activity-card", GamingStatusWeeklyActivityCard);
gamingStatusDefine("gaming-status-weekly-activity-editor", GamingStatusWeeklyActivityEditor);

// Card 7 (merged: Recent Sessions + Recent Achievements + Achievement Icons)
gamingStatusDefine("gaming-status-recent-activity-card", GamingStatusRecentActivityCard);
gamingStatusDefine("gaming-status-recent-activity-editor", GamingStatusRecentActivityEditor);

// Card 11 (merged: 100% Completion + Near Completion)
gamingStatusDefine("gaming-status-completion-tracker-card", GamingStatusCompletionTrackerCard);
gamingStatusDefine("gaming-status-completion-tracker-editor", GamingStatusCompletionTrackerEditor);

// Inject into UI
window.customCards = window.customCards || [];

gamingStatusAddCustomCard({
  type: "gaming-status-card",
  name: "Gaming Status - List",
  preview: true,
  description:
    "A dependency-free unified dashboard list card for gaming status.",
});

gamingStatusAddCustomCard({
  type: "gaming-slideshow-card",
  name: "Gaming Status - Slideshow",
  preview: true,
  description: "A dynamic CSS-animated slideshow of active game hero images.",
});

gamingStatusAddCustomCard({
  type: "gaming-status-weekly-activity-card",
  name: "Gaming Status - Weekly Activity",
  preview: true,
  description:
    "A stacked bar chart of daily gaming hours, stacked by player or by game.",
});

gamingStatusAddCustomCard({
  type: "gaming-status-donut-card",
  name: "Gaming Status - Platforms",
  preview: true,
  description: "Aggregate platform split bar chart (Xbox / PlayStation / Nintendo / PC) across all players."
});

gamingStatusAddCustomCard({
  type: "gaming-status-leaderboard-card",
  name: "Gaming Status - Leaderboard",
  preview: true,
  description: "A dynamic standalone bar graph ranking the top players across chosen metrics."
});

gamingStatusAddCustomCard({
  type: "gaming-status-calendar-card",
  name: "Gaming Status - Year Calendar",
  preview: true,
  description: "A year of days shaded by hours played. Select a day to see its sessions."
});

gamingStatusAddCustomCard({
  type: "gaming-status-parental-controls-card",
  name: "Gaming Status - Parental Controls",
  preview: true,
  description: "Each player's screen time, curfew, and rating limit for today, with buttons for giving more time."
});

gamingStatusAddCustomCard({
  type: "gaming-status-recent-activity-card",
  name: "Gaming Status - Recent Activity",
  preview: true,
  description: "A configurable table (or icon grid) of recently completed sessions or unlocked achievements/trophies, with optional blurred artwork backgrounds."
});

gamingStatusAddCustomCard({
  type: "gaming-status-game-management-card",
  name: "Gaming Status - Game Management",
  preview: true,
  description: "Add a session, or rename, reassign, or permanently delete a game in a player's stored play history."
});

gamingStatusAddCustomCard({
  type: "gaming-status-playstation-trophies-card",
  name: "Gaming Status - PlayStation Trophies",
  preview: true,
  description: "A single player's lifetime Bronze/Silver/Gold/Platinum trophy totals."
});

gamingStatusAddCustomCard({
  type: "gaming-status-completion-tracker-card",
  name: "Gaming Status - Completion Tracker",
  preview: true,
  description: "A single player's 100%-complete or near-complete games, as a grid, slideshow, or ranked list."
});

gamingStatusAddCustomCard({
  type: "gaming-status-stats-card",
  name: "Gaming Status - Stats",
  preview: true,
  description: "A configurable two-column summary of a single player's completion/trophy/achievement stats."
});

gamingStatusAddCustomCard({
  type: "gaming-status-library-card",
  name: "Gaming Status - Library",
  preview: true,
  description: "A scrollable, artwork-and-stats list of a single player's game library for one platform."
});

gamingStatusAddCustomCard({
  type: "gaming-status-gamercard-card",
  name: "Gaming Status - Gamercard",
  preview: true,
  description: "An Exophase-style player summary card with avatar, blurred hero art, recent games and their achievement icons, and configurable stats."
});