# SightKick

SightKick is a drum practice app that turns rhythm-game charts into sheet music. A player picks a folder of songs, then performs or practices them.

## Language

**Song**:
One playable piece of music with its chart and audio, kept in a folder of its own.
_Avoid_: Track, chart

**Library**:
The **Songs** the player can currently open: those in the selected folder on desktop, or those downloaded in the browser.
_Avoid_: Song directory, collection

**Catalog**:
Every **Song** the app remembers, across all the **Libraries** the player has ever selected. A Song stays in it even while its folder is missing or after its download is removed.
_Avoid_: Song library, song list, database

**Player data**:
The facts about a **Song** that only the player can change, such as its like, **High scores** and **Edited Drum parts**. It outlives any change to the Song's folder.
_Avoid_: User data, metadata

**Folder data**:
The facts about a **Song** that come from the files in its folder, such as its name, artist and audio. The files are always right.
_Avoid_: Metadata, song info

**Chart**:
Everything written for a **Song** to be played in a rhythm game, across all instruments and difficulties. It's read from the Song's `notes.chart` or `notes.mid` file.
_Avoid_: Drum part, sheet music

**Drum part**:
What the drummer plays in a **Chart** at one **Difficulty**, as its **Measures**, **Notes** and tempo.
_Avoid_: Chart, drum chart, drum track

**Difficulty**:
One of the levels a **Chart** writes a **Drum part** at: easy, medium, hard or expert. The drummer chooses one Difficulty for every **Song**.
_Avoid_: Level

**Tier**:
How demanding a **Song**'s drums are overall, from 1 to 5, set by its **Chart**'s author. A Song may have no Tier.
_Avoid_: Intensity, rating, skill, difficulty

**Measure**:
One numbered stretch of a **Drum part** between two barlines. A **Note** belongs to the Measure it is drawn in, even when it was charted slightly before that Measure's barline.
_Avoid_: Bar

**Note**:
One **Drum** written in a **Drum part** at one moment, usually with one **Articulation**, though a **Chart** may accent or ghost a **Flam**. A Note whose Articulation the drummer writes always has exactly one. A double kick is a kick Note played with the other pedal, not a Drum of its own.
_Avoid_: Hit, gem

**Drum**:
One piece of the kit a **Note** can be written for, cymbals and kick included: kick, snare, hihat, ride, crash, and three toms.
_Avoid_: Element, lane, pad, key

**Kit**:
The **Drums** a **Drum part** can write, which depends on how its **Chart** was made. A five-lane Chart always plays its yellow lane on the hihat, and a Chart without pro drums has no cymbals.
_Avoid_: Drum set, lanes

**Flam**:
Two strokes on the same **Drum** so close together that they are written and scored as a single **Note**. A **Chart** either marks a Note as a Flam or writes exactly two close strokes, which SightKick reads as one Flam; three or more close strokes stay separate Notes. In a **Measure** the drummer edits, only a Note marked as a Flam is one, and two close strokes stay two Notes, though the sheet music still draws the earlier one as a grace note.
_Avoid_: Double hit, grace note

**Articulation**:
How a **Note** is struck: normal, accented, ghosted, or as a **Flam**. A double kick is not an Articulation: it says which foot plays a kick Note, not how the Note is struck.
_Avoid_: Kind, type, style, note type

**Count**:
The syllable a drummer says for a place in a **Measure**: a number, `e`, `&`, `a`, `trip` or `let`. The start of every **Beat** has a Count, even when nothing is played there; any other place has one only when a **Note** is played on it. **Notes** played at the same moment share one Count, a **Flam** has one, and a Note that falls between the places drummers have a syllable for has none. In 6/8 and other time signatures over 8, the numbers count 8th notes, not **Beats**.
_Avoid_: Beat number, syllable, count-in

**Lyrics**:
The words a **Chart** writes to be sung, split into syllables that each have their own moment. They belong to the Chart, not to a **Drum part**, so they are the same at every **Difficulty** and editing never changes them. A Chart may have none.
_Avoid_: Vocals, karaoke, words

**Lane**:
One of the colours a **Chart** writes **Notes** in. Several **Drums** can share a Lane, such as a tom and a cymbal of the same colour, so only one of them can be written at a moment.
_Avoid_: Track, column

**Disco flip**:
A stretch of a **Chart** that its author marked as having the snare and hihat written in each other's **Lanes**, so that a player on a four-pad game kit doesn't cross hands. The **Original Drum part** has every **Note** in it on the **Drum** really played. Swapped Lanes that the Chart doesn't mark are not a Disco flip.
_Avoid_: Disco beat, swapped lanes

**Hit**:
The player striking a drum.
_Avoid_: Note

**Perform mode**:
Playing a **Song** from start to finish with scoring on.
_Avoid_: Play mode, game mode

**Practice mode**:
Playing a **Song** with scoring off, free to repeat a **Loop** and change its speed.
_Avoid_: Training mode

**Loop**:
The run of consecutive **Measures** that **Practice mode** repeats, chosen by the drummer. Only a Loop shown on the sheet music counts as chosen.
_Avoid_: Selection, practice range, section

**High score**:
The best score the drummer has earned on one **Drum part** in **Perform mode**. The **Original Drum part** and its **Edited Drum part** each keep their own.
_Avoid_: Best score, record

## Editing

**Original Drum part**:
A **Drum part** as it is written in the **Song**'s **Chart**, which SightKick never changes.
_Avoid_: Original chart, source chart

**Edited Drum part**:
The drummer's own version of an **Original Drum part**, which SightKick plays in its place. It is **Player data**.
_Avoid_: Edited chart, custom chart, override

**Outdated Edited Drum part**:
An **Edited Drum part** made for a version of the **Chart** or **Kit** the **Song** no longer has. SightKick keeps it but plays the **Original Drum part**.
_Avoid_: Stale edits, broken edits

**Beat**:
One pulse of a **Measure**'s time signature: a quarter note in 4/4, a dotted quarter in 6/8.
_Avoid_: Count, pulse

**Subdivision**:
The number of equal **Steps** a **Beat** is split into, chosen per Beat.
_Avoid_: Resolution, quantize, snap

**Step**:
One of the equally spaced moments in a **Beat** where a **Note** can be written.
_Avoid_: Tick, slot.

**Cell**:
One **Drum**'s row at one **Step** of the **Grid**, which holds at most one **Note** or none.
_Avoid_: Step, square, slot

**Grid**:
A **Measure** laid out as one row per **Drum** in the **Kit** and one column per **Step**. The rows run top to bottom in the order the **Drums** sit on the staff: crash, hihat, ride, tom 1, tom 2, snare, tom 3, kick.
_Avoid_: Piano roll, step sequencer

**Off-grid Note**:
A **Note** that falls on none of its **Beat**'s **Steps**.
_Avoid_: Unquantized note, stray note
