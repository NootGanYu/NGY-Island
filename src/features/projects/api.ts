import { invoke } from "@tauri-apps/api/core";

/** Mirrors src-tauri/src/system/projects_transfer.rs export_projects_json. */
export function exportProjectsFile(exportedAt: string, title: string, content: string) {
  return invoke<boolean>("export_projects_json", { exportedAt, title, content });
}

/** Mirrors src-tauri/src/system/projects_transfer.rs import_projects_json. */
export function readProjectsImportFile(title: string) {
  return invoke<string | null>("import_projects_json", { title });
}
