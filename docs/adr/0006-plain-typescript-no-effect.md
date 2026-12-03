# Plain TypeScript, no Effect

Tracer is written in plain TypeScript, without the Effect library. We first chose Effect for everything, then reversed it: it adds roughly 8 KB gzipped bare and about 30 KB with Schema, its runtime would execute inside the monitored page's scripts where every byte and millisecond is the user's, and its React bindings were unstable. The safety we wanted from it is kept by convention instead: hand-written guards at trust boundaries (page messages, uploaded files, records read from IndexedDB), expected failures returned as result values, and Chrome APIs passed in as small interfaces so tests can use fakes.

Decided in issue #5, on the research in issue #3.
