import { useMemo, useState } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { useTranslation } from "../../i18n";
import { indexProjectItems, sortProjects } from "./model.ts";
import { ProjectsExportSection } from "./ProjectsExportSection.tsx";
import { ProjectsSettingsForm } from "./ProjectsSettingsForm.tsx";
import { ProjectsSettingsProject } from "./ProjectsSettingsProject.tsx";
import { addProjectMutation, useProjects } from "./useProjects.ts";
import type { ProjectsState } from "./types.ts";
import "./ProjectsSettingsGroup.css";

/** Standalone settings page body for the built-in Projects plugin. */
export function ProjectsSettingsGroup() {
  const { state } = useProjects();
  return (
    <>
      <ProjectList key={state.importId} state={state} />
      <ProjectsExportSection />
    </>
  );
}

function ProjectList({ state }: { state: ProjectsState }) {
  const t = useTranslation().projects;
  const s = t.settings;
  const [adding, setAdding] = useState(false);
  const projects = useMemo(() => sortProjects(state.projects), [state.projects]);
  const index = useMemo(() => indexProjectItems(state.items), [state.items]);

  return (
    <>
      <SettingsGroup
        title={s.projectsTitle}
        footer={s.projectsHint}
        action={<SettingsLinkButton onClick={() => setAdding(true)}>{t.addProject}</SettingsLinkButton>}
      >
        {adding && (
          <SettingsRow title={t.addProject}>
            <ProjectsSettingsForm
              submitLabel={t.createProject}
              autoFocus
              onSubmit={(draft) => addProjectMutation(draft)}
              onDone={() => setAdding(false)}
              onCancel={() => setAdding(false)}
            />
          </SettingsRow>
        )}
        {projects.length === 0 && <SettingsRow title={t.noProjects} description={t.noProjectsHint} />}
      </SettingsGroup>
      {projects.map((project) => (
        <ProjectsSettingsProject
          key={project.id}
          project={project}
          items={index.get(project.id)?.items ?? []}
        />
      ))}
    </>
  );
}
