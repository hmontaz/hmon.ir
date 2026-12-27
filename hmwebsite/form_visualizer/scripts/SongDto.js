export class SongDto {
    constructor({ title, artist, tempo, beatsPerBar, structure, audio }) {
        this.title = title;
        this.artist = artist;
        this.tempo = tempo;
        this.beatsPerBar = beatsPerBar;
        this.structure = structure;
        this.audio = audio;
    }
}
