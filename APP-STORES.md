# Jetski Rider in the Play Store and App Store: the plan

Nothing here is built. Prices and rules checked on 21 December 2026; the links are at the bottom.

## The short version

1. **Play Store first.** It is cheap ($25 once) and the installable version on jetski-rider.com already does most of the work.
2. **App Store second,** once Android has gone well. It costs $99 every year, needs a Mac to build on, and Apple is stricter.
3. **Before either: finish the two "must do" jobs left below.** Both stores turn an app away without them.

## What it costs

| | Play Store (Android) | App Store (iPhone, iPad) |
|---|---|---|
| Account | US$25, once | US$99 every year |
| Something to build on | This PC (Android Studio is free) | A Mac with Xcode, or a rented cloud Mac |
| A real phone to test on | Any Android phone (Google asks for one) | An iPhone |
| The tools | Capacitor is free | Capacitor is free |

The game's servers cost the same as now: the apps would use the same accounts, lobbies and leaderboards.

## Accounts you would need

- **Google Play Console.** The owner must be **18 or older**, with ID in their legal name. A new personal account must first run a private test with **at least 12 testers for 14 days in a row** before the app can go public. Start finding those people early (they only need an Android phone and the test link).
- **Apple Developer Program.** The owner must be a legal adult where they live. Their **legal name shows as the seller** in the App Store.
- **AdMob** (only if the apps will have ads). AdSense is for websites; an app like this uses Google's app version.
- If you are under 18, a parent or guardian has to own these accounts. Worth deciding first, as moving an app later is a hassle.

## How it would be built

**Capacitor** (version 8 now) puts the same game inside a real app. One set of code, two apps.

- The game's files go inside the app, so it starts without the internet. Accounts, lobbies and leaderboards still go to the same server.
- Android could skip Capacitor: a "Trusted Web Activity" is a thin app that opens jetski-rider.com full screen. Fastest way in, and every website update reaches it straight away. But iPhones have nothing like it, so going straight to Capacitor saves doing it twice. **I would use Capacitor for both.**

## What would have to change

**Must do (both stores check these)**

1. **Delete my account, inside the game.** Today people have to email us. Apple requires a button in the app that really deletes it.
2. **Block a player, in chat.** There is already a word filter, a report button and an admin mute. Apple also wants each player to be able to block another.
3. **Real craft names: done.** Selling an app with real makers' model names invites a complaint and a takedown. The made-up names went live on the website on 21 December 2026, so the apps would have them from the start.

**For the apps themselves**

4. App icon, start-up picture and landscape lock (the icons made for the installable version can be used again).
5. Vibration through the phone's own system. This is the only way iPhones get vibration: websites can't do it there.
6. Android's back button: pause and garage, not "close the game".
7. The server has to accept the apps as well as the website, and turn away versions that are too old. A website updates itself; an app doesn't.
8. The app must do more than a website in a box, or Apple can refuse it. Vibration, playing offline, controllers and Game Center leaderboards all help.
9. If ads go in: AdMob, a consent question in Europe, and Apple's "allow tracking" question.
10. Cash must stay earned in the game. Selling it for real money would mean using the stores' own payments, and they keep a share.

**Paperwork**

11. Store page: screenshots, a short video, a description, an age rating questionnaire (say yes to online chat), a "what data do you collect" form, and the privacy page.

## Order and rough effort

| Step | What | Who |
|---|---|---|
| 1 | Account deletion, block a player (the new craft names are already live) | Me, on the website, where everyone gets them |
| 2 | Open the Play Console account, find 12 testers | You (or a parent) |
| 3 | Android app with Capacitor, tested on a real phone | Me, with you testing |
| 4 | 14 days of private testing, fix what comes up | Both |
| 5 | Public on Google Play | You press the button |
| 6 | Apple account, a Mac or a cloud Mac, then the iPhone app | Both |

The slow parts are Google's 14 days, ID checks and Apple's review, not the coding.

## Where this came from

- Google: [testing rules for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), [age, fee and ID](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en), [ads in apps that show web pages](https://support.google.com/admanager/answer/6310245?hl=en)
- Apple: [joining the Developer Program](https://developer.apple.com/support/enrollment/), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)
- [Capacitor 8: what it needs](https://capacitorjs.com/docs/getting-started/environment-setup)
