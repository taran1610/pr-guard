const CHUNK_SIZE = 45_000;

export type DiffChunk = { index: number; total: number; text: string };

export function chunkDiff(diffText: string): DiffChunk[] {
  if (diffText.length <= CHUNK_SIZE) {
    return [{ index: 0, total: 1, text: diffText }];
  }
  const chunks: DiffChunk[] = [];
  for (let i = 0; i < diffText.length; i += CHUNK_SIZE) {
    chunks.push({
      index: chunks.length,
      total: 0,
      text: diffText.slice(i, i + CHUNK_SIZE),
    });
  }
  const total = chunks.length;
  return chunks.map((c) => ({ ...c, total }));
}
