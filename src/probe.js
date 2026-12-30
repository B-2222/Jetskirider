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
// What those found on an M5 MacBook (2026-12-29): the picture is lost only
// when the sea is cut away under a breaking wave (nocut kept it, asis lost it
// while the sea was being drawn). The second test tries the fix, and other
// ways of cutting the sea away only if the fix loses its picture too:
//   fix      the game as it is now: the cut pixels thrown away as the last
//            thing the sea's shader does (water.js)
//   cutvary  the cut worked out at each corner of the sea's triangles, not at
//            each pixel (water.js)
//   cuta2c   nothing thrown away: the cut pixels drawn with no cover, which
//            needs smoothed edges to be on (water.js)
// and, to tell which half of the fix does it (?probe=why):
//   cuttop   the new cut, thrown away first as it used to be (water.js)
//   cutoldfn the cut worked out as it was at first, thrown away last (surf.js)
// Every one of those test starts is on the same graphics (the light ones from
// their first step: quality.js), so the starts differ in the switch alone.
// A computer plays on the full graphics unless it is a slow one, and no test
// start had ever been on them. So on a computer, once the fix has kept its
// picture on the light graphics, two more starts follow (2026-12-30):
//   full     the game as it is now, on the full graphics (quality.js)
//   ultra    and on ULTRA (quality.js)
export const PROBE = (typeof window !== 'undefined' && window.jrProbe) || {};
// how long a start has to keep its picture to pass
export const PROBE_MS = PROBE.ms || 40000;
