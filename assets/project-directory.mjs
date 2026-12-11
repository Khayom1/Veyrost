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

const REPOSITORY_SLUG_PATTERN = /^[A-Za-z0-9._-]+$/;

export function getSafeRepositoryUrl(value, owner = "Khayom1") {
  if (typeof value !== "string" || !value.trim() || typeof owner !== "string" || !owner.trim()) {
    return null;
  }

  try {
    const url = new URL(value);
    if (
      url.origin !== "https://github.com" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    const segments = url.pathname.split("/").filter(Boolean);
    if (
      segments.length !== 2 ||
      segments[0].toLowerCase() !== owner.toLowerCase() ||
      !REPOSITORY_SLUG_PATTERN.test(segments[1]) ||
      segments[1] === "." ||
      segments[1] === ".."
    ) {
      return null;
    }

    return `https://github.com/${segments[0]}/${segments[1]}`;
  } catch {
    return null;
  }
}

// Exact, published profile routes only. Unknown, private and upstream projects have no profile.
const projectProfiles = Object.freeze({
  "bozorcha": "/projects/bozorcha",
  "skillguard": "/projects/skillguard",
  "devkit": "/projects/veyrost-devkit",
  "aura": "/projects/aura",
  "shahrvand": "/projects/shahrvand"
});
export function getProjectProfilePath(id) {
  return typeof id === "string" && Object.hasOwn(projectProfiles,id) ? projectProfiles[id] : null;
}
