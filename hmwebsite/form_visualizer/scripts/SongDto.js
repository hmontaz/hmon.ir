export class SongDto {
    constructor({ title, code, name, artist, tempo, beatsPerBar, structure, audio }) {
        this.code = code;
        this.name = name ?? title;
        this.title = title ?? [code, name].filter(Boolean).join(" ");
        this.artist = artist;
        this.tempo = tempo;
        this.beatsPerBar = beatsPerBar;
        this.structure = structure;
        this.audio = audio;
    }
}
