# SightKick

SightKick is a drum practice app that turns rhythm-game charts into sheet music. A player picks a folder of songs, then performs or practises them.

## Language

**Song**:
One playable piece of music with its chart and audio, kept in a folder of its own.
_Avoid_: Track, chart

**Library**:
The folder the player currently has selected, and the **Songs** inside it.
_Avoid_: Song directory, collection

**Catalog**:
Every **Song** the app remembers, across all the **Libraries** the player has ever selected. A Song stays in it even while its folder is missing.
_Avoid_: Song library, song list, database

**Player data**:
The facts about a **Song** that only the player can change, such as its like and scores. It outlives any change to the Song's folder.
_Avoid_: User data, metadata

**Folder data**:
The facts about a **Song** that come from the files in its folder, such as its name, artist and audio. The files are always right.
_Avoid_: Metadata, song info

**Chart**:
Everything written for a **Song** to be played in a rhythm game, across all instruments and difficulties. It's read from the Song's `notes.chart` or `notes.mid` file.
_Avoid_: Drum part, sheet music

**Drum part**:
What the drummer plays in a **Chart** at one difficulty, as its **Measures**, **Notes** and tempo.
_Avoid_: Chart, drum chart, drum track

**Measure**:
One numbered stretch of a **Drum part** between two barlines. A **Note** belongs to the Measure it is drawn in, even when it was charted slightly before that Measure's barline.
_Avoid_: Bar

**Note**:
One drum written in a **Drum part** at one moment, possibly accented or ghosted.
_Avoid_: Hit, gem

**Hit**:
The player striking a drum.
_Avoid_: Note
