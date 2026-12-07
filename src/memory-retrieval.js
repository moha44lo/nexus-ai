const STOP_WORDS = new Set(["aber","auch","eine","einer","eines","einem","einen","dass","diese","dieser","dieses","oder","über","unter","wird","werden","sein","seine","sind","nicht","sich","mit","für","von","und","the","this","that","with","from","have","will"]);

export function rankApprovedMemories(task, rows = [], limit = 8) {
  const terms = [...new Set(String(task).toLocaleLowerCase("de").match(/[\\p{L}\\p{N}]{4,}/gu) || [])]
    .filter(word => !STOP_WORDS.has(word));
  if (!terms.length) return [];
  return rows.map(row => {
    const fact = String(row.fact || "");
    const normalized = fact.toLocaleLowerCase("de");
    const score = terms.reduce((sum, term) => sum + (normalized.includes(term) ? 1 : 0), 0);
    return { ...row, score };
  }).filter(row => row.score > 0)
    .sort((a, b) => b.score - a.score || String(b.updated_at || "").localeCompare(String(a.updated_at || "")))
    .slice(0, Math.max(0, Math.min(20, Number(limit) || 8)));
}

export async function retrieveApprovedMemories(db, task) {
  if (!db) return [];
  try {
    const { results = [] } = await db.prepare(
      "SELECT id, fact, category, updated_at FROM memory_facts ORDER BY updated_at DESC LIMIT 80"
    ).all();
    return rankApprovedMemories(task, results);
  } catch {
    // Memory is an enhancement, never a reason to fail the primary task.
    return [];
  }
}
