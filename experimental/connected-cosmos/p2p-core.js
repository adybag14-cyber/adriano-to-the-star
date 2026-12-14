// Same-origin, same-partition browser tabs only. This demo does not
// negotiate WebRTC, contact a tracker or open an internet connection.
const HELLO_INTERVAL = 5000;
const EXPIRY = 18000;

function instanceId() {
  const words = new Uint32Array(1);
  crypto.getRandomValues(words);
  return words[0].toString(16).padStart(8,'0');
}

export class P2PManager {
  constructor({ log = () => {}, onPeers = () => {} } = {}) {
    this.peers = new Map();
    this.nodeId = instanceId();
    this.log = log;
    this.onPeers = onPeers;
    this.wake = () => this.start();
    this.sleep = () => this.stop();
    this.start();
    window.addEventListener('pagehide',this.sleep);
    window.addEventListener('pageshow',this.wake);
  }

  get available() { return Boolean(this.channel); }

  start() {
    if (this.channel) return;
    try {
      this.channel = new BroadcastChannel('cosmic-p2p-discovery');
      this.channel.onmessage = event => this.receive(event.data);
      this.post('HELLO');
      this.timer = window.setInterval(() => {
        this.expire();
        this.post('HELLO');
      }, HELLO_INTERVAL);
    } catch {
      this.stop();
      this.log('Tab sharing is unavailable in this browser.');
    }
  }

  post(type,data) {
    if (!this.channel) return false;
    try {
      this.channel.postMessage({type, nodeId:this.nodeId, data});
      return true;
    } catch { return false; }
  }

  stop() {
    clearInterval(this.timer);
    this.post('LEAVE');
    this.channel?.close();
    this.channel = null;
    this.peers.clear();
    this.onPeers(this.peers);
  }

  expire(now = performance.now()) {
    let changed = false;
    for (const [id,seen] of this.peers) {
      if (now-seen >= EXPIRY) { this.peers.delete(id); changed = true; }
    }
    if (changed) this.onPeers(this.peers);
  }

  receive(message) {
    if (!message || typeof message !== 'object') return;
    const {nodeId,type,data} = message;
    if (typeof nodeId !== 'string' || !/^[a-f0-9]{8}$/.test(nodeId) || nodeId===this.nodeId) return;

    if (type==='LEAVE') {
      if (this.peers.delete(nodeId)) this.onPeers(this.peers);
      return;
    }
    if (type==='HELLO' || type==='HERE') {
      const fresh = !this.peers.has(nodeId);
      this.peers.set(nodeId,performance.now());
      if (fresh) this.onPeers(this.peers);
      // Only HELLO receives a response, otherwise two pages amplify it.
      if (type==='HELLO' && fresh) this.post('HERE');
    } else if (type==='RADIO_WAVE' && Array.isArray(data) && data.length===100 &&
        Array.from(data).every(sample=>Number.isFinite(sample) && Math.abs(sample)<=1)) {
      this.onRadioReceived?.(nodeId,data);
    } else if (type==='DATA_CHUNK' && data && typeof data.name==='string' && data.name.length<=72 &&
        Number.isFinite(data.temp) && Number.isSafeInteger(data.id)) {
      this.onDataReceived?.(nodeId,data);
    }
  }

  broadcastData(data) { return this.post('DATA_CHUNK',data); }
  broadcastRadio(samples) { return this.post('RADIO_WAVE',samples); }
}
