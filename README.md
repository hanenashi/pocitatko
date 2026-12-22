# Pociťátko

[Install Pociťátko](https://raw.githubusercontent.com/hanenashi/pocitatko/main/pocitatko.user.js) · Current version: **0.8.0**

Pociťátko is a read-only browser userscript concept for helping moderate
image-caption contests on Okoun.

## Why

Finding a winner by hand becomes difficult when a round has many captions,
short reactions, nested replies, and several pages of history. Counting only
`!` posts is fast, but it loses context and can mistake captions, jokes,
discussion, and votes for one another.

Pociťátko aims to make the evidence easy to inspect without taking the human
decision away from the moderator.

## Club plugins

Pociťátko has a shared Okoun core and separate rule plugins for individual
clubs. The core owns page loading, normalized posts, the review overlay,
manual corrections, settings, and safety. A plugin decides how its club finds
round boundaries and entries, counts points, selects a suggested winner, and
formats copied results.

The first plugin preserves the existing `vymysli_vtipny_textik` workflow. New
clubs can use different rules without adding club-specific guesses to the
shared core. Plugins are bundled into the same installable userscript for now.

Version 0.8.0 is deliberately local-only. It reads the currently open public
board page and older pages explicitly requested by the reviewer, performs the
count in memory, and offers copyable result text. It has no account sign-in,
remote persistence, background collection, or historical-statistics layer.

## Modern Okoun support

Version 0.8.0 runs on modern Okoun at `okoun.cz` and classic Okoun at
`prastary.okoun.cz`. The former `kapybara.okoun.cz` and `www.okoun.cz`
addresses remain accepted as transition aliases.

The source and round review workflow is shared with classic Okoun, while a
round-wide selector chooses exactly one voting system:

- **Příspěvky !** counts direct reply posts with one vote per author and
  keeps the existing manual exclusion controls;
- **Nativní reakce Kapybary** sums the visible `+1`, `!`, `!!!`, fish, and
  facepalm counters and does not add reply posts.

Reply-post mode remains the default. Kapybara does not currently expose the
authors behind aggregate reaction counters, so native mode cannot verify
duplicate voters. Pociťátko states this limitation in the review instead of
presenting aggregate reactions as unique people.

Kapybara can omit visible direct-parent links in compact/mobile post layouts.
When that happens, Pociťátko falls back to the post's stable thread ID so
reply votes remain attached to the competition entry instead of disappearing.

The optional **Zahrnout obrázky v odpovědích jako soutěžní** switch handles
entries accidentally posted as replies. It is off by default, marks every
included reply-image card, and stops that image post from also being counted
as a reaction to its parent.

Replies aimed outside the selected competition entries remain excluded, but
their summary can be expanded to inspect every author, text, target and source
post link.

## Development

The maintainable source lives in `src/`: shared parsing and settings under
`src/core/`, club behavior under `src/plugins/`, and browser UI under
`src/ui/`. The root `pocitatko.user.js` is a generated, committed bundle so the
direct install link remains simple and reliable.

```sh
npm install
npm run build
npm run check
```

`npm run check` fails when the published userscript no longer matches its
modules. Update `src/metadata.txt`, `src/constants.js`, `VERSION`, this README,
and `package.json` together when bumping a release.

## How

The userscript would:

- read the board's visible posts and reply relationships;
- load older board pages when the source image is no longer on the newest page;
- let the reviewer visually choose and confirm the round's original image,
  including an assignment posted as a reply to the preceding result;
- suggest a round end from the first later winner announcement and allow a
  manual end override;
- identify likely rounds, source images, captions, reactions, and announcements;
- display each round in a visual review overlay;
- show every candidate alongside its image, text, reactions, authors, and links
  back to the original posts;
- flag uncertain classifications instead of hiding them;
- suggest a winner using one included vote per reacting user; `!`, `!!`,
  `!!!!!`, and mixed punctuation such as `!@&$+` have equal weight;
- on Kapybara, let the reviewer switch the whole round between deduplicated
  reply-post votes and aggregate native reactions without mixing the two;
- allow manual corrections, exclusions, tie handling, and winner selection;
- show every shared leader when the top score is tied and let the reviewer
  either choose one winner or preserve and copy the tie result;
- let the reviewer exclude and restore replies that are discussion rather than
  votes, recalculating the suggestion immediately;
- provide copyable result text without posting it automatically.

The floating Pociťátko button can be dragged with a mouse or finger. Its
position is remembered and kept inside the visible browser area. The
userscript manager's settings menu can hide it, show it again, or reset a
troublesome saved position and restore the button to its safe default.

On narrow screens the header actions and candidate cards use two-column grids
to leave more vertical room for the evidence.

The tool should remain strictly read-only. It must not post, edit, delete, or
vote on behalf of anyone.

## Design direction

The central idea is to model the board as a reply graph:

```text
source image -> caption candidates -> reactions and discussion -> review result
```

Punctuation and reaction counts are useful clues, but not the whole decision.
Every suggestion should show its supporting evidence and remain easy to
override.

## Project notes

See [battleplan.md](battleplan.md) for the detailed product, parsing, overlay,
scoring, safety, and testing plan.

## Versioning

The userscript version is recorded in both [`VERSION`](VERSION) and the
userscript metadata. Every coding update should bump the patch version, update
the README version, commit the change, and push it so the install link always
points at the latest published script.
