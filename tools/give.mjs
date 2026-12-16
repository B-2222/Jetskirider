// The automated tests need craft a fresh save does not own. There is no way to
// get one from the web address any more, so this puts it in the test browser's
// own save and picks it. (window.game only exists under automation.)
export const giveCraft = (pg, id) => pg.evaluate(async (id) => {
  const g = window.game;
  const { SKIS } = await import('/src/specs.js');
  if (!g.career.owns(id)) { g.career.data.owned.push(id); g.career.save(); }
  g.selectSki(SKIS.findIndex((s) => s.id === id));
}, id);
