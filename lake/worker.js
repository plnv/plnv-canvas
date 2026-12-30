export default {
  fetch(request, env) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')
    const local = ['127.0.0.1','localhost'].includes(url.hostname)
    if (url.pathname !== '/lake' || request.headers.get('Upgrade') !== 'websocket' ||
        origin !== (local ? url.origin : 'https://plnv.github.io')) return new Response(null,{status:403})
    return env.LAKE.get(env.LAKE.idFromName('public')).fetch(request)
  }
}

export class Lake {
  clients = new Set()
  fetch() {
    if (this.clients.size >= 100) return new Response(null,{status:503})
    const [client, socket] = Object.values(new WebSocketPair())
    socket.accept()
    const user = {socket, peer:null, voice:false, last:Date.now(), count:0, since:Date.now()}
    const other = [...this.clients].find(u=>!u.peer)
    this.clients.add(user)
    const leave = () => {
      if (!this.clients.delete(user)) return
      clearInterval(timer)
      if (user.peer) {
        const peer = user.peer
        user.peer = peer.peer = null
        peer.voice = false
        peer.socket.send('{"type":"solo"}')
      }
    }
    const timer = setInterval(()=>{
      if (Date.now()-user.last>30000) { leave(); socket.close(1000,'idle') }
    },10000)
    socket.addEventListener('close',leave)
    socket.addEventListener('error',leave)
    socket.addEventListener('message',({data})=>{
      if (!this.clients.has(user)) return
      user.last = Date.now()
      if (user.last-user.since>=1000) { user.count=0; user.since=user.last }
      if (++user.count>40 || typeof data!=='string' || data.length>16384) {
        leave(); socket.close(1008,'limit'); return
      }
      if (data==='ping') { socket.send('pong'); return }
      const peer = user.peer
      if (!peer) return
      let m
      try { m=JSON.parse(data) } catch { return }
      if (m?.room!==user.room) return
      if (m.type==='pose' && Array.isArray(m.p) && m.p.length===5 &&
          m.p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1))
        peer.socket.send(JSON.stringify({type:'pose',p:m.p}))
      if (m.type==='voice' && typeof m.on==='boolean') {
        user.voice=m.on
        peer.socket.send(JSON.stringify({type:'voice',on:m.on}))
      }
      if (user.voice && peer.voice && m.type==='signal' && typeof m.sdp==='string' &&
          m.kind===(user.first?'offer':'answer') && !/^m=(?!audio )/m.test(m.sdp))
        peer.socket.send(JSON.stringify({type:'signal',kind:m.kind,sdp:m.sdp}))
    })
    if (other) {
      user.peer=other
      other.peer=user
      const room=crypto.randomUUID()
      for (const u of [other,user]) {
        u.room=room
        u.first=u===other
        u.socket.send(JSON.stringify({type:'pair',room,first:u.first}))
      }
    } else socket.send('{"type":"solo"}')
    return new Response(null,{status:101,webSocket:client})
  }
}
