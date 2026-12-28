// English messages are also the fallback. Values are substituted once and
// always rendered as text, never interpreted as HTML or as another message.
export let locale = "en";
let messages: Record<string, string> = {};

export function setLanguage(
  code: string,
  translations: Record<string, string> = {},
) {
  locale = code;
  messages = translations;
}

export function msg(source: string, ...args: unknown[]): string {
  const pattern = Object.hasOwn(messages, source) ? messages[source] : source;
  return pattern.replace(/\{(\d+)\}/g, (_, index) =>
    String(args[Number(index)]),
  );
}
