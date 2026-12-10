const BlankVideo = {
    tonic: '',
    mode: '',
    volume: 80,
    videoId: '8tPnX7OPo0Q',
    isBlank: true
};
function requiredElement(id) {
    const element = document.querySelector(`#${id}`);
    if (!element)
        throw new Error(`Required element #${id} was not found`);
    return element;
}
function setVisible(element, visible) {
    element.hidden = !visible;
    element.style.display = visible ? '' : 'none';
}
class ModePracticeUI {
    constructor(o) {
        const defaults = {
            data: []
        };
        this.options = Object.assign(Object.assign({}, defaults), o);
        this.initialize(this.options);
    }
    initialize(o) {
        this.data = o.data;
        this.currentMode = BlankVideo;
        this.touchedIds = [];
        this.tonics = [...new Set(this.options.data.map(a => a.tonic))].sort();
        this.modes = [...new Set(this.options.data.map(a => a.mode))];
        this.player = o.player;
        this.showPlayer = false;
        this.muted = false;
        this.minVolume = Math.min(...this.data.map(o => o.volume));
        this.maxVolume = Math.max(...this.data.map(o => o.volume));
        this.ui = {
            player: requiredElement('player'),
            title: requiredElement('div_title'),
            tonics: requiredElement('list_tonics'),
            modes: requiredElement('list_modes'),
            tonicsPanel: requiredElement('tonics-panel'),
            modesPanel: requiredElement('modes-panel'),
            controlTogglePlayer: requiredElement('control-toggle-player'),
            controlPlay: requiredElement('control-play'),
            controlPause: requiredElement('control-pause'),
            controlStop: requiredElement('control-stop'),
            controlVolume: requiredElement('control-volume'),
        };
        this.ui.controlTogglePlayer.title = 'Toggle Player';
        this.ui.controlPlay.title = 'Play';
        this.ui.controlPause.title = 'Pause';
        this.ui.controlStop.title = 'Stop';
        this.ui.controlVolume.value = '80';
        setVisible(this.ui.player, false);
        setVisible(this.ui.controlPlay, false);
        setVisible(this.ui.controlPause, false);
        setVisible(this.ui.controlStop, false);
        setVisible(this.ui.controlVolume, false);
        this.ui.tonicsPanel.addEventListener('toggle', () => this.updateTitle());
        this.ui.modesPanel.addEventListener('toggle', () => this.updateTitle());
        this.ui.controlVolume.addEventListener('input', () => this.setVolume());
        document.addEventListener('keydown', (event) => {
            if (event.code === 'Space' && !(event.target instanceof Element && event.target.closest('.selection-panel summary')))
                this.togglePlayVideo();
        });
        document.addEventListener('wheel', (event) => {
            const current = this.ui.controlVolume.valueAsNumber;
            const value = Math.max(0, Math.min(100, current - Math.sign(event.deltaY)));
            this.ui.controlVolume.value = String(value);
            this.setVolume();
        });
        this.fillTonics();
    }
    changeVideo() {
        this.loadVideo(this.data[0]);
    }
    loadVideo(video) {
        video = video || this.currentMode;
        this.currentMode = video;
        this.player.loadVideoById(video.videoId, video.startTime);
        this.updateTitle();
        this.setVolume();
    }
    updateTitle() {
        if (this.currentMode.isBlank) {
            this.ui.title.textContent = 'Select a Key and Mode';
            return;
        }
        const parts = [
            this.ui.tonicsPanel.open ? this.currentMode.tonic : '',
            this.ui.modesPanel.open ? this.currentMode.mode : ''
        ].filter(Boolean);
        this.ui.title.textContent = parts.join(' ') || 'Mode selected';
    }
    setVolume(volume) {
        const selectedVolume = volume !== null && volume !== void 0 ? volume : this.ui.controlVolume.valueAsNumber;
        const actualVolume = this.currentMode.volume * selectedVolume / this.maxVolume;
        this.player.setVolume(actualVolume);
    }
    fillTonics() {
        const elements = document.createDocumentFragment();
        for (const tonic of this.tonics) {
            const element = document.createElement('li');
            element.classList.add('option_button');
            element.dataset.tonic = tonic;
            element.addEventListener('click', () => {
                this.currentTonic = tonic;
                this.fillModes();
            });
            element.textContent = tonic;
            elements.append(element);
        }
        this.ui.tonics.replaceChildren(elements);
    }
    fillModes() {
        const elements = document.createDocumentFragment();
        const modes = this.data.filter(mode => mode.tonic === this.currentTonic);
        for (const mode of modes) {
            const element = document.createElement('li');
            element.classList.add('option_button');
            element.dataset.videoIndex = String(mode.index);
            element.addEventListener('click', () => {
                this.currentMode = mode;
                this.touchedIds.push(String(mode.index));
                this.loadVideo(mode);
            });
            element.textContent = `▶ ${mode.mode}`;
            elements.append(element);
        }
        this.ui.modes.replaceChildren(elements);
        this.updateUIState();
    }
    playVideo() {
        this.player.playVideo();
    }
    stopVideo() {
        this.player.stopVideo();
    }
    pauseVideo() {
        this.player.pauseVideo();
    }
    togglePlayVideo() {
        let state = this.player.getPlayerState();
        if (state == 1)
            this.pauseVideo();
        else
            this.playVideo();
    }
    updateUIState() {
        const state = this.player.getPlayerState();
        setVisible(this.ui.player, this.showPlayer);
        this.ui.controlTogglePlayer.classList.toggle('active-green', this.showPlayer);
        setVisible(this.ui.controlPlay, state !== 1 && !this.currentMode.isBlank);
        setVisible(this.ui.controlPause, state === 1);
        setVisible(this.ui.controlStop, state === 1 || state === 2);
        setVisible(this.ui.controlVolume, true);
        this.ui.tonics.querySelectorAll('li').forEach(element => {
            element.classList.toggle('selected', element.dataset.tonic === this.currentTonic);
        });
        this.ui.modes.querySelectorAll('li').forEach(element => {
            const videoIndex = element.dataset.videoIndex;
            element.classList.toggle('selected', videoIndex === String(this.currentMode.index));
            element.classList.toggle('touched', this.touchedIds.includes(videoIndex));
        });
    }
    togglePlayer() {
        this.showPlayer = !this.showPlayer;
        this.updateUIState();
    }
    toggleMute() {
        this.muted = !this.muted;
        this.updateUIState();
    }
    selectRandomMode() {
        const modesWithoutDronePads = this.data.filter(m => m.mode !== 'Drone Pad');
        if (modesWithoutDronePads.length === 0)
            return;
        const randomMode = modesWithoutDronePads[Math.floor(Math.random() * modesWithoutDronePads.length)];
        this.currentTonic = randomMode.tonic;
        this.fillModes();
        this.currentMode = randomMode;
        this.touchedIds.push(String(randomMode.index));
        this.loadVideo(randomMode);
        this.updateUIState();
    }
}
//# sourceMappingURL=ModePracticeUI.js.map