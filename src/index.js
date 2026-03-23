import { WRMonitorDO } from "./monitor_do.js";
export { WRMonitorDO };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    // 1. SSE PROXY
    if (url.pathname.startsWith("/sse/")) {
        const type = url.pathname.split("/")[2];
        const wrId = getWrId(type, env);
        if (!wrId) return new Response("Error: Missing ID", { status: 400 });
        const id = env.WR_MONITOR.idFromName(type);
        return env.WR_MONITOR.get(id).fetch(`https://do/sse?wr_id=${wrId}`);
    }

    // 2. CONTROL PROXY
    if (url.pathname.startsWith("/control/")) {
        if (req.method !== "POST") return new Response("Method 405", { status: 405 });
        const type = url.pathname.split("/")[2];
        const wrId = getWrId(type, env);
        if (!wrId) return new Response("Error: Missing ID", { status: 400 });
        
        let body;
        try { body = await req.json(); } catch(e) { return new Response("JSON Error", { status: 400 }); }

        const id = env.WR_MONITOR.idFromName(type);
        return env.WR_MONITOR.get(id).fetch(`https://do/control?wr_id=${wrId}`, {
            method: "POST",
            body: JSON.stringify(body),
            headers: { "Content-Type": "application/json" }
        });
    }

    // 3. RENDER DASHBOARD
    return new Response(renderDashboard(env), {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  },
};

function getWrId(type, env) {
    if (type === "splash") return env.WR_ID_SPLASH;
    if (type === "booking") return env.WR_ID_BOOKING;
    if (type === "payment") return env.WR_ID_PAYMENT;
    return null;
}

function renderDashboard(env) {
  const zoneId = env.ZONE_ID;
  const idSplash = env.WR_ID_SPLASH;
  const idBooking = env.WR_ID_BOOKING;
  const idPayment = env.WR_ID_PAYMENT;
  
  return `<!DOCTYPE html>
&lt;html lang="en"&gt;
&lt;head&gt;
    &lt;meta charset="UTF-8"&gt;
    &lt;meta name="viewport" content="width=device-width, initial-scale=1.0"&gt;
    &lt;title&gt;AIS Mission Control&lt;/title&gt;
    &lt;link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700;900&display=swap" rel="stylesheet"&gt;
    &lt;style&gt;
        :root { --ais-green:#87C340; --bg:#0b0e14; --card:#151921; --border:#2a2f3a; --text:#fff; --muted:#94a3b8; --danger:#ef4444; }
        body { margin:0; background:var(--bg); color:var(--text); font-family:'Inter',sans-serif; -webkit-font-smoothing:antialiased; }
        
        /* HEADER */
        .header { padding:16px 32px; background:rgba(11,14,20,0.95); border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; position:sticky; top:0; z-index:100; backdrop-filter:blur(10px); }
        .brand { font-size:18px; font-weight:800; color:var(--ais-green); display:flex; align-items:center; gap:10px; }
        .system-status { font-size:11px; font-weight:700; color:var(--ais-green); background:rgba(135,195,64,0.1); padding:6px 12px; border-radius:99px; border:1px solid rgba(135,195,64,0.2); display:flex; align-items:center; gap:8px; }
        .dot { width:6px; height:6px; background:currentColor; border-radius:50%; box-shadow:0 0 8px currentColor; animation:pulse 2s infinite; }

        /* LAYOUT */
        .container { max-width:1400px; margin:0 auto; padding:40px 20px; }
        .grid { display:grid; grid-template-columns:1fr 40px 1fr 40px 1fr; gap:16px; align-items:start; }
        .arrow { font-size:24px; color:var(--border); display:flex; justify-content:center; margin-top:100px; user-select:none; }

        /* CARDS */
        .card { background:var(--card); border-radius:16px; padding:24px; border:1px solid var(--border); box-shadow:0 4px 6px -1px rgba(0,0,0,0.1); transition:transform 0.2s; position:relative; }
        .card:hover { border-color:#3f4652; transform:translateY(-2px); }
        .card-header { display:flex; justify-content:space-between; margin-bottom:20px; }
        .room-name { font-size:14px; font-weight:700; color:var(--muted); text-transform:uppercase; letter-spacing:1px; }
        
        .badge { padding:4px 10px; border-radius:6px; font-size:10px; font-weight:800; text-transform:uppercase; }
        .badge.green { background:rgba(135,195,64,0.15); color:var(--ais-green); border:1px solid rgba(135,195,64,0.3); }
        .badge.red { background:rgba(239,68,68,0.15); color:var(--danger); border:1px solid rgba(239,68,68,0.3); animation:flashRed 2s infinite; }
        .badge.load { background:#333; color:#777; }

        /* METRICS */
        .metric-box { background:rgba(0,0,0,0.2); padding:16px; border-radius:8px; border:1px solid rgba(255,255,255,0.05); text-align:center; margin-bottom:12px; }
        .metric-val { font-size:28px; font-weight:800; color:#fff; font-variant-numeric:tabular-nums; margin-bottom:4px; }
        .metric-lbl { font-size:10px; color:var(--muted); font-weight:700; text-transform:uppercase; }
        
        .vel-bar { display:flex; justify-content:space-between; font-size:11px; color:var(--muted); background:rgba(0,0,0,0.2); padding:8px 12px; border-radius:6px; margin-bottom:20px; border:1px solid rgba(255,255,255,0.03); }
        .vel-val.pos { color:var(--ais-green); } .vel-val.neg { color:var(--danger); }

        /* BUTTONS */
        .btn { display:flex; justify-content:center; align-items:center; width:100%; padding:12px; background:#232730; color:#e2e8f0; text-decoration:none; border-radius:8px; font-size:12px; font-weight:600; transition:all 0.2s; border:1px solid #333; cursor:pointer; margin-bottom:8px; user-select:none; }
        .btn:hover { background:#2d323b; color:#fff; border-color:#555; }
        .btn-danger { border-color:rgba(239,68,68,0.4); color:var(--danger); background:rgba(239,68,68,0.05); }
        .btn-danger:hover { background:rgba(239,68,68,0.15); border-color:var(--danger); }
        
        /* MODAL */
        .modal-overlay { display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); backdrop-filter:blur(6px); z-index:999; justify-content:center; align-items:center; }
        .modal { background:#1a1e26; padding:32px; border-radius:16px; width:420px; text-align:center; border:1px solid #333; box-shadow:0 20px 50px rgba(0,0,0,0.7); }
        .modal h3 { margin:0 0 12px 0; color:#fff; font-size:18px; }
        .modal p { color:var(--muted); font-size:14px; margin-bottom:24px; line-height:1.5; }
        .input-safety { width:100%; padding:14px; background:#111; border:1px solid #444; color:#fff; border-radius:8px; margin-bottom:20px; text-align:center; font-weight:800; font-size:18px; letter-spacing:2px; text-transform:uppercase; box-sizing:border-box; }
        .input-safety:focus { border-color:var(--ais-green); outline:none; }
        .modal-actions { display:grid; grid-template-columns:1fr 1fr; gap:12px; }

        @keyframes pulse { 0%{opacity:1} 50%{opacity:0.5} 100%{opacity:1} }
        @keyframes flashRed { 0%{border-color:rgba(239,68,68,0.3)} 50%{border-color:rgba(239,68,68,0.8)} 100%{border-color:rgba(239,68,68,0.3)} }
        .skeleton { color:transparent; background:#333; border-radius:4px; animation:pulse 1s infinite alternate; }

        @media(max-width:1024px){ .grid{grid-template-columns:1fr; gap:32px;} .arrow{transform:rotate(90deg); margin:0; padding:20px 0;} }
    &lt;/style&gt;
&lt;/head&gt;
&lt;body&gt;

    <div class="header">
        <div class="brand">
            &lt;svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#87C340" stroke-width="2"&gt;&lt;path d="M13 2L3 14H12L11 22L21 10H12L13 2Z"/&gt;&lt;/svg&gt;
            AIS <span>Mission Control</span>
        </div>
        <div class="system-status"><div class="dot"></div> System Live</div>
    </div>

    <div class="container">
        <div class="grid">
            <!-- ROOM 1 -->
            <div class="card" id="card-splash">
                <div class="card-header"><div><span class="room-name">Room A: Splash</span></div><span id="st-splash" class="badge loading">Scanning</span></div>
                <div class="metric-box"><div class="metric-val" id="act-splash"><span class="skeleton">---</span></div><div class="metric-lbl">Active Users</div></div>
                <div class="metric-box"><div class="metric-val" id="qu-splash"><span class="skeleton">---</span></div><div class="metric-lbl">In Queue</div></div>
                <div class="vel-bar"><span>Flow Rate</span><span class="vel-val" id="vel-splash">--</span></div>
                <a href="https://dash.cloudflare.com/${zoneId}/traffic/waiting-rooms/${idSplash}" target="_blank" rel="noopener noreferrer" class="btn">⚙️ Configure</a>
            </div>
            <div class="arrow">➜</div>
            <!-- ROOM 2 -->
            <div class="card" id="card-booking">
                <div class="card-header"><div><span class="room-name">Room B: Booking</span></div><span id="st-booking" class="badge loading">Scanning</span></div>
                <div class="metric-box"><div class="metric-val" id="act-booking"><span class="skeleton">---</span></div><div class="metric-lbl">Shopping</div></div>
                <div class="metric-box"><div class="metric-val" id="qu-booking"><span class="skeleton">---</span></div><div class="metric-lbl">In Queue</div></div>
                <div class="vel-bar"><span>Flow Rate</span><span class="vel-val" id="vel-booking">--</span></div>
                &lt;button onclick="openSafetyModal('booking', 'stop')" class="btn btn-danger"&gt;🚨 STOP QUEUE&lt;/button&gt;
                &lt;button onclick="openSafetyModal('booking', 'resume')" class="btn"&gt;��️ Resume Flow&lt;/button&gt;
            </div>
            <div class="arrow">➜</div>
            <!-- ROOM 3 -->
            <div class="card" id="card-payment">
                <div class="card-header"><div><span class="room-name">Room C: Payment</span></div><span id="st-payment" class="badge loading">Scanning</span></div>
                <div class="metric-box"><div class="metric-val" id="act-payment"><span class="skeleton">---</span></div><div class="metric-lbl">Processing</div></div>
                <div class="metric-box"><div class="metric-val" id="qu-payment"><span class="skeleton">---</span></div><div class="metric-lbl">Held Back</div></div>
                <div class="vel-bar"><span>Flow Rate</span><span class="vel-val" id="vel-payment">--</span></div>
                &lt;button onclick="openSafetyModal('payment', 'stop')" class="btn btn-danger"&gt;🚨 STOP PAYMENT&lt;/button&gt;
                &lt;button onclick="openSafetyModal('payment', 'resume')" class="btn"&gt;▶️ Resume Flow&lt;/button&gt;
            </div>
        </div>
    </div>

    <!-- SAFETY MODAL -->
    <div id="modal-overlay" class="modal-overlay">
        <div class="modal">
            <h3 id="modal-title">Confirm Action</h3>
            <p id="modal-desc">...</p>
            <div style="text-align:left; font-size:11px; color:#94a3b8; margin-bottom:8px; font-weight:700;">TYPE "<span id="match-word" style="color:#fff;"></span>" TO CONFIRM:</div>
            &lt;input type="text" id="safety-input" class="input-safety" placeholder="TYPE HERE" autocomplete="off"&gt;
            <div class="modal-actions">
                &lt;button onclick="closeModal()" class="btn" style="background:#333; margin:0;"&gt;Cancel&lt;/button&gt;
                &lt;button id="modal-confirm-btn" class="btn btn-danger" style="margin:0;" disabled&gt;LOCKED&lt;/button&gt;
            </div>
        </div>
    </div>

    &lt;script&gt;
        // Prevent accidental closing of tab during operations
        window.onbeforeunload = function() {
            return "You are monitoring a live system. Are you sure you want to leave?";
        };

        // UI UPDATER
        function update(t, d) {
            document.getElementById('act-'+t).innerText = (d.estimated_total_active_users||0).toLocaleString();
            document.getElementById('qu-'+t).innerText = (d.estimated_queued_users||0).toLocaleString();
            const vel = d.velocity||0;
            const el = document.getElementById('vel-'+t);
            el.innerText = (vel>0?"+":"")+vel+"/s";
            el.className = "vel-val " + (vel>0?"pos":(vel<0?"neg":""));
            const bg = document.getElementById('st-'+t);
            if(d.status==='queueing'){ bg.innerText="QUEUE ACTIVE"; bg.className="badge red"; }
            else{ bg.innerText="FLOWING"; bg.className="badge green"; }
        }
        function connect(t) {
            const s = new EventSource("/sse/"+t);
            s.onmessage = e => { try{update(t,JSON.parse(e.data))}catch(e){} };
        }
        connect('splash'); connect('booking'); connect('payment');

        // SAFETY INTERLOCK
        let pending = null;
        const modal = document.getElementById('modal-overlay');
        const inp = document.getElementById('safety-input');
        const btn = document.getElementById('modal-confirm-btn');
        const matchSpan = document.getElementById('match-word');

        function openSafetyModal(room, action) {
            pending = { room, action };
            modal.style.display = 'flex';
            inp.value = "";
            btn.disabled = true;
            btn.innerText = "LOCKED";
            
            if(action === 'stop') {
                document.getElementById('modal-title').innerText = "⚠️ EMERGENCY STOP";
                document.getElementById('modal-desc').innerText = "You are about to ENABLE 'Queue All'. No new users will enter. Use this only if the backend is failing.";
                pending.word = "STOP";
                btn.className = "btn btn-danger";
            } else {
                document.getElementById('modal-title').innerText = "Resume Flow";
                document.getElementById('modal-desc').innerText = "You are about to DISABLE 'Queue All' and restore flow (2000 users/min).";
                pending.word = "RESUME";
                btn.className = "btn";
            }
            matchSpan.innerText = pending.word;
            setTimeout(() => inp.focus(), 100);
        }

        inp.onkeyup = function() {
            if(!pending) return;
            if(this.value.toUpperCase().trim() === pending.word) {
                btn.disabled = false;
                btn.innerText = "CONFIRM " + pending.word;
                this.style.borderColor = "#87C340";
                this.style.color = "#87C340";
            } else {
                btn.disabled = true;
                btn.innerText = "LOCKED";
                this.style.borderColor = "#444";
                this.style.color = "#fff";
            }
        };

        function closeModal() { modal.style.display='none'; pending=null; }

        btn.onclick = async () => {
            if(!pending || btn.disabled) return;
            const originalText = btn.innerText;
            btn.innerText = "EXECUTING...";
            btn.style.opacity = "0.7";
            
            try {
                const apiAction = pending.action === 'stop' ? 'emergency_stop' : 'resume';
                const res = await fetch('/control/' + pending.room, {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ action: apiAction })
                });
                const data = await res.json();
                if(data.success) closeModal();
                else alert("Command Failed. Check Permissions.");
            } catch(e) { alert("Network Error"); }
            
            btn.innerText = originalText;
            btn.style.opacity = "1";
        };
        
        modal.onclick = (e) => { if(e.target===modal) closeModal(); }
    &lt;/script&gt;
&lt;/body&gt;
&lt;/html&gt;`;
}
