import { msg } from "./i18n";
import { useEffect, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import Collaboration from "@tiptap/extension-collaboration";
import StarterKit from "@tiptap/starter-kit";
import * as Y from "yjs";
import type { TaskRepositories } from "@organify/storage";

const remote = Symbol("repository");

export function BlockNotes({
  id,
  legacy,
  documents,
  editable = true,
  draft = false,
}: {
  id: string;
  legacy: string;
  documents: TaskRepositories["documents"];
  editable?: boolean;
  draft?: boolean;
}) {
  const failed = msg("Changes were not saved. Please try again.");
  const unreadable = msg("Could not read the note.");
  const [session, setSession] = useState<{ doc: Y.Doc; retry: () => void }>();
  const [status, setStatus] = useState("");
  useEffect(() => {
    const doc = new Y.Doc();
    let mounted = true;
    let saving = false;
    let pending: Uint8Array[] = [];
    async function flush() {
      if (saving || !pending.length) return;
      saving = true;
      const batch = pending;
      pending = [];
      if (mounted) setStatus(draft ? msg("Unsaved changes.") : msg("Saving…"));
      try {
        await documents.append(id, Y.mergeUpdates(batch));
        if (mounted)
          setStatus(
            draft ? msg("Unsaved changes.") : msg("Saved on this device."),
          );
      } catch {
        pending = [...batch, ...pending];
        if (mounted) setStatus(failed);
        return;
      } finally {
        saving = false;
      }
      if (pending.length) void flush();
    }
    const retry = () => {
      void flush();
    };
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === remote) return;
      pending.push(update);
      retry();
    });
    const stop = documents.subscribe(
      id,
      (state) => {
        if (state) Y.applyUpdate(doc, state, remote);
        setSession((current) =>
          current?.doc === doc ? current : { doc, retry },
        );
      },
      () => setStatus(unreadable),
    );
    return () => {
      mounted = false;
      stop();
      doc.destroy();
    };
  }, [documents, id, draft, failed, unreadable]);

  return (
    <section className="mt-4 grid gap-2">
      {editable && (
        <h3 className="text-sm font-semibold">{msg("Description")}</h3>
      )}
      {legacy &&
        (editable ? (
          <details className="text-sm">
            <summary>{msg("Previous plain text note")}</summary>
            <p className="whitespace-pre-wrap wrap-anywhere">{legacy}</p>
          </details>
        ) : (
          <p className="whitespace-pre-wrap wrap-anywhere text-sm">{legacy}</p>
        ))}
      {session ? (
        <Editor
          doc={session.doc}
          editable={editable}
          hasLegacy={Boolean(legacy)}
        />
      ) : (
        !status && <p className="text-sm text-muted">{msg("Loading note.")}</p>
      )}
      {(editable || status === failed || status === unreadable) && (
        <p role="status" className="text-sm text-muted empty:hidden">
          {status}
        </p>
      )}
      {status === failed && (
        <button type="button" className="nav-link" onClick={session?.retry}>
          {msg("Retry saving")}
        </button>
      )}
    </section>
  );
}

function Editor({
  doc,
  editable,
  hasLegacy,
}: {
  doc: Y.Doc;
  editable: boolean;
  hasLegacy: boolean;
}) {
  const editor = useEditor(
    {
      editable,
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        Collaboration.configure({ document: doc }),
      ],
      editorProps: {
        attributes: {
          class:
            "block-note min-h-32 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
          "aria-label": msg("Description"),
        },
      },
    },
    [doc],
  );
  useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      undo: editor?.can().undo() ?? false,
      empty: editor?.isEmpty ?? true,
      redo: editor?.can().redo() ?? false,
      paragraph: editor?.isActive("paragraph") ?? false,
      heading: editor?.isActive("heading", { level: 2 }) ?? false,
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      bullets: editor?.isActive("bulletList") ?? false,
      numbering: editor?.isActive("orderedList") ?? false,
      quote: editor?.isActive("blockquote") ?? false,
      code: editor?.isActive("codeBlock") ?? false,
    }),
  });
  if (!editor) return null;
  const actions = [
    {
      label: msg("Undo"),
      path: "m9 5-6 6 6 6M3 11h11a5 5 0 0 1 5 5v3",
      disabled: !state?.undo,
      run: () => editor.chain().focus().undo().run(),
    },
    {
      label: msg("Redo"),
      path: "m15 5 6 6-6 6m6-6H10a5 5 0 0 0-5 5v3",
      disabled: !state?.redo,
      run: () => editor.chain().focus().redo().run(),
    },
    {
      label: msg("Paragraph"),
      path: "M20 4h-9a4 4 0 0 0 0 8h2m0-8v16m4-16v16",
      pressed: state?.paragraph,
      run: () => editor.chain().focus().setParagraph().run(),
    },
    {
      label: msg("Title"),
      path: "M3 5v14m9-14v14M3 12h9m4-2a2.5 2.5 0 0 1 5 0c0 2-5 3.5-5 6h5",
      pressed: state?.heading,
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: msg("Bold"),
      path: "M6 4h7a4 4 0 0 1 0 8H6m0-8v16h8a4 4 0 0 0 0-8H6",
      pressed: state?.bold,
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: msg("Italic"),
      path: "M19 4h-9m4 16H5m10-16L9 20",
      pressed: state?.italic,
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: msg("Bullets"),
      path: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
      pressed: state?.bullets,
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: msg("Numbering"),
      path: "M10 6h10m-10 6h10m-10 6h10M3 5l2-1v5m-2 0h4m-4 5a2 2 0 0 1 4 0c0 1.5-4 3-4 5h4",
      pressed: state?.numbering,
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      label: msg("Quote"),
      path: "M10 11H4v-1a5 5 0 0 1 5-5m-5 6v6h6v-6m10 0h-6v-1a5 5 0 0 1 5-5m-5 6v6h6v-6",
      pressed: state?.quote,
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      label: msg("Code"),
      path: "m8 6-6 6 6 6m8-12 6 6-6 6m-2-14-4 16",
      pressed: state?.code,
      run: () => editor.chain().focus().toggleCodeBlock().run(),
    },
    {
      label: msg("Clear description"),
      path: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7",
      disabled: state?.empty,
      run: () => editor.chain().focus().clearContent().run(),
    },
  ];
  return (
    <div
      hidden={!editable && state?.empty && hasLegacy}
      className="rounded-lg border border-line bg-paper"
    >
      {editable && (
        <div
          className="flex flex-wrap gap-1 rounded-t-lg border-b border-line bg-background p-1.5"
          role="group"
          aria-label={msg("Note formatting")}
        >
          {actions.map(({ label, path, pressed, disabled, run }) => (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={pressed}
              disabled={disabled}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-panel focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-tint aria-pressed:text-primary"
              onClick={run}
            >
              <svg
                aria-hidden="true"
                className="size-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={path} />
              </svg>
            </button>
          ))}
        </div>
      )}
      <div hidden={!editable && state?.empty}>
        <EditorContent editor={editor} />
      </div>
      {!editable && state?.empty && (
        <p className="p-3 text-sm text-muted">{msg("No description.")}</p>
      )}
    </div>
  );
}
