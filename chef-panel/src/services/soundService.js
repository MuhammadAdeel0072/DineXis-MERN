// Sounds are made by the browser itself, so they work without the internet.
class SoundService {
    constructor() {
        this.context = null;
    }

    /** Browsers allow sound only after a tap or key press on the page. */
    async unlock() {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return false;
        this.context ||= new AudioContext();
        // resume() can wait forever without a tap, so do not wait for it long.
        await Promise.race([this.context.resume().catch(() => {}), new Promise((done) => setTimeout(done, 300))]);
        return this.context.state === 'running';
    }

    async play(notes) {
        if (!(await this.unlock())) return false;
        notes.forEach((frequency, i) => {
            const start = this.context.currentTime + i * 0.22;
            const tone = this.context.createOscillator();
            const volume = this.context.createGain();
            tone.frequency.value = frequency;
            volume.gain.setValueAtTime(0.5, start);
            volume.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
            tone.connect(volume).connect(this.context.destination);
            tone.start(start);
            tone.stop(start + 0.2);
        });
        return true;
    }

    playNewOrder() { return this.play([880, 1175, 880, 1175]); }

    playAlert() { return this.play([440, 330]); }
}

export default new SoundService();
