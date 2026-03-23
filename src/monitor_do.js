const POLL_MS = 5000;
const HISTORY_MINUTES = 60;
const MAX_POINTS = Math.ceil((HISTORY_MINUTES * 60 * 1000) / POLL_MS);

export class WRMonitorDO {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.clients = new Set();
    
    // Robust default state
    this.last = {
      ts: Date.now(),
      status: "not_queueing",
      estimated_total_active_users: 0,
      estimated_queued_users: 0,
      max_estimated_time_minutes: 0,
      velocity: 0
    };
    this.history = [];
    this.roomId = null;

    this.state.blockConcurrencyWhile(async () => {
        try {
            const savedHist = await this.state.storage.get("history");
            if (Array.isArray(savedHist)) this.history = savedHist;
            
            const savedLast = await this.state.storage.get("last");
            if (savedLast) this.last = savedLast;
            
            const savedId = await this.state.storage.get("wr_id");
            if (savedId) this.roomId = savedId;
        } catch(e) {
            // Ignore storage errors on init to prevent crash
        }
    });
  }

  async fetch(req) {
    const url = new URL(req.url);

    // 1. Initialize Room ID (Idempotent)
    const queryId = url.searchParams.get("wr_id");
    if (queryId && queryId !== this.roomId) {
        this.roomId = queryId;
        await this.state.storage.put("wr_id", queryId);
    }

    // 2. Control Action (Write)
    if (url.pathname === "/control") {
        if (!this.roomId) return new Response("Room ID not set", { status: 400 });
        
        let body;
        try { body = await req.json(); } catch(e) { return new Response("Bad JSON", { status: 400 }); }
        
        const action = body.action;
        let payload = {};
        
        // SAFETY: Only allow specific known actions
        if (action === "emergency_stop") {
            // Queue All = TRUE (Instant Stop)
            payload = { queue_all: true }; 
        } else if (action === "resume") {
            // Queue All = FALSE (Resume) + Reset Rate
            payload = { queue_all: false, new_users_per_minute: 2000 }; 
        } else {
            return new Response("Unknown Action", { status: 400 });
        }

        const success = await this.updateWaitingRoom(payload);
        
        // Trigger immediate update
        await this.alarm(); 
        
        return new Response(JSON.stringify({ success, action }), {
            headers: { "Content-Type": "application/json" }
        });
    }

    // 3. SSE Stream (Read)
    if (url.pathname === "/sse") {
      // Ensure alarm is running
      const alarm = await this.state.storage.getAlarm();
      if (!alarm) await this.state.storage.setAlarm(Date.now() + 100);

      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();
      this.clients.add(writer);

      // Send immediate snapshot
      try {
          writer.write(encoder.encode("data: " + JSON.stringify(this.last) + "\n\n"));
      } catch(e) {}

      req.signal.addEventListener("abort", () => {
        this.clients.delete(writer);
      });

      return new Response(readable, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
        },
      });
    }

    return new Response("OK");
  }

  async alarm() {
    if (!this.roomId) return;

    const stats = await this.fetchWaitingRoomStatus(this.roomId);
    
    if (stats) {
        // Validation: Ensure numbers are numbers
        const currentActive = Number(stats.estimated_total_active_users || 0);
        
        // Velocity Calculation
        const prev = this.history.length > 0 ? this.history[this.history.length - 1] : null;
        const velocity = prev ? (currentActive - prev.active) : 0;
        
        this.last = { ...stats, velocity, ts: Date.now() };
        
        this.pushHistory(this.last);
        
        await this.state.storage.put("last", this.last);
        // Optimize: Save history every 10th tick or similar if needed, but every tick is safer for accuracy
        await this.state.storage.put("history", this.history);
        
        this.broadcast(this.last);
    }

    // Schedule next poll
    await this.state.storage.setAlarm(Date.now() + POLL_MS);
  }

  broadcast(data) {
    const encoder = new TextEncoder();
    const msg = encoder.encode("data: " + JSON.stringify(data) + "\n\n");
    for (const client of this.clients) {
      try { client.write(msg); } catch { this.clients.delete(client); }
    }
  }

  pushHistory(sample) {
    this.history.push({
      ts: sample.ts,
      active: Number(sample.estimated_total_active_users || 0),
      queued: Number(sample.estimated_queued_users || 0),
      wait: Number(sample.max_estimated_time_minutes || 0)
    });
    if (this.history.length > MAX_POINTS) this.history.shift();
  }

  // --- API INTERACTION ---

  async fetchWaitingRoomStatus(wrId) {
    const url = `https://api.cloudflare.com/client/v4/zones/${this.env.ZONE_ID}/waiting_rooms/${wrId}/status`;
    try {
        const res = await fetch(url, {
            headers: { "Authorization": `Bearer ${this.env.CF_API_TOKEN}`, "Content-Type": "application/json" }
        });
        if (!res.ok) return null;
        const data = await res.json();
        return data.result;
    } catch (e) { return null; }
  }

  async updateWaitingRoom(payload) {
    // Correct Endpoint: /waiting_rooms/{id} (Not /status)
    const url = `https://api.cloudflare.com/client/v4/zones/${this.env.ZONE_ID}/waiting_rooms/${this.roomId}`;
    try {
        const res = await fetch(url, {
            method: "PATCH",
            headers: { "Authorization": `Bearer ${this.env.CF_API_TOKEN}`, "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        
        if (!res.ok) {
            console.error("API Update Failed", res.status);
            return false;
        }
        return true;
    } catch (e) { 
        console.error("Fetch Error", e);
        return false; 
    }
  }
}
