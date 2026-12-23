/** Parses a 1-based shard spec such as "1/4". */
export function parseShard(spec) {
  const match = /^(\d+)\/(\d+)$/.exec(String(spec).trim());
  if (!match) throw new Error(`--shard must look like 1/4, not ${spec}.`);
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 1 || index > total) {
    throw new Error(`--shard index must be between 1 and total (${spec}).`);
  }
  return { index, total };
}

/** Distributes pages round-robin so heavy and feature-gated fixtures spread evenly across shards. */
export function selectShardPages(pages, shard) {
  return pages.filter((_, position) => position % shard.total === shard.index - 1);
}
