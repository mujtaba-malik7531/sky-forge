export interface TaskRecord {
  score: number
  stars: number
  passed: boolean
  date: number
}

const KEY = 'skyforge.records.v1'

export function loadRecords(): Record<string, TaskRecord> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, TaskRecord>
  } catch {
    return {}
  }
}

export function storeRecord(id: string, rec: TaskRecord): Record<string, TaskRecord> {
  const all = loadRecords()
  const prev = all[id]
  if (!prev || rec.score > prev.score || rec.stars > prev.stars) {
    all[id] = {
      score: Math.max(rec.score, prev?.score ?? 0),
      stars: Math.max(rec.stars, prev?.stars ?? 0),
      passed: rec.passed || (prev?.passed ?? false),
      date: rec.date,
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
    } catch {
      /* storage unavailable */
    }
  }
  return all
}
