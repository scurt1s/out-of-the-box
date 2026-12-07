# Out of the Box: online demo

**Live demo: https://scurt1s.github.io/out-of-the-box/**

Out of the Box places a music producer on Queen Mary C4DM's WASABI artist map from their listening history,
shows them the box they make music in, offers escape routes to real scenes at three distances (plus uncharted
genre combinations), and walks the producer's own sample along a route with Stable Audio 3 audio-to-audio, then
hands the walk to Ableton Live. Built for the Music Hackspace London hackathon, 5 and 6 December 2026.

## About this demo

- This repo holds only the built static demo site. The source code is private.
- The demo replays saved data: recorded API answers and real Stable Audio 3 renders from one session. Nothing
  is computed live, so actions that need the real app (importing your own history, rendering new audio,
  sending to Live) are not available here.
- Add `?demo` to the URL to tick the demo sample in step 03, so the saved walk plays straight away.

## Credits and licence

- Code: Copyright (c) 2026 Scott Curtis, PolyForm Noncommercial License 1.0.0
  (https://polyformproject.org/licenses/noncommercial/1.0.0/). See NOTICE.
- Artist-similarity data: QM C4DM WASABI, George Fazekas, C4DM, Queen Mary University of London,
  CC BY-NC-SA 4.0.
- Audio: Stable Audio 3 (Stability AI).
