// TEST MASTERY: a button that gives the craft you are on 250,000 mastery XP,
// so that GOLD, DIAMOND and LEGEND (progress.js) can be tried without the
// hours of riding they take.
//
// TEST LINKS ONLY, and only while the test wallet is on (testmoney.js: a
// guest's own save on this device that never reaches an account, the server
// or the real game). It lives in the TEST MONEY box, next to TOP UP. On the
// real game it does nothing at all, and like the test money it is left out
// of every release: this file and two lines in main.js.
export const TEST_XP = 250000; // (ten presses from nothing to LEGEND)

export class TestMastery {
  constructor(game) {
    const tm = game.testMoney;
    if (!tm || !tm.host || !tm.acts) return; // the real game: nothing here
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tm-mast';
    b.textContent = '+' + TEST_XP.toLocaleString() + ' MASTERY XP';
    b.title = 'Test links only: mastery XP for the craft you are on, to try GOLD, DIAMOND and LEGEND';
    b.addEventListener('click', () => {
      if (!tm.on) return;
      tm.close();
      const spec = game.spec;
      if (!spec || !game.career.owns(spec.id)) return game.toast('TEST MASTERY', 'Buy this craft first (the test money covers it)', 0);
      const was = game.career.mastery(spec.id).lv;
      game.masteryXp(TEST_XP);
      if (game.career.mastery(spec.id).lv === was) game.toast('TEST MASTERY', '+' + TEST_XP.toLocaleString() + ' XP on the ' + spec.name, 0);
    });
    tm.acts.insertBefore(b, tm.acts.lastChild);
  }
}
