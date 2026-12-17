export interface MultipartFile {
  field: string;
  fileName: string;
  contentType: string;
  stream: ReadableStream<Uint8Array>;
  length: number;
}

export interface MultipartBody {
  body: ReadableStream<Uint8Array>;
  contentType: string;
  length: number;
}

export function streamingMultipart(fields: Record<string, string>, file: MultipartFile): MultipartBody {
  const boundary = `gotcha-${crypto.randomUUID()}`;
  const encoder = new TextEncoder();
  const head = encoder.encode(
    Object.entries(fields).map(([name, value]) => fieldPart(boundary, name, value)).join('') + fileHeader(boundary, file),
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const length = head.byteLength + file.length + tail.byteLength;
  const body = sequence(chunks(head, file.stream, tail)).pipeThrough(new FixedLengthStream(length));
  return { body, contentType: `multipart/form-data; boundary=${boundary}`, length };
}

function fieldPart(boundary: string, name: string, value: string): string {
  return `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
}

function fileHeader(boundary: string, file: MultipartFile): string {
  return (
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${file.field}"; filename="${file.fileName}"\r\n` +
    `Content-Type: ${file.contentType}\r\n\r\n`
  );
}

async function* chunks(head: Uint8Array, stream: ReadableStream<Uint8Array>, tail: Uint8Array): AsyncGenerator<Uint8Array> {
  yield head;
  yield* stream;
  yield tail;
}

function sequence(source: AsyncGenerator<Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await source.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await source.return(undefined);
    },
  });
}
