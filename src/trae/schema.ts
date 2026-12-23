/** JSON Schema normalization shared by the DSH and Magpie wire adapters. */

export const SCHEMA_CHILDREN = ['items', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains', 'propertyNames'] as const
export const SCHEMA_LISTS = ['anyOf', 'oneOf', 'allOf', 'prefixItems'] as const
export const SCHEMA_MAPS = ['properties', 'patternProperties', '$defs', 'definitions'] as const

export function isSchemaObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Rewrite draft-3 boolean `required` flags to draft-4 string arrays without mutating input. */
export function normalizeToolSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(normalizeToolSchema)
  if (!isSchemaObject(schema)) return schema
  const out: Record<string, unknown> = { ...schema }
  const promoted: string[] = []
  for (const key of SCHEMA_MAPS) {
    const map = out[key]
    if (!isSchemaObject(map)) continue
    const next: Record<string, unknown> = {}
    for (const [name, child] of Object.entries(map)) {
      if (isSchemaObject(child) && 'required' in child && typeof child.required === 'boolean') {
        const { required, ...rest } = child
        if (required && key === 'properties') promoted.push(name)
        next[name] = normalizeToolSchema(rest)
        continue
      }
      next[name] = normalizeToolSchema(child)
    }
    out[key] = next
  }
  for (const key of SCHEMA_CHILDREN) if (key in out) out[key] = normalizeToolSchema(out[key])
  for (const key of SCHEMA_LISTS) if (Array.isArray(out[key])) out[key] = (out[key] as unknown[]).map(normalizeToolSchema)
  if (promoted.length > 0) {
    const existing = Array.isArray(out.required) ? out.required.filter(n => typeof n === 'string') as string[] : []
    out.required = [...new Set([...existing, ...promoted])]
  } else if (typeof out.required === 'boolean') {
    delete out.required
  }
  return out
}
