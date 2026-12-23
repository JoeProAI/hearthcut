import { preload } from "react-dom";
import { Editor } from "@/components/editor/Editor";

export default function Home() {
  preload("/reel/pacific-drift-poster.jpg", {as:"image", fetchPriority:"high"});
  return <Editor />;
}
