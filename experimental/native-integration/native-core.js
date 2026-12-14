/**
 * Native Integration Core
 * Wrappers for File System Access API and WebSerial API.
 */

export class NativeBridge {
    constructor() {
        this.fileHandle = null;
        this.port = null;
        this.reader = null;
        this.writer = null;
        this.keepReading = false;

        // Feature Detection
        this.supportsFileSystem = window.isSecureContext && typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function';
        this.supportsSerial = window.isSecureContext && typeof navigator.serial?.requestPort === 'function';
    }

    // --- File System API ---

    async openFile() {
        if (!this.supportsFileSystem) throw new Error("File System API not supported.");

        const [candidate] = await window.showOpenFilePicker({
            types: [{
                description: 'Text Files',
                accept: { 'text/plain': ['.txt', '.log', '.md'] }
            }],
            multiple: false
        });

        // Keep the previous save destination until the new file can be read.
        const file = await candidate.getFile();
        const content = await file.text();
        this.fileHandle = candidate;
        return {name: file.name, content};
    }

    async saveFile(content, saveAsNew = false) {
        if (!this.supportsFileSystem) throw new Error("File System API not supported.");

        let destination = this.fileHandle;
        if (saveAsNew || !destination) {
            destination = await window.showSaveFilePicker({
                types: [{
                    description: 'Text Files',
                    accept: { 'text/plain': ['.txt'] }
                }]
            });
        }

        const writable = await destination.createWritable();
        try {
            await writable.write(content);
            await writable.close();
        } catch (error) {
            await writable.abort?.().catch(() => {});
            throw error;
        }
        this.fileHandle = destination;
        return destination.name;
    }

    // --- WebSerial API ---

    async connectSerial(baudRate = 9600) {
        if (!this.supportsSerial) throw new Error("WebSerial API not supported.");
        if (this.port) return this.port.getInfo();
        const normalizedBaudRate = Number(baudRate);
        if (!Number.isInteger(normalizedBaudRate) || normalizedBaudRate < 300 || normalizedBaudRate > 3000000) {
            throw new RangeError('Baud rate must be an integer between 300 and 3000000.');
        }

        const requested = await navigator.serial.requestPort();
        await requested.open({ baudRate: normalizedBaudRate });
        // A failed open must not look like an active link on the next attempt.
        this.port = requested;

        this.keepReading = true;
        this.readLoop();

        return this.port.getInfo();
    }

    async disconnectSerial() {
        if (this.port) {
            this.keepReading = false;
            if (this.reader) await this.reader.cancel().catch(() => {});
            await this.port.close();
            this.port = null;
        }
    }

    async readLoop() {
        while (this.port && this.port.readable && this.keepReading) {
            this.reader = this.port.readable.getReader();
            try {
                while (true) {
                    const { value, done } = await this.reader.read();
                    if (done) break;
                    if (value && this.onSerialData) {
                        this.onSerialData(value);
                    }
                }
            } catch (error) {
                if (this.onSerialError) this.onSerialError(error);
                else console.info('Serial read stopped:', error?.message || error);
            } finally {
                this.reader.releaseLock();
            }
        }
    }

    async sendSerial(data) {
        if (this.port && this.port.writable) {
            const writer = this.port.writable.getWriter();
            try {
                const encoder = new TextEncoder();
                await writer.write(encoder.encode(String(data)));
            } finally {
                writer.releaseLock();
            }
        }
    }
}
