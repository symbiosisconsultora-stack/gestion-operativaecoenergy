// Edge Function "notificar" — Agenda técnica EcoEnergy
// La base de datos la llama cada vez que cambia una visita, comentario, pendiente o solicitud,
// y manda la notificación push al celular de quien corresponda (aunque tenga la app cerrada).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const sb = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") || "mailto:admin@ecoenergy.com.ar",
  Deno.env.get("VAPID_PUBLIC_KEY"),
  Deno.env.get("VAPID_PRIVATE_KEY"),
);
const SECRET = Deno.env.get("WEBHOOK_SECRET") || "";
const APP_URL = (Deno.env.get("APP_URL") || "./").replace(/#.*$/, "");

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const fecha = (f) => { if (!f) return ""; const d = new Date(f + "T12:00:00"); return `${DIAS[d.getDay()]} ${f.slice(8, 10)}/${f.slice(5, 7)}`; };
const cuando = (v) => [fecha(v.fecha), v.hora].filter(Boolean).join(" ");
const nombres = new Map();
async function nombre(uid) {
  if (!uid) return "Alguien";
  if (nombres.has(uid)) return nombres.get(uid);
  const { data } = await sb.from("docs").select("data").eq("path", "miembros/" + uid).maybeSingle();
  const n = data?.data?.nombre || "Alguien"; nombres.set(uid, n); return n;
}
async function enviar(uids, title, body, hash, tag) {
  let n = 0;
  for (const uid of new Set(uids.filter(Boolean))) {
    const { data: subs } = await sb.from("push_subs").select("endpoint,sub").eq("user_id", uid);
    for (const s of subs || []) {
      try {
        await webpush.sendNotification(s.sub, JSON.stringify({ title, body: body.slice(0, 300), url: APP_URL + (hash || ""), tag }), { TTL: 86400, urgency: "high" });
        n++;
      } catch (e) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("push_subs").delete().eq("endpoint", s.endpoint);
        else console.error("push", e?.statusCode, e?.body || e?.message);
      }
    }
  }
  return n;
}
const nuevo = (a, b) => a && (!b || a.ts !== b.ts);

Deno.serve(async (req) => {
  if (SECRET && req.headers.get("x-webhook-secret") !== SECRET) return new Response("no autorizado", { status: 401 });
  let p; try { p = await req.json(); } catch { return new Response("sin datos", { status: 400 }); }
  const rec = p.record, old = p.old_record || {};
  if (!rec?.path) return new Response("ok");
  const col = rec.col || rec.path.split("/")[0], id = rec.path.split("/").pop();
  const n = rec.data || {}, o = old.data || {};
  let enviados = 0;

  if (col === "visitas") {
    const tecs = n.tecnicos || [], asignados = [];
    for (const [uid, a] of Object.entries(n.asign || {})) {
      if (n.estado !== "cancelada" && tecs.includes(uid) && a.por !== uid && nuevo(a, o.asign?.[uid])) {
        asignados.push(uid);
        enviados += await enviar([uid], "Te asignaron una visita", `${await nombre(a.por)}: ` + [n.cliente, cuando(n), [n.direccion, n.localidad].filter(Boolean).join(", ")].filter(Boolean).join(" · "), "#agenda", "v-" + id);
      }
    }
    const uc = n.ultimoCambio;
    if (nuevo(uc, o.ultimoCambio)) {
      const dest = tecs.filter((t) => t !== uc.por && !asignados.includes(t));
      if (dest.length) enviados += await enviar(dest, "Cambió una visita tuya", `${await nombre(uc.por)} cambió ${n.cliente} (${cuando(n)}): ${uc.txt}`, "#agenda", "v-" + id);
    }
    for (const [uid, q] of Object.entries(n.quitados || {})) {
      if (q.por !== uid && !tecs.includes(uid) && nuevo(q, o.quitados?.[uid])) {
        enviados += await enviar([uid], "Te quitaron de una visita", `${await nombre(q.por)}: ${n.cliente} · ${cuando(n)}`, "#agenda", "v-" + id);
      }
    }
  } else if (col === "comentarios" && p.type === "INSERT") {
    const { data: vd } = await sb.from("docs").select("data").eq("path", "visitas/" + n.visitaId).maybeSingle();
    const v = vd?.data;
    if (v && v.estado !== "cancelada") {
      const dest = [...(v.tecnicos || []), v.creadoPor, n.para].filter((u) => u && u !== n.autor);
      const a = n.para && v.asign?.[n.para];
      const conAsig = a && a.por === n.autor && Math.abs((n.ts || 0) - (a.ts || 0)) < 15000;
      for (const uid of new Set(dest)) {
        const esAsig = conAsig && uid === n.para;
        enviados += await enviar([uid], esAsig ? "Te asignaron una visita" : "Nuevo comentario",
          esAsig ? `${await nombre(n.autor)}: ${v.cliente} · ${cuando(v)} — ${n.texto}` : `${await nombre(n.autor)} en ${v.cliente}: ${n.texto}`,
          "#agenda", "v-" + n.visitaId);
      }
    }
  } else if (col === "pendientes") {
    const ra = n.respAsig, uc = n.ultimoCambio;
    if (n.resp && ra && ra.por !== n.resp && nuevo(ra, o.respAsig)) {
      enviados += await enviar([n.resp], "Te asignaron una tarea", `${await nombre(ra.por)}: ${n.titulo}${n.fecha ? " · " + fecha(n.fecha) : ""}`, "#pendientes", "p-" + id);
    } else if (n.resp && uc && uc.por !== n.resp && nuevo(uc, o.ultimoCambio)) {
      enviados += await enviar([n.resp], "Cambió una tarea tuya", `${await nombre(uc.por)} cambió ${n.titulo}: ${uc.txt}`, "#pendientes", "p-" + id);
    }
  } else if (col === "solicitudes" && p.type === "INSERT") {
    const { data: ms } = await sb.from("docs").select("path,data").eq("col", "miembros");
    const admins = (ms || []).filter((m) => m.data?.rol === "admin" && m.data?.estado !== "inactivo").map((m) => m.path.split("/").pop());
    enviados += await enviar(admins, "Nueva solicitud de registro", `${n.nombre || "Una persona"} pidió acceso como ${n.rol === "tecnico" ? "técnico" : n.rol === "admin" ? "administración" : "comercial"}`, "#config", "sol-" + id);
  }
  return new Response(JSON.stringify({ ok: true, enviados }), { headers: { "Content-Type": "application/json" } });
});
