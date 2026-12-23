// The portable build inlines sample assets. Keep only stable paths in local drafts.
export const asset = (path: string) =>
  (window as Window & { yuezhiFiles?: Record<string, string> }).yuezhiFiles?.[path] ?? path
