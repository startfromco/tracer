import { LoaderCircle } from 'lucide-react'

/** The in-flight spinner; holds still under reduced motion. */
export function Spinner() {
  return <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
}
