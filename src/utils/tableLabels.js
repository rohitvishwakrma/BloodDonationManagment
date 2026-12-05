// On phones, index.css shows each table row as a card and puts the column
// name in front of every value (td::before reads the cell's data-label).
// This fills in data-label from the table's header row for every table on
// the site, including rows that load later, so no table has to do it by hand.

const labelTable = (table) => {
  const headers = [...table.querySelectorAll('thead th')].flatMap((th) =>
    // a header spanning two columns names both of them
    Array(th.colSpan || 1).fill(th.textContent.trim())
  )
  if (!headers.length) return

  for (const row of table.querySelectorAll('tbody tr')) {
    let column = 0
    for (const cell of row.cells) {
      if (cell.colSpan > 1) {
        // a full-width message such as "No pending requests" has no column name
        cell.removeAttribute('data-label')
      } else if (cell.dataset.label !== headers[column]) {
        cell.dataset.label = headers[column] || ''
      }
      column += cell.colSpan || 1
    }
  }
}

const labelAll = () => document.querySelectorAll('table').forEach(labelTable)

export const startTableLabels = () => {
  let queued = false
  const observer = new MutationObserver(() => {
    // Many changes arrive together while React renders; label once per frame
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      labelAll()
    })
  })
  observer.observe(document.body, { childList: true, subtree: true })
  labelAll()
}
