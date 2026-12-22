import { openUrl } from "@tauri-apps/plugin-opener";
import type { PluginAuthor } from "./native/catalog";
import "./PluginAuthors.css";

/** A plugin's authors as compact text links, each opening its page in the system browser. */
export function PluginAuthors({ authors, label }: { authors: readonly PluginAuthor[]; label: string }) {
  return <ul className="plugin-authors" aria-label={label}>
    {authors.map((author) => <li key={author.url} className="plugin-authors__item">
      <a className="plugin-author" href={author.url} title={`@${author.name}`} aria-label={`@${author.name}`}
        onClick={(event) => { event.preventDefault(); void openUrl(author.url).catch(console.error); }}>
        <span className="plugin-author__name">{author.name}</span>
      </a>
    </li>)}
  </ul>;
}
