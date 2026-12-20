# Studio music pilot

Open /?music=1. The browser composer recognizes styles and tempo locally. Match my video samples frame changes on the device and places a short accent at the strongest change. A cut or camera move can trigger it. Move Beat accent or set it to zero to disable it. The feature does not recognize objects or specific actions.

## Private render test

The pilot uses a private spot GPU, a cached checkpoint directory under /weights/ace15-v2 and a single presigned audio upload. No footage is sent for analysis. A new sandbox installs the pinned ACE Step repository using its frozen dependency lock and starts the Turbo model without the optional language model. Fresh workers still incur startup time. The runner deletes each sandbox after completion or failure.

The operator benchmark runs in the Studio preview environment using the existing Daytona and bucket configuration. Run `node --import tsx scripts/ace-pilot.ts --once IDENTIFIER` with a new unique alphanumeric identifier of 8 to 20 characters. Each identifier reserves one attempt in the bucket. This consumes Daytona capacity. Do not add the benchmark to normal builds.

After successful validation set STUDIO_ACE_VERIFIED=true and STUDIO_ACE_SAMPLE to the returned WAV object name for the studio/cinema preview only. The verified Studio owner can then play the fixed reference or generate a new score. Each 15 seconds or part thereof consumes two internal owner units. The customer wallet is never debited. Revoke the flag to close the pilot. Keep commercial rollout gated pending model licensing, benchmarks and spending review.

## Compare

Use the same description and tempo in the Rhyme Protocol Beat Generator. Compare first downbeat, melodic development, artifacts, fit to the shot and ending. Rhyme Protocol can export its prompt or lyric results to a local JSON file. In Studio use Import from Rhyme Protocol and review before generation. This does not transfer API keys. Import uses the first 500 prompt characters, 1500 lyric characters and 60 seconds. Download desired versions before leaving the panel.

## Directing a score

The owner pilot opens in Section tags only. Choose Pacific Drift, Last train, After the storm or Night sprint. Each replaces the style description, tempo and cue sequence. Adjust the production brief and put one bracketed section cue on each line. The default sequence contracts for short clips. Editing the tags keeps them fixed until reset. Review before submitting. Nonempty tags go to the regular ACE lyrics input with forced instrumental mode off. No sung text is supplied, though the model can still produce voices. The timing accent is a prompt instruction on ACE, with no extra synthesized kick layered on the output.

Force instrumental sends empty lyrics. Sing my lyrics uses a separate text buffer. The browser timing sketch remains a local rhythm guide. Import a finished song for a production mix.
