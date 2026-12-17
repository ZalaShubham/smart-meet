export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  MEETING_ADMIN: 'meeting_admin',
  MEMBER: 'member',
};

export const ROLE_LABELS = {
  [ROLES.SUPER_ADMIN]: 'Super Admin',
  [ROLES.MEETING_ADMIN]: 'Meeting Admin',
  [ROLES.MEMBER]: 'Member',
};

export function isAdminRole(role) {
  return role === ROLES.SUPER_ADMIN || role === ROLES.MEETING_ADMIN;
}

export function formatDateTime(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
