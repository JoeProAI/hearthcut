import { existsSync } from "node:fs";
import { preload } from "react-dom";
import { Editor } from "@/components/editor/Editor";

export default function Home() {
  // The production build prepares the Muse reel. Source-only builds have
  // four licensed practice shots instead.
  const practice = !existsSync("public/reel/pacific-drift-12.mp4");
  if (!practice) preload("/reel/pacific-drift-poster.jpg", {as:"image", fetchPriority:"high"});
  return <Editor practice={practice} />;
}
