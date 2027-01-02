# The Daily · News-OSINT

A standalone newspaper front page and research desk for Omarchy. Core features and local Ollama analysis need no paid accounts or API keys; optional Antigravity analysis uses your signed-in account and its quota.

```sh
git clone https://github.com/vandrare/news-osint.git
cd news-osint
python3 install.py
news-osint
```

Run `python3 install.py`, then launch **The Daily** from your application menu or run `news-osint`.
Python 3.11+, Chromium, and Electron (for the floating reader) are required. The launcher starts a local server at
http://127.0.0.1:47831 and opens a separate Chromium app window. This is a local
web application, not a Quickshell panel. Run `python3 launch.py --server-only`
to use an existing browser instead.

## The Daily (0.2.0)

The full-width front page brings selected RSS headlines, weather, sports, and saved clippings together. Switch to **Research Desk** for the existing three-column workspace. Entering Research Desk on desktop restores the three-column layout, including the map/Wikipedia column. On small screens, Filters and Map remain toggleable overlays. A headline opens the floating reader; **Research this story** extracts local headline/excerpt suggestions, fills Search coverage and Wikipedia search with the strongest subject, and runs both searches; the news search keeps the desk’s existing source/date filters. Clicking another story-context tag synchronizes both searches again. Confirmed geographic subjects also populate the map search, center the map, and load their Wikipedia place profile; ambiguous names offer location choices. Selecting a city, region, or country in Wikipedia results also centers the map while loading its reference, without an extra Show on map click. People and non-geographic topics preserve the map. Place confirmation uses Wikipedia coordinates plus Wikidata instance/subclass types, rather than coordinates or the first search hit alone. Manual searches remain independent, and delayed linked lookups do not replace manually edited map/Wikipedia searches. The starting article stays visible above results, with clickable terms for refinement. Suggestions are heuristic and editable; no Ollama request is made. **Analyze** opens an analysis panel with Antigravity and local Ollama providers.

The shared header’s analysis button is available in both views. An upright wireframe globe turns its meridians across the sphere while a report is running; closing the panel keeps analysis running. A theme-colored dot and “Analysis ready” remain until the report is opened. The button then reads “View analysis” and retains the latest report for the session, even when another article is opened. Failed analyses remain accessible from the same button. The button has fixed dimensions matching the Settings button’s height; reduced-motion preferences disable the globe animation.

Settings now has General, The Daily, News, Weather, Sports, Appearance, and AI tabs. Advanced options live in accordions. The last settings tab is remembered; Cancel discards edits. Configure startup view, refresh interval, front-page sources, date range, reading size, forecast components, leagues, and favorite teams there. Editions offer every whole-number headline count from 6 through 14, with 8 as the default. Settings → The Daily → Newspaper appearance, above Section menu, controls reading size, serif headlines, and one- or two-column article layout. The chosen column count applies to every row, including the first, in both Your edition and feed views; small screens always use one column. Two columns are the default, and the first article uses the same card width, thumbnail size, and excerpt length as the others. Slots are shared evenly among selected feeds using their latest stories; spare slots are randomly distributed across feeds with remaining stories, and shortages are filled from the others. The selected stories retain newest-first display order. Saved valid counts, including 7, 9, 11, and 13, are retained exactly. Available stories are not dropped to force complete rows. Column, font, and reading-size changes reuse compatible saved headlines.

Settings → News provides up/down arrows on each source entry. Save applies that order to the Daily feed dropdown, Research Desk’s Sources list, and the front-page feed checkboxes; Cancel discards the draft order. Source names, URLs, enabled states, and feed selections remain attached to their entries when moved. Disabled sources retain their saved position and remain hidden from the dropdown and Research Desk until re-enabled. Your edition and All enabled feeds stay at the top of the dropdown. Source order persists in the existing source configuration.

The masthead reads “A Conservative Christian View.” Refresh edition is a text-style control with the same refresh behavior. Settings → The Daily → Section menu edits the six navigation labels and their order, with a reset option; menu changes do not rearrange the page sections. Cancel discards edits. The app footer shows News-OSint • The Daily • the current local date (for example, January 3rd 2027). The content footer shows THE DAILY • the same date and “Only the news in Context,” alongside Return to top. Dates update while the app remains open.

The bottom-right About icon opens a centered, theme-aware dialog with the release version, build number, Git revision/date, active theme, copyright, and project link. The footer keeps the compact version/build. Build identity is captured once when the backend starts: release `0.2.0` plus the number of commits in the checked-out history (for example, `0.2.0+build.58`). Local changes are marked with `*` in the footer and explained in About. Shallow checkouts identify the revision instead of reporting a partial count; source exports without Git report an unversioned build. Restart the backend after updating code to load the new build identity.

**News feeds** in the sub-header selects **Your edition** (the startup default), **All enabled feeds**, or an individual enabled RSS/Google News/custom feed from Settings. Individual and all-feed views show the available articles within the front-page date range, independently of the balanced edition’s headline count and selected sources. Articles retain their thumbnails, summaries, app-browser links, Research, Analyze, Follow, and Save actions. A status line identifies the feed, article count, date range, and update time; **Your edition** in the headline heading returns to the balanced selection. The selector’s label and position are editable in Settings → The Daily → Section menu. Disabling or removing the selected source returns to Your edition.

On desktop, the feed article list scrolls within a column matching the right sidebar’s current height; its heading and status stay outside that inner scroll area. Sidebar changes and window resizing update the height. On phones, articles flow normally down the page. Browsing does not change Research Desk filters or the source pool used by the edition panels. Manual and automatic edition refreshes also refresh the visible feed. The last five successfully loaded feed views retain up to 250 articles each in the local browser profile, keyed by source URLs and date range, for saved/offline fallback. Failed refreshes retain saved articles and label the failure; fresh empty results show an explicit empty state. Every reload starts with Your edition.

“More in your edition” sits below headlines and weather and above sports. Six optional panels use a three-column, two-row layout on desktop, two columns on narrower windows, and one on phones. Settings → The Daily controls their order, visibility, and item count (2–6, default 3):

- **Local Briefing** has its own city field in Settings → The Daily; a blank city follows the weather location. It searches Google News only, independently of front-page feed selections and whether Google News is enabled there. Include a state or country to disambiguate city names. More results expand in place, or open Google News.
- **Around the World** picks regional keyword matches from up to 200 recent selected-feed reports. It does not infer locations with AI.
- **Different Perspectives** groups similar headlines from distinct publishers, with source links and a Research action. These are approximate related-story groups, not bias ratings or independent fact checks.
- **Developing Stories** follows up to eight topics. Use Follow story on a headline or enter a topic in the panel. It counts previously unseen article URLs matching all topic words in selected-feed headlines/excerpts; View coverage marks the current matches seen and searches Research Desk. This tracks collected coverage rather than a complete event timeline.
- **On This Day** displays Wikipedia’s date-specific historical highlights, source links, and attribution.
- **Today’s Agenda** reads a 14-day window (today and the next 13 days) from a shared Google Calendar iCal feed, including all-day and ongoing events, recurring appointments, exceptions, and local time-zone boundaries. Events are grouped by date, with an expandable list beyond the panel’s item limit. Configure a calendar label, iCal address, and IANA time zone in Settings → The Daily. In Google Calendar, open Settings → your calendar → Integrate calendar, and copy the Secret address in iCal format (or a public iCal address). For calendars shared with you, the owner may need to provide this address; some organization policies disable export. A sharing link or calendar ID alone is insufficient. No OAuth/client key or sign-in popup is used. The connection is read-only. Never publish a secret iCal address.

Expanded On This Day entries have a 15px left indent and a blank line of space between entries. Developing Stories uses the same body font and line spacing as the other panel text.

Panels refresh in the background while The Daily is visible and retain dated saved content on failure. Local briefing, history, and agenda refresh every five minutes; world coverage, source comparisons, and followed topics update with the main headline refresh. Calendar snapshots are filtered again for the current 14-day window and time zone. Date headings distinguish today from future appointments; older one-day snapshots are not reused as a 14-day agenda. Common daily, weekly, monthly, and yearly recurrence rules are supported, including added dates, exclusions, moved and canceled occurrences. Unsupported rules are flagged with a link to the full calendar. The private feed URL stays in `~/.local/state/news-osint/agenda/settings.json`; the raw feed cache is in the same directory, with owner-only directory/file permissions. Agenda event snapshots remain in the local browser profile; calendar data is never added to AI requests automatically. Removing or replacing the connection clears its saved feed.

The first edition reads Isobar’s saved location and units without changing Isobar. You can import them again or select a separate city or coordinates in Settings → Weather. Forecasts come from Open-Meteo. Settings → Weather → Weather updates provides separate forecast and alert intervals: Manual only, 5, 10, 15, 30, or 60 minutes. Defaults remain 10 minutes for the forecast and 5 minutes for alerts. Each interval is saved independently. Periodic checks run while The Daily is visible, pause in Research Desk or a hidden app, and resume when it becomes visible; overdue checks run on return. Manual only stops periodic checks while retaining checks on startup, saving Settings, and Refresh edition. The backend forecast cache lasts five minutes so the five-minute option can request fresh provider data; alerts retain their five-minute cache. Providers may publish unchanged observations between checks. Failed attempts retain the existing cached-forecast behavior and retry at the selected interval. A condition icon appears beside the current temperature. Settings → Weather offers Colorful (natural weather colors, default) or Theme-aware (the active theme’s accent) icons for current conditions and daily forecasts. NWS alerts appear above the temperature, ordered by severity, with expandable descriptions, instructions, expiry, and links to the official forecast. Alerts follow their selected interval; expired, test, and canceled alerts are excluded. Outside NWS U.S. coverage or when a check fails, the section explicitly labels the limitation instead of claiming there are no alerts. Windy’s interactive radar appears below the forecast with a location marker (toggle Show a pin at the selected weather-map location in Settings → Weather) and can expand into the larger weather popup, with an external Windy link as a fallback. Both Windy maps follow the weather location by default, or can use a separate location selected in Settings → Weather. Research Desk can keep its last map position (default), or use the weather or Windy location as its map home. Windy retains its branding, colors, legend, and playback controls. The inline embed unloads when the front page is hidden, and the popup embed unloads when closed. Forecast refreshes do not reload the inline map. Windy manages its own radar updates independently of these intervals. Video is deferred.

The Daily saves the last successful headlines, forecast, and league scores in the app’s local browser profile. On startup it shows the saved edition immediately, labeled with its saved time, and refreshes each section in the background. Failed refreshes retain the saved content; an all-feeds failure does not overwrite it with an empty edition. Changing feeds, date range, headline count, location, units, or sports preferences discards incompatible saved sections. Weather alerts are checked live and are never restored from this edition cache. Windy remains an online map, and externally hosted story images may require a connection. The first launch needs a successful refresh to create the saved edition.

NHL, NFL, MLB, and PGA Tour use public ESPN endpoints without keys. The sports section uses four columns on wide windows, two on medium windows, and one on phones. Team leagues display two team summaries by default, adjustable from one to four in Settings → Sports. Summaries show the last completed game’s box score (NHL periods, NFL quarters, MLB runs/hits/errors) and the next game’s date, time, and venue, plus a live game when available. Settings → Sports provides independent news-link counts for NHL, NFL, MLB, and PGA Tour, from 0–5 each (default two). Zero hides the links and their spacing for that sport. These counts are independent of the score-summary count; existing shared counts or a disabled headlines setting are retained when upgrading. Favorites appear first and count toward the limit; team headings omit decorative stars. Times use the device’s time zone; unconfirmed times and missing schedules are labeled. Scoreboards refresh each minute while visible; weather and scores display fetch times and cached status. These public endpoints may change or be unavailable. No scheduled games and unavailable data have separate states. Preferences remain in the existing browser profile; feed and provider caches remain local.

PGA Tour is enabled as the fourth sport and can be hidden in Settings → Sports. Its card shows the current tournament when live, otherwise the latest completed tournament, with the top three shown initially, provider-reported positions (including ties), score relative to par, and holes completed or F for finished. Full leaderboard expands the entire field inside the PGA column, including missed cuts and withdrawals, with its own scroll area; Show top 3 collapses it again. Expansion and scroll position survive background refreshes for the same tournament. Below are the next tournament’s dates, host course/location, and a link to the full event. Dates are shown as tournament calendar dates, avoiding timezone shifts to the previous day; unpublished tee times are explicitly labeled. Golf has its own 0–5 news-link count (default two) and follows the same refresh/cache behavior. The 1–4 team-summary limit does not change its top-three preview or full leaderboard. Season-boundary fallbacks consult adjacent-year calendars when needed. Failed refreshes retain the saved leaderboard and mark it as cached; a saved live board is labeled “Last reported live.”

## Features

- Resizable 25% search / 50% news / 25% map columns; collapsible sidebars and expanded map.
- Google News RSS with query-specific searches, plus BBC World, Guardian World, Al Jazeera, NPR World, France 24.
- Headline and publisher excerpt search with phrases, implicit AND, OR, and -exclusions. Enter in Search coverage submits the same search as Search news; the button and results header show progress, and completed results identify the submitted query.
- Publication date and source filters; saved searches and optional auto refresh.
- Manual Google News research links and CSV export.
- Feed-supplied thumbnails appear to the left of story text with 15px spacing; missing or failed images leave a text-only story.
- 16px headlines and scrollbars that follow the current Omarchy palette.
- Select text in a headline or excerpt to search Wikipedia, find map matches, or search news.
- Floating, frameless article reader with a single startup show, centered nonanimated opening, independent width and height settings, back/forward, reload, close, and open-in-browser controls.
- Selectable StarDock-style overview (default) or detailed map, both following Omarchy's palette, with country names hidden and city labels retained.
- News and Wikipedia search tabs; look up people, organizations, events, and subjects, then search news about the selected topic.
- Wikipedia place search, latitude/longitude navigation, Wikipedia/Wikidata profiles, infobox facts, and expandable article sections beneath the map.
- Manually linked story locations, map pins, and population dates where available.
- Source health and timestamps, 5-minute feed caching, last-good results when feeds fail.
- Settings for adding, testing, renaming, enabling, disabling, and removing RSS/Atom sources.
- Bookmarks with notes and attached locations/Wikipedia references; export saved research as JSON.
- Conservative grouping of similar headlines with every publisher still accessible.
- OPML feed import/export and restoration of map, panels, reference, and saved/news view.
- Google research presets for official sources, PDF reports, and academic PDFs, with an editable query.

## Feed settings

Open **Settings** in the header and use **News sources** to manage feeds. The six initial entries
are Google News, BBC World, The Guardian, Al Jazeera, NPR World, and France 24.
Enter a name and RSS or Atom URL, select **Add to list**, then **Save changes**.
**Test feed** checks the URL and reports how many readable stories it provides.
Newly added feeds are selected automatically in the sidebar and use the same
news cards, search, date filters, source health, article reader, and CSV export.

Existing entries can be renamed, edited, disabled, or removed. Disabled feeds
are retained in settings but are not fetched or offered in the sidebar. **Cancel**
discards the current edits. Changes are stored in
`~/.local/state/news-osint/sources.json`, separately from the source repository;
your custom feed addresses are not committed to Git. Settings apply to this
computer. Saved searches retain their source selections for feeds that still exist.

Google News's default feed URL retains its query-specific search behavior. If
you replace that URL, it is read and filtered as an ordinary RSS/Atom feed.

**Import OPML** merges feeds into the current settings draft and skips existing
URLs. Review the entries, then save to apply them. Importing does not overwrite
existing entries. **Export OPML** downloads the current draft, including disabled
feeds; app-specific identifiers preserve the Google News behavior on reimport.

## Map appearance

**Settings → Preferred map** offers two appearances:

- **StarDock-style overview** (default): subdued colors blended from the theme's
  background and foreground, with coastlines, rivers, borders, urban areas, and
  small city labels. Roads, buildings, airports, and extra geographic labels are hidden.
- **Detailed map**: the previous themed map with roads, buildings, and more detail
  for closer inspection. Water retains its 15% theme-blue / 85% background blend.

Choose a map and **Save changes** to apply it; **Cancel** keeps the current map.
Switching retains the map position, zoom, story markers, and location searches.
Settings also offers dots, pins, or crosshairs in four sizes, from extra small to large. By default, linked
locations use themed dots and the selected location uses a larger pin. Marker
preferences are saved locally and apply to both map appearances.
The preference is saved in the app's local browser profile. Map-only changes
leave the current news or Saved view in place.

The overview adapts StarDock's surface/text color relationships: sea at 5% and
land at 13% of the theme foreground over its background, with subdued outlines.
Both appearances use MapLibre and OpenFreeMap's online tiles and label fonts.
The cached style definition can be reused when unavailable, but map data still
needs connectivity or existing browser cache; a fully bundled offline map is a
separate capability.

## Research, saved stories, and workspace

**Research** in the header or text-selection toolbar opens the Google query
builder. Presets include general web search, official sources (UN, EU, and
`.gov`), PDF reports, and academic PDFs (`.edu` / `.ac.uk`). You can add domains,
date bounds, and excluded terms, or edit the query directly. **Open in app browser**
uses regular Google web search, not Google News. Results
are browsed directly and are not scraped or imported into the news column.
Google dates are page-date estimates, not verified event dates. **Save query**
keeps the query in the sidebar's saved searches.

Use **Save** on a story, then **Saved** in the header to view its retained
headline, publisher excerpt, and link even after it leaves the RSS feed. Add
notes and explicitly attach the current Wikipedia reference or selected map
location. Locations manually linked to that story are retained automatically.
**Export saved research** downloads bookmarks, notes, locations, and reference
links as JSON. Saved stories do not contain a full copy of the publisher page.

**Group similar coverage** groups near-matching headlines while keeping each
original publisher and its article link under **Other coverage**. This uses a
conservative text-similarity rule, not a verified event classification or a
claim that reports independently corroborate each other. Turn it off for a flat
feed. Duplicate URLs are removed; matching headlines at distinct publisher URLs
are retained.

The app restores the last map view, selected reference and location, panel
visibility, and news/saved view. It also keeps the last successful news result
for the current search. If a refresh fails, matching cached coverage is shown
with its last check time. Source health displays collection times and marks
stale offline cache separately from unavailable sources with no cache. Saved
references can show cached background when Wikipedia cannot be refreshed.

## Coverage and limitations

Google News receives the search query and publication window directly; publisher
feeds are filtered locally. Google News results identify the original publisher
and are marked “via Google News”; article links route through Google News.
The feed is used as a personal, noncommercial feed reader and requires no key.
Its availability and coverage are not guaranteed. Google results are not
rejected when a search term appears in the article body but not its headline.

Search covers the stories returned by the selected RSS feeds. Choosing
seven days does not retrieve a seven-day archive. It only filters the feed's
available entries. This is not a comprehensive web search or a Google scraper.
The “Google News” button also opens a separate Google News search.

Summaries are publisher-provided feed excerpts, not AI-written summaries or full
article copies. Locations are selected manually; articles are not automatically
geocoded, and a pin does not verify the location of an event. Place search uses
geolocated English Wikipedia articles and accepts `latitude, longitude`; it is
not a street-address geocoder. Hierarchy and population coverage vary by entity.
Wikipedia infobox label/value pairs are rendered as plain text in a collapsible
facts table; not all articles have an infobox. Scripts and Wikipedia page styles
are never embedded. Images and flags are not copied into this table.
The first version has individual pins, not marker clustering.

## Floating article reader

Click **Read article** to open the publisher's page in a separate,
reusable Electron reader window. It has no native title bar, address bar, tabs,
or status bar. Drag the narrow control strip to move it; resize the window edges.
Escape or Ctrl+W closes it. Alt+Left/Right navigates history and Ctrl+R reloads.
Normal clicks on news, Wikipedia/history references, Explore this date, Open calendar, sports Box score/event links, Windy/source credits, and Google research links open in this same app browser. An explicit **Open in system browser** control remains in the reader for pages that need it. Modified clicks retain the host browser’s normal behavior. Publisher styling,
cookie prompts, sign-ins, and paywalls remain in effect; only scrollbars are themed.
Set the reader’s width and height independently in **Settings → Appearance → Article reader** (default 1280 × 1024). The preferred dimensions are saved with the app preferences and sent when launching the reader. Close an existing reader before opening a new one to apply a changed size. The reader opens centered without animation or post-opening moves/resizes; each dimension shrinks independently to fit smaller screens. Legacy saved window geometry no longer controls opening size.

The reader uses the installed system Electron and a separate browser session in
`~/.local/state/news-osint/reader/`. Publisher pages have no Node.js access or
app control bridge; sandboxing and context isolation are enabled. Reader launch
requests require a same-origin POST from the local app. Logs are written to
`~/.local/state/news-osint/reader.log`.

On Hyprland, the reader uses `hyprctl` to float and center only its own window. When Omarchy’s titlebar plugin is loaded, a reader-specific `hyprbars:no_bar` exception hides the extra desktop titlebar; the reader retains one close button and its draggable toolbar.
This is needed because Wayland does not expose global window positions through
Electron. An existing reader-specific floating rule may remain in your desktop
configuration, but should not force a fixed size. Other Electron windows keep
their existing layout behavior. Other desktops use Electron's native restoration
where supported; window positioning under other Wayland compositors can differ.

## Wikipedia research

Select **Wikipedia** in the left sidebar to search people and general topics as
well as places. Selecting a result loads its introduction, facts table, and
expandable sections beneath the map. **Search news about this** switches back
to News with the topic filled in. **Read full article** uses the floating reader.
Geolocated articles offer **Show on map**; selecting a person or general subject
does not move the map. Article sections load on demand as plain text.

Headlines are plain, selectable text. Highlight a phrase in a headline or
publisher excerpt to open a small research toolbar. **Wikipedia** fills and runs
the left Wikipedia search; **Find on map** shows possible matches on the right
before you choose a location; **Search news** searches for the selected phrase.
The map action can link the chosen location to the original story. Escape,
clicking elsewhere, or scrolling dismisses the toolbar. **Read article** remains
the action for opening the floating reader.

Country names are hidden in both map appearances while city labels remain
visible at suitable zooms.

News, map tiles, and new place profiles require the internet. Previously fetched
news and profiles are cached on disk. Free third-party services may change or
be unavailable; source failures are shown without inventing substitute stories.

## Data and privacy

The server binds only to 127.0.0.1. No account or analytics. Theme files are read,
never edited; desktop theme changes are polled every three seconds. Backend
cache and logs: `~/.local/state/news-osint/`. Saved searches, layout, and manually
linked locations live in the dedicated Chromium profile in that directory.
Bookmarks, notes, attached references, workspace state, and recent cached results
also live in that browser profile's local storage. They are not committed to Git.
The server remains available after closing the window for fast reopening.

Requests go to the configured publishers, Wikipedia/Wikidata, and OpenFreeMap.
Google News receives news queries when its source is selected, and Google is
also contacted when you explicitly open a Google research link. Publishers
are contacted when you open their articles. Browser extensions in your normal
profile do not run in this separate app profile.

## Attribution

- Map renderer: [MapLibre GL JS](https://maplibre.org/) 6.16.0, BSD-3-Clause.
- Map hosting: [OpenFreeMap](https://openfreemap.org/), OpenMapTiles,
  [OpenStreetMap contributors](https://www.openstreetmap.org/copyright); map attribution is displayed.
- Wikipedia excerpts: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/),
  truncated for display with a link to the original article and revision history.
- Wikidata structured facts: CC0. Each profile links to its entity.
- News excerpts and headlines remain the property of their publishers and link to the original story.

The MapLibre bundle and its license are stored in `static/vendor/` so the app
does not fetch executable JavaScript from a CDN at startup.

## AI analysis: Antigravity or Ollama

**Settings → AI** selects the provider, its model, background-research preference, and default report depth. Antigravity is the default provider, using your existing signed-in `agy` CLI account; **Detailed** is its default mode. **Account default** uses your account’s current model, or click **Check provider / refresh models** and pin a model explicitly. No API key or new subscription is created by this app. Provider selection is also available in the analysis panel, and Brief/Detailed preferences are remembered separately for each provider. Failures never switch providers silently.

Antigravity is contacted only when you request analysis or explicitly check its models. There is no quota polling, automatic login, timer, or sign-in command. If authentication expires, sign in separately with `agy login` and retry. Article text and supplied context are sent to Antigravity when that provider is selected. Optional public background research returns a separate context explanation with numbered source links and dates; these references do not count as article quotations and are not independently fact-checked by the app. Runs use temporary workspaces, stdin prompt input, per-run denial of file/terminal/MCP/interactive-browser actions, and a bounded timeout. Background research can be disabled. The integration uses the documented [Antigravity headless CLI](https://antigravity.google/docs/cli/headless/).

Ollama remains the local provider. Select it in Settings → AI and check its models. The backend talks directly to `http://127.0.0.1:11434`, excluding remote/cloud Ollama tags. No model is downloaded automatically. The default local model is `daily` when installed; a removed local model can fall back to an installed local model. Ollama uses only the article and user-supplied context, without web research. It follows the [chat API](https://docs.ollama.com/api/chat) and [structured output schema](https://docs.ollama.com/capabilities/structured-outputs).

Use **Analyze** on a news or saved story. The panel defaults to **Extracted page text** and automatically attempts to load
the article when opened. It stays editable during loading; late responses do not
overwrite pasted text or a newly selected story. If extraction fails, use
**Use RSS excerpt** explicitly or paste text. RSS uses the headline and excerpt
when available; the RSS button is disabled if the feed supplies no excerpt.
**Load article text** attempts public-page extraction; review the editable text,
or paste article text yourself using Ctrl+V or **Paste from clipboard**. Clipboard
access may require the browser’s permission; Ctrl+V remains available if access
is denied. Google News wrapper links are resolved to publisher URLs automatically when
possible. This uses Google’s undocumented article-link RPC, which can change or
be rate-limited ([protocol reference](https://github.com/dbernheisel/google_news_decoder)).
If resolution fails, use **Open source** and copy the publisher’s address into
**Article URL**, then load again, or paste the text.
Extraction does not bypass logins or paywalls and
may include unrelated paragraphs or miss article content. Failed extraction keeps
the existing text. Inputs require 200–20,000 characters; extraction beyond that
limit is marked as truncated. Edited text is marked as pasted/edited.

Choose a political context from the dropdown: country-specific (default),
**Assume US politics**, **Local US politics** (state, county, city, school board),
Israeli, UK, European/EU, international/geopolitics, nonpolitical, or **Custom context**.
Local US analysis focuses on local policy framing rather than assuming national
party affiliation. Custom context supports other countries and regional contexts;
existing saved context text is retained. The last context used for analysis is
remembered. Choose **Brief** (Ollama’s initial default) for up to two short summary points, claims, and
supporting quotations, or **Detailed** for a fuller report. The selected mode is
remembered and recorded in the report/PDF. Both modes analyze the same supplied
text and use the same uncertainty and quotation checks. Then use **Analyze text**. Detailed reports now explain the story before the summary. Results contain a summary,
claims made by the text, political context, a **Policy ideology** assessment and rationale, a separate **Partisan alignment** stance/target/rationale, supporting quotations, and limitations. Opposition to a government is not automatically left-wing or right-wing. The prompt uses the selected country’s context and does not infer an article’s framing from remembered author or publisher reputation. Quotations must match supplied text (ignoring whitespace), or
they are removed. RSS excerpts cannot receive a definitive leaning label, and
each political assessment requires a matching article quotation tagged as supporting policy ideology, partisan alignment, or both. Background notes cannot provide article evidence. This verifies
quotation presence, not the model's interpretation. It is experimental framing
analysis, not a fact check, publisher rating, or calibrated confidence score.

**Recent context · optional** accepts up to 4,000 characters of background notes, plus a source/URL and date. Notes remain separate from the article and are treated as unverified user-supplied material, not instructions or independently checked facts. The results distinguish article context, supplied context, and unknowns/conflicts. Empty or unusable optional context fields are explicitly marked as not established with a limitation, rather than discarding an otherwise usable report. Notes are retained per story for the current app session. The report/PDF includes the supplied text, source, date, and unverified label. Missing metadata and post-cutoff events are not guessed.

Analysis runs only on demand, one generation at a time, with a four-minute request timeout. Ollama Brief mode allows 1,800 output tokens and Detailed 4,096, with a longer explanation target of up to 1,000 words overall. If an Ollama response is truncated, the app retries once with shorter instructions and up to 4,096 Brief / 6,144 Detailed output tokens, respecting reported context headroom and the remaining time budget. Partial JSON is never displayed as a completed analysis. Live progress shows model checking/loading, response generation,
quotation validation, elapsed time, and received response characters. These are
observed stages rather than a completion percentage; partial model output is not
displayed as validated analysis. The model stays loaded for 5 idle minutes after
a generation to reduce reload delays. Thinking remains off and the context
window stays at 12,288 tokens in both modes. Closing the panel lets the request finish; click Analyze to reopen it.
Exact Ollama results are cached locally for 30 days (Antigravity: 24 hours), separately keyed by provider/model, background-research choice where applicable, source text, title, political
context, recent notes/source/date, article metadata, model digest, source type, Brief/Detailed mode, and analysis version. Article downloads still
contact the publisher; inference goes to the explicitly selected provider. External background research is available only through Antigravity.
Cached analysis contains generated summaries and quoted passages in the app's
existing cache directory. Model selection and political context are saved in the
local browser profile. Use **Save to PDF…** below a completed analysis to open Chromium's print dialog.
Choose **Save as PDF**, then **Save** to choose the filename and folder. The report
contains the title, publisher and source link, model, analysis time and text type,
political context, summary, claims, policy ideology and partisan alignment, supplied recent context with source/date, quotations, and limitations.
It prints on a white background across as many pages as needed, without the app
controls or source-text editor. Changing the text or context hides the PDF button
until a new analysis is ready. Canceling printing returns to the analysis.

Coverage comparison is not part of this initial version.

## Optional desktop Ollama orb (Omarchy)

`python3 install_orb.py` installs and enables the user-owned Omarchy plugin
`local.news-osint.ollama-orb` by linking `desktop/ollama-orb` into
`~/.config/omarchy/plugins/`. The installer backs up `shell.json` before enabling
it through the normal Omarchy plugin command. Omarchy with Quickshell is required;
the news app itself still works without the desktop plugin.

The transparent 300 × 300 overlay is anchored 100 pixels from the bottom-right
screen edges. It uses the classic **Composing** dotted-ribbon animation from
[Thinking Orbs](https://schoolees.github.io/thinking-orbs/) at **0.50× speed**,
scaled into the 300px panel. Its dot colors follow the active Omarchy accent,
foreground, and muted palette. It does not take keyboard focus or intercept
mouse clicks. It appears during **News-OSINT's** local Ollama
inference and fades out afterward, including on errors. Fade-in and fade-out
each take 450 milliseconds. Cached analyses and models kept warm while idle do
not activate it. Other apps' Ollama requests are
not monitored. The animation is capped at 20 FPS and stops completely while hidden.

The backend publishes only model, mode, stage, PID and a timestamp to
`~/.local/state/news-osint/ollama-activity.json`, with a heartbeat during inference.
No article text is included. If the backend crashes, the orb hides after eight
seconds without a fresh heartbeat. `NEWS_OSINT_STATE` can override the state
folder; the backend and shell must use the same value.

Disable with `omarchy plugin disable local.news-osint.ollama-orb`; enable again
with `omarchy plugin enable local.news-osint.ollama-orb`. The activity overlay
lifecycle was originally adapted from
[macd2/OmarchyAgentOrb](https://github.com/macd2/OmarchyAgentOrb),
pinned to commit `99ac3b2b793884e742b6db268d18dc6c8906eda4`, copyright 2026 macd2,
under the MIT license included in `desktop/ollama-orb/LICENSE`.
The Composing geometry is adapted from Schoolees/thinking-orbs under the MIT
license; see `desktop/ollama-orb/ATTRIBUTION.md` and `LICENSE.thinking-orbs`.
The animation runs locally using Canvas 2D, with no runtime downloads or web view.

If a plugin rescan retains the cached QML, use `omarchy restart shell` to apply
renderer changes.

## Development

`python3 server.py --port 47831` runs the server. No pip or npm install is needed
to run the app. `python3 -m unittest discover -s tests -v` runs backend tests.
`node --check static/app.js` checks the frontend's syntax.
`node --test tests/geometry.test.cjs` checks geometry validation and display fallback.
`node --test tests/research-utils.test.mjs` checks grouping, Google queries, and OPML escaping.
`node --test tests/map-styles.test.mjs` checks map appearances and theme palettes.
