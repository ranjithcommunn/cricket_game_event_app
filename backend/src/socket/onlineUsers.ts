// Tracks which users currently have at least one live socket connection.
// A user can have multiple connections (e.g. two devices), so we count
// sockets per user rather than treating connect/disconnect as a toggle.
const onlineUserSockets = new Map<string, Set<string>>();

export const markOnline = (userId: string, socketId: string): void => {
  const set = onlineUserSockets.get(userId) ?? new Set<string>();
  set.add(socketId);
  onlineUserSockets.set(userId, set);
};

export const markOffline = (userId: string, socketId: string): void => {
  const set = onlineUserSockets.get(userId);
  if (!set) return;
  set.delete(socketId);
  if (set.size === 0) onlineUserSockets.delete(userId);
};

export const isOnline = (userId: string): boolean => onlineUserSockets.has(userId);

export const listOnlineUserIds = (): string[] => Array.from(onlineUserSockets.keys());

export const getSocketIds = (userId: string): string[] =>
  Array.from(onlineUserSockets.get(userId) ?? []);
