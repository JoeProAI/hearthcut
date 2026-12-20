import { compose, scoreWave } from "./score";
self.onmessage = ({ data }) => {
  const score = compose(data.style, data.seconds, data.bpm, data.seed);
  const bytes = scoreWave(score);
  self.postMessage({ score, bytes }, { transfer: [score.left.buffer, score.right.buffer, bytes] });
};
