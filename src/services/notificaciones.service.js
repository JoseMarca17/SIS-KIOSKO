import { supabase } from '../lib/supabase';

/**
 * La notificación no debe impedir que se registre el incidente.
 * La Edge Function mantiene el token de Telegram fuera del navegador.
 */
export const notificarIncidenteTelegram = async (incidentId) => {
  const { data, error } = await supabase.functions.invoke('notificar-telegram', {
    body: { incident_id: incidentId },
  });

  if (error) {
    console.warn('No se pudo enviar la notificación de Telegram:', error.message);
    return { sent: false };
  }

  return data ?? { sent: false };
};
