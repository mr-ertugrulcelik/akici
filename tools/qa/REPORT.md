# QA report

Last full pass: 2026-12-24, by the UI/QA agent. Tested with Playwright and system Chrome at 390×844 (touch), 360×740 and 1280×800, in light and dark mode. A fake clock and seeded states covered:

- learned and due words
- 12-day streaks
- missed days, with and without freeze
- all grammar units done
- the daily new-word quota used up
- midnight rollover

`tools/qa/smoke.py` reports 0 console errors.

## Fixed (functional)

| Sev | Area | Issue |
|---|---|---|
| High | session.js | Re-asked items counted as first-try correct, inflating XP and accuracy |
| High | session.js | Leaving through the back button or tab bar lost grades, XP and streak. Progress is now saved once on any exit |
| High | session.js, grammar.js | A double tap on "Kontrol et" could re-grade a right answer as wrong. Submits are now guarded |
| High | check.js | An unchanged "fix" sentence could be accepted (unit 40). `'d` now reads as had or would, and `'s` as is or has |
| Med | check.js | Missing-apostrophe answers ("dont") are accepted with a hint. A typo that makes another real word is not accepted |
| Med | session.js, data.js | Homophones no longer appear as listening options. Distractors never share the target's Turkish meaning. Gap exercises have a findable token for all 2,991 words, and their distractors are inflected the same way as the answer |
| Med | store.js | "Zaten biliyorum" no longer uses up the new-word quota. A streak freeze covers each missed day |
| Med | home.js | The CTA text matches what the lesson actually contains. The streak is re-checked after midnight |
| Med | onboarding.js | The level test result is kept. The notification step cannot hang. A back button and step dots were added |
| Low | words.js | Search ranks results exact → prefix → substring |
| Low | ui.js | `goBack()`/`replaceRoute()` stop the back button from leaving the app after a deep link |
| Low | profile.js, notify.js | Import re-applies settings. The .ics file was rewritten (end time, escaping, line folding) |
| Low | check.js | Turkish circumflex is optional (dâhil = dahil) |

## Data audits
- All 921 Twemoji URLs return HTTP 200, with a native emoji fallback.
- check.js accepts every grammar answer.
- No duplicate-looking distractors were found.

## Open
- Sentence building and grammar "order" exercises accept only one word order. Allowing more would need an `alt` field in the data.
- Product decision: quitting a lesson after one answer still extends the streak.
- A keyboard-only review session hit the test's 40-step limit without reaching the results screen. It was not proven to be a bug.
- index.html: remove `aria-live` from `#app`.
- app.js: pass `history.state` to `replaceState` in redirects.
- Grammar unit 98, exercise 11: the options differ only by comma placement.
