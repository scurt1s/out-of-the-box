# Out of the Box: online demo

**Live demo: https://scurt1s.github.io/out-of-the-box/**

Out of the Box places a music producer on Queen Mary C4DM's WASABI artist map from their listening history,
shows them the box they make music in, offers escape routes to real scenes at three distances (plus uncharted
genre combinations), and walks the producer's own sample along a route with Stable Audio 3 audio-to-audio, then
hands the walk to Ableton Live. Built for the Music Hackspace London hackathon, 5 and 6 December 2026.

## About this demo

**In short: Out of the Box is a working app, and it was shown running live at the hackathon. This site is a
replay of that demo with no server behind it, so the code is not public.** It plays back the real results the app
produced on the day; nothing new is generated here.

- **What it contains.** Only the data from the hackathon demo: one Last.fm listening profile, the box built from
  it, the routes out of it, and the walk towards the rap scene rendered from one sample, with the real Stable
  Audio 3 output and the Spotify playlist the app made for that route.
- **Why the app is not online.** The working app maps any listening history, finds new routes and renders fresh
  audio on every run. That relies on machine learning models (Stable Audio 3 and a local language model) which
  need dedicated GPU hosting to serve publicly. Rather than host it as it stands, I am developing the app further
  first.
- **Source code.** The source is private while the app is in active development. This repository holds only the
  built static demo site.
- **What works here.** Every step of the demo flow, using saved answers. Anything that needs the live app
  (importing your own history, rendering other routes or samples, sending to Ableton Live) is not available, and
  the demo takes you to the saved walk instead.

## Credits and licence

- Code: Copyright (c) 2026 Scott Curtis, PolyForm Noncommercial License 1.0.0
  (https://polyformproject.org/licenses/noncommercial/1.0.0/). See NOTICE.
- Artist-similarity data: QM C4DM WASABI, George Fazekas, C4DM, Queen Mary University of London,
  CC BY-NC-SA 4.0.
- Audio: Stable Audio 3 (Stability AI).
