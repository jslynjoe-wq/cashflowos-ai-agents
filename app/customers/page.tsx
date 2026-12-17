import { getRecords, m } from '@/lib/records'
import Empty from '@/app/_components/Empty'

export const dynamic = 'force-dynamic'

// The Customers tab = everyone who's already bought. Each is a `records` row with
// category='customer'. We show what matters after the sale: how much they OWE,
// when we LAST TOUCHED them, and the NEXT ACTION. The table collapses to stacked
// cards on phones (the .tbl mobile rules + data-label attributes in globals.css).

export default async function Customers() {
  const rows = await getRecords()
  const customers = rows.filter(r => r.category === 'customer')

  // Longest since last touch first — that's who needs a nudge.
  customers.sort((a, b) => String(a.meta?.last_touch ?? '').localeCompare(String(b.meta?.last_touch ?? '')))

  return (
    <>
      <h1 className="ph">Customers 🤝</h1>
      <p className="cap">Who's bought — last touch, next action.</p>

      {customers.length === 0 ? (
        <Empty label="customers" />
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Last touch</th>
              <th>Next action</th>
            </tr>
          </thead>
          <tbody>
            {customers.map(r => {
              return (
                <tr key={r.id}>
                  <td data-label="Customer">{r.title}</td>
                  <td data-label="Last touch">{m(r, 'last_touch')}</td>
                  <td data-label="Next action">{m(r, 'next')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </>
  )
}
