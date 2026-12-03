import { useState } from 'react'
import type { DecodedParam, Vendor } from '../domain/vendor'
import { cn } from './ui/cn'

/** A recognised analytics Hit, decoded into labelled parameters (SOURCE.md §8.5). */
export function DecodedPayloadView({ vendor, payload }: { vendor: Vendor; payload: string }) {
  const events = vendor.decode(payload)
  // The selection belongs to one Payload; a new request starts back at its first Hit.
  const [selected, setSelected] = useState({ payload, index: 0 })
  const index = selected.payload === payload ? selected.index : 0
  const params = events[index]?.params ?? []
  return (
    <section className="flex flex-col gap-2">
      {events.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {events.map((event, i) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: Hits never reorder
              key={i}
              type="button"
              aria-pressed={i === index}
              onClick={() => setSelected({ payload, index: i })}
              className={cn(
                'px-1.5 py-0.5 font-mono text-xs',
                i === index ? 'bg-accent text-accent-foreground' : 'text-foreground',
              )}
            >
              {i + 1}. {event.name}
            </button>
          ))}
        </div>
      )}
      <ParamsTable params={params} />
    </section>
  )
}

function ParamsTable({ params }: { params: DecodedParam[] }) {
  return (
    <table className="w-full table-fixed border">
      <thead>
        <tr className="bg-muted text-left text-xs">
          <th className="w-2/5 px-2 py-1 font-semibold">Key</th>
          <th className="w-3/5 px-2 py-1 font-semibold">Value</th>
        </tr>
      </thead>
      <tbody>
        {params.map((param, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: keys may repeat within a Hit
          <tr key={i} className="border-t">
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
