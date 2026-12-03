# Focus Mode and Pending Restore

Focus Mode turns off the user's other extensions and blocks site notifications while any Recording runs, because other extensions inject requests and overlays that pollute a Recording. Disabling someone's extensions is drastic, so it is opt-in, its `management` and `contentSettings` permissions are optional and requested only when it is switched on, the user can exclude extensions, and the list of what was turned off is saved before each change so it can be undone after a crash.

Chrome may refuse to re-enable an extension without a user gesture, and a gesture does not travel over a port to the background. So the background first tries to restore silently, and whatever is still off becomes a Pending Restore: a toolbar badge and a panel banner whose button calls `chrome.management.setEnabled` from the panel itself, inside the click handler. This is the one place the panel changes browser state directly instead of asking the background, and it is deliberate.

Descends from ADR-0006 in the original Tracer source (`SOURCE.md` §11.4), extended by the recovery decision in issue #9.
