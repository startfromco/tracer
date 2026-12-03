# Analytics Data is a versioned file format

The Analytics Data Export is a public file format, not a dump of internal records. It carries `format: "tracer.analytics"` and `version: 1`, groups events by Page Visit, and uses its own property grouping (`SOURCE.md` §12.4) so that people can write scripts against it. Exporting our stored Captured Requests as they are would be less work, but every internal change would then break those scripts.

## Consequences

- A change that removes or renames a field, or changes a value's type, needs a new `version`.
- Values keep their wire fidelity: numeric and boolean strings stay strings, and only values that parse as JSON objects or arrays are expanded.

Descends from ADR-0008 in the original Tracer source.
