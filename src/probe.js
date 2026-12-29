// A test start. On a test link, ?probe=1 starts the game several times over,
// each time with one piece of its drawing switched off, and keeps what became
// of each start (the start page runs it: #nogo in index.html). It is for a
// device whose graphics lose the 3D picture: the starts that keep theirs say
// which piece that device cannot take. Nothing here is on unless the start
// page set window.jrProbe, which it only does on a test link.
//
// The switches (one a start):
//   nowaves  no surf waves at all (surf.js)
//   nomesh   the waves, but not the mesh of the breaking part, and the sea
//            whole under it (breakers.js)
//   nocut    the mesh, but the sea not cut away under it (breakers.js)
//   meshstill  the mesh, its numbers sent to the graphics only every couple
//            of seconds, not every frame (breakers.js)
//   meshplain  the mesh in one plain colour, not shaded as the sea is
//            (breakers.js)
//   seaoff   no sea drawn at all (main.js)
//   small    everything, on a quarter of the pixels (main.js)
//   asis     everything, and every single thing drawn asked after (blackbox.js)
// Every test start is on the same graphics (the light ones from their first
// step: quality.js), so the starts differ in the switch alone.
export const PROBE = (typeof window !== 'undefined' && window.jrProbe) || {};
// how long a start has to keep its picture to pass
export const PROBE_MS = PROBE.ms || 40000;
