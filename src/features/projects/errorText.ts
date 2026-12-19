import type { ProjectsError, ProjectsImportError } from "./types.ts";
import type { ProjectsText } from "../../i18n/sections/projects.ts";

export function projectsErrorMessage(error: ProjectsError, errors: ProjectsText["errors"]): string {
  switch (error) {
    case "projectNameEmpty": return errors.projectNameEmpty;
    case "itemTitleEmpty": return errors.itemTitleEmpty;
    case "projectNotFound": return errors.projectNotFound;
    case "itemNotFound": return errors.itemNotFound;
    case "conflict": return errors.conflict;
    default: return errors.saveFailed;
  }
}

export function projectsImportErrorMessage(error: ProjectsImportError, settings: ProjectsText["settings"]): string {
  switch (error) {
    case "tooLarge": return settings.tooLarge;
    case "invalidJson": return settings.importInvalidJson;
    case "wrongApp": return settings.importWrongApp;
    case "unsupportedVersion": return settings.importUnsupportedVersion;
    default: return settings.importInvalidStructure;
  }
}
