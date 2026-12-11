/** Small file helpers shared by the text, colour and utility tools. */

export const SAVED_EVENT = 'ionelul:file-saved';

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  // ShareToast offers to send the same file on to another app.
  window.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: { blob, name } }));
}

export const saveText = (text, name, type = 'text/plain') => saveBlob(new Blob([text], { type: `${type};charset=utf-8` }), name);

/** Text files a user is likely to paste from: plain text, Markdown, subtitles, code. */
export const TEXT_ACCEPT = '.txt,.md,.markdown,.csv,.tsv,.srt,.vtt,.json,.xml,.html,.htm,.css,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.php,.rb,.sh,.yml,.yaml,.ini,.log,.sql,text/*';

/** Reads a text file as UTF-8, falling back to Windows-1250 (Central European) when it isn't valid UTF-8. */
export async function readTextFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1250').decode(bytes);
  }
}

/** Copies text; resolves true on success. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
