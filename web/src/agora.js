/* ==========================================================================
   Walk n' Talk · Integração Agora (só na versão hospedada com o servidor)
   - VoiceCall: professor de voz em tempo real (Conversational AI Engine),
     com sincronia labial do avatar 3D pelo volume do áudio do agente e
     legendas ao vivo vindas do canal de dados.
   - LiveRoom: sala de aula em vídeo (câmera, microfone, tela compartilhada).
   - ClassChat: chat da turma por Server-Sent Events.
   ========================================================================== */
const AgoraLink = (() => {
  const API = WNT_BASE;
  let sdkPromise = null;
  function loadSDK() {
    if (window.AgoraRTC) return Promise.resolve(window.AgoraRTC);
    if (!sdkPromise) sdkPromise = new Promise((ok, bad) => {
      const s = document.createElement('script'); s.src = API + '/vendor/AgoraRTC_N-production.js'; s.async = true;
      s.onload = () => { try { window.AgoraRTC.setLogLevel?.(3); } catch (e) { } ok(window.AgoraRTC); };
      s.onerror = () => { sdkPromise = null; bad(new Error('Não foi possível carregar o SDK da Agora')); };
      document.head.appendChild(s);
    });
    return sdkPromise;
  }
  async function post(path, data) {
    const r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Falha no servidor'), { status: r.status, detail: j.detail });
    return j;
  }

  /** remonta mensagens do canal de dados: "id|parte|total|base64" */
  function transcriptParser(onMsg) {
    const parts = new Map(), dec = new TextDecoder();
    return data => {
      try {
        const raw = typeof data === 'string' ? data : dec.decode(data);
        const [id, idx, sum, b64] = raw.split('|');
        if (!b64 && raw.trim().startsWith('{')) { onMsg(JSON.parse(raw)); return; }
        const total = +sum || 1;
        const rec = parts.get(id) || { n: total, got: {} }; rec.got[+idx || 1] = b64 || ''; parts.set(id, rec);
        if (Object.keys(rec.got).length < rec.n) return;
        parts.delete(id);
        const joined = Array.from({ length: rec.n }, (_, i) => rec.got[i + 1] || '').join('');
        const bin = atob(joined); const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
        onMsg(JSON.parse(dec.decode(bytes)));
      } catch (e) { /* mensagem não reconhecida */ }
    };
  }

  // ---------------------------------------------------------------- chamada de voz com o agente
  class VoiceCall {
    constructor(h) { this.h = h; this.state = 'idle'; this.client = null; this.mic = null; this.remote = null; this.agentId = null; this.t0 = 0; }
    async start(ctx) {
      if (this.state !== 'idle') return;
      this.set('connecting');
      try {
        const [AgoraRTC, s] = await Promise.all([loadSDK(), post('/api/agora/agent/start', ctx)]);
        this.session = s; this.agentId = s.agentId;
        const c = this.client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        const parse = transcriptParser(m => this.onData(m));
        c.on('stream-message', (uid, data) => parse(data));
        c.on('user-published', async (user, kind) => {
          if (kind !== 'audio') return;
          await c.subscribe(user, 'audio');
          this.remote = user.audioTrack; this.remote.play();
          this.h.onAgentAudio?.(() => this.remote ? this.remote.getVolumeLevel() : 0);
        });
        c.on('user-unpublished', (user, kind) => { if (kind === 'audio') { this.remote = null; this.h.onAgentAudio?.(null); } });
        c.on('user-left', () => { this.remote = null; this.h.onAgentAudio?.(null); this.h.onInfo?.('O professor saiu da chamada.'); });
        c.on('connection-state-change', st => { if (st === 'DISCONNECTED' && this.state === 'live') this.stop(); });
        await c.join(s.appId, s.channel, s.token, s.uid);
        this.mic = await AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true, AGC: true });
        await c.publish(this.mic);
        this.t0 = Date.now(); this.set('live');
        this.limit = setTimeout(() => this.stop(), (s.maxSessionMin || 15) * 60e3);
      } catch (e) {
        this.h.onError?.(e); await this.stop(true);
      }
    }
    onData(m) {
      const o = m && m.object;
      if (o === 'user.transcription') this.h.onUser?.(String(m.text || ''), !!m.final, m.turn_id);
      else if (o === 'assistant.transcription') this.h.onAgent?.(String(m.text || ''), m.turn_status, m.turn_id);
      else if (o === 'message.interrupt') this.h.onAgent?.('', 2, m.turn_id);
    }
    setMuted(on) { if (this.mic) this.mic.setEnabled(!on); }
    async stop(silent) {
      if (this.state === 'idle' || this.state === 'stopping') return;
      this.set('stopping'); clearTimeout(this.limit);
      this.h.onAgentAudio?.(null);
      try { if (this.agentId) await post('/api/agora/agent/stop', { agentId: this.agentId }); } catch (e) { }
      try { this.mic?.close(); } catch (e) { }
      try { await this.client?.leave(); } catch (e) { }
      this.client = this.mic = this.remote = null; this.agentId = null;
      this.set('idle');
      if (!silent) this.h.onEnd?.(Date.now() - this.t0);
    }
    set(st) { this.state = st; this.h.onState?.(st); }
  }

  // ---------------------------------------------------------------- sala de aula em vídeo
  class LiveRoom {
    constructor(h) { this.h = h; this.client = null; this.cam = null; this.mic = null; this.screen = null; this.users = new Map(); this.state = 'idle'; }
    async join(channel) {
      if (this.state !== 'idle') return;
      this.state = 'connecting'; this.h.onState?.('connecting');
      try {
        const [AgoraRTC, t] = await Promise.all([loadSDK(), post('/api/agora/token', { channel })]);
        this.A = AgoraRTC;
        const c = this.client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        c.on('user-published', async (user, kind) => { await c.subscribe(user, kind); this.users.set(user.uid, user); if (kind === 'audio') user.audioTrack.play(); this.h.onUsers?.(this.users); });
        c.on('user-unpublished', user => this.h.onUsers?.(this.users));
        c.on('user-left', user => { this.users.delete(user.uid); this.h.onUsers?.(this.users); });
        await c.join(t.appId, t.channel, t.token, t.uid);
        this.uid = t.uid;
        try { [this.mic, this.cam] = await AgoraRTC.createMicrophoneAndCameraTracks({ AEC: true, ANS: true }, { encoderConfig: '480p_1' }); }
        catch (e) { this.mic = await AgoraRTC.createMicrophoneAudioTrack().catch(() => null); this.cam = null; this.h.onInfo?.('Câmera indisponível: entrando só com áudio.'); }
        await c.publish([this.mic, this.cam].filter(Boolean));
        this.state = 'live'; this.h.onState?.('live'); this.h.onLocal?.(this.cam);
      } catch (e) { this.state = 'idle'; this.h.onState?.('idle'); this.h.onError?.(e); await this.leave(true); }
    }
    toggleMic() { if (!this.mic) return false; const on = !this.mic.enabled; this.mic.setEnabled(on); return on; }
    toggleCam() { if (!this.cam) return false; const on = !this.cam.enabled; this.cam.setEnabled(on); return on; }
    async toggleScreen() {
      if (!this.client || this.state !== 'live') return false;
      if (this.screen) { await this.client.unpublish(this.screen); this.screen.close(); this.screen = null; if (this.cam) await this.client.publish(this.cam); this.h.onLocal?.(this.cam); return false; }
      const tr = await this.A.createScreenVideoTrack({ encoderConfig: '1080p_1', optimizationMode: 'detail' }, 'disable');
      this.screen = Array.isArray(tr) ? tr[0] : tr;
      if (this.cam) await this.client.unpublish(this.cam);
      await this.client.publish(this.screen);
      this.screen.on('track-ended', () => this.toggleScreen());
      this.h.onLocal?.(this.screen);
      return true;
    }
    async leave(silent) {
      try { this.screen?.close(); this.cam?.close(); this.mic?.close(); } catch (e) { }
      try { await this.client?.leave(); } catch (e) { }
      this.client = this.cam = this.mic = this.screen = null; this.users.clear();
      if (this.state !== 'idle') { this.state = 'idle'; this.h.onState?.('idle'); }
      if (!silent) this.h.onUsers?.(this.users);
    }
  }

  // ---------------------------------------------------------------- chat da turma (SSE)
  class ClassChat {
    constructor(channel, h) {
      this.channel = channel; this.h = h;
      this.es = new EventSource(`${API}/api/chat/${encodeURIComponent(channel)}/stream`);
      this.es.addEventListener('hello', e => { const d = JSON.parse(e.data); (d.history || []).forEach(m => h.onMsg?.(m)); h.onPresence?.(d.online); });
      this.es.addEventListener('chat', e => h.onMsg?.(JSON.parse(e.data)));
      this.es.addEventListener('presence', e => h.onPresence?.(JSON.parse(e.data).online));
    }
    send(msg) { return post(`/api/chat/${encodeURIComponent(this.channel)}`, msg); }
    close() { try { this.es.close(); } catch (e) { } }
  }

  async function config() {
    if (!/^https?:$/.test(location.protocol) && !API) return null;
    try { const r = await fetch(API + '/api/config', { cache: 'no-store', credentials: 'same-origin' }); if (!r.ok) return null; const j = await r.json(); return j && j.app ? j : null; } catch (e) { return null; }
  }
  /** chamada JSON genérica à API do servidor (contas, progresso, conteúdo) */
  async function call(method, path, data) {
    const r = await fetch(API + path, { method, credentials: 'same-origin', headers: data ? { 'Content-Type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Falha no servidor'), { status: r.status, body: j });
    return j;
  }
  return { config, call, base: () => API, post, VoiceCall, LiveRoom, ClassChat, transcriptParser, loadSDK };
})();
