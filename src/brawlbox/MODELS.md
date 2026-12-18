# Brawlbox: adding units and models

Brawlbox is a multiplayer sandbox where players drop squads of units on a field and watch them fight.
The battle is seen from a high RTS camera, 40 to 150 m away and about 50 degrees down, with up to
thousands of units on screen. Every unit must be recognisable at a glance from there.

## Files

- `roster/<theme>.ts`: the theme's units as rows of stats. Pure data, no three.js (the battle rules import it).
- `looks/<theme>.ts`: `MODELS`, a custom model per unit id: `id: () => Part[]`.
- `parts.ts`: the helpers (`box`, `cyl`, `cone`, `ball`, `team`, `hat`, `weapon`, colours, and the generic bodies
  `man`, `rider`, `beast`, `bird`, `blob`, `cart`, `bot`, `drake`, `tree`, `ghost`, `spider`, `ballBody`, `ufo`, `tank`, `snake`).
  Read it first. Do not edit it: if you need another helper, write it in your own looks file.
- `unitTypes.ts`: the `Row` and `Opts` types, with a comment on every quirk. Read it. Do not edit it.

Only edit the roster and looks files of the themes you were given. Other people are editing the other
themes at the same time, in this same folder.

## Roster rows

`[id, name, icon, n, hp, dmg, rate, range, speed, r, opts, look]`

- `id`: lowercase letters only, unique across every roster file (check with a search of `roster/` before adding one).
- `icon`: one emoji for the unit's card. Try not to reuse one that is already in your theme.
- `n`: bodies per purchase. `rate`: seconds between attacks. `range`: 0 for melee. `speed`: metres a second (a man walks at 4).
- `r`: collision radius in metres. A man is 0.4, a horse 0.7, a giant 2.2, the largest thing so far 4. Up to 5 is fine.
- `opts`: the quirks. A healer has `heal` and `dmg` 0. A bomber has `kamikaze`, `boom` and `splash`.
  `spawn` and `split` must name an id that exists. Units on foot with range 2 or less cannot hit fliers.
- `look`: the generic fallback look. Keep one even when you write a custom model.
- Do not change the id or the stats of a row that is already there: prices were calibrated against them.
  Prices are worked out from the stats automatically, so there is no cost to write.
- For new units, stay within the spread of numbers already in the file for similar things, and give each one
  a job that nothing else in the theme does.

## Models

Write a custom model for every unit in your themes, old and new. The current ones are generic and look alike,
which is the problem to fix.

- A model is a list of parts. `+z` is forwards, feet on `y = 0`, sizes in metres, at true size
  (the roster's `look.s` is not applied to custom models). A man is 1.9 m tall.
- Fliers are lifted 4.5 m by the game: build them with their belly near `y = 0`.
- The body should sit within the collision circle (about `2r` wide); wings, weapons, tails and banners may stick out.
  A team-coloured disc of radius `r` is added underfoot for you.
- Go big where it suits the unit. A giant can be 8 m tall, a dragon 12 m long, a war machine 6 m high,
  a colossus 16 m. Raise `r` on a NEW unit to match; for an existing unit keep `r` and let the model overhang a little.
- Make the silhouette the identity: exaggerate the one thing that says what the unit is (a huge shield, a tall
  plume, antlers, a siege ladder, a sail, a tail club). Props at 1.5 times real size read better. Two units in
  one theme should never be told apart only by a weapon swap or a colour.
- Team colour is the only way players tell sides apart. Wrap parts in `team(...)` so that a good share of what is
  seen from above is team-coloured: tunic, cloak, banner, sail, shield face, armour plates, a stripe down the back.
  Everything else gets the unit's own colours. Never use pure red, blue, green or gold (the team colours) for
  non-team parts on large areas.
- Budget, in parts per model: squads of 8 or more bodies, at most 45; squads of 2 to 7, at most 90; single
  units, at most 220. Keep cylinders to 10 segments or fewer.
- No textures and no animation: the game bobs and turns the whole model.
- You can reuse a generic body as a base (`man({ b: 'man', ... })` returns parts) and add to it.

## Checking your work

- Types: `npx tsc --noEmit` from the repo root. Errors in other people's files can appear while they work:
  only fix your own.
- Looks: the dev server is running. `http://localhost:5173/brawlbox/?gallery=<theme>` stands every unit of a
  theme on a grid at true size, beside a 1.9 m man. Theme names: kingdom, wild, undead, arcane, monsters,
  machines, modern, future, silly, ancients, seafarers. Useful extras: `&only=id1,id2`, `&team=1` (blue),
  `&dist=40`, `&pitch=0.5`, `&x=..&z=..`. Open it in a browser tab of your own (create a new tab; never
  navigate or close a tab you did not open), take screenshots, and iterate until each unit reads clearly.
  Check at least one screenshot from far away (`&dist=120`). If no browser is available to you, say so in
  your report and rely on the type check and careful geometry.
- Do not commit, push, or run the build.
