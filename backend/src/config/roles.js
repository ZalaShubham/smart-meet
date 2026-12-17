const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  MEETING_ADMIN: 'meeting_admin',
  MEMBER: 'member',
});

const ALL_ROLES = Object.values(ROLES);

const PERMISSIONS = Object.freeze({
  ORG_MANAGE: 'org:manage',
  ADMIN_MANAGE: 'admin:manage',
  USER_READ: 'user:read',
  USER_MANAGE: 'user:manage',
  MEETING_MANAGE: 'meeting:manage',
  MEETING_VIEW_ALL: 'meeting:view_all',
  MEMBER_MANAGE: 'member:manage',
  QR_MANAGE: 'qr:manage',
  ATTENDANCE_VERIFY: 'attendance:verify',
  ATTENDANCE_MANUAL: 'attendance:manual',
  NOTIFICATION_SEND: 'notification:send',
  ANALYTICS_VIEW: 'analytics:view',
  REPORTS_EXPORT: 'reports:export',
  AUDIT_VIEW: 'audit:view',
  SYSTEM_SETTINGS: 'system:settings',
  SELF_ATTENDANCE: 'self:attendance',
  SELF_HISTORY: 'self:history',
  SELF_PROFILE: 'self:profile',
});

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.SUPER_ADMIN]: Object.values(PERMISSIONS),
  [ROLES.MEETING_ADMIN]: [
    PERMISSIONS.USER_READ,
    PERMISSIONS.MEETING_MANAGE,
    PERMISSIONS.MEETING_VIEW_ALL,
    PERMISSIONS.MEMBER_MANAGE,
    PERMISSIONS.QR_MANAGE,
    PERMISSIONS.ATTENDANCE_VERIFY,
    PERMISSIONS.ATTENDANCE_MANUAL,
    PERMISSIONS.NOTIFICATION_SEND,
    PERMISSIONS.ANALYTICS_VIEW,
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.SELF_PROFILE,
  ],
  [ROLES.MEMBER]: [
    PERMISSIONS.SELF_ATTENDANCE,
    PERMISSIONS.SELF_HISTORY,
    PERMISSIONS.SELF_PROFILE,
  ],
});

function getEffectivePermissions(role, customPermissions = []) {
  const base = ROLE_PERMISSIONS[role] || [];
  if (!Array.isArray(customPermissions) || customPermissions.length === 0) {
    return [...base];
  }
  return Array.from(new Set([...base, ...customPermissions]));
}

module.exports = {
  ROLES,
  ALL_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  getEffectivePermissions,
};
