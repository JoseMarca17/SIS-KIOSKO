import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function failure(message: string, status = 400): Response {
  return json({ error: message }, status);
}

function plain(value: unknown, maxLength: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text.slice(0, maxLength) || "No especificada";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return failure("Método no permitido.", 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const telegramToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const telegramChatId = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID");

  if (!supabaseUrl || !anonKey || !serviceRoleKey || !telegramToken || !telegramChatId) {
    console.error("La función de Telegram no tiene todos sus secretos configurados.");
    return failure("La notificación no está configurada correctamente.", 500);
  }

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return failure("Debes iniciar sesión para continuar.", 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: { user: caller }, error: callerError } =
      await userClient.auth.getUser(token);
    if (callerError || !caller) return failure("La sesión no es válida o ha expirado.", 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return failure("El cuerpo de la solicitud debe ser JSON válido.");
    }

    const incidentId = typeof body === "object" && body !== null && "incident_id" in body
      ? Number((body as { incident_id: unknown }).incident_id)
      : NaN;
    if (!Number.isSafeInteger(incidentId) || incidentId <= 0) {
      return failure("El identificador del incidente no es válido.");
    }

    const { data: incident, error: incidentError } = await adminClient
      .from("reportes_incidentes")
      .select("id,solicitado_por,motivo,cantidad,observacion,fecha_solicitud,lotes(codigo_lote,productos(nombre)),solicitante:perfiles!reportes_incidentes_solicitado_por_fkey(nombre_completo)")
      .eq("id", incidentId)
      .single();

    if (incidentError || !incident) return failure("El incidente no existe.", 404);

    const { data: callerProfile } = await adminClient
      .from("perfiles")
      .select("rol,activo")
      .eq("id", caller.id)
      .single();
    const allowed = incident.solicitado_por === caller.id ||
      (callerProfile?.rol === "ADMIN" && callerProfile.activo === true);
    if (!allowed) return failure("No tienes permiso para notificar este incidente.", 403);

    const lote = Array.isArray(incident.lotes) ? incident.lotes[0] : incident.lotes;
    const producto = lote?.productos;
    const solicitante = Array.isArray(incident.solicitante)
      ? incident.solicitante[0]
      : incident.solicitante;
    const fecha = new Date(incident.fecha_solicitud).toLocaleString("es-BO", {
      dateStyle: "short",
      timeStyle: "short",
    });
    const text = [
      "🚨 NUEVO INCIDENTE EN KIOSKO",
      "",
      `ID: ${incident.id}`,
      `Producto: ${plain(producto?.nombre, 120)}`,
      `Lote: ${plain(lote?.codigo_lote, 50)}`,
      `Motivo: ${plain(incident.motivo, 30)}`,
      `Cantidad: ${incident.cantidad}`,
      `Solicitado por: ${plain(solicitante?.nombre_completo, 120)}`,
      `Observación: ${plain(incident.observacion, 500)}`,
      `Fecha: ${fecha}`,
    ].join("\n");

    const telegramResponse = await fetch(
      `https://api.telegram.org/bot${telegramToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: telegramChatId,
          text,
          disable_web_page_preview: true,
        }),
      },
    );

    if (!telegramResponse.ok) {
      console.error("Telegram rechazó el envío:", telegramResponse.status);
      return failure("Telegram no pudo entregar la notificación.", 502);
    }

    return json({ sent: true });
  } catch (error) {
    console.error("Error en notificar-telegram:", error instanceof Error ? error.message : error);
    return failure("Ocurrió un error inesperado al enviar la notificación.", 500);
  }
});
