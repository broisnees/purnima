import { HttpError } from './http'

export interface CsvRow {
  /** 1-based line the row starts on, for error messages. */
  readonly line: number
  readonly cells: readonly string[]
}

/** RFC 4180: quoted fields, doubled quotes, CRLF or LF. Blank lines are skipped. */
export function parseCsv(text: string): CsvRow[] {
  const rows: CsvRow[] = []
  let cells: string[] = []
  let field = ''
  let quoted = false
  let line = 1
  let rowLine = 1
  const endRow = () => {
    cells.push(field)
    if (cells.some((c) => c.trim() !== '')) rows.push({ line: rowLine, cells })
    cells = []
    field = ''
    rowLine = line
  }
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        if (ch === '\n') line++
        field += ch
      }
    } else if (ch === '"' && field === '') {
      quoted = true
    } else if (ch === ',') {
      cells.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      line++
      endRow()
    } else {
      field += ch
    }
  }
  if (quoted) throw new HttpError(400, `csv: a quoted field starting on line ${rowLine} never closes`)
  if (field !== '' || cells.length > 0) endRow()
  return rows
}
