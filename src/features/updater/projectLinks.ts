import { version as packageVersion } from "../../../package.json";

/** Public pages linked from Settings → About. */
export const PROJECT_REPO_URL = "https://github.com/NootGanYu/NGY-Island";
/** Kept for the author row; filled once the author's own address is ready. */
export const PROJECT_AUTHOR_URL = "";
/** The WeChat group's code; filled once the new image is ready. */
export const COMMUNITY_GROUP_QR_URL = "";
/** The repository version, the same value as package.json / tauri.conf.json / Cargo.toml. */
export const PROJECT_VERSION = packageVersion;
