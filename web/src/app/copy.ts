/**
 * Copies text for the person. The asynchronous clipboard exists only on a
 * secure origin, and a Studio reached over a plain-http fleet address has
 * none, so the older selection copy is the fallback. Resolves whether the
 * text reached the clipboard.
 */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    // The type always promises a clipboard; an insecure origin has none.
    if (window.isSecureContext && 'clipboard' in navigator) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // A refused write falls through to the selection copy.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    // The deprecated command is the only copy an insecure origin offers.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
};
