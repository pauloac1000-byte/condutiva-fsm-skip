export async function simulateLatency(): Promise<void> {
  const duration = 200 + Math.floor(Math.random() * 201)
  await new Promise<void>((resolve) => window.setTimeout(resolve, duration))
}

export function cloneValue<T>(value: T): T {
  return structuredClone(value)
}

export function todayKey(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
