import {
  type Conflict,
  conflictSchema,
  LINK_HEADER,
  MAX_ATTEMPTS_A_DAY,
  MAX_DOCUMENT_MEGABYTES,
  MAX_REPORT_ROWS,
} from '@radarepp/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { joinToken, profileToken } from './profile-token.js';
import { base } from './base.js';

const conflicts: Record<Conflict['code'], string> = {
  ID_NUMBER_TAKEN: 'Ya hay una persona con esa cédula.',
  PIN_TOO_EASY: 'Ese PIN es muy fácil de adivinar. Probá con otro.',
  NAME_TAKEN: 'Ya existe uno con ese nombre.',
  IMAGE_REJECTED: 'No se pudo usar esa foto. Probá con otra.',
  LOGO_INVISIBLE: 'Ese logo casi no se ve sobre blanco. Usá la versión a color o en negro.',
  SIGNATURE_EMPTY: 'Falta la firma.',
  COURSE_CHANGED: 'Alguien más la cambió mientras la editabas. Volvé a abrirla.',
  EXAM_CHANGED: 'Este curso cambió. Volvé a abrirlo para hacer el examen.',
  TOO_MANY_ATTEMPTS: `Ya hiciste el examen ${MAX_ATTEMPTS_A_DAY} veces hoy. Probá mañana o pedí ayuda.`,
  TOO_MANY_ROWS: `Son más de ${MAX_REPORT_ROWS} líneas. Elegí menos días.`,
  EMAIL_TAKEN: 'Ese correo ya tiene acceso.',
  ADDRESS_TAKEN: 'Esa dirección ya es de otra cuenta.',
  MAIL_NOT_SENT: 'La persona quedó agregada, pero el correo no salió. Mandale otra invitación.',
  INVITATIONS_FULL: 'Hoy ya salieron muchas invitaciones de esta cuenta. Mandala mañana.',
  REQUEST_CHANGED: 'Esta solicitud ya cambió. Volvé a abrirla.',
  REQUESTS_FULL: 'Ya hay varias solicitudes esperando respuesta. Esperá a que las atiendan.',
  JOINS_FULL: 'Hay demasiados pedidos esperando. Avisale a tu administrador.',
  ACCIDENT_FOLLOWED:
    'Ya anotaste días sin trabajar o el aviso al INS, y no calzan con ese cambio. Corregilos primero.',
  COPY_BUSY: 'Ya se está descargando una copia. Esperá a que termine.',
  MEDIA_REJECTED: 'No se pudo usar ese archivo. Probá con un video MP4 o un audio MP3.',
  MEDIA_FULL: 'Ya no queda espacio para más videos y audios. Quitá los que no usés.',
  SPEECH_FULL: 'Ya se usó toda la voz automática de este mes. Podés subir un audio grabado.',
  SPEECH_FAILED: 'No se pudo crear la voz. Probá otra vez en un momento.',
  DOCUMENT_REJECTED: 'No se pudo usar ese archivo. Tiene que ser un PDF o una foto.',
};

/** Its message is ready to show. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function explainError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'No hay conexión con el servidor. Intentá de nuevo.';
}

async function call(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const withLink = /^\/(contractor|worker)-access/.test(path);
  const ofWorker = /^\/profile\b/.test(path);
  // After the `#`, so the browser never sends it with the address.
  if (withLink) headers.set(LINK_HEADER, location.hash.slice(1));
  if (ofWorker) {
    headers.set(LINK_HEADER, /^\/profile\/join\b/.test(path) ? joinToken() : profileToken());
  }
  const response = await fetch(`${base}/api${path}`, { ...init, headers });
  if (response.ok) return response;
  if (response.status === 401 && withLink) {
    throw new ApiError(401, 'Este enlace ya no sirve. Pedí otro a la planta.');
  }
  if (response.status === 401 && ofWorker) throw new ApiError(401, 'Hay que entrar otra vez.');
  if (response.status === 429) {
    throw new ApiError(429, 'Hubo muchos intentos. Esperá 15 minutos y probá otra vez.');
  }
  // The session ended: the start of the app asks to sign in again.
  if (response.status === 401 || response.status === 403) location.reload();
  if (response.status === 409) {
    const { code } = conflictSchema.parse(await response.json());
    throw new ApiError(409, conflicts[code]);
  }
  if (response.status === 413)
    throw new ApiError(413, `El archivo pesa más de ${MAX_DOCUMENT_MEGABYTES} MB.`);
  if (response.status === 503) {
    throw new ApiError(
      503,
      'Hay mucha gente usando el sistema. Esperá un momento y probá otra vez.',
    );
  }
  throw new ApiError(
    response.status,
    response.status === 404 ? 'Eso ya no existe.' : 'No se pudo guardar. Revisá los datos.',
  );
}

export async function read<T extends z.ZodType>(schema: T, path: string): Promise<z.output<T>> {
  return schema.parse(await (await call(path)).json());
}

/** A file travels as it is, and everything else as JSON. */
export function send(path: string, body?: unknown, method = 'POST'): Promise<Response> {
  const file = body instanceof Blob;
  return call(path, {
    method,
    headers: {
      'content-type': file ? body.type || 'application/octet-stream' : 'application/json',
    },
    body: file ? body : JSON.stringify(body),
  });
}

/** Sends a large file and tells how much has left, from 0 to 100. `fetch` cannot tell it. */
export function upload(path: string, file: File, onProgress: (percent: number) => void) {
  return new Promise<unknown>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${base}/api${path}`);
    request.setRequestHeader('content-type', 'application/octet-stream');
    request.upload.onprogress = ({ loaded, total }) => {
      onProgress(Math.round((loaded / total) * 100));
    };
    request.onerror = () => {
      reject(new Error('The file did not arrive'));
    };
    request.onload = () => {
      const { status, responseText } = request;
      if (status === 201) resolve(JSON.parse(responseText));
      else if (status === 409) {
        const { code } = conflictSchema.parse(JSON.parse(responseText));
        reject(new ApiError(status, conflicts[code]));
      } else reject(new ApiError(status, 'No se pudo subir el archivo. Probá otra vez.'));
    };
    request.send(file);
  });
}

/** Brings a file and gives it to the browser to keep, with the name the server chose. */
export async function download(path: string, body?: unknown): Promise<void> {
  const response = await (body ? send(path, body) : call(path));
  const [, name = ''] =
    /filename="(.*)"/.exec(response.headers.get('content-disposition') ?? '') ?? [];
  const address = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.click();
  // A phone may still be asking where to keep it.
  setTimeout(() => {
    URL.revokeObjectURL(address);
  }, 60_000);
}

type Loaded<T> =
  | { data: T; error?: never; status?: never }
  | { data?: never; error: string; status?: number | undefined }
  | undefined;

/** What someone is writing, once they stop: the server is not asked for every letter. */
export function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(text);
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [text]);
  return settled;
}

/** Reads when the screen opens, and again with `reload`. `schema` must be a constant. */
export function useData<T extends z.ZodType>(schema: T, path: string | undefined) {
  const [state, setState] = useState<Loaded<z.output<T>>>();
  const asked = useRef(0);
  const reload = useCallback(() => {
    if (path === undefined) return Promise.resolve();
    // An answer that arrives late, after asking for something else, does not count.
    const turn = ++asked.current;
    return read(schema, path).then(
      (data) => {
        if (turn === asked.current) setState({ data });
      },
      (error: unknown) => {
        if (turn !== asked.current) return;
        const status = error instanceof ApiError ? error.status : undefined;
        setState({ error: explainError(error), status });
      },
    );
  }, [schema, path]);
  useEffect(() => void reload(), [reload]);
  return { data: state?.data, error: state?.error, status: state?.status, reload };
}

/** Reads again from time to time, while someone is looking. Without a time, it stops. */
export function useRepeated(reload: () => Promise<void>, every: number | undefined) {
  useEffect(() => {
    if (every === undefined) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) void reload();
    }, every);
    return () => {
      clearInterval(timer);
    };
  }, [reload, every]);
}
