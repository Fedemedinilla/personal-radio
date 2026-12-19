// El resumen escrito del episodio viene en Markdown simple desde Claude. Se muestra como texto:
// viñetas y párrafos, sin HTML, para que nada de lo que escriba el modelo se interprete.
export type SummaryBlock = { kind: 'p'; text: string } | { kind: 'list'; items: string[] };

const BULLET = /^\s*[-*•]\s+/;

/** Saca el énfasis de Markdown (**, __, *, _ alrededor de palabras) y deja el texto. */
function plain(text: string): string {
  return text.replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|\s)[*_](\S.*?\S|\S)[*_](?=\s|[.,;:!?]|$)/g, '$1$2').trim();
}

export function summaryBlocks(md: string): SummaryBlock[] {
  const blocks: SummaryBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length > 0) blocks.push({ kind: 'p', text: plain(para.join(' ')) });
    para = [];
  };
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (BULLET.test(line)) {
      flush();
      const item = plain(line.replace(BULLET, ''));
      const last = blocks.at(-1);
      if (last?.kind === 'list') last.items.push(item);
      else blocks.push({ kind: 'list', items: [item] });
      continue;
    }
    para.push(line.replace(/^#+\s*/, ''));
  }
  flush();
  return blocks;
}
