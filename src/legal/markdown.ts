export type Block =
  | { readonly kind: 'h1' | 'h2' | 'h3' | 'p'; readonly text: string }
  | { readonly kind: 'li'; readonly text: string };

export type Span = { readonly text: string; readonly bold: boolean; readonly url: boolean };

const HEADINGS: readonly [string, Block['kind']][] = [
  ['### ', 'h3'],
  ['## ', 'h2'],
  ['# ', 'h1'],
];

function headingOf(line: string): Block | null {
  for (const [prefix, kind] of HEADINGS) {
    if (line.startsWith(prefix)) return { kind, text: line.slice(prefix.length).trim() } as Block;
  }
  return null;
}

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: 'p', text: paragraph.join(' ') });
    paragraph = [];
  };
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = headingOf(line);
    if (line === '') flush();
    else if (heading) {
      flush();
      blocks.push(heading);
    } else if (line.startsWith('- ')) {
      flush();
      blocks.push({ kind: 'li', text: line.slice(2).trim() });
    } else paragraph.push(line);
  }
  flush();
  return blocks;
}

const URL_PATTERN = /(https?:\/\/[^\s)]+)/g;

function splitUrls(text: string, bold: boolean): Span[] {
  return text
    .split(URL_PATTERN)
    .filter((part) => part.length > 0)
    .map((part) => ({ text: part, bold, url: /^https?:\/\//.test(part) }));
}

export function parseInline(text: string): Span[] {
  return text.split('**').flatMap((part, index) => splitUrls(part, index % 2 === 1));
}
