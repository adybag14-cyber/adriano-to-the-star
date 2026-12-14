// Only working directories, calendars and profile pages load these panels.
// Scientific viewers, articles, renderers and home should not pay for them.
export const STELLAR_WORKSPACES = new Set([
  'ai-metrics-dashboard', 'analytics-dashboard', 'badges', 'book-online',
  'dashboard', 'database-analytics', 'event-calendar', 'file-storage',
  'followers', 'forum', 'games', 'groups', 'marketplace', 'members',
  'messaging', 'monitor', 'newsletter', 'secure-chat', 'space-dashboard',
  'stellar-ai',
]);
