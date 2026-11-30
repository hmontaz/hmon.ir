export class SectionDto {
    constructor({ name, label, length, unit, color, dontRepeat, repeat }) {
        this.name = name;
        this.label = label;
        this.length = length;
        this.unit = unit;
        this.color = color;
        this.dontRepeat = dontRepeat;
        this.repeat = repeat;
    }
}
