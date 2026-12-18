import {
  Account,
  AppwriteException,
  Channel,
  Client,
  ID,
  Query,
  Storage,
  TablesDB,
} from 'appwrite';

export const APPWRITE_CONFIG = {
  endpoint: 'https://nyc.cloud.appwrite.io/v1',
  endpointRealtime: 'wss://nyc.cloud.appwrite.io/v1',
  projectId: '6b231741002ab580983c',
  databaseId: '6b232c6400070465aaa1',
  buckets: {
    media: '6b252d0e0026e71d532d', // NexoChat_Media
  },
  tables: {
    users: '6b2339e0003e3025c806', // @Usuarios
    messages: '6b233a19002e8400a915', // Mensajes
    channels: '6b23fedd001ff9e21ca0', // Canales
    servers: '6b2404e5002aa19acc71', // Servidores
    serverChannels: '6b2406b10016fa743db0', // Canales_Servidor
    members: '6b24077e003b51673d49', // Miembros
    friendships: '6b2438ab00259208e396', // Amistades
    social: '6b252b4a0024673cb68e', // social (status | notes)
  },
} as const;

export function isChannelsTableConfigured(): boolean {
  const id: string = APPWRITE_CONFIG.tables.channels;
  return Boolean(id && id.trim() !== '' && !id.includes('<') && !id.includes('>'));
}

export const client = new Client()
  .setEndpoint(APPWRITE_CONFIG.endpoint)
  .setEndpointRealtime(APPWRITE_CONFIG.endpointRealtime)
  .setProject(APPWRITE_CONFIG.projectId);

export const account = new Account(client);
export const tablesDB = new TablesDB(client);
export const storage = new Storage(client);

export { AppwriteException, Channel, ID, Query };

export interface FormattedAppwriteError {
  title: string;
  message: string;
  code?: number;
  type?: string;
}

export function formatAppwriteError(
  error: unknown,
  fallbackTitle = 'Error de conexión con Appwrite'
): FormattedAppwriteError {
  if (error instanceof AppwriteException) {
    const code = error.code;
    const type = error.type;
    const raw = error.message || 'Ocurrió un error inesperado.';

    if (code === 401) {
      if (type === 'user_invalid_credentials') {
        return {
          title: 'Credenciales incorrectas',
          message: 'El correo electrónico o la contraseña no coinciden. Verifica tus datos e inténtalo de nuevo.',
          code,
          type,
        };
      }
      if (type === 'user_unauthorized' || type === 'general_unauthorized_scope') {
        return {
          title: 'Permisos insuficientes o sesión expirada',
          message: `Appwrite rechazó la operación (${raw}). Verifica tu sesión o los permisos de la tabla.`,
          code,
          type,
        };
      }
      return {
        title: 'No autorizado',
        message: raw,
        code,
        type,
      };
    }

    if (code === 403) {
      return {
        title: 'Acceso denegado',
        message: `No tienes permisos para realizar esta acción en Appwrite (${raw}).`,
        code,
        type,
      };
    }

    if (code === 404) {
      return {
        title: 'Recurso no encontrado',
        message: `No se encontró la base, tabla o registro solicitado en Appwrite (${raw}).`,
        code,
        type,
      };
    }

    if (code === 409) {
      if (type === 'user_already_exists') {
        return {
          title: 'Correo ya registrado',
          message: 'Ya existe una cuenta asociada a este correo electrónico. Inicia sesión en su lugar.',
          code,
          type,
        };
      }
      return {
        title: 'Conflicto de datos',
        message: `El registro o valor único ya existe (${raw}).`,
        code,
        type,
      };
    }

    if (code === 429) {
      return {
        title: 'Demasiadas solicitudes',
        message: 'Appwrite limitó temporalmente las peticiones. Espera unos segundos y vuelve a intentar.',
        code,
        type,
      };
    }

    if (code === 400) {
      return {
        title: 'Datos o consulta inválida',
        message: raw,
        code,
        type,
      };
    }

    return {
      title: fallbackTitle,
      message: raw,
      code,
      type,
    };
  }

  if (error instanceof Error) {
    const isNetwork =
      error.message.toLowerCase().includes('fetch') ||
      error.message.toLowerCase().includes('network');
    return {
      title: isNetwork ? 'Sin conexión con Appwrite' : fallbackTitle,
      message: isNetwork
        ? 'No se pudo contactar con https://nyc.cloud.appwrite.io/v1. Revisa tu conexión o la configuración de plataformas web en Appwrite.'
        : error.message,
    };
  }

  return {
    title: fallbackTitle,
    message: 'Ocurrió un error desconocido al comunicarse con Appwrite.',
  };
}
