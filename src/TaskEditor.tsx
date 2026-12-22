import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatDateTime } from "./dates";
import { possessive, type Member } from "./members";
import { AssigneePicker, canModifyTask, DuePicker, personName, type Task } from "./tasks";

export type TaskChanges = Partial<Pick<Task, "title" | "notes" | "dueDate" | "assignee">>;

const approvalLabels = { pending: "Onay bekliyor", accepted: "Kabul edildi", declined: "Reddedildi" } as const;

export default function TaskEditor({ task, members, currentEmail, today, onSave, onDelete, onClose }: {
  task: Task;
  members: Member[];
  currentEmail: string;
  today: string;
  onSave: (changes: TaskChanges) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate);
  const [assignee, setAssignee] = useState(task.assignee);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const editable = canModifyTask(task, currentEmail);

  useEffect(() => {
    titleRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const changes: TaskChanges = {};
  if (title.trim() !== task.title) changes.title = title.trim();
  if ((notes.trim() || null) !== task.notes) changes.notes = notes.trim() || null;
  if (dueDate !== task.dueDate) changes.dueDate = dueDate;
  if (assignee !== task.assignee) changes.assignee = assignee;
  const hasChanges = Object.keys(changes).length > 0;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasChanges || !title.trim()) return;
    setBusy(true);
    const saved = await onSave(changes);
    setBusy(false);
    if (saved) onClose();
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    const deleted = await onDelete();
    setBusy(false);
    if (deleted) onClose();
  }

  return (
    <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="modal task-editor" role="dialog" aria-modal="true" aria-labelledby="task-editor-title" onSubmit={save}>
        <div className="modal-header">
          <h2 id="task-editor-title">Görev ayrıntıları</h2>
          <button type="button" className="modal-close" aria-label="Kapat" onClick={onClose}>✕</button>
        </div>

        <label className="field">
          <span>Başlık</span>
          <input ref={titleRef} value={title} maxLength={160} disabled={!editable} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field">
          <span>Not</span>
          <textarea value={notes} rows={3} maxLength={1000} disabled={!editable} placeholder="Ayrıntı, adres, link..." onChange={(event) => setNotes(event.target.value)} />
        </label>
        {editable && <DuePicker value={dueDate} today={today} onChange={setDueDate} />}
        {editable && <AssigneePicker members={members} currentEmail={currentEmail} value={assignee} onChange={setAssignee} />}
        {assignee !== task.assignee && assignee !== currentEmail && (
          <p className="field-hint">Görev {possessive(personName(members, assignee, currentEmail))} onayına gönderilecek.</p>
        )}

        <dl className="task-facts">
          <div><dt>Ekleyen</dt><dd>{task.createdBy ? personName(members, task.createdBy, currentEmail) : "—"} · {formatDateTime(task.createdAt)}</dd></div>
          <div><dt>Durum</dt><dd>{task.done ? `Tamamlandı · ${formatDateTime(task.completedAt)}` : approvalLabels[task.approval]}</dd></div>
        </dl>
        {!editable && <p className="field-hint">Bu görevi yalnızca ekleyen veya sorumlusu değiştirebilir.</p>}

        {editable && (
          <div className="modal-actions">
            <button type="button" className={`danger-button ${confirmDelete ? "confirm" : ""}`} disabled={busy} onClick={remove}>
              {confirmDelete ? "Silmeyi onayla" : "Sil"}
            </button>
            <span className="modal-spacer" />
            <button type="button" className="secondary-button" onClick={onClose}>Vazgeç</button>
            <button type="submit" className="primary-button" disabled={busy || !hasChanges || !title.trim()}>Kaydet</button>
          </div>
        )}
      </form>
    </div>
  );
}
