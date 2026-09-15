export const IPC = {
  ClipsList: 'clips:list',
  ClipsSearch: 'clips:search',
  ClipsCopy: 'clips:copy',
  ClipsCopyMany: 'clips:copy-many',
  ClipsPin: 'clips:pin',
  ClipsDelete: 'clips:delete',
  ClipsClear: 'clips:clear',
  ClipsChanged: 'clips:changed',
  UiSetExpanded: 'ui:set-expanded',
  UiCollapse: 'ui:collapse',
  UiContextMenu: 'ui:context-menu',
  UiMetrics: 'ui:metrics',
  AiAvailability: 'ai:availability',
  AiJob: 'ai:job',
  SettingsGet: 'settings:get',
  SettingsSet: 'settings:set'
} as const
