/** Editing is kept local to the notebook; sampling the focused editor also protects note typing. */
export function notebookIsEditing() {
  return Boolean(document.querySelector(".todo-title-input, .todo-item--dragging"))
    || Boolean(document.activeElement?.matches(".daily-note, .todo-form input"));
}
