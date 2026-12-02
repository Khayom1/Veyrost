export function filterProjects(projects, { query = "", group = "All", dictionary = {} } = {}) {
  if (!Array.isArray(projects)) return [];

  const normalizedQuery = String(query ?? "").trim().toLowerCase();
  const selectedGroup = typeof group === "string" && group ? group : "All";
  const translations = dictionary && typeof dictionary === "object" ? dictionary : {};

  return projects.filter((project) => {
    if (!project || typeof project !== "object") return false;
    if (selectedGroup !== "All" && project.group !== selectedGroup) return false;
    if (!normalizedQuery) return true;

    const localized = (value) => typeof value === "string" ? translations[value] : undefined;
    const searchable = [
      project.name,
      project.repo,
      project.group,
      project.type,
      project.language,
      project.description,
      localized(project.group),
      localized(project.type),
      localized(project.status),
      localized(project.description)
    ];

    return searchable.some((value) =>
      typeof value === "string" && value.toLowerCase().includes(normalizedQuery)
    );
  });
}
