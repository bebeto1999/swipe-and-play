import { useCallback, useEffect, useState } from 'react';

/**
 * Whether an element's content is taller than its box: it then gets `data-tall` and scrolls (the result panel on a short
 * phone, 2026-12-11: it ran under the end card). Read when the element mounts, when its box or the window resizes, and when
 * its content changes (the record's lines arrive after the result is up). Without ResizeObserver (an old browser, a test):
 * the mount's reading only.
 */
export function useTall<T extends HTMLElement>(): [(node: T | null) => void, boolean] {
  const [node, setNode] = useState<T | null>(null);
  const [tall, setTall] = useState(false);
  const ref = useCallback((el: T | null) => setNode(el), []);
  useEffect(() => {
    if (!node) {
      setTall(false);
      return;
    }
    const read = () => setTall(node.scrollHeight > node.clientHeight + 1);
    read();
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    resize?.observe(node);
    const content = typeof MutationObserver === 'function' ? new MutationObserver(read) : null;
    content?.observe(node, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', read);
    return () => {
      resize?.disconnect();
      content?.disconnect();
      window.removeEventListener('resize', read);
    };
  }, [node]);
  return [ref, tall];
}
