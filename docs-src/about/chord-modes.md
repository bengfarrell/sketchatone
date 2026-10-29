---
title: Chord Modes
description: Consistent harmonic layouts for keypad-based chord control
---

# Chord Modes

Chord modes solve a specific problem: when each song maps different chords to the same physical buttons, you build no muscle memory and have to re-learn the layout for every song.

The alternative is to assign each button a **harmonic function** — a numeric scale degree plus an alteration and chord structure — and let a shared harmonic context handle the key. The physical gesture for a I–V–vi–IV progression is then the same whether you're playing in C, G, or E♭. The chords change; your fingers don't.

`chordModes` defines the root degree, chromatic alteration, chord quality, extension, and optional display label for each button. Which mode is active, and which root it's transposed to, are set in `strummer.harmonicContext` and can be shifted at runtime by transpose actions.

## Configuration Overview

Three top-level sections work together:

- **`strummer.chordModes`** — the layouts themselves (numeric degree, alteration, quality, extension, and optional display label per button).
- **`strummer.harmonicContext`** — the starting `root` (e.g. `"C"`) and `mode` name (e.g. `"major"`).
- **`strummer.pitch`** — the shared `startingOffset` (semitones applied to every strummed note) and `startingOctave` (default register for chord-setting actions).

A `chord-mode` group rule then binds a set of buttons to those settings — the group action itself carries no root/mode/octave, so multiple button groups can share a single harmonic context.

```json
{
  "strummer": {
    "pitch":            { "startingOffset": 0, "startingOctave": 4 },
    "harmonicContext":  { "startingRoot": "C", "startingMode": "major" },
    "chordModes":       { "major": [ /* … 9 entries … */ ] },
    "actionRules": {
      "groups": [
        { "id": "chord-buttons", "name": "Chord Buttons",
          "buttons": ["button:1","button:2","button:3","button:4","button:5","button:6","button:7","button:8","button:9"] }
      ],
      "groupRules": [
        { "id": "chord-mode-rule", "groupId": "chord-buttons", "trigger": "press",
          "action": { "type": "chord-mode" } }
      ]
    }
  }
}
```

The `transpose` and `toggle-transpose` actions mutate the shared pitch offset, so pressing one of them shifts the effective root of every chord-mode button without changing the layout. See **[Action Rules → Pitch and Harmonic Context](/about/action-rules/#pitch-and-harmonic-context)** for the full config reference.

Both the web and Python/Kivy chord-mode dashboards show the octave beside the root and each chord, such as `C (oct 4)` and `D7 (oct 4)`. These octaves include the current pitch offset, including transposition across octave boundaries.

## How It Works

Each mode is an array of 9 objects, one per button. `degree` is a number from 1 to 7 measured from the major scale; `alteration` shifts that degree in semitones. Chord quality and extension are separate fields, while `display` is optional text used only as the UI label:

```json
"chordModes": {
  "major": [
    { "degree": 6, "alteration": 0, "quality": "minor", "extension": "none", "display": "vi" },
    { "degree": 2, "alteration": 0, "quality": "minor", "extension": "none", "display": "ii" },
    { "degree": 2, "alteration": 0, "quality": "major", "extension": "7", "display": "V/V7" },
    { "degree": 4, "alteration": 0, "quality": "major", "extension": "none", "display": "IV" },
    { "degree": 1, "alteration": 0, "quality": "major", "extension": "none", "display": "I" },
    { "degree": 7, "alteration": -1, "quality": "major", "extension": "none", "display": "bVII" },
    { "degree": 3, "alteration": 0, "quality": "minor", "extension": "none", "display": "iii" },
    { "degree": 5, "alteration": 0, "quality": "major", "extension": "none", "display": "V" },
    { "degree": 7, "alteration": 0, "quality": "diminished", "extension": "none", "display": "vii°" }
  ]
}
```

**Array position = button number.** Index 0 is button 1, index 1 is button 2, and so on up to index 8 = button 9. This makes the keypad layout explicit and readable directly from the config.

With `harmonicContext.startingRoot: "C"` and `startingMode: "major"`, button 5 (index 4, degree `1`, no alteration, major quality) produces a C major triad. Button 3's degree `2` with a dominant seventh extension produces D7; its `V/V7` display label is independent of the chord calculation. Applying a `+7` pitch offset shifts the effective root to G and the same button produces G major. The finger movement never changes.

| Field | Values | Meaning |
|-------|--------|---------|
| `degree` | integer 1–7 | Scale degree counted from the configured root, using major-scale pitch positions as the unaltered reference |
| `alteration` | integer semitones, usually -1, 0, or 1 | Chromatic adjustment; for example degree 7 with -1 produces bVII |
| `quality` | `major`, `minor`, `diminished`, `half-diminished`, `augmented`, `sus2`, `sus4`, `power` | Triad or base chord structure |
| `extension` | `none`, `6`, `7`, `maj7`, `9`, `maj9`, `add9`, `m7b5` | Chord extension; `7`/`9` mean dominant seventh/ninth, while `maj7`/`maj9` are major seventh/ninth; `m7b5` pairs only with `half-diminished` |
| `display` | any string (optional) | Label shown in the performance panel; does not affect the generated chord |
| `spelling` | `auto`, `flat`, `sharp` (optional) | Override the default enharmonic spelling for the chord root |

Chord-mode entries must use this explicit numeric schema; Roman-numeral strings are not parsed as chord degrees. Use `display` to show functional labels such as `V/V7` without coupling them to chord calculation.

`public/configs/default.json` uses this schema for all five modes. The minor
layout explicitly lowers degrees 3, 6, and 7 with `alteration: -1`, since numeric
degrees always reference the major scale. Secondary dominants labeled `V/V`
use degree 2, major quality, and extension `7`.

For half-diminished seventh chords, use `quality: "half-diminished"` with `extension: "m7b5"`. Degree 7 in C produces Bm7b5 (B, D, F, A), distinct from the fully diminished Bdim7 (B, D, F, Ab).

## 3×3 Keypad Layout

All diatonic modes (major, minor, jazz) follow the same positional logic, placing the tonic at center and dominant tension above it. This mirrors a standard numeric keypad:

```
[ 7 ]  [ 8 ]  [ 9 ]
[ 4 ]  [ 5 ]  [ 6 ]
[ 1 ]  [ 2 ]  [ 3 ]
```

- **Button 5 is always home** (I or i). Anchor your hand here.
- **Button 8 is always dominant** (V or v). Moving 8 → 5 is the universal tension-to-resolution gesture, in any key, in any song.
- **Buttons 6 and 3 are extension slots** — the two positions reserved for the most common chords that fall outside the diatonic seven.

The I–V–vi–IV pop progression (the basis of hundreds of songs) is always **5 → 8 → 1 → 4**, regardless of key or mode.

## Modes

### Major

```
[ 7 ] iii    [ 8 ] V      [ 9 ] vii°
[ 4 ] IV     [ 5 ] I      [ 6 ] ♭VII
[ 1 ] vi     [ 2 ] ii     [ 3 ] V/V
```

| Button | Degree | Quality | In C  | Notes |
|--------|--------|---------|-------|-------|
| 1 | vi   | minor | Am   | Submediant / relative minor |
| 2 | ii   | minor | Dm   | Supertonic |
| 3 | V/V  | dom7  | D7   | Secondary dominant — pulls toward V |
| 4 | IV   | major | F    | Subdominant |
| 5 | I    | major | C    | Tonic — home |
| 6 | ♭VII | major | B♭   | Borrowed from parallel minor — ubiquitous in rock |
| 7 | iii  | minor | Em   | Mediant |
| 8 | V    | major | G    | Dominant |
| 9 | vii° | dim   | Bdim | Leading tone |

`♭VII` at button 6 appears so often in rock and pop it earns a permanent slot rather than being treated as a breakout. `V/V` at button 3 adds unexpected momentum toward the dominant — common in gospel and classic pop.

### Minor

Natural minor scale. The two extension slots cover the most common departures from natural minor:

```
[ 7 ] III    [ 8 ] v      [ 9 ] VII
[ 4 ] iv     [ 5 ] i      [ 6 ] V
[ 1 ] VI     [ 2 ] ii°    [ 3 ] IV
```

| Button | Degree | Quality | In Am | Notes |
|--------|--------|---------|-------|-------|
| 1 | VI  | major | F    | Submediant |
| 2 | ii° | dim   | Bdim | Supertonic diminished |
| 3 | IV  | major | D    | Dorian borrowed IV — major subdominant, adds brightness |
| 4 | iv  | minor | Dm   | Subdominant |
| 5 | i   | minor | Am   | Tonic — home |
| 6 | V   | major | E    | Harmonic minor dominant — raised leading tone |
| 7 | III | major | C    | Mediant |
| 8 | v   | minor | Em   | Natural minor dominant (no leading tone) |
| 9 | VII | major | G    | Subtonic |

Button 6 (`V`) is the harmonic minor dominant: the raised 7th degree creates a leading tone that pulls back to the tonic. It's the `E` chord you'll notice at the end of minor progressions in the default config. Button 3 (`IV`) borrows the major subdominant from the parallel major — the Dorian brightness common in soul and R&B.

### Jazz

Same button positions as major, all chords voiced as 7ths:

```
[ 7 ] iii7      [ 8 ] V7       [ 9 ] vii7
[ 4 ] IVmaj7    [ 5 ] Imaj7    [ 6 ] ♭VIImaj7
[ 1 ] vi7       [ 2 ] ii7      [ 3 ] V/V7
```

| Button | Degree | Quality | In C     |
|--------|--------|---------|----------|
| 1 | vi   | m7   | Am7    |
| 2 | ii   | m7   | Dm7    |
| 3 | V/V  | 7    | D7     |
| 4 | IV   | maj7 | Fmaj7  |
| 5 | I    | maj7 | Cmaj7  |
| 6 | ♭VII | maj7 | B♭maj7 |
| 7 | iii  | m7   | Em7    |
| 8 | V    | 7    | G7     |
| 9 | vii  | m7   | Bm7    |

The same physical layout as major — switching between major and jazz modes changes the chord quality at each button without moving your hand. Note: button 9 uses `m7` (Bm7 in C) rather than the strictly correct `m7♭5` — consistent with the existing progressions in this project.

### Blues

Blues doesn't follow the diatonic degree model — all three core chords use dominant 7ths regardless of scale position. The layout keeps I7 at center and clusters the core three chords ergonomically, with 9th extensions adjacent and minor-color chords at the corners:

```
[ 7 ] V9     [ 8 ] V7     [ 9 ] ♭VII
[ 4 ] IV7    [ 5 ] I7     [ 6 ] I9
[ 1 ] i      [ 2 ] IV9    [ 3 ] iv
```

| Button | Degree | Quality | In C | Notes |
|--------|--------|---------|------|-------|
| 1 | i    | minor | Cm | Minor tonic color |
| 2 | IV   | 9     | F9 | Subdominant 9th |
| 3 | iv   | minor | Fm | Minor subdominant color |
| 4 | IV   | 7     | F7 | Core subdominant |
| 5 | I    | 7     | C7 | Core tonic — home |
| 6 | I    | 9     | C9 | Tonic 9th extension |
| 7 | V    | 9     | G9 | Dominant 9th extension |
| 8 | V    | 7     | G7 | Core dominant |
| 9 | ♭VII | major | B♭ | Turnaround / passing chord |

The 12-bar core (I7 → IV7 → V7) is always buttons **5 → 4 → 8**. The minor tonic and minor subdominant at the bottom corners add the darker, more plaintive character of minor blues.

### Power

Power chords (5ths only, no thirds) don't follow diatonic rules — any chromatic root is valid. The layout arranges the 9 most common positions ascending from the root, making the physical movement predictable:

```
[ 7 ] ♭VI5   [ 8 ] ♭VII5   [ 9 ] VII5
[ 4 ] ♭III5  [ 5 ] IV5     [ 6 ] V5
[ 1 ] I5     [ 2 ] ♭II5    [ 3 ] II5
```

| Button | Degree | In C  |
|--------|--------|-------|
| 1 | I    | C5  |
| 2 | ♭II  | D♭5 |
| 3 | II   | D5  |
| 4 | ♭III | E♭5 |
| 5 | IV   | F5  |
| 6 | V    | G5  |
| 7 | ♭VI  | A♭5 |
| 8 | ♭VII | B♭5 |
| 9 | VII  | B5  |

Pitch ascends left-to-right and bottom-to-top. The common rock move I → IV → V is **1 → 5 → 6**. The flat degrees (♭III, ♭VI, ♭VII) are the backbone of rock and metal riffing. ♭II appears in Phrygian-influenced metal and flamenco-influenced rock.

## Why Not Just Use Chord Progressions?

Chord progressions (see [Chords & Progressions](/about/chords-and-progressions/)) remain fully supported and are the right tool for song-specific sequences. Chord modes address a different need:

- **Progressions** = a fixed ordered list of chords for a specific song or section
- **Chord modes** = a positional layout where each button always means the same harmonic thing, and you choose the sequence while playing

Use progressions when you want to lock in a song's exact chord order. Use chord modes when you want the freedom to play any chord at any time without re-mapping buttons between songs.

## See Also

- **[Chords & Progressions](/about/chords-and-progressions/)** — Song-specific chord lists
- **[Action Rules](/about/action-rules/)** — Mapping buttons to chord changes
- **[Action Rules → Pitch and Harmonic Context](/about/action-rules/#pitch-and-harmonic-context)** — `strummer.pitch` and `strummer.harmonicContext` reference
