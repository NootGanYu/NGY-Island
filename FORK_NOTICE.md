# ngy-island · Windows development build

This fork uses [Fly Island 3.7.0](https://github.com/flyl1u/fly-island/tree/a6ed07ee7917e33b94d4fd8988adf98b96e15268) by flyl1u and contributors. The classic market layout and icons are adapted from Fly Island 3.3.0 (`40f4945c`). Upstream copyright notices and the [GNU General Public License v3.0](LICENSE) are retained. See the [original handover](.scratch/goldtodo-fly-island-fork/fork-reference/FORK_NOTICE.md).

Changes made on 2026-12-15 include a separate application identity and Windows data paths, a classic settings layout, native plugin controls for ten built-in modules, and a fresh profile with no optional marketplace plugins. The upstream updater, cross-product migration and installer hooks are disabled. Only the plugin marketplace uses the upstream public verification key.

This is an independent development build. The original author's links identify the upstream project. Provide the corresponding source, license and third-party notices with any distribution.

The optional Windows chat tools use GoldTodo 0.10.3 (commit 798665cee85cd1da6fe91174c9774e782f3252b2, based on [TodoCue](https://github.com/NanmiCoder/TodoCue)) under its MIT license. They bundle the engine, shared validation and task commands with an island-specific local client. The package includes the corresponding GoldTodo, Node.js and dependency notices under todo-tools/runtime/licenses.
