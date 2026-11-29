import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const codificador = new TextEncoder();
const LIMITE_NOTIFICACIONES = 50;
const TAMANO_REGISTRO = 4096;
const LONGITUD_CABECERA = 86;
const MAXIMO_TEXTO = TAMANO_REGISTRO - LONGITUD_CABECERA - 16 - 1;
const ESTADOS_ACEPTADOS = [200, 201, 202];

const CABECERAS_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
};

type Suscripcion = {
  usuario_id: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
};

type Notificacion = {
  id: number | string;
  usuario_id: string | null;
  titulo: string | null;
  cuerpo: string | null;
  tipo: string | null;
  datos: unknown;
};

function responder(cuerpo: unknown, estado = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      ...CABECERAS_CORS,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function mensajeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function desdeBase64(valor: string): Uint8Array<ArrayBuffer> {
  const binario = atob(valor);
  return Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0));
}

function desdeBase64Url(valor: string): Uint8Array<ArrayBuffer> {
  const normalizado = valor.replace(/-/g, "+").replace(/_/g, "/");
  const relleno = "=".repeat((4 - (normalizado.length % 4)) % 4);
  return desdeBase64(normalizado + relleno);
}

function aBase64Url(bytes: Uint8Array<ArrayBuffer>): string {
  let binario = "";
  for (const byte of bytes) {
    binario += String.fromCharCode(byte);
  }
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/,
    "",
  );
}

function concatenar(...partes: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = partes.reduce((suma, parte) => suma + parte.length, 0);
  const resultado = new Uint8Array(total);
  let desplazamiento = 0;
  for (const parte of partes) {
    resultado.set(parte, desplazamiento);
    desplazamiento += parte.length;
  }
  return resultado;
}

async function hmac(
  clave: Uint8Array<ArrayBuffer>,
  datos: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const llave = await crypto.subtle.importKey(
    "raw",
    clave,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", llave, datos));
}

async function hkdf(
  ikm: Uint8Array<ArrayBuffer>,
  sal: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  longitud: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const llave = await crypto.subtle.importKey("raw", ikm, "HKDF", false, [
    "deriveBits",
  ]);
  const derivados = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: sal, info },
    llave,
    longitud * 8,
  );
  return new Uint8Array(derivados);
}

async function importarClaveFirma(
  privada: string,
  publica: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const algoritmo = { name: "ECDSA", namedCurve: "P-256" } as const;
  const texto = privada.trim();

  if (texto.includes("BEGIN PRIVATE KEY")) {
    const base64 = texto.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
    return await crypto.subtle.importKey(
      "pkcs8",
      desdeBase64(base64),
      algoritmo,
      false,
      ["sign"],
    );
  }

  const bytes = desdeBase64Url(texto);
  if (bytes.length === 32) {
    const jwk: JsonWebKey = {
      kty: "EC",
      crv: "P-256",
      x: aBase64Url(publica.slice(1, 33)),
      y: aBase64Url(publica.slice(33, 65)),
      d: aBase64Url(bytes),
      ext: true,
    };
    return await crypto.subtle.importKey("jwk", jwk, algoritmo, false, [
      "sign",
    ]);
  }

  try {
    return await crypto.subtle.importKey("pkcs8", bytes, algoritmo, false, [
      "sign",
    ]);
  } catch {
    throw new Error(
      "La clave privada VAPID debe ser un scalar de 32 bytes en base64url o un PKCS#8 válido.",
    );
  }
}

async function generarTokenVapid(
  endpoint: string,
  subject: string,
  clavePublica: string,
  claveFirma: CryptoKey,
): Promise<string> {
  let audiencia: string;
  try {
    audiencia = new URL(endpoint).origin;
  } catch {
    throw new Error("El endpoint de la suscripción no es una URL válida.");
  }

  const cabecera = aBase64Url(
    codificador.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const reclamo = aBase64Url(codificador.encode(JSON.stringify({
    aud: audiencia,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: subject,
  })));
  const contenido = `${cabecera}.${reclamo}`;
  const firma = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    claveFirma,
    codificador.encode(contenido),
  );
  return `${contenido}.${aBase64Url(new Uint8Array(firma))}`;
}

async function cifrarMensaje(
  p256dh: string,
  auth: string,
  payload: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const publicaUsuario = desdeBase64Url(p256dh);
  const secretoAuth = desdeBase64Url(auth);

  if (publicaUsuario.length !== 65 || publicaUsuario[0] !== 4) {
    throw new Error("La clave pública p256dh de la suscripción no es válida.");
  }
  if (secretoAuth.length !== 16) {
    throw new Error("El secreto auth de la suscripción no es válido.");
  }

  const parServidor = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const publicaServidor = new Uint8Array(
    await crypto.subtle.exportKey("raw", parServidor.publicKey),
  );
  const claveUsuario = await crypto.subtle.importKey(
    "raw",
    publicaUsuario,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const compartido = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: claveUsuario },
      parServidor.privateKey,
      256,
    ),
  );

  const prkClave = await hmac(secretoAuth, compartido);
  const infoClave = concatenar(
    codificador.encode("WebPush: info\0"),
    publicaUsuario,
    publicaServidor,
  );
  const ikm = (await hmac(prkClave, concatenar(infoClave, new Uint8Array([1]))))
    .slice(0, 32);

  const sal = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(
    ikm,
    sal,
    codificador.encode("Content-Encoding: aes128gcm\0"),
    16,
  );
  const nonce = await hkdf(
    ikm,
    sal,
    codificador.encode("Content-Encoding: nonce\0"),
    12,
  );

  const cabecera = new Uint8Array(LONGITUD_CABECERA);
  cabecera.set(sal, 0);
  new DataView(cabecera.buffer).setUint32(16, TAMANO_REGISTRO, false);
  cabecera[20] = publicaServidor.length;
  cabecera.set(publicaServidor, 21);

  const textoPlano = concatenar(
    codificador.encode(payload),
    new Uint8Array([2]),
  );
  const claveAes = await crypto.subtle.importKey(
    "raw",
    cek,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, tagLength: 128 },
      claveAes,
      textoPlano,
    ),
  );

  return concatenar(cabecera, cifrado);
}

function obtenerDatos(valor: unknown): Record<string, unknown> {
  if (typeof valor === "string") {
    try {
      const parseado = JSON.parse(valor);
      return parseado && typeof parseado === "object"
        ? parseado as Record<string, unknown>
        : {};
    } catch {
      return {};
    }
  }
  return valor && typeof valor === "object"
    ? valor as Record<string, unknown>
    : {};
}

function construirPayload(notificacion: Notificacion): string {
  const datos = obtenerDatos(notificacion.datos);
  const titulo = typeof notificacion.titulo === "string"
    ? notificacion.titulo
    : "Nueva notificación";
  const tipo = typeof notificacion.tipo === "string"
    ? notificacion.tipo
    : undefined;
  const url = typeof datos.url === "string"
    ? datos.url
    : typeof datos.ruta === "string"
    ? datos.ruta
    : "/perfil";

  let cuerpo = typeof notificacion.cuerpo === "string"
    ? notificacion.cuerpo
    : "";
  const crear = (texto: string): string =>
    JSON.stringify({
      notification: {
        title: titulo,
        body: texto,
        data: {
          ...datos,
          notificacionId: notificacion.id,
          ...(tipo ? { tipo } : {}),
          url,
          onActionClick: {
            default: { operation: "focusLastFocusedOrOpen", url },
          },
        },
      },
    });

  let payload = crear(cuerpo);
  while (
    codificador.encode(payload).length > MAXIMO_TEXTO && cuerpo.length > 0
  ) {
    cuerpo = cuerpo.slice(0, -1);
    payload = crear(cuerpo);
  }

  if (codificador.encode(payload).length > MAXIMO_TEXTO) {
    payload = JSON.stringify({
      notification: {
        title: titulo.slice(0, 100),
        body: "",
        data: {
          notificacionId: notificacion.id,
          ...(tipo ? { tipo } : {}),
          url,
          onActionClick: {
            default: { operation: "focusLastFocusedOrOpen", url },
          },
        },
      },
    });
  }

  return payload;
}

async function enviarNotificaciones(): Promise<Response> {
  const url = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const claveServicio = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ?? "";
  const clavePublicaVapid = Deno.env.get("VAPID_PUBLIC_KEY")?.trim() ?? "";
  const clavePrivadaVapid = Deno.env.get("VAPID_PRIVATE_KEY")?.trim() ?? "";
  const subjectVapid = Deno.env.get("VAPID_SUBJECT")?.trim() ?? "";

  const variables: Array<[string, string]> = [
    ["SUPABASE_URL", url],
    ["SUPABASE_SERVICE_ROLE_KEY", claveServicio],
    ["VAPID_PUBLIC_KEY", clavePublicaVapid],
    ["VAPID_PRIVATE_KEY", clavePrivadaVapid],
    ["VAPID_SUBJECT", subjectVapid],
  ];
  const faltan = variables.filter(([, valor]) => valor.length === 0).map((
    [nombre],
  ) => nombre);
  if (faltan.length > 0) {
    return responder({
      ok: false,
      mensaje: `Faltan secretos requeridos: ${faltan.join(", ")}.`,
    }, 500);
  }

  let bytesPublicos: Uint8Array<ArrayBuffer>;
  let claveFirma: CryptoKey;
  try {
    bytesPublicos = desdeBase64Url(clavePublicaVapid);
    if (bytesPublicos.length !== 65 || bytesPublicos[0] !== 4) {
      throw new Error(
        "VAPID_PUBLIC_KEY debe ser una clave P-256 sin comprimir de 65 bytes en base64url.",
      );
    }
    if (!/^(mailto:|https:\/\/)/i.test(subjectVapid)) {
      throw new Error("VAPID_SUBJECT debe comenzar con mailto: o https://.");
    }
    claveFirma = await importarClaveFirma(clavePrivadaVapid, bytesPublicos);
  } catch (error) {
    return responder({
      ok: false,
      mensaje: `Configuración VAPID inválida: ${mensajeError(error)}`,
    }, 500);
  }

  const cliente = createClient(url, claveServicio, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const notificacionesRes = await cliente
    .from("notificaciones")
    .select("id, usuario_id, titulo, cuerpo, tipo, datos")
    .eq("enviada_push", false)
    .order("creado_en", { ascending: true })
    .limit(LIMITE_NOTIFICACIONES);

  if (notificacionesRes.error) {
    return responder({
      ok: false,
      mensaje: "No se pudieron leer las notificaciones pendientes.",
      detalle: notificacionesRes.error.message,
    }, 500);
  }

  const suscripcionesRes = await cliente
    .from("push_subscriptions")
    .select("usuario_id, endpoint, p256dh, auth")
    .eq("activa", true);

  if (suscripcionesRes.error) {
    return responder({
      ok: false,
      mensaje: "No se pudieron leer las suscripciones push activas.",
      detalle: suscripcionesRes.error.message,
    }, 500);
  }

  const todas = (suscripcionesRes.data ?? []) as Suscripcion[];
  const porUsuario = new Map<string, Suscripcion[]>();
  for (const suscripcion of todas) {
    const clave = suscripcion.usuario_id == null
      ? ""
      : String(suscripcion.usuario_id);
    const lista = porUsuario.get(clave) ?? [];
    lista.push(suscripcion);
    porUsuario.set(clave, lista);
  }

  const errores: string[] = [];
  let procesadas = 0;
  let aceptados = 0;
  let rechazados = 0;
  let marcadas = 0;
  let sinSuscripcion = 0;

  for (const notificacion of (notificacionesRes.data ?? []) as Notificacion[]) {
    procesadas += 1;
    const destinatarios = notificacion.usuario_id == null
      ? todas
      : (porUsuario.get(String(notificacion.usuario_id)) ?? []);

    if (destinatarios.length === 0) {
      sinSuscripcion += 1;
      continue;
    }

    const payload = construirPayload(notificacion);
    const endpointsVistos = new Set<string>();
    let aceptadasNotificacion = 0;

    for (const suscripcion of destinatarios) {
      if (endpointsVistos.has(suscripcion.endpoint)) {
        continue;
      }
      endpointsVistos.add(suscripcion.endpoint);

      try {
        const token = await generarTokenVapid(
          suscripcion.endpoint,
          subjectVapid,
          clavePublicaVapid,
          claveFirma,
        );
        const cuerpo = await cifrarMensaje(
          suscripcion.p256dh,
          suscripcion.auth,
          payload,
        );
        const respuesta = await fetch(suscripcion.endpoint, {
          method: "POST",
          headers: {
            Authorization: `vapid t=${token},k=${clavePublicaVapid}`,
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: "86400",
            Urgency: "normal",
          },
          body: cuerpo,
        });

        if (ESTADOS_ACEPTADOS.includes(respuesta.status)) {
          aceptados += 1;
          aceptadasNotificacion += 1;
        } else {
          rechazados += 1;
          errores.push(
            `El servicio push devolvió ${respuesta.status} para la notificación ${notificacion.id}.`,
          );
        }
      } catch (error) {
        rechazados += 1;
        errores.push(
          `No se pudo enviar la notificación ${notificacion.id}: ${
            mensajeError(error)
          }`,
        );
      }
    }

    if (aceptadasNotificacion > 0) {
      const actualizacion = await cliente
        .from("notificaciones")
        .update({ enviada_push: true })
        .eq("id", notificacion.id);

      if (actualizacion.error) {
        errores.push(
          `No se pudo marcar la notificación ${notificacion.id}: ${actualizacion.error.message}`,
        );
      } else {
        marcadas += 1;
      }
    }
  }

  return responder({
    ok: errores.length === 0,
    mensaje:
      `Se procesaron ${procesadas} notificaciones: ${aceptados} envíos aceptados, ${rechazados} rechazados, ${marcadas} marcadas como enviadas y ${sinSuscripcion} sin suscripciones.`,
    procesadas,
    enviosAceptados: aceptados,
    enviosRechazados: rechazados,
    notificacionesMarcadas: marcadas,
    sinSuscripciones: sinSuscripcion,
    errores,
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CABECERAS_CORS });
  }
  if (req.method !== "POST") {
    return responder(
      { ok: false, mensaje: "Método no permitido. Usá POST." },
      405,
    );
  }

  try {
    return await enviarNotificaciones();
  } catch (error) {
    return responder({
      ok: false,
      mensaje: "Error inesperado al enviar las notificaciones push.",
      detalle: mensajeError(error),
    }, 500);
  }
});
