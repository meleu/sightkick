# Edited Drum parts are stored as Measure replacements in Player data

An Edited Drum part is stored in the Song's Player data as the Notes of each edited Measure, keyed by Measure index and written in Chart ticks, one set per difficulty. SightKick rebuilds it at load time by applying those Measures to the Original Drum part. The Song's folder files are always right and Clone Hero must keep playing the charter's version, so SightKick never writes the Chart. Measures are fixed when a Drum part is opened, so storing only the edited Measures is enough. That makes reverting one Measure a matter of deleting a key, and a Song counts as edited exactly when any key is left. Ticks only mean something against the Chart and Kit they were written for, so the edits also carry a fingerprint: the Chart file's hash plus the Kit flags from `song.ini`. When the fingerprint no longer matches, the edits become an Outdated Edited Drum part. SightKick keeps it but plays the Original Drum part, and the drummer can only discard it, or replace it whole by importing Player data from a file, because merging is out of scope.

## Considered Options

- **Writing the edits into `notes.chart` or `notes.mid`**: rejected. It would change what Clone Hero and YARG play, and the next rescan would treat the edited file as the truth.
- **Storing the whole edited Note list**: rejected. Reverting one Measure would need a diff against the Original Drum part, and nothing would record which Measures the drummer touched.
- **Storing Notes in seconds or as Beat and Step positions**: rejected. Off-grid Notes have no Step, and converting ticks to seconds and back loses the charter's exact timing.
