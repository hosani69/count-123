# Count 123

A counting app for kids aged 3 to 8, designed for the Samsung Galaxy Tab A11+ (11", landscape first).
Math Frog talks (text-to-speech) and listens (speech recognition) while children learn:

- **Levels:** Ones, Tens, Hundreds, Thousands, Ten thousands
- **Counting guide:** big colored number, number words, place-value chart, base-ten blocks, tap-to-count objects, "count along" by 1, 10, 100, 1,000 or 10,000
- **Test:** 10 questions, answer by voice (mic) or the big keypad
- **Quiz:** 10 multiple-choice questions (listen and pick, before/after, bigger/smaller, place value, blocks, number words)
- **Speed games:** 60-second Listen and tap, Bigger wins, Say it fast
- English and Arabic (RTL), light and dark themes, stars and best scores saved on the device

## Build

Every push to `main` builds the APK with GitHub Actions and publishes it under **Releases**.
Local build: `./gradlew assembleRelease` (needs the Android SDK).

Voice answers use the tablet's speech service (Google speech services on Samsung tablets).

© 2026 Ali. All rights reserved.
