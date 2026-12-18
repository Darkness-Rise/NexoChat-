import type { Models } from 'appwrite';
import {
  account,
  APPWRITE_CONFIG,
  AppwriteException,
  ID,
  Query,
  tablesDB,
} from '../../lib/appwrite';
import type { UserProfileRow } from '../../types/nexochat';
import {
  normalizeUsername,
  stripAvatarCacheBust,
  validateUsernameFormat,
} from './shared';

// --- Appwrite Account Authentication ---

export async function getCurrentAccount(): Promise<Models.User<Models.Preferences> | null> {
  try {
    return await account.get();
  } catch (err) {
    if (err instanceof AppwriteException && err.code === 401) {
      return null;
    }
    throw err;
  }
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<Models.User<Models.Preferences>> {
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  return await account.get();
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<Models.User<Models.Preferences>> {
  await account.create({
    userId: ID.unique(),
    email: email.trim(),
    password,
    name: name.trim(),
  });
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  return await account.get();
}

export async function signOutCurrent(): Promise<void> {
  await account.deleteSession({ sessionId: 'current' });
}

// --- Appwrite TablesDB: @Usuarios ---

export async function getProfileByUid(uid: string): Promise<UserProfileRow | null> {
  const res = await tablesDB.listRows<UserProfileRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.users,
    queries: [Query.equal('uid', uid), Query.limit(1)],
  });
  return res.rows[0] ?? null;
}

export async function checkUsernameAvailability(
  rawUsername: string,
  currentUid?: string
): Promise<{ available: boolean; clean: string; conflictUid?: string }> {
  const { valid, clean } = validateUsernameFormat(rawUsername);
  if (!valid) {
    return { available: false, clean };
  }

  const res = await tablesDB.listRows<UserProfileRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.users,
    queries: [Query.equal('username', clean), Query.limit(5)],
  });
  const rows = res.rows;

  const conflict = rows.find((row) => row.uid !== currentUid);
  return {
    available: !conflict,
    clean,
    conflictUid: conflict?.uid,
  };
}

export interface SaveProfileInput {
  uid: string;
  existingRowId?: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  bannerUrl?: string;
}

export async function saveUserProfile(input: SaveProfileInput): Promise<UserProfileRow> {
  const validation = validateUsernameFormat(input.username);
  if (!validation.valid) {
    throw new Error(validation.error || 'El @usuario no es válido.');
  }

  const displayName = input.displayName.trim();
  if (displayName.length < 2) {
    throw new Error('El nombre visible debe tener al menos 2 caracteres.');
  }

  const availability = await checkUsernameAvailability(validation.clean, input.uid);
  if (!availability.available) {
    throw new Error(`El usuario @${validation.clean} ya está ocupado por otra cuenta.`);
  }

  const cleanAvatar = stripAvatarCacheBust(input.avatarUrl);
  if (cleanAvatar && !/^https?:\/\/.+/i.test(cleanAvatar)) {
    throw new Error('La URL del avatar debe empezar por http:// o https://.');
  }

  const cleanBanner = stripAvatarCacheBust(input.bannerUrl || '');
  if (cleanBanner && !/^https?:\/\/.+/i.test(cleanBanner)) {
    throw new Error('La URL del banner debe empezar por http:// o https://.');
  }

  const baseData = {
    username: validation.clean,
    displayName,
    bio: input.bio.trim(),
    profileCompleted: true,
    ...(cleanAvatar
      ? { avatarUrl: cleanAvatar }
      : input.existingRowId
        ? { avatarUrl: null }
        : {}),
    ...(cleanBanner
      ? { bannerUrl: cleanBanner }
      : input.existingRowId
        ? { bannerUrl: null }
        : {}),
  };

  if (input.existingRowId) {
    return await tablesDB.updateRow<UserProfileRow>({
      databaseId: APPWRITE_CONFIG.databaseId,
      tableId: APPWRITE_CONFIG.tables.users,
      rowId: input.existingRowId,
      data: baseData,
    });
  }

  return await tablesDB.createRow<UserProfileRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.users,
    rowId: ID.unique(),
    data: {
      uid: input.uid,
      ...baseData,
    },
  });
}

export async function updateUserLastReadJson(
  rowId: string,
  lastReadJson: string
): Promise<UserProfileRow> {
  return await tablesDB.updateRow<UserProfileRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.users,
    rowId,
    data: {
      lastReadJson,
    },
  });
}

// Privacy-safe exact @usuario lookup (never exposes a public list of all users)
export async function findUserByExactUsername(
  rawUsername: string
): Promise<UserProfileRow | null> {
  const clean = normalizeUsername(rawUsername);
  if (!clean) return null;

  const res = await tablesDB.listRows<UserProfileRow>({
    databaseId: APPWRITE_CONFIG.databaseId,
    tableId: APPWRITE_CONFIG.tables.users,
    queries: [Query.equal('username', clean), Query.limit(1)],
  });
  return res.rows[0] ?? null;
}
