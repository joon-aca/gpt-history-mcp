// Deep research reports are not message text: ChatGPT keeps them as a JSON string in
// metadata.chatgpt_sdk.widget_state of the tool call that ran the research.
// The shape is undocumented, so check every field.

type Reference = { type?: unknown; matched_text?: unknown; alt?: unknown };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

// Citations are private-use-area markers; web ones carry a Markdown link in `alt`.
function resolveCitations(text: string, references: unknown): string {
  for (const ref of Array.isArray(references) ? (references as unknown[]) : []) {
    if (!isObject(ref)) continue;
    const { type, matched_text, alt } = ref as Reference;
    if (typeof matched_text !== "string" || !matched_text.includes("\uE200")) continue;
    const link = type !== "file" && typeof alt === "string" ? alt : "";
    text = text.replaceAll(matched_text, () => link);
  }
  return text.replace(/\uE200[^\uE201]*\uE201/g, "");
}

export function deepResearchReport(metadata: unknown): string | null {
  const sdk = isObject(metadata) ? metadata.chatgpt_sdk : null;
  const raw = isObject(sdk) ? sdk.widget_state : null;
  if (typeof raw !== "string") return null;

  let state: unknown;
  try {
    state = JSON.parse(raw);
  } catch {
    return null;
  }
  const message = isObject(state) ? state.report_message : null;
  if (!isObject(message) || !isObject(message.content) || !Array.isArray(message.content.parts)) return null;

  const text = message.content.parts.filter((part): part is string => typeof part === "string").join("\n");
  const references = isObject(message.metadata) ? message.metadata.content_references : null;
  return resolveCitations(text, references).trim() || null;
}
