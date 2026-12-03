import type { ValueType } from './hit'

export type ParamCategory = 'common' | 'event' | 'user' | 'unrecognized'

export interface ParamSection {
  id: string
  title: string
  /** Plumbing sections are collapsed in List view and muted in Table view. */
  plumbing: boolean
}

export interface DecodedParam {
  key: string
  /** The key as shown, with any Vendor prefix stripped or renamed. */
  displayKey: string
  /** Friendly dictionary label, when the Vendor has one. */
  label?: string
  category: ParamCategory
  /** Id of the `ParamSection` this parameter is read in. */
  section: string
  decodedValue: string
  valueType: ValueType
  /** 2-space pretty form, only for JSON values. */
  prettyValue?: string
}

/** One decoded Hit; `params` are already in the Vendor's reading order. */
export interface DecodedEvent {
  name: string
  params: DecodedParam[]
}

export interface Vendor {
  id: string
  displayName: string
  shortName: string
  paramSections: ParamSection[]
  /** `url` is absent for a Manual Paste. */
  detect(url: string | undefined, payload: string): boolean
  /** One Event per Hit in the Payload. */
  decode(payload: string): DecodedEvent[]
}
