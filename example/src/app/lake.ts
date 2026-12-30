import {signal} from '@angular/core';
import {Sailing, drawSloop, horizon, makeSloop} from './sailing';

export class SharedLake {
  readonly paired = signal(false);
  readonly connected = signal(false);
  readonly invited = signal(false);
  readonly state = signal<'off'|'asking'|'waiting'|'connecting'|'live'|'error'>('off');
  readonly far = signal(false);
  private socket?: WebSocket;
  private first = false;
  private room = '';
  private target?: number[];
  private position?: number[];
  private stream?: MediaStream;
  private audio?: AudioContext;
  private sink?: HTMLAudioElement;
  private gain?: GainNode;
  private peer?: RTCPeerConnection;
  private generation = 0;
  private retry?: number;
  private timer?: number;
  private frame = 0;
  private last = 0;
  private pong = 0;
  private timeout?: number;
  private art = makeSloop(true);
  constructor(private boat:Sailing) {}

  start(canvas:HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')!;
    const tick = () => {
      this.frame = requestAnimationFrame(tick);
      if (!this.target && !this.position) return;
      ctx.clearRect(0,0,canvas.width,canvas.height);
      if (!this.target) { this.position=undefined; return; }
      const dpr = Math.min(devicePixelRatio,1.5);
      const w = Math.round(canvas.clientWidth*dpr), h = Math.round(canvas.clientHeight*dpr);
      if (!w || !h) return;
      if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
      const p = this.position ??= this.target.slice();
      this.target.forEach((v,i)=>p[i]+=(v-p[i])*.22);
      const [x,scale,lift,heel,bob] = p;
      const aspect = w/h;
      const y = horizon + ((aspect < .8 ? .724 : .752)-horizon)*scale + bob;
      drawSloop(ctx,this.art,{x:x*aspect,y:y-lift,lift,heel,sail:Math.min(.178,aspect*.275)*scale},
        h,performance.now()/1000,true);
    };
    tick();
    this.connect();
    this.timer=window.setInterval(()=>this.update(),80);
  }

  private update() {
    const now=Date.now();
    const ws=this.socket;
    if (!ws || ws.readyState!==1) return;
    if (now-this.pong>25000) { ws.close(); this.clearPair(); return; }
    if (now-this.last>8000) { ws.send('ping'); this.last=now; }
    const p=this.boat.snapshot;
    if (!this.room || !p) return;
    if (ws.bufferedAmount<4096) this.send({type:'pose',p:p.map(n=>+n.toFixed(4))});
    const q=this.target;
    if (!q) return;
    const depth=Math.abs(p[1]-q[1]);
    this.boat.neighbor=depth<.14 && q[2]<.03 ? q[0] : undefined;
    const distance=Math.hypot(p[0]-q[0],depth,p[2]-q[2]);
    const level=Math.min(1,Math.max(0,(.55-distance)/.24));
    this.far.set(!level);
    this.gain?.gain.setTargetAtTime(level,0,.065);
    if (this.stream) this.stream.getAudioTracks()[0].enabled=level>0;
  }

  private connect() {
    const url=location.hostname==='plnv.github.io' ? 'wss://plnv-lake.plnv-studio.workers.dev/lake'
      : (location.protocol==='https:'?'wss://':'ws://')+location.host+'/lake';
    const ws=this.socket=new WebSocket(url);
    ws.onopen=()=>{this.connected.set(true); this.pong=Date.now();};
    ws.onclose=()=>{
      if (this.socket!==ws) return;
      this.connected.set(false);
      this.clearPair();
      this.retry=window.setTimeout(()=>this.connect(),4000);
    };
    ws.onmessage=({data})=>{
      if (ws!==this.socket) return;
      if (data==='pong') { this.pong=Date.now(); return; }
      const m=JSON.parse(data);
      switch(m.type) {
        case 'solo': this.clearPair(); break;
        case 'pair':
          this.clearPair();
          this.room=m.room;
          this.first=m.first;
          this.boat.berth=this.first?-.48:.48;
          this.paired.set(true);
          break;
        case 'pose':
          if (this.target && this.target[2]>.01 && m.p[2]===0)
            this.boat.touch(m.p[0]*innerWidth/innerHeight,.74,innerWidth/innerHeight,this.time(),false);
          this.target=m.p;
          break;
        case 'voice':
          this.invited.set(m.on);
          if (!m.on) this.stopVoice();
          else if (this.stream) this.join();
          break;
        case 'signal':
          if (this.peer) void this.negotiate(this.peer,{type:m.kind,sdp:m.sdp});
      }
    };
  }
  time=()=>0;
  private send(message:object) {
    if (this.room && this.socket?.readyState===1)
      this.socket.send(JSON.stringify({...message,room:this.room}));
  }
  private clearPair() {
    this.room='';
    this.stopVoice();
    this.paired.set(false);
    this.invited.set(false);
    this.boat.berth=0;
    this.boat.neighbor=undefined;
    this.target=undefined;
  }
  destroy() {
    this.clearPair();
    clearTimeout(this.retry);
    clearInterval(this.timer);
    cancelAnimationFrame(this.frame);
    this.socket?.close();
    this.socket=undefined;
  }
  stopVoice(error=false) {
    this.generation++;
    if (this.stream) this.send({type:'voice',on:false});
    clearTimeout(this.timeout);
    this.peer?.close();
    this.peer=undefined;
    this.stream?.getTracks().forEach(t=>t.stop());
    this.stream=undefined;
    void this.audio?.close();
    this.audio=undefined;
    if (this.sink) this.sink.srcObject=null;
    this.sink=undefined;
    this.gain=undefined;
    this.state.set(error?'error':'off');
  }
  async talk() {
    if (!this.room || document.hidden) return;
    if (this.stream || this.state()==='asking') return this.stopVoice();
    const id=++this.generation;
    this.state.set('asking');
    try {
      const audio=this.audio=new AudioContext();
      await audio.resume();
      if (id!==this.generation) return;
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if (id!==this.generation) { stream.getTracks().forEach(t=>t.stop()); return; }
      this.stream=stream;
      const track=stream.getAudioTracks()[0];
      track.enabled=false;
      track.onended=()=>{ if (id===this.generation) this.stopVoice(true); };
      this.state.set('waiting');
      this.send({type:'voice',on:true});
      if (this.invited()) this.join();
    } catch { if (id===this.generation) this.stopVoice(true); }
  }
  private join() {
    if (this.peer || !this.stream) return;
    try {
      this.state.set('connecting');
      const pc=this.peer=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
      this.timeout=window.setTimeout(()=>this.stopVoice(true),22000);
      pc.onconnectionstatechange=()=>{
        if (pc!==this.peer) return;
        if (pc.connectionState==='failed') this.stopVoice(true);
        if (pc.connectionState==='connected') { clearTimeout(this.timeout); this.state.set('live'); }
      };
      pc.ontrack=({track})=>{
        if (!this.audio || pc!==this.peer || track.kind!=='audio') return;
        const gain=this.gain=this.audio.createGain();
        gain.gain.value=0;
        // Keep Chromium pulling remote audio while Web Audio controls playback.
        const incoming=new MediaStream([track]);
        const sink=this.sink=new Audio();
        sink.muted=true;
        sink.srcObject=incoming;
        void sink.play().catch(()=>{});
        this.audio.createMediaStreamSource(incoming).connect(gain).connect(this.audio.destination);
      };
      pc.addTrack(this.stream.getAudioTracks()[0],this.stream);
      if (this.first) void this.negotiate(pc);
    } catch { this.stopVoice(true); }
  }
  // Bundle ICE candidates with the description so they can't overtake it.
  private async negotiate(pc:RTCPeerConnection,remote?:RTCSessionDescriptionInit) {
    try {
      if (remote) await pc.setRemoteDescription(remote);
      if (remote?.type==='answer') return;
      await pc.setLocalDescription();
      if (pc.iceGatheringState!=='complete') await new Promise<void>(resolve=>{
        const finish=()=>{ clearTimeout(timer); pc.onicegatheringstatechange=null; resolve(); };
        const timer=setTimeout(finish,3500);
        pc.onicegatheringstatechange=()=>{ if(pc.iceGatheringState==='complete') finish(); };
      });
      if (pc===this.peer) this.send({type:'signal',kind:pc.localDescription!.type,sdp:pc.localDescription!.sdp});
    } catch { if (pc===this.peer) this.stopVoice(true); }
  }
}
