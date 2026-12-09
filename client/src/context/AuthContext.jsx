import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import authService from '../services/authService';
import { clearAccessToken, setAccessToken, setOnUnauthorized } from '../services/api';
import {
  PERMISSION_GROUP_LABELS,
  ROLE_LABELS,
  ROLES,
  hasPermission as checkPermission,
  hasPermissionGroup as checkPermissionGroup,
  resolveUserPermissions,
} from '../utils/constants';

const AuthContext = createContext(null);

// Deduplicates the initial session-restore call across React StrictMode double-mounts.
let _bootstrapPromise = null;

const computeInitials = (name = '') =>
  String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'LS';

const normalizeUser = (raw) => {
  if (!raw) return null;
  const id = String(raw.id || raw._id || raw.userId || raw.guestId || '');
  const fullName =
    raw.fullName ||
    [raw.firstName, raw.lastName].filter(Boolean).join(' ').trim() ||
    raw.email ||
    'User';
  const role = raw.role || ROLES.GUEST;
  const isGuest = role === ROLES.GUEST;
  const permissionGroups = Array.isArray(raw.permissionGroups) ? raw.permissionGroups : [];
  const customPermissions = Array.isArray(raw.customPermissions) ? raw.customPermissions : [];
  const hydrated = {
    ...raw,
    role,
    permissionGroups,
    customPermissions,
    permissions: Array.isArray(raw.permissions) ? raw.permissions : [],
  };
  const permissions = resolveUserPermissions(hydrated);
  const permissionGroupLabels = permissionGroups.map((g) => PERMISSION_GROUP_LABELS[g] || g);

  return {
    ...hydrated,
    id,
    _id: raw._id || id,
    userId: raw.userId || id,
    guestId: isGuest ? raw.guestId || id : raw.guestId || null,
    fullName,
    role,
    roleLabel:
      role === ROLES.STAFF && permissionGroupLabels.length
        ? `Staff (${permissionGroupLabels.join(', ')})`
        : raw.roleLabel || ROLE_LABELS[role] || role,
    permissionGroups,
    permissionGroupLabels,
    customPermissions,
    hotelIds: Array.isArray(raw.hotelIds) ? raw.hotelIds.map(String) : [],
    permissions,
    avatarInitials: raw.avatarInitials || computeInitials(fullName),
  };
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    setOnUnauthorized(() => {
      const wasAuthenticated = Boolean(userRef.current);
      clearAccessToken();
      setUser(null);
      if (wasAuthenticated) {
        toast.error('Your session has expired. Please sign in again.');
      }
    });

    return () => setOnUnauthorized(null);
  }, []);

  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      try {
        if (!_bootstrapPromise) {
          _bootstrapPromise = authService.refreshToken().finally(() => {
            _bootstrapPromise = null;
          });
        }
        const session = await _bootstrapPromise;
        if (!active) return;

        if (session?.accessToken) {
          setAccessToken(session.accessToken);
          const profile = session.user || (await authService.getMe());
          if (active) setUser(normalizeUser(profile));
        } else {
          setUser(null);
        }
      } catch {
        // No active refresh cookie or expired session — leave visitor unauthenticated.
        clearAccessToken();
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    restoreSession();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (identifier, password, mode = 'staff') => {
    const result =
      mode === 'guest'
        ? await authService.loginGuest(identifier, password)
        : await authService.loginStaff(identifier, password);
    const profile = normalizeUser(result?.user);
    if (!profile) {
      throw new Error('Authentication succeeded without a user profile.');
    }
    setUser(profile);
    return profile;
  }, []);

  const registerGuest = useCallback(async (payload) => {
    const result = await authService.registerGuest(payload);
    const profile = normalizeUser(result?.user);
    if (!profile) {
      throw new Error('Registration succeeded without a guest profile.');
    }
    setUser(profile);
    return profile;
  }, []);

  const refreshProfile = useCallback(async () => {
    const profile = await authService.getMe();
    const normalized = normalizeUser(profile);
    setUser(normalized);
    return normalized;
  }, []);

  const updateProfile = useCallback((updates) => {
    setUser((prev) => (prev ? normalizeUser({ ...prev, ...updates }) : prev));
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const res = await authService.changePassword(currentPassword, newPassword);
    clearAccessToken();
    setUser(null);
    return res;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Clear local session state even if network logout fails.
    } finally {
      clearAccessToken();
      localStorage.removeItem('hms_active_hotel');
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        role: user?.role || null,
        permissionGroups: user?.permissionGroups || [],
        permissions: user?.permissions || [],
        hasPermission: (perm) => checkPermission(user, perm),
        hasPermissionGroup: (group) => checkPermissionGroup(user, group),
        login,
        registerGuest,
        refreshProfile,
        updateProfile,
        changePassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within <AuthProvider>');
  return context;
};

export default AuthContext;
