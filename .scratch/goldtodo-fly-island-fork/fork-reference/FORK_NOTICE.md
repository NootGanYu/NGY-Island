# Fork Notice & License Attribution

This application (`Island Shell`) is a local fork of **Fly Island** (`https://github.com/flyl1u/fly-island`), branched from upstream commit `a6ed07ee` (`v3.7.0`) while preserving full upstream Git history on the `upstream` remote.

## License

This project continues to be licensed under the **GNU General Public License v3.0 (GPL-3.0)**. See [`LICENSE`](./LICENSE) for the full license text. All original copyright notices and license terms from Fly Island are preserved.

## Summary of Modifications in This Fork

- Decoupled the floating island shell from Fly Island's built-in business modules (to-dos, AI agent sessions, IM/mail capture, media/lyrics, clipboard, translation, screenshot, weather, etc.).
- Established an isolated application identity (`com.goldtodo.island.dev` by default, overridable via `ISLAND_APP_IDENTIFIER` and `ISLAND_DATA_DIR`) with no legacy migration, no startup registration takeover, and no upstream updater channel.
- Adopted the Prototype B single-card focused shell layout and introduced a manifest-driven Plugin SDK V1 build discovery pipeline (`scripts/prepare-plugins.mjs`).
