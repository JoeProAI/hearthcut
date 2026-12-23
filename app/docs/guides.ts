export type Guide = {
  id: string;
  group: string;
  title: string;
  summary: string;
  sections: [string, ...string[]][];
};

export const guides: Guide[] = [
  {
    id: "",
    group: "Start here",
    title: "Your first cut",
    summary:
      "Turn a clip into five edits and a cover. Try the sample first or bring your own footage. You can start without an account, a key or a payment.",
    sections: [
      [
        "Choose your starting point",
        "Have a video? Select Upload video. Pick 2 to 30 seconds of video up to 150 MB. For a first run, try a short MP4 with one clear action and a reaction.",
        "Just exploring? Choose Try a sample. Pacific Drift opens with six previews. Hover on desktop or tap a card and press Play. The sample is for practice.",
        "Starting from a prompt? Select Generate content, then Generate a video or Generate an image. Check the cost shown under each option. Muse with a personal key is billed by your provider. For video, you can add a JPG, PNG or WebP up to 10 MB as the first frame. Describe the scene, review your balance and choose Generate when available.",
      ],
      [
        "Choose a take",
        "Start with Cold open to see the strongest moment. Try Escalation to compare several moments in order. The yellow markers under Moment Finder point to suggested peaks.",
        "Select a beat below the preview. Use the start and end controls to include a little more setup or remove a pause. Undo restores the previous cut.",
      ],
      [
        "Save or keep editing",
        "For a quick result, select Reply loop → Download GIF · Free. Choose Poster for a PNG. Preview GIFs are silent.",
        "For video with sound, choose your own video on the start screen. Select Continue to video export. If you already have a project, Append to timeline and export adds the cut to the end of that project. Only timing and source audio transfer. Preview captions, zoom, crop and loop blending stay in Six Takes.",
        "Choose Export → Video → Export MP4. If your browser cannot encode MP4, choose Export WebM. Keep the tab active until the download completes.",
      ],
    ],
  },
  {
    id: "credits",
    group: "Start here",
    title: "Free and paid features",
    summary:
      "Studio separates free browser tools, included generations and paid credits. Open the ticket beside Timeline to check your balance.",
    sections: [
      [
        "Free without signing in",
        "Preview Six Takes, edit the timeline and export a GIF, MP4 or WebM in your browser. A DollarGIF handoff downloads a GIF and opens the separate Darkroom. It costs zero Studio credits.",
        "Free exports are watermark free during early testing. If that changes, check the Launch Crew notice before submitting a cloud shot.",
      ],
      [
        "10 images and 2 videos",
        "Verify your account to receive 10 Studio images and 2 five second videos once. No daily refill. Browser editing and standard exports are unlimited. Generation requires available GPU workers.",
        "An animation uses a video. An image uses an image. Failed jobs return their unit to the original balance. Shot edits and Muse use separate credits. Free jobs have account, network and daily service limits.",
        "Preview pricing: $3 adds 20 images and 4 videos once. Creator includes 200 images and 25 videos for $9 per month. Pro includes 750 images and 100 videos for $29 per month. Monthly units expire. Use them first, followed by purchased packs, then welcome units.",
      ],
      [
        "Pay for generation",
        "Studio uses its OpenRouter account for Muse. Video costs 1 paid credit per generated second plus each second of video input, rounded up after adding them together. A 5 second generation with a 4 second reference costs 9. Continuing a clip counts the previous video as input.",
        "Images cost 1 paid credit per group of up to 5 in a request. One image costs 1, five cost 1 and six cost 2. Separate requests round separately.",
        "Existing paid credits remain separate from generation plans. With no video references, 50 paid credits cover ten 5 second Muse videos.",
      ],
      [
        "Choose who pays",
        "Studio is the default. A personal Meta or OpenRouter key switches the bill to your provider and uses zero Studio credits. The amount shown in dollars is an estimate. Check your provider dashboard for final charges.",
        "An offline label means the service has not been enabled for this session. No charge is submitted by a disabled control. Studio never silently switches funding sources.",
      ],
    ],
  },
  {
    id: "takes",
    group: "Edit footage",
    title: "Six Takes",
    summary: "Pick the version that suits where you plan to post. Previewing all six uses the same local source.",
    sections: [
      [
        "Cold open and escalation",
        "Cold open begins half a second before a detected peak where possible. Check that the viewer can understand the action before the payoff.",
        "Escalation assembles a short sequence and gives the last beat room to finish. Tap each beat to check the order. Similar motion can suggest repeated attempts, but the detector cannot confirm a win.",
      ],
      [
        "Reply loop and smart vertical",
        "Reply loop looks for similar frames 2 to 5 seconds apart and blends the join. Play it twice. If the subject jumps, try a different moment or adjust a boundary.",
        "Smart vertical follows motion in a 9:16 frame. If motion is uncertain it can show the entire shot. Drag the focus control to pin the subject horizontally. Reset manual pin returns to automatic framing.",
      ],
      [
        "Sound off and poster",
        "Sound off keeps active beats and lets you type a short line. Words are highlighted at even intervals. This preview does not transcribe speech. Read it once without sound and shorten any rushed line.",
        "Poster picks a detailed frame near the peak and boosts contrast. Add an optional title and save a PNG.",
      ],
      [
        "Save your choices",
        "Use Remember this take to save a favorite format, pace, shape, highlight color and supported direction on this device. The next clip uses those preferences.",
        "Download style stores a portable JSON preset. Apply it in Personal Darkroom before adding another clip. It does not include footage or every manual change. Choose Save cut list to download the edit decisions separately.",
      ],
    ],
  },
  {
    id: "director",
    group: "Edit footage",
    title: "Moment Finder and Director",
    summary: "Change cut timing without generating the footage again. These edits run locally.",
    sections: [
      [
        "Read the markers",
        "Moment Finder compares movement near the opening, a possible sound reaction and how the action settles. Tap a suggestion to replace the cold open. Hook, Audio and End are relative scores, not predicted views.",
        "A camera pan or music drop can look like an impact. A silent clip can still have a strong visual hook. Review suggested arcs before posting.",
      ],
      [
        "Try a direction",
        "Cut 0.3s before every crash and let the last one play out",
        "Trim all dead air",
        "Zoom 120% on impact",
        "Make it loop seamlessly",
      ],
      [
        "Fine tune one beat",
        "Choose the take, then Beat 1 or another numbered beat. Move the start or end by 1.5 seconds in either direction. Edits are bounded by the original source. A reply loop must stay between 2 and 5 seconds.",
        "The commands use detected peaks, activity and frame similarity. They do not identify an actual crash or guarantee a perfect seam. Use the command chips if a request is unclear. Undo before switching takes.",
      ],
    ],
  },
  {
    id: "timeline",
    group: "Edit footage",
    title: "Timeline and audio",
    summary: "Use the main editor for a longer reel, multiple clips, source audio or a full video download.",
    sections: [
      [
        "Import and arrange",
        "Import adds video or audio to your project. Choose New reel first to clear the example. Save anything important before clearing a reel. A browser reload can discard unsaved work.",
        "Tap a film or audio segment to open Adjust. Change its volume or trim the start and end. Move the playhead inside that segment and choose Split. Select a piece and use Delete to remove it. The following pictures close the gap. Check music alignment after a cut.",
        "Choose Make music. Describe a style and tempo such as cinematic piano at 85 BPM. Free browser instruments recognize keywords. Match my video scans frames locally for the strongest visual change. Check the suggested time with Beat accent, then choose Compose free instrumental. Press play to audition it. Download the WAV or apply it to the timeline. Replacing audio keeps the video and its original sound. Turn down Original sound to make room for the music.",
      ],
      [
        "Move between tools",
        "Shot lab opens creation tools. Media shows the bin. Adjust changes the selected clip. Pipeline is an advanced planning view. Use Export to save locally.",
        "Set the frame shape and frame rate above the player. A 60 fps export setting alone cannot invent additional motion. Use Smooth for that.",
      ],
      [
        "Keyboard shortcuts",
        "Compare the last four takes while the panel remains open. Download before leaving. Import from Rhyme Protocol accepts a score JSON or a text file of original lyrics. The owner pilot can use vocals when ACE Step is available. The browser engine only makes instrumentals.",
        "Space plays or pauses. J moves backward, K stops and L moves forward. S splits at the playhead. Delete or Backspace removes the selection.",
        "Click outside a text field first. On mobile use the playback controls and the toolbar below the picture.",
      ],
    ],
  },
  {
    id: "muse",
    group: "Generate",
    title: "Muse video and images",
    summary: "Choose Studio for generation with paid credits. A personal provider key is optional.",
    sections: [
      [
        "Create a keyframe",
        "Choose Create a keyframe. Leave Generation account on Studio. Choose a size and count, then describe one subject, the setting, light and framing.",
        "Try “A red sailboat on a silver lake at dawn, low camera, wide composition, fog behind the mast.” Review the paid credit total before creating. Save a result or choose Animate this image.",
      ],
      [
        "Generate motion",
        "Choose Generate a video. Describe what moves, what stays fixed and how the shot ends. For example, “Hold the horizon steady. The sail fills with wind and the boat glides past the camera.”",
        "Choose a shape and 4 to 30 seconds. The estimate separates output and video input. Submit once. Keep the tab open. A completed clip can be saved or edited on the timeline.",
      ],
      [
        "Add references",
        "Use References to add up to 20 images for video, 10 images for image editing, 5 video clips or 5 audio files per supported category. Audio and video references need sign in and temporary storage.",
        "For extension use Continue a previous video instead of other video references. Choose an unrotated MP4 or MOV, 24 fps, at least 4 seconds and a supported 720p size such as 1280 × 720 or 720 × 1280. Match the output shape. Keep all video inputs together at 30 seconds or less.",
      ],
      [
        "If Studio is offline",
        "Use your own provider account only if you intend to pay that provider. Otherwise, return to Shot lab and choose a clip for free. If a request times out, check your history before submitting again.",
      ],
    ],
  },
  {
    id: "keys",
    group: "Generate",
    title: "Personal keys and privacy",
    summary: "Use a personal key only for Muse generation. Studio handles its own rendering infrastructure.",
    sections: [
      [
        "Use a backup account",
        "Open Generate a video or Create a keyframe. Under Generation account choose My Meta developer key or My OpenRouter key. Obtain the matching API key from that provider. Paste it only in the masked field.",
        "Choose Check key before generating. This checks access without creating media. A successful check does not guarantee balance or permission for every model.",
      ],
      [
        "Know where it goes",
        "For OpenRouter the browser sends the key directly to OpenRouter. For Meta the Studio server relays the key to Meta for each request. The editor does not save personal keys in presets or local storage.",
        "Personal Meta requests support up to 3 MB of reference images combined in Studio. Uploaded audio and video can be shared with the selected provider through temporary links. Only submit material you have permission to use.",
      ],
      [
        "Clear a key",
        "Use Clear or switch providers. The key field resets. Reloading the page also clears it and can discard your edits. Clearing a key cannot cancel an already accepted job.",
        "Never put keys in prompts, screenshots, support messages or shared recipes. If exposed, revoke the key at the provider and create a replacement.",
      ],
    ],
  },
  {
    id: "shots",
    group: "Generate",
    title: "Improve a shot",
    summary:
      "Spend starter or paid credits on a selected piece of footage. Availability depends on the current Studio deployment.",
    sections: [
      [
        "Retake, Extend or Bridge",
        "Import footage and select a short beat. Choose Improve a shot. Retake replaces a beat using the opening frame. Extend adds a continuation from the last frame. Bridge needs a following clip and creates a transition between the two.",
        "Choose 2 to 5 seconds and describe the motion. Split longer footage first for Retake. Check resolution, credit source and remaining balance before running.",
      ],
      [
        "Smooth and upscale",
        "Smooth uses RIFE to create 60 fps motion. Upscale uses SeedVR2 to restore detail with a 1440p target. Select a shot up to 5 seconds. The source file is uploaded for a cloud job even when you selected only a short section.",
        "ComfyUI workflows offers the same two guided recipes when enabled. Use the combined benchmark to see a previous result. A benchmark does not use credits or start a new render.",
      ],
      [
        "Compare before keeping",
        "Use Compare 3× on matching footage. Drag the divider, inspect moving edges and watch the join at half speed. Check faces, fingers, text and fine detail. Keep or restore the original after reviewing.",
        "GPU rendering off means the cloud worker is unavailable. Trying a different personal Muse key will not enable it. Local editing remains available.",
      ],
    ],
  },
  {
    id: "export",
    group: "Finish",
    title: "Export and share",
    summary: "Choose the output that matches the destination. Browser exports use zero Studio credits.",
    sections: [
      [
        "Video with audio",
        "Open Export → Video. Export MP4 captures the full timeline and requires compatible browser encoding. If unavailable, choose Export WebM. Keep the tab active and avoid changing the timeline during recording.",
      ],
      [
        "Reaction GIF",
        "Use Save a reaction GIF for a quick 3 second loop. For more control, open Export → Reaction GIF, choose 1 to 6 seconds, add optional top and bottom lines and select Download GIF. GIF files have no audio.",
        "For a smaller file, shorten the loop. For a sharp still, open Poster in Six Takes and save a PNG.",
      ],
      [
        "Continue in DollarGIF",
        "The DollarGIF handoff downloads your GIF and opens Darkroom in a separate tab. Choose the saved file there. Opening the tab does not automatically upload your work.",
      ],
    ],
  },
  {
    id: "help",
    group: "Finish",
    title: "Troubleshooting",
    summary: "Keep your source file and save finished media before reloading or clearing a reel.",
    sections: [
      [
        "Clip will not open",
        "For Six Takes, use 2 to 30 seconds and at most 150 MB. Try H.264 MP4 or WebM. Use Import for longer footage. If playback stalls, close other media tabs and try a shorter clip.",
      ],
      [
        "No sign in or disabled button",
        "The sign in control appears when accounts are enabled. Check your inbox and spam folder for the verification link. Use Google if offered. If Studio generation is offline, you can still use the local editor or choose a personal key.",
        "For Bridge select a shot with another clip after it. For a cloud finish trim to 5 seconds or less. For Muse enter a prompt, check reference limits and verify the selected balance.",
      ],
      [
        "A render stopped",
        "Check your credit history or provider activity before retrying. Closing the page does not guarantee cancellation. The Launch Crew daily limit resets at midnight UTC. Shorter account or network limits can also apply.",
        "If you need help, include the tool, approximate time, file type, duration and the visible error. Remove keys and private media links.",
      ],
      [
        "Song to Video",
        "Open Song to Video from Studio home or /?song=1. Upload MP3, WAV or M4A. Suno now locks most public downloads, so if a pasted URL fails, download the MP3/WAV from Suno and drop it into the uploader. Analyze beats, lock keyframes, then dry-run the multi-GPU plan at $0 before any live spot render.",
        "Fast LTX-2.5 Multi-Take uses three takes per shot. Hybrid Max-Quality adds Wan hero shots, SeedVR2 and RIFE. Set GPU parallelism from 1 to 8 and a hard per-job cap. Live Daytona stays closed until ENABLE_SONG_VIDEO is authorized.",
        "Song jobs and uploaded audio stay bound to the signed-in account or the anonymous studio session. Temporary song audio is deleted after the dry-run or when the job finishes.",
      ],
      [
        "Export has no sound",
        "GIF previews are silent. Use Video export for audio. Check the source track, mute control and clip volume. When transferring from Six Takes, only source audio and timing move to the timeline.",
      ],
    ],
  },
];
export const href = (id: string) => (id ? "/docs/" + id : "/docs");
export const anchor = (i: number) => "section-" + (i + 1);
