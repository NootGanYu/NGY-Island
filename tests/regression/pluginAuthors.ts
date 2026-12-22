/** Keep the fixture independent of network speed and availability. */
export function mockPluginAuthorAvatars() {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith("https://avatars.githubusercontent.com/")) return originalFetch(input, options);
    return new Response(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="10"/></svg>'], { type: "image/svg+xml" }));
  };
}

/**
 * Plugin cards omit author / GitHub links and avatars completely.
 */
export async function checkPluginAuthors(
  cards: HTMLElement[],
  _items: Readonly<Record<string, { name: string }>>,
  _listLabel: string,
  check: (condition: unknown, message: string) => void,
) {
  check(cards.length > 0 && !document.querySelector(".plugin-card .plugin-authors, .plugin-card .plugin-author__avatar, .plugin-card .plugin-card__author, .plugin-card .plugin-card__author-link"),
    "Plugin cards do not show author rows, GitHub links or avatars");
}
