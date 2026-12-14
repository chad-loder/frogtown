# The music

Composed and played by the generator of [Synthwave_City](https://github.com/highsierralabs/Synthwave_City)
by Kris E. Granholm (MIT license), and recorded by `scripts/music.ts`. Nothing in it is sampled.

It gets darker and faster from level to level, as the day ends:

| Folder | Station | Beats a minute | Level |
|---|---|---|---|
| `velvet/` | Velvet, chillwave | 84 | Elysian Valley |
| `sunset/` | Sunset FM, outrun | 105 | The Channel |
| `obsidian/` | Obsidian, darksynth | 112 | Cesar Chavez Bridge |
| `ciao/` | "Bella ciao" as darksynth | 126 | Alameda Street |

"Bella ciao" is the traditional song of the Italian partisans. The tune (`../bella-ciao.ts`) is as Wikipedia and Wikibooks
write it down; `scripts/bella-ciao.ts` arranges it for the synthesizers of Obsidian. It plays along with the protest (`../riot`).

Each folder has the same 16 bars (a verse and a chorus) once per layer: `base` (kick and chords), `bass`, `drums`,
`arp` and `lead`. `../live-music.ts` plays them in step and turns them on as the player gets things done. `note`, `crash`,
`fill` and `riser` are single sounds that go on top, and `track.json` has the tempo and the chords.
A layer has 0.2 s more at both ends, because an MP3 adds silence there.
