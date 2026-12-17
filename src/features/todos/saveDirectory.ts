/**
 * Whether a folder typed into Settings → Todos → Save location is usable.
 * An empty value clears the folder; otherwise the path must be absolute and
 * contain no `..` segment, matching `save_todo_markdown` in the native host.
 */
export function isValidTodoSaveDirectory(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.split(/[\\/]+/).some((segment) => segment === "..")) return false;
  return trimmed.startsWith("/")
    || trimmed.startsWith("\\\\")
    || /^[A-Za-z]:[\\/]/.test(trimmed);
}
