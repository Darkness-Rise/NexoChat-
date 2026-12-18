import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Eye,
  Hash,
  ImagePlus,
  KeyRound,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';
import {
  checkInviteCodeAvailability,
  createServerChannel,
  deleteServer,
  deleteServerChannel,
  generateRandomInviteCode,
  getServerInviteCode,
  kickServerMember,
  listServerChannels,
  listServerMembersWithProfiles,
  normalizeInviteCode,
  updateMemberRole,
  updateServerChannel,
  updateServerInviteCode,
  updateServerOverview,
  uploadMedia,
  validateInviteCodeFormat,
} from '../services/nexoService';
import type {
  ServerChannelRow,
  ServerMemberWithProfile,
  ServerRole,
  ServerRow,
  UserProfileRow,
} from '../types/nexochat';
import { UserAvatar } from './BrandMark';
import { ErrorBanner } from './ErrorBanner';
import { ImageCropEditorModal } from './ImageCropEditorModal';
import { ProfileAvatarViewerModal } from './ProfileAvatarViewerModal';

interface ServerSettingsViewProps {
  server: ServerRow;
  currentUserUid: string;
  currentUserProfile?: UserProfileRow;
  currentUserRole: ServerRole | string;
  channels: ServerChannelRow[];
  onServerUpdated: (updated: ServerRow) => void;
  onServerDeleted: (serverId: string) => void;
  onChannelsChanged: (channels: ServerChannelRow[]) => void;
  onSelectMemberProfile?: (user: UserProfileRow, role?: ServerRole | string) => void;
  onClose: () => void;
}

type SettingsSection = 'overview' | 'invites' | 'channels' | 'members' | 'danger';
type CodeAvailabilityState =
  | 'unchanged'
  | 'invalid'
  | 'checking'
  | 'available'
  | 'taken'
  | 'error';

const INPUT_CLASS =
  'w-full appearance-none rounded-lg border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-[#0f172a]';

const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:focus:border-blue-500';

function getServerInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'SV';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getRoleMeta(role: string): {
  label: string;
  toneClass: string;
} {
  switch (role) {
    case 'owner':
      return {
        label: 'Propietario',
        toneClass:
          'border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-300',
      };
    case 'admin':
      return {
        label: 'Admin',
        toneClass:
          'border-blue-300/70 bg-blue-50 text-blue-800 dark:border-blue-700/60 dark:bg-blue-950/50 dark:text-blue-300',
      };
    case 'moderator':
      return {
        label: 'Moderador',
        toneClass:
          'border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300',
      };
    default:
      return {
        label: 'Miembro',
        toneClass:
          'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
      };
  }
}

export function ServerSettingsView({
  server,
  currentUserUid,
  currentUserProfile,
  currentUserRole,
  channels: initialChannels,
  onServerUpdated,
  onServerDeleted,
  onChannelsChanged,
  onSelectMemberProfile,
  onClose,
}: ServerSettingsViewProps) {
  const effectiveRole: ServerRole =
    server.ownerId === currentUserUid
      ? 'owner'
      : ((currentUserRole as ServerRole) || 'member');
  const isOwner = effectiveRole === 'owner';
  const isAdmin = effectiveRole === 'admin';
  const canManage = isOwner || isAdmin;

  const [section, setSection] = useState<SettingsSection>(
    canManage ? 'overview' : 'members'
  );
  const [globalError, setGlobalError] = useState<FormattedAppwriteError | null>(
    null
  );

  // 1. Vista general
  const [name, setName] = useState(server.name);
  const [iconUrl, setIconUrl] = useState(server.iconUrl || '');
  const [iconFailed, setIconFailed] = useState(false);
  const [savingOverview, setSavingOverview] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [pendingIconFile, setPendingIconFile] = useState<File | null>(null);
  const [viewingServerIcon, setViewingServerIcon] = useState(false);
  const serverIconInputRef = useRef<HTMLInputElement | null>(null);
  const [overviewSavedMsg, setOverviewSavedMsg] = useState(false);

  // 2. Invitaciones
  const currentServerInvite = normalizeInviteCode(getServerInviteCode(server));
  const [inviteInput, setInviteInput] = useState(currentServerInvite);
  const [codeStatus, setCodeStatus] =
    useState<CodeAvailabilityState>('unchanged');
  const [codeFormatError, setCodeFormatError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [savingInvite, setSavingInvite] = useState(false);
  const [inviteSavedMsg, setInviteSavedMsg] = useState(false);

  // 3. Canales
  const [channelsList, setChannelsList] =
    useState<ServerChannelRow[]>(initialChannels);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<'text' | 'announcements'>(
    'text'
  );
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [editingChannelName, setEditingChannelName] = useState('');
  const [editingChannelType, setEditingChannelType] = useState<
    'text' | 'announcements'
  >('text');
  const [savingChannelId, setSavingChannelId] = useState<string | null>(null);
  const [deletingChannelId, setDeletingChannelId] = useState<string | null>(
    null
  );

  // 4. Miembros
  const [members, setMembers] = useState<ServerMemberWithProfile[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [kickingMemberId, setKickingMemberId] = useState<string | null>(null);

  // 5. Borrar servidor
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingServer, setDeletingServer] = useState(false);

  useEffect(() => {
    setChannelsList(initialChannels);
  }, [initialChannels]);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !deletingServer &&
        !pendingIconFile &&
        !viewingServerIcon
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, deletingServer, pendingIconFile, viewingServerIcon]);

  const loadMembers = useCallback(async () => {
    setMembersLoading(true);
    try {
      const list = await listServerMembersWithProfiles(server.$id);
      setMembers(list);
    } catch (err) {
      setGlobalError(
        formatAppwriteError(err, 'No se pudieron cargar los miembros del servidor')
      );
    } finally {
      setMembersLoading(false);
    }
  }, [server.$id]);

  const refreshChannels = useCallback(async () => {
    setChannelsLoading(true);
    try {
      const list = await listServerChannels(server.$id);
      setChannelsList(list);
      onChannelsChanged(list);
    } catch (err) {
      setGlobalError(
        formatAppwriteError(err, 'No se pudieron cargar los canales del servidor')
      );
    } finally {
      setChannelsLoading(false);
    }
  }, [server.$id, onChannelsChanged]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  // Live InviteCode availability validation
  useEffect(() => {
    const clean = normalizeInviteCode(inviteInput);
    if (clean === currentServerInvite) {
      setCodeStatus('unchanged');
      setCodeFormatError(null);
      return;
    }

    const validation = validateInviteCodeFormat(clean);
    if (!validation.valid) {
      setCodeStatus('invalid');
      setCodeFormatError(validation.error || 'Código no válido.');
      return;
    }

    setCodeFormatError(null);
    setCodeStatus('checking');

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkInviteCodeAvailability(clean, server.$id);
        if (!cancelled) {
          setCodeStatus(res.available ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) {
          setCodeStatus('error');
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inviteInput, currentServerInvite, server.$id]);

  // Handlers
  const handleOverviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || savingOverview) return;
    setGlobalError(null);
    setOverviewSavedMsg(false);
    setSavingOverview(true);
    try {
      const updated = await updateServerOverview({
        serverId: server.$id,
        name,
        iconUrl,
      });
      onServerUpdated(updated);
      setOverviewSavedMsg(true);
      window.setTimeout(() => setOverviewSavedMsg(false), 2500);
    } catch (err) {
      setGlobalError(
        formatAppwriteError(err, 'No se pudo actualizar la vista general')
      );
    } finally {
      setSavingOverview(false);
    }
  };

  const handleServerIconFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManage || uploadingIcon || savingOverview) return;

    if (!file.type.startsWith('image/')) {
      setGlobalError({
        title: 'Archivo no válido',
        message: 'Selecciona una imagen válida (PNG, JPG, WebP o GIF).',
      });
      return;
    }

    setGlobalError(null);
    setPendingIconFile(file);
  };

  const handleConfirmServerIconCrop = async (editedFile: File) => {
    setUploadingIcon(true);
    setGlobalError(null);
    setOverviewSavedMsg(false);
    try {
      const uploadedUrl = await uploadMedia(editedFile);
      setIconUrl(uploadedUrl);
      setIconFailed(false);
      const updated = await updateServerOverview({
        serverId: server.$id,
        name: name.trim() || server.name,
        iconUrl: uploadedUrl,
      });
      onServerUpdated(updated);
      setOverviewSavedMsg(true);
      window.setTimeout(() => setOverviewSavedMsg(false), 2500);
      setPendingIconFile(null);
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleCopyInvite = async () => {
    const code = currentServerInvite;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
    }
  };

  const handleInviteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || savingInvite) return;
    setGlobalError(null);
    setInviteSavedMsg(false);
    setSavingInvite(true);
    try {
      const updated = await updateServerInviteCode({
        serverId: server.$id,
        inviteCode: inviteInput,
      });
      onServerUpdated(updated);
      setInviteInput(normalizeInviteCode(getServerInviteCode(updated)));
      setInviteSavedMsg(true);
      window.setTimeout(() => setInviteSavedMsg(false), 2500);
    } catch (err) {
      setGlobalError(
        formatAppwriteError(err, 'No se pudo actualizar el InviteCode')
      );
    } finally {
      setSavingInvite(false);
    }
  };

  const handleCreateChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || creatingChannel) return;
    setGlobalError(null);
    setCreatingChannel(true);
    try {
      const created = await createServerChannel({
        serverId: server.$id,
        name: newChannelName,
        type: newChannelType,
      });
      const next = [...channelsList, created];
      setChannelsList(next);
      onChannelsChanged(next);
      setNewChannelName('');
      setNewChannelType('text');
    } catch (err) {
      setGlobalError(formatAppwriteError(err, 'No se pudo crear el canal'));
    } finally {
      setCreatingChannel(false);
    }
  };

  const handleSaveChannelEdit = async (channelId: string) => {
    if (!canManage || savingChannelId) return;
    setGlobalError(null);
    setSavingChannelId(channelId);
    try {
      const updated = await updateServerChannel({
        channelId,
        name: editingChannelName,
        type: editingChannelType,
      });
      const next = channelsList.map((ch) =>
        ch.$id === channelId ? updated : ch
      );
      setChannelsList(next);
      onChannelsChanged(next);
      setEditingChannelId(null);
    } catch (err) {
      setGlobalError(
        formatAppwriteError(err, 'No se pudo renombrar el canal')
      );
    } finally {
      setSavingChannelId(null);
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    if (!canManage || deletingChannelId || channelsList.length <= 1) return;
    setGlobalError(null);
    setDeletingChannelId(channelId);
    try {
      await deleteServerChannel(channelId);
      const next = channelsList.filter((ch) => ch.$id !== channelId);
      setChannelsList(next);
      onChannelsChanged(next);
    } catch (err) {
      setGlobalError(formatAppwriteError(err, 'No se pudo eliminar el canal'));
    } finally {
      setDeletingChannelId(null);
    }
  };

  const handleChangeMemberRole = async (
    memberRowId: string,
    nextRole: ServerRole
  ) => {
    if (!canManage || updatingMemberId) return;
    setGlobalError(null);
    setUpdatingMemberId(memberRowId);
    try {
      const updated = await updateMemberRole(memberRowId, nextRole);
      setMembers((prev) =>
        prev.map((item) =>
          item.member.$id === memberRowId ? { ...item, member: updated } : item
        )
      );
    } catch (err) {
      setGlobalError(
        formatAppwriteError(err, 'No se pudo cambiar el rol del miembro')
      );
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleKickMember = async (memberRowId: string) => {
    if (!canManage || kickingMemberId) return;
    setGlobalError(null);
    setKickingMemberId(memberRowId);
    try {
      await kickServerMember(memberRowId);
      setMembers((prev) =>
        prev.filter((item) => item.member.$id !== memberRowId)
      );
    } catch (err) {
      setGlobalError(
        formatAppwriteError(err, 'No se pudo expulsar al miembro')
      );
    } finally {
      setKickingMemberId(null);
    }
  };

  const handleDeleteServer = async () => {
    if (!isOwner || deletingServer) return;
    setGlobalError(null);
    setDeletingServer(true);
    try {
      await deleteServer(server.$id);
      onServerDeleted(server.$id);
    } catch (err) {
      setGlobalError(formatAppwriteError(err, 'No se pudo borrar el servidor'));
      setDeletingServer(false);
    }
  };

  const navItems: Array<{
    id: SettingsSection;
    label: string;
    visible: boolean;
    danger?: boolean;
  }> = [
    { id: 'overview', label: 'Vista general', visible: canManage },
    { id: 'invites', label: 'Invitaciones', visible: true },
    { id: 'channels', label: 'Canales', visible: canManage },
    { id: 'members', label: 'Miembros', visible: true },
    {
      id: 'danger',
      label: 'Borrar servidor',
      visible: isOwner,
      danger: true,
    },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);

  const cleanIconPreview = iconUrl.trim();
  const { src: resolvedIconPreviewSrc, markFailed: markResolvedIconFailed } =
    useResolvedMediaUrl(cleanIconPreview);
  const showCircularPreview = Boolean(resolvedIconPreviewSrc && !iconFailed);
  const overviewHasChanges =
    name.trim() !== server.name.trim() ||
    iconUrl.trim() !== (server.iconUrl || '').trim();
  const inviteHasChanges =
    normalizeInviteCode(inviteInput) !== currentServerInvite;
  const canSaveInvite =
    canManage &&
    !savingInvite &&
    inviteHasChanges &&
    codeStatus !== 'invalid' &&
    codeStatus !== 'checking' &&
    codeStatus !== 'taken';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ajustes de ${server.name}`}
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B101B] dark:text-slate-100 md:flex-row"
    >
      {/* Mobile Header & Horizontal Section Tabs */}
      <header className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={deletingServer}
              aria-label="Volver al servidor"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                {server.name}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ajustes del servidor · {getRoleMeta(effectiveRole).label}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={deletingServer}
            aria-label="Cerrar ajustes"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav
          aria-label="Secciones de ajustes"
          className="nexo-scroll flex items-center gap-1.5 overflow-x-auto px-4 pb-2.5"
        >
          {visibleNavItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setGlobalError(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  item.danger
                    ? active
                      ? 'bg-red-600 text-white'
                      : 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
                    : active
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col items-end border-r border-slate-200 bg-slate-100/80 px-4 py-10 dark:border-slate-800 dark:bg-slate-900 md:flex lg:w-72">
        <div className="flex w-full max-w-[220px] flex-1 flex-col">
          <div className="px-3 pb-3">
            <p className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
              {server.name}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Ajustes · {getRoleMeta(effectiveRole).label}
            </p>
          </div>

          <nav aria-label="Menú de ajustes del servidor" className="space-y-1">
            {visibleNavItems
              .filter((item) => !item.danger)
              .map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setGlobalError(null);
                    }}
                    className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

            {isOwner && (
              <>
                <div className="my-3 h-px bg-slate-200 dark:bg-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    setSection('danger');
                    setGlobalError(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    section === 'danger'
                      ? 'bg-red-600 text-white'
                      : 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
                  }`}
                >
                  <span>Borrar servidor</span>
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          </nav>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <main className="nexo-scroll relative flex-1 overflow-y-auto">
        {/* Desktop top-right X / ESC close affordance */}
        <div className="fixed right-6 top-6 z-10 hidden flex-col items-center gap-1 md:flex">
          <button
            type="button"
            onClick={onClose}
            disabled={deletingServer}
            aria-label="Cerrar ajustes (ESC)"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 dark:text-slate-400">
            ESC
          </span>
        </div>

        <div className="mx-auto max-w-2xl px-4 py-6 sm:px-8 md:py-12 md:pr-20">
          <ErrorBanner
            error={globalError}
            onDismiss={() => setGlobalError(null)}
            className="mb-6"
          />

          {/* 1. VISTA GENERAL */}
          {section === 'overview' && canManage && (
            <section className="space-y-6">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Vista general del servidor
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Actualiza el nombre y el icono circular de tu servidor en Appwrite.
                </p>
              </div>

              <form onSubmit={handleOverviewSubmit} className="space-y-6">
                {/* Circular live preview */}
                <div className="flex flex-col items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => setViewingServerIcon(true)}
                    title="Ver icono en tamaño grande"
                    aria-label="Ver icono del servidor en tamaño grande"
                    className="group relative cursor-pointer rounded-full focus:outline-none transition-transform hover:scale-105"
                  >
                    {showCircularPreview ? (
                      <img
                        src={resolvedIconPreviewSrc!}
                        alt={`Icono de ${name || server.name}`}
                        referrerPolicy="no-referrer"
                        onError={() => {
                          markResolvedIconFailed();
                          setIconFailed(true);
                        }}
                        className="h-20 w-20 shrink-0 rounded-full border border-slate-200 object-cover shadow-sm group-hover:ring-2 group-hover:ring-blue-500/60 dark:border-slate-700"
                      />
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-blue-600 font-display text-xl font-bold text-white shadow-sm group-hover:ring-2 group-hover:ring-blue-500/60">
                        {getServerInitials(name || server.name)}
                      </div>
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                      {name.trim() || server.name}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Toca el icono para verlo en tamaño grande. Si dejas la URL vacía, se mostrarán las iniciales del servidor.
                    </p>
                  </div>
                </div>

                <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="overview-server-name"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                      >
                        Nombre del servidor
                      </label>
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {name.length}/64
                      </span>
                    </div>
                    <input
                      id="overview-server-name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setOverviewSavedMsg(false);
                      }}
                      maxLength={64}
                      required
                      className={`mt-1.5 ${INPUT_CLASS}`}
                    />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="overview-server-icon"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                      >
                        Icono del servidor (galería o iconUrl)
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingServerIcon(true)}
                          title="Ver icono en tamaño grande"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Eye className="h-3.5 w-3.5 text-blue-500" />
                          <span>Ver icono</span>
                        </button>
                        <input
                          ref={serverIconInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleServerIconFileSelected}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => serverIconInputRef.current?.click()}
                          disabled={uploadingIcon || savingOverview}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-200 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          {uploadingIcon ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ImagePlus className="h-3.5 w-3.5 text-blue-500" />
                          )}
                          <span>
                            {uploadingIcon ? 'Subiendo...' : 'Subir desde galería'}
                          </span>
                        </button>
                      </div>
                    </div>
                    <input
                      id="overview-server-icon"
                      type="url"
                      value={iconUrl}
                      onChange={(e) => {
                        setIconUrl(e.target.value);
                        setIconFailed(false);
                        setOverviewSavedMsg(false);
                      }}
                      placeholder="https://ejemplo.com/icono.png"
                      className={`mt-2 ${INPUT_CLASS}`}
                    />
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Sube una imagen (máx. 5 MB) o pega un enlace http(s)://. Déjalo vacío para usar iniciales.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {overviewSavedMsg && (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Cambios guardados</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={
                        savingOverview ||
                        uploadingIcon ||
                        !overviewHasChanges ||
                        name.trim().length < 2
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      {savingOverview && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      <span>
                        {savingOverview ? 'Guardando...' : 'Guardar cambios'}
                      </span>
                    </button>
                  </div>
                </div>
              </form>
            </section>
          )}

          {/* 2. INVITACIONES */}
          {section === 'invites' && (
            <section className="space-y-6">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Invitaciones
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Comparte el código <span className="font-mono">InviteCode</span> para que otros usuarios puedan unirse a {server.name}.
                </p>
              </div>

              {/* Current InviteCode card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Código activo (InviteCode)
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-[#0f172a]">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span className="font-mono text-base font-bold tracking-widest text-slate-900 dark:text-white">
                      {currentServerInvite || 'SIN CÓDIGO'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    {copiedInvite ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {canManage && (
                <form
                  onSubmit={handleInviteSubmit}
                  className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="invite-code-editor"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Cambiar o personalizar InviteCode
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setInviteInput(generateRandomInviteCode());
                        setInviteSavedMsg(false);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Generar nuevo</span>
                    </button>
                  </div>

                  <input
                    id="invite-code-editor"
                    type="text"
                    value={inviteInput}
                    onChange={(e) => {
                      setInviteInput(
                        e.target.value.toUpperCase().replace(/\s+/g, '')
                      );
                      setInviteSavedMsg(false);
                    }}
                    maxLength={24}
                    placeholder="Ej. NEXO2026"
                    className={`font-mono uppercase tracking-wider ${INPUT_CLASS}`}
                  />

                  <div className="min-h-[20px] text-xs">
                    {codeStatus === 'unchanged' && (
                      <span className="text-slate-500 dark:text-slate-400">
                        Usa letras, números o guiones (-), entre 4 y 24 caracteres.
                      </span>
                    )}
                    {codeStatus === 'invalid' && (
                      <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{codeFormatError}</span>
                      </span>
                    )}
                    {codeStatus === 'checking' && (
                      <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        <span>Verificando disponibilidad en Servidores...</span>
                      </span>
                    )}
                    {codeStatus === 'available' && (
                      <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Código disponible para usar</span>
                      </span>
                    )}
                    {codeStatus === 'taken' && (
                      <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Este InviteCode ya pertenece a otro servidor.
                        </span>
                      </span>
                    )}
                    {codeStatus === 'error' && (
                      <span className="text-amber-600 dark:text-amber-400">
                        Se validará al guardar.
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {inviteSavedMsg && (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Código actualizado</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={!canSaveInvite}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                    >
                      {savingInvite && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      <span>
                        {savingInvite ? 'Guardando...' : 'Guardar código'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* 3. CANALES */}
          {section === 'channels' && canManage && (
            <section className="space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Canales del servidor
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Crea, renombra o elimina canales en <span className="font-mono">Canales_Servidor</span>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={refreshChannels}
                  disabled={channelsLoading}
                  aria-label="Actualizar canales"
                  className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${channelsLoading ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>

              {/* Create channel form */}
              <form
                onSubmit={handleCreateChannel}
                className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Nuevo canal
                </h2>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <label
                      htmlFor="settings-new-channel-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Nombre del canal
                    </label>
                    <input
                      id="settings-new-channel-name"
                      type="text"
                      value={newChannelName}
                      onChange={(e) => setNewChannelName(e.target.value)}
                      placeholder="nombre-del-canal"
                      maxLength={48}
                      required
                      className={`mt-1.5 ${INPUT_CLASS}`}
                    />
                  </div>
                  <div className="sm:w-44">
                    <label
                      htmlFor="settings-new-channel-type"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Tipo de canal
                    </label>
                    <select
                      id="settings-new-channel-type"
                      value={newChannelType}
                      onChange={(e) =>
                        setNewChannelType(
                          e.target.value as 'text' | 'announcements'
                        )
                      }
                      className="mt-1.5 w-full appearance-none rounded-lg border border-slate-300 bg-slate-100 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
                    >
                      <option value="text">Texto</option>
                      <option value="announcements">Anuncios</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={
                      creatingChannel || newChannelName.trim().length < 2
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                  >
                    {creatingChannel ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    <span>Crear</span>
                  </button>
                </div>
              </form>

              {/* Existing channels list */}
              <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {channelsList.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500 dark:text-slate-400">
                    No hay canales registrados en este servidor.
                  </p>
                ) : (
                  channelsList.map((ch) => {
                    const isEditing = editingChannelId === ch.$id;
                    const isAnnouncements = ch.type === 'announcements';
                    return (
                      <div key={ch.$id} className="p-4">
                        {isEditing ? (
                          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                            <div className="flex-1">
                              <label
                                htmlFor={`edit-channel-name-${ch.$id}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                              >
                                Nombre del canal
                              </label>
                              <input
                                id={`edit-channel-name-${ch.$id}`}
                                type="text"
                                value={editingChannelName}
                                onChange={(e) =>
                                  setEditingChannelName(e.target.value)
                                }
                                maxLength={48}
                                autoFocus
                                className={`mt-1 ${INPUT_CLASS}`}
                              />
                            </div>
                            <div className="sm:w-36">
                              <label
                                htmlFor={`edit-channel-type-${ch.$id}`}
                                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                              >
                                Tipo de canal
                              </label>
                              <select
                                id={`edit-channel-type-${ch.$id}`}
                                value={editingChannelType}
                                onChange={(e) =>
                                  setEditingChannelType(
                                    e.target.value as 'text' | 'announcements'
                                  )
                                }
                                className="mt-1 w-full appearance-none rounded-lg border border-slate-300 bg-slate-100 px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-blue-500 focus:bg-slate-100 focus:outline-none focus:ring-0 dark:border-slate-700 dark:bg-[#0f172a] dark:text-white dark:focus:border-blue-500 dark:focus:bg-[#0f172a]"
                              >
                                <option value="text">Texto</option>
                                <option value="announcements">Anuncios</option>
                              </select>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleSaveChannelEdit(ch.$id)}
                                disabled={
                                  savingChannelId === ch.$id ||
                                  editingChannelName.trim().length < 2
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                              >
                                {savingChannelId === ch.$id && (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                )}
                                <span>Guardar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingChannelId(null)}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {isAnnouncements ? (
                                  <Megaphone className="h-4 w-4" />
                                ) : (
                                  <Hash className="h-4 w-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                  #{ch.name}
                                </p>
                                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {isAnnouncements ? 'announcements' : 'text'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingChannelId(ch.$id);
                                  setEditingChannelName(ch.name);
                                  setEditingChannelType(
                                    ch.type === 'announcements'
                                      ? 'announcements'
                                      : 'text'
                                  );
                                }}
                                title={`Renombrar #${ch.name}`}
                                aria-label={`Renombrar ${ch.name}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteChannel(ch.$id)}
                                disabled={
                                  deletingChannelId === ch.$id ||
                                  channelsList.length <= 1
                                }
                                title={
                                  channelsList.length <= 1
                                    ? 'Debe quedar al menos un canal'
                                    : `Eliminar #${ch.name}`
                                }
                                aria-label={`Eliminar ${ch.name}`}
                                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                {deletingChannelId === ch.$id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {/* 4. MIEMBROS */}
          {section === 'members' && (
            <section className="space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Miembros ({members.length})
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {isOwner
                      ? 'Gestiona roles (admin, moderador, miembro) o expulsa participantes.'
                      : isAdmin
                        ? 'Puedes ajustar moderadores/miembros o expulsar miembros.'
                        : 'Lista de participantes y roles en este servidor.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadMembers}
                  disabled={membersLoading}
                  aria-label="Actualizar miembros"
                  className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${membersLoading ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>

              <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {membersLoading && members.length === 0 ? (
                  <div className="space-y-3 p-5">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
                        <div className="flex-1 space-y-1.5">
                          <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                          <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : members.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 text-center">
                    <Users className="h-6 w-6 text-slate-400" />
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                      No se encontraron miembros en este servidor.
                    </p>
                  </div>
                ) : (
                  members.map(({ member, profile: loadedProfile }) => {
                    const isSelf = member.userId === currentUserUid;
                    const userProfile =
                      isSelf && currentUserProfile ? currentUserProfile : loadedProfile;
                    const memberRole =
                      member.userId === server.ownerId
                        ? 'owner'
                        : member.role || 'member';
                    const roleMeta = getRoleMeta(memberRole);
                    const displayName =
                      userProfile?.displayName ||
                      (userProfile?.username
                        ? `@${userProfile.username}`
                        : member.userId);
                    const usernameHandle = userProfile?.username
                      ? `@${userProfile.username}`
                      : member.userId;

                    // Permission rules:
                    // owner -> change role of anyone (except self/owner) between admin/moderator/member & kick
                    // admin -> change role between moderator/member (for moderator/member only) & kick only member
                    const canEditRole =
                      !isSelf &&
                      memberRole !== 'owner' &&
                      (isOwner ||
                        (isAdmin &&
                          (memberRole === 'moderator' ||
                            memberRole === 'member')));

                    const canKick =
                      !isSelf &&
                      memberRole !== 'owner' &&
                      (isOwner || (isAdmin && memberRole === 'member'));

                    return (
                      <div
                        key={member.$id}
                        className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (userProfile) {
                              onSelectMemberProfile?.(userProfile, memberRole);
                            } else {
                              onSelectMemberProfile?.(
                                {
                                  $id: member.userId,
                                  $sequence: '0',
                                  $tableId: '',
                                  $databaseId: '',
                                  $createdAt: '',
                                  $updatedAt: '',
                                  $permissions: [],
                                  uid: member.userId,
                                  username: usernameHandle.replace(/^@/, ''),
                                  displayName,
                                  profileCompleted: true,
                                },
                                memberRole
                              );
                            }
                          }}
                          className="flex min-w-0 items-center gap-3 text-left group transition-opacity hover:opacity-90"
                        >
                          <UserAvatar
                            name={displayName}
                            avatarUrl={userProfile?.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white group-hover:underline">
                                {displayName}
                              </p>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${roleMeta.toneClass}`}
                              >
                                {memberRole === 'owner' ? (
                                  <Crown className="h-3 w-3" />
                                ) : memberRole === 'admin' ||
                                  memberRole === 'moderator' ? (
                                  <Shield className="h-3 w-3" />
                                ) : null}
                                <span>{roleMeta.label}</span>
                              </span>
                            </div>
                            <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                              {usernameHandle}
                              {isSelf ? ' · tú' : ''}
                            </p>
                          </div>
                        </button>

                        {(canEditRole || canKick) && (
                          <div className="flex items-center gap-2 shrink-0">
                            {canEditRole && (
                              <select
                                value={memberRole}
                                disabled={updatingMemberId === member.$id}
                                onChange={(e) =>
                                  handleChangeMemberRole(
                                    member.$id,
                                    e.target.value as ServerRole
                                  )
                                }
                                aria-label={`Cambiar rol de ${usernameHandle}`}
                                className={SELECT_CLASS}
                              >
                                {isOwner && <option value="admin">Admin</option>}
                                <option value="moderator">Moderador</option>
                                <option value="member">Miembro</option>
                              </select>
                            )}

                            {canKick && (
                              <button
                                type="button"
                                onClick={() => handleKickMember(member.$id)}
                                disabled={kickingMemberId === member.$id}
                                title={`Expulsar a ${usernameHandle}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/60 whitespace-nowrap shrink-0"
                              >
                                {kickingMemberId === member.$id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <UserMinus className="h-3.5 w-3.5" />
                                )}
                                <span>Expulsar</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {/* 5. BORRAR SERVIDOR (owner only) */}
          {section === 'danger' && isOwner && (
            <section className="space-y-6">
              <div>
                <h1 className="font-display text-xl font-bold text-red-600 dark:text-red-400">
                  Borrar servidor
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Esta acción elimina permanentemente el servidor <span className="font-semibold text-slate-900 dark:text-white">{server.name}</span>.
                </p>
              </div>

              <div className="rounded-2xl border border-red-200 bg-red-50/70 p-6 dark:border-red-900/60 dark:bg-red-950/30">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                  <div className="space-y-2">
                    <h2 className="text-sm font-bold text-red-900 dark:text-red-200">
                      Se eliminarán todos los registros asociados
                    </h2>
                    <p className="text-xs leading-relaxed text-red-800 dark:text-red-300/90">
                      Al confirmar, se borrará la fila del servidor en <span className="font-mono">Servidores</span> junto con sus canales en <span className="font-mono">Canales_Servidor</span> y sus membresías en <span className="font-mono">Miembros</span>. No podrás revertirlo.
                    </p>
                  </div>
                </div>

                {!confirmDelete ? (
                  <div className="mt-5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Borrar servidor</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-5 space-y-3 border-t border-red-200 pt-4 dark:border-red-900/50">
                    <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                      ¿Confirmas que deseas eliminar definitivamente &ldquo;{server.name}&rdquo;?
                    </p>
                    <div className="flex flex-wrap items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        disabled={deletingServer}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteServer}
                        disabled={deletingServer}
                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {deletingServer ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {deletingServer
                            ? 'Eliminando servidor...'
                            : 'Sí, borrar definitivamente'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      {pendingIconFile && (
        <ImageCropEditorModal
          file={pendingIconFile}
          mode="icon"
          aspectRatio="1:1"
          circularMask
          confirmLabel="Usar foto"
          onConfirm={handleConfirmServerIconCrop}
          onCancel={() => {
            if (!uploadingIcon) setPendingIconFile(null);
          }}
        />
      )}

      {viewingServerIcon && (
        <ProfileAvatarViewerModal
          imageUrl={cleanIconPreview || null}
          displayName={name.trim() || server.name}
          subtitle="Icono del servidor"
          fallbackInitials={getServerInitials(name || server.name)}
          emptyNotice="Este servidor no tiene un icono personalizado subido."
          onClose={() => setViewingServerIcon(false)}
        />
      )}
    </div>
  );
}
