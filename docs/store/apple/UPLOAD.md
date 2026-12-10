# Putting the iPhone and iPad app on the App Store

How the App Store build is made and uploaded, what is set in App Store
Connect, and where the app stands. The
App Review notes are in REVIEW.md here; the pictures in `screenshots/`.

## What you upload

`Ravenry.ipa`, made from the release's commit by
`apps/ios/scripts/archive.sh` (`apps/ios/build/release/Ravenry.ipa`,
never committed): `xcodebuild archive` (Release, automatic signing,
Apple Development) then `xcodebuild -exportArchive` (method
app-store-connect, Apple Distribution). `scripts/archive.sh upload` also
uploads it with `xcrun altool --upload-app`. `scripts/build.sh` (the
simulator, signed ad hoc, as the checks and CI build it) is unchanged.

The version is the Mac app's (`apps/desktop/package.json`) and the build
number Android's versionCode (major * 1000000 + minor * 1000 + patch:
0.1.69 is build 1069), so the Mac, Android and iOS apps of one release
say the same number. App Store Connect takes one upload per build number:
a second upload of the same version needs `RAVENRY_IOS_BUILD=1069.1`,
then 1069.2 and so on.
The App Store version in App Store Connect has the same name (0.1.76).

### The environment

Nothing in the repository names the key; give it each time:

```sh
cd apps/ios
ASC_KEY_ID=<key ID> ASC_ISSUER_ID=<issuer ID> scripts/archive.sh upload
```

- `ASC_KEY_ID`, `ASC_ISSUER_ID`: an App Store Connect API key with the App
  Manager (or Admin) role (Users and Access, Integrations). Its `.p8` is
  read from `~/.appstoreconnect/private_keys/AuthKey_<key ID>.p8`, where
  altool also looks, or from `ASC_KEY_PATH`. The notary key of the Mac app
  is a different key; leave it to the Mac.
- `RAVENRY_IOS_TEAM`: the team, by default the one docs/PUBLISHING.md names.
- `RAVENRY_IOS_BUILD`: the build number, when it is not the version's own.

### The signing, made once

- The archive: Xcode's automatic signing with the Apple Development
  identity already in the login keychain; `-allowProvisioningUpdates` and
  the key let xcodebuild make its profile.
- The export: an App Manager key cannot use Apple's cloud-managed
  distribution certificate ("Cloud signing permission error"), so the
  export signs by hand with an Apple Distribution certificate of its own,
  made through the API. Its private key lives in a keychain of its own,
  `~/.ravenry-release/ravenry-ios-distribution.keychain-db` (beside the
  Android release key), whose password is the login keychain item
  "Ravenry iOS distribution keychain". archive.sh unlocks it and adds it
  to the keychain search list for the export only, then puts the list
  back; nothing else in the login keychain changes and codesign never
  asks for a password on screen.
- The App Store profile, "Ravenry App Store" for dev.ravenry.ios:
  `scripts/profile.mjs` (run by archive.sh) fetches it through the API,
  or makes it from the newest Apple Distribution certificate when there
  is none or it is about to expire, and installs it where Xcode looks.
- If that keychain is ever lost: revoke the certificate (Certificates,
  Identifiers & Profiles), make a new one from a new CSR through the API
  (`POST /v1/certificates`, type DISTRIBUTION), import it into a new
  keychain at the same path, and delete the old profile so profile.mjs
  makes a new one. An Admin key could use the cloud-managed certificate
  instead.

### Export compliance

`Info.plist` says `ITSAppUsesNonExemptEncryption` NO (the app's and its
Notification Service Extension's), so App Store Connect asks nothing per
build. The app's only encryption is Apple's own: TLS through URLSession
to the person's own Mac (the pinned key is checked by comparing a
SHA-256 of the certificate's public key, which is authentication, not
encryption), SHA-256 from CryptoKit for that pin and the check number,
the Keychain, and, since 0.1.71, the alerts through APNs: each is sealed
on the Mac for the device (RFC 8291) and opened on it with CryptoKit's
P-256 key agreement, HKDF-SHA256 and AES-128-GCM
(`apps/ios/Sources/Shared/PushCrypto.swift`). No encryption algorithm of
its own, no third-party crypto library; the board's page uses no Web
Crypto. That is still the first case of Apple's table ("Your app uses
encryption limited to that within the Apple operating system": no
documentation required in App Store Connect; checked 2026-11-19 at
developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption),
so the answer holds. Apple's own note beside it: an app that uses exempt
encryption may owe the US a year-end self-classification report (BIS);
Apple does not ask for it.

## What is set in App Store Connect

The app record (name "Ravenry: Agents Anywhere", SKU, primary language
English (U.S.), bundle ID dev.ravenry.ios), App Privacy ("Data Not
Collected") and the privacy policy URL were set by hand. Through the API:

- **App Information**: subtitle (en-US "Answer your coding agents", fr-FR
  "Répondez à vos agents de code"), category Developer Tools, secondary
  Productivity, the privacy policy URL for fr-FR too.
- **Age rating**: every content question None or No. Messaging and chat:
  no (the person writes only to their own agents on their own Mac, never
  to another person). User-generated content: no (what the board shows
  comes from the person's own Mac and is shown to them alone; nothing is
  shared between people). Unrestricted web access: no (the web view shows
  only the board the app carries; a link opens in Safari). Advertising,
  parental controls, age assurance, health topics, gambling, loot boxes,
  social media: no.
- **Pricing and availability**: Free, every territory, and new territories
  as Apple adds them.
- **Each version (0.1.69 the first)**: description, keywords, promotional text,
  support URL and marketing URL (the download page) in en-US and fr-FR
  (from the Play listing, listing.md, said again for iOS: Face ID in
  place of the fingerprint, a photo or a file and no voice note, alerts
  through the relay since 0.1.71), the copyright line (the
  year and the owner's name, set there only), the build attached.
- **App Review Information**: Sign-in required off, the notes from
  REVIEW.md as they are. The contact's name, phone and email are the
  owner's, filled in by hand, never through the API.
- **Screenshots**: the twelve below, uploaded for en-US and fr-FR in the
  store's order (The screenshots, below).
- **TestFlight**: the build is in an internal group, "Internal", with
  every build, and the account holder as its tester. Internal testing
  needs no review.

## Where it stands

The app is on the App Store (https://apps.apple.com/app/id6836551166):
0.1.69 was the first version, then 0.1.71 (alerts through the relay);
0.1.76 (sent to App Review 2026-11-22), then 0.1.141, and 0.1.143 is the live version. 0.1.141
(build 1141, in TestFlight's Internal group) was prepared as a draft on
2026-12-08 through the API: its What's New, the description's Desk and
chat lines, the twelve pictures below, the build attached, release
manual. The owner said to submit it, and it was sent to App Review on
2026-12-08, approved, and is on the store. 0.1.143 (build 1143) was sent to
App Review on 2026-12-09 through the API, with its What's New and the
promotional text "Keep your agents moving.", approved on 2026-12-10 and released
the same day on the owner's go (release manual).
Each new version: the build
uploaded (above) and tried from TestFlight with a Mac, a new App Store
version of the same number with its What's New and the build attached,
then Add for Review and Submit to App Review: the owner's own go.

## The screenshots

`screenshots/`, from the real app (a debug build of this repository) in
its demo on the simulator, dark, the status bar at 9:41, no frame and no
added text, no alpha channel; made by `apps/ios/tools/store-shots.mjs`
(headless: `xcrun simctl boot`, never Simulator.app), which fails when a
moment is not reached and writes each PNG without its alpha channel. The
demo's bar ("Demo. Sample projects, nothing leaves this phone.", "this
iPad" on the iPad) is on each, as the app draws it. The app speaks English
only, so en-US and fr-FR get the same pictures.

The iPhone 6.9" set (APP_IPHONE_67) is 0.1.137's phone app (the
navigation picture A: the Desk, Talk, Ideas, More), approved 2026-12-08,
the same moments as the Play pictures (docs/store/play/README.md). Its
files are numbered in the store's order: 1-desk, 2-question, 3-pick,
4-approve, 5-alert, 6-chat, for en-US and fr-FR.

| File | Size | What it shows |
| --- | --- | --- |
| `iphone-1-desk.png` | 1320 x 2868 | The Desk as it first meets a person: 3 calls, 2 working, the projects, Claude Code's plan usage (5 h 12%, week 38%), and Your calls with notes-app's question open on top, new: "Ship the beta to the testers?", the recommended mark on Ship it ("Recommended: ship it. Sync was the last thing the testers asked for."), Ship it, Not yet, Or say it in words. |
| `iphone-2-question.png` | 1320 x 2868 | The same question alone, as a tap on its alert opens it ("1 of 3 calls", the next call's arrow). |
| `iphone-3-pick.png` | 1320 x 2868 | The pick: B of three renders of the boat, the spray circled and a note pinned to it ("This, but less spray at the bow. It hides the boat."), Send B, with the note. |
| `iphone-4-approve.png` | 1320 x 2868 | recipe-box's command alone, on devbox: `git push origin main && npm publish`, Ravenry's guess ("Publishing to npm can't be undone"), Approve (Face ID first) and Deny. |
| `iphone-5-alert.png` | 1320 x 2868 | The question's alert, "Demo: notes-app needs you", held open with its answers, over the Desk. |
| `iphone-6-chat.png` | 1320 x 2868 | weather-widget's chat: two earlier exchanges, "Cache the forecast calls...", the session working ("Load-testing the cache"), and words written in its box ("Keep the last forecast on screen when the provider is down."). |

The iPad 13" set (APP_IPAD_PRO_3GEN_129) is the iPad held sideways, the
Mac's Desk carried over (0.1.138, docs/NAVIGATION.md "The iPad"): the
same six moments as the iPhone, numbered in the store's order (approved
2026-12-08). iPadOS draws its window corner at the bottom right, and the
simulator shows the alert as a plain banner.

| File | Size | What it shows |
| --- | --- | --- |
| `ipad-1-desk.png` | 2752 x 2064 | The sidebar, the top bar with the plan usage, Your calls with notes-app's question open (the recommended mark on Ship it) and recipe-box's command, Working beside them. |
| `ipad-2-question.png` | 2752 x 2064 | The question alone in the middle, "1 of 3 calls", Ship it, Not yet and Or say it in words. |
| `ipad-3-pick.png` | 2752 x 2064 | The pick, B circled with its note, Circle again and Send B, with the note. |
| `ipad-4-approve.png` | 2752 x 2064 | recipe-box's command on devbox, Ravenry's guess, Approve and Deny. |
| `ipad-5-alert.png` | 2752 x 2064 | The question's alert, "Demo: notes-app needs you", over the Desk. |
| `ipad-6-chat.png` | 2752 x 2064 | weather-widget's chat as the panel on the right, the Desk beside it, words written in its box. |

The demo they come from is recorded from a sample board
(`apps/phone/tools/demo-sample.mjs`, `apps/phone/tools/demo.mjs --sample`):
record it again first when what the pictures should show changes, then
build and take the pictures.

```sh
cd apps/ios
xcrun simctl create "store iPhone" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max   # then boot it
node tools/store-shots.mjs --udid <udid> --out <dir> --prefix iphone
node tools/store-shots.mjs --udid <iPad Pro 13-inch udid> --out <dir> --prefix ipad --sideways
```
