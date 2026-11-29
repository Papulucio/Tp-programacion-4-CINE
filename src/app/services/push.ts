import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments';
import { SupabaseService } from './supabase';
import { AuthService } from './auth';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4);
  const limpio = (base64 + relleno).replace(/-/g, '+').replace(/_/g, '/');
  const crudo = atob(limpio);
  return Uint8Array.from(crudo, caracter => caracter.charCodeAt(0));
}

@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly client = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);

  async activar(): Promise<string> {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      return 'Tu navegador no admite notificaciones push.';
    }

    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') {
      return 'Permiso de notificaciones denegado.';
    }

    const registro = await navigator.serviceWorker.ready;

    if (!environment.vapidPublicKey) {
      await registro.showNotification('CineApp', {
        body: 'Notificaciones activadas. Te avisaremos de estrenos y preventas.'
      });
      return 'Notificaciones locales activadas. Configurá VAPID para push remoto.';
    }

    const suscripcion = await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(environment.vapidPublicKey) as unknown as BufferSource
    });

    const json = suscripcion.toJSON();
    const { error } = await this.client.from('push_subscriptions').upsert(
      {
        usuario_id: this.auth.sesion()?.user.id ?? null,
        endpoint: json.endpoint,
        p256dh: json.keys?.['p256dh'] ?? '',
        auth: json.keys?.['auth'] ?? '',
        activa: true
      },
      { onConflict: 'endpoint' }
    );

    return error ? `No se pudo guardar la suscripción: ${error.message}` : 'Notificaciones push activadas.';
  }
}
