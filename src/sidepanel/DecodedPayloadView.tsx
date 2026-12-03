import type { Vendor } from '../domain/vendor'

/** A recognised analytics Hit, decoded into labelled parameters (SOURCE.md §8.5). */
export function DecodedPayloadView({ vendor, payload }: { vendor: Vendor; payload: string }) {
  const events = vendor.decode(payload)
  const params = events[0]?.params ?? []
  return (
    <table className="w-full table-fixed border">
      <thead>
        <tr className="bg-muted text-left text-xs">
          <th className="w-2/5 px-2 py-1 font-semibold">Key</th>
          <th className="w-3/5 px-2 py-1 font-semibold">Value</th>
        </tr>
      </thead>
      <tbody>
        {params.map((param, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: keys may repeat within a Hit
          <tr key={index} className="border-t">
            <td className="px-2 py-1 align-top">
              <code className="block font-mono text-xs break-all">{param.displayKey}</code>
              {param.label && (
                <span className="block text-xs text-muted-foreground">{param.label}</span>
              )}
            </td>
            <td className="px-2 py-1 align-top font-mono text-xs break-all">
              {param.decodedValue}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
